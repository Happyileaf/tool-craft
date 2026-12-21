import { parseAllDocuments } from 'yaml';
import { MAX_COMBINATIONS } from '../constants';

export type MatrixScalar = string | number | boolean;
export type MatrixValue = MatrixScalar | MatrixValue[] | { [key: string]: MatrixValue };
export type MatrixConfiguration = { [key: string]: MatrixValue };

export interface MatrixStats {
  /** 基础维度的笛卡尔积数量，尚未执行 exclude。 */
  baseProduct: number;
  /** 被 exclude 删除的原组合数量。 */
  excluded: number;
  /** exclude 后保留、可参与 include 合并的原组合数量。 */
  retainedOriginal: number;
  /** 无法合并到任何原组合而追加的 include 数量。 */
  appended: number;
  /** 最终作业组合数量，与 expanded、表格及导出清单完全一致。 */
  total: number;
}

export interface MatrixExpansion {
  /** 最终全部作业组合，严格保留顺序与重复条目，表格和导出均使用此数组。 */
  expanded: MatrixConfiguration[];
  /** 表格和 CSV 的列，包含基础维度与 include 新增键。 */
  columns: string[];
  stats: MatrixStats;
  warnings: string[];
}

export type MatrixAnalysis =
  | { ok: true; value: MatrixExpansion }
  | { ok: false; error: string };

type ParseResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string };

const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function findExpression(
  value: unknown,
  path = 'matrix',
  ancestors = new WeakSet<object>(),
): string | null {
  if (typeof value !== 'string' && !Array.isArray(value) && !isPlainObject(value)) return null;
  if (typeof value === 'string') return value.includes('${{') ? path : null;
  if (ancestors.has(value)) return null;
  ancestors.add(value);

  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const found = findExpression(item, `${path}[${index}]`, ancestors);
      if (found) return found;
    }
  } else {
    for (const [key, item] of Object.entries(value)) {
      if (key.includes('${{')) return `${path}.${key}（键名）`;
      const found = findExpression(item, `${path}.${key}`, ancestors);
      if (found) return found;
    }
  }

  ancestors.delete(value);
  return null;
}

/** 使用完整 YAML 解析器读取单个文档；JSON 也是合法 YAML，因此无需另写 JSON 解析分支。 */
export function parseMatrixInput(input: string): ParseResult {
  if (!input.trim()) {
    return { ok: false, error: '请粘贴 strategy.matrix 对象的 YAML 或 JSON。' };
  }

  let documents;
  try {
    documents = parseAllDocuments(input, { uniqueKeys: true, prettyErrors: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `YAML/JSON 解析失败：${message.split('\n')[0]}` };
  }

  if (documents.length !== 1) {
    return {
      ok: false,
      error: `仅支持一个 YAML/JSON 文档，当前检测到 ${documents.length} 个；请只保留一个 matrix 对象。`,
    };
  }

  const document = documents[0]!;
  const firstError = document.errors[0];
  if (firstError) {
    const location = firstError.linePos?.[0];
    const position = location ? `（第 ${location.line} 行，第 ${location.col} 列）` : '';
    if (firstError.code === 'DUPLICATE_KEY') {
      return {
        ok: false,
        error: `检测到重复的对象键${position}。请先合并或删除重复键，本工具不会静默采用后者。`,
      };
    }
    if (input.includes('${{')) {
      return {
        ok: false,
        error: '无法静态解析包含 \${{ }} 表达式的矩阵；请先替换为明确的字面值，再粘贴展开。',
      };
    }
    return {
      ok: false,
      error: `YAML/JSON 格式错误${position}：${firstError.message.split('\n')[0]}`,
    };
  }

  try {
    return { ok: true, value: document.toJS() as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `无法读取矩阵：${message.split('\n')[0]}` };
  }
}

function validateStaticValue(
  value: unknown,
  path: string,
  ancestors = new WeakSet<object>(),
): string | null {
  if (typeof value === 'string' || typeof value === 'boolean') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? null : `${path} 必须是有限数字，不支持 NaN 或 Infinity。`;
  }
  if (Array.isArray(value) || isPlainObject(value)) {
    if (ancestors.has(value)) return `${path} 包含循环引用，无法序列化为静态矩阵。`;
    ancestors.add(value);
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        const error = validateStaticValue(item, `${path}[${index}]`, ancestors);
        if (error) return error;
      }
    } else {
      for (const [key, item] of Object.entries(value)) {
        const error = validateStaticValue(item, `${path}.${key}`, ancestors);
        if (error) return error;
      }
    }
    ancestors.delete(value);
    return null;
  }
  if (value === null) return `${path} 不能为 null；请使用字符串、数字、布尔值、对象或数组。`;
  return `${path} 的类型不受支持；矩阵必须完全由静态 JSON/YAML 标量、对象和数组组成。`;
}

function validateConfigurationEntry(value: unknown, path: string): string | null {
  if (!isPlainObject(value)) return `${path} 必须是对象。`;
  if (Object.keys(value).length === 0) return `${path} 不能为空对象。`;
  return validateStaticValue(value, path);
}

/**
 * 对应 MatrixFilter 的逐叶路径比较：嵌套对象只检查给出的键，数组按索引检查。
 * 空对象/空数组没有叶条件，因此不增加约束。
 */
function matchesFilterPath(actual: unknown, expected: MatrixValue): boolean {
  if (isPlainObject(expected)) {
    const entries = Object.entries(expected);
    if (entries.length === 0) return true;
    return (
      isPlainObject(actual) &&
      entries.every(
        ([key, value]) =>
          hasOwn(actual, key) && matchesFilterPath(actual[key], value as MatrixValue),
      )
    );
  }

  if (Array.isArray(expected)) {
    if (expected.length === 0) return true;
    return (
      Array.isArray(actual) &&
      expected.every(
        (value, index) =>
          hasOwn(actual, String(index)) && matchesFilterPath(actual[index], value),
      )
    );
  }

  return actual === expected;
}

function matchesFilter(
  combination: MatrixConfiguration,
  filter: MatrixConfiguration,
): boolean {
  return Object.entries(filter).every(
    ([key, value]) => hasOwn(combination, key) && matchesFilterPath(combination[key], value),
  );
}

function cartesianProduct(
  dimensions: Array<[string, MatrixValue[]]>,
): MatrixConfiguration[] | string {
  let productSize = 1;
  for (const [, values] of dimensions) {
    if (productSize > MAX_COMBINATIONS / values.length) {
      return `基础笛卡尔积超过 ${MAX_COMBINATIONS.toLocaleString()} 组上限；请减少维度或取值，避免浏览器卡死。`;
    }
    productSize *= values.length;
  }

  let combinations: MatrixConfiguration[] = [{}];
  for (const [key, values] of dimensions) {
    const next: MatrixConfiguration[] = [];
    for (const combination of combinations) {
      for (const value of values) {
        next.push({ ...combination, [key]: value });
      }
    }
    combinations = next;
  }
  return combinations;
}

/** 校验并展开已经解析为普通对象的 matrix；不执行表达式或模拟完整 workflow。 */
export function expandMatrix(input: unknown): MatrixAnalysis {
  if (!isPlainObject(input)) {
    const wrapper = input as { strategy?: unknown; jobs?: unknown } | null | undefined;
    if (isPlainObject(wrapper?.strategy) && isPlainObject(wrapper.strategy.matrix)) {
      return {
        ok: false,
        error: '请只粘贴 strategy.matrix 的值，不要包含外层 strategy 或 jobs。',
      };
    }
    if (isPlainObject(wrapper?.jobs)) {
      return {
        ok: false,
        error: '请只粘贴 strategy.matrix 对象本身；本工具不定位完整 workflow 中的 job。',
      };
    }
    return { ok: false, error: 'matrix 根节点必须是对象，例如 os: [ubuntu-latest]。' };
  }

  if (hasOwn(input, 'jobs')) {
    return {
      ok: false,
      error: '请只粘贴 strategy.matrix 对象本身；本工具不定位完整 workflow 中的 job。',
    };
  }
  if (hasOwn(input, 'strategy')) {
    return {
      ok: false,
      error: '请只粘贴 strategy.matrix 的值，不要包含外层 strategy 或 jobs。',
    };
  }

  const expressionPath = findExpression(input);
  if (expressionPath) {
    return {
      ok: false,
      error: `无法静态解析：不支持 \${{ }} 表达式（${expressionPath}）；请替换为明确的字面值。`,
    };
  }

  const keys = Object.keys(input);
  if (keys.length === 0) {
    return { ok: false, error: 'matrix 不能为空；至少需要一个维度或 include。' };
  }

  const dimensions: Array<[string, MatrixValue[]]> = [];
  const dimensionNames = new Set<string>();
  const emptyDimensions: string[] = [];

  for (const key of keys) {
    if (key === 'include' || key === 'exclude') continue;
    dimensionNames.add(key);
    const value = input[key];
    const staticError = validateStaticValue(value, `matrix.${key}`);
    if (staticError) return { ok: false, error: staticError };
    if (!Array.isArray(value)) {
      return {
        ok: false,
        error: `维度 "${key}" 必须是数组；单个值也请写成 ${key}: [value]，不能直接写标量。`,
      };
    }
    if (value.length === 0) emptyDimensions.push(key);
    dimensions.push([key, value as MatrixValue[]]);
  }

  const includeValue = input.include;
  const excludeValue = input.exclude;
  if (includeValue !== undefined) {
    if (!Array.isArray(includeValue)) {
      return { ok: false, error: 'include 必须是对象数组。' };
    }
    if (includeValue.length === 0) {
      return { ok: false, error: 'include 是空数组；请提供至少一个对象，或移除该字段。' };
    }
    for (const [index, entry] of includeValue.entries()) {
      const error = validateConfigurationEntry(entry, `include[${index}]`);
      if (error) return { ok: false, error };
    }
  }

  if (excludeValue !== undefined) {
    if (!Array.isArray(excludeValue)) {
      return { ok: false, error: 'exclude 必须是对象数组。' };
    }
    if (excludeValue.length === 0) {
      return { ok: false, error: 'exclude 是空数组；请提供至少一个对象，或移除该字段。' };
    }
    for (const [index, entry] of excludeValue.entries()) {
      const error = validateConfigurationEntry(entry, `exclude[${index}]`);
      if (error) return { ok: false, error };
    }
  }

  if (dimensions.length === 0 && includeValue === undefined) {
    return { ok: false, error: 'matrix 至少需要一个基础维度；仅有 exclude 不会产生组合。' };
  }

  const filters = (excludeValue ?? []) as MatrixConfiguration[];
  const invalidExcludeIndexes = new Set<number>();
  for (const [index, entry] of filters.entries()) {
    if (Object.keys(entry).some((key) => !dimensionNames.has(key))) {
      invalidExcludeIndexes.add(index);
    }
  }
  const validFilters = filters.filter((_, index) => !invalidExcludeIndexes.has(index));

  // 无基础维度或任一维度为空时，原组合集合都是空集，不能从虚构的 [{}] 开始。
  const product =
    dimensions.length === 0 || emptyDimensions.length > 0
      ? []
      : cartesianProduct(dimensions);
  if (typeof product === 'string') return { ok: false, error: product };

  const original = product;
  const baseProduct = original.length;
  const unmatchedExcludeIndexes: number[] = [];
  const retainedIndexes: number[] = [];

  for (const [index, combination] of original.entries()) {
    if (!validFilters.some((filter) => matchesFilter(combination, filter))) {
      retainedIndexes.push(index);
    }
  }

  if (original.length > 0) {
    for (const [filterIndex, filter] of filters.entries()) {
      if (invalidExcludeIndexes.has(filterIndex)) continue;
      if (!original.some((combination) => matchesFilter(combination, filter))) {
        unmatchedExcludeIndexes.push(filterIndex + 1);
      }
    }
  }

  // current 只对应 exclude 后保留的原组合；original 保留基准键用于筛选。
  const current = retainedIndexes.map((index) => ({ ...original[index]! }));
  const appended: MatrixConfiguration[] = [];
  const includes = (includeValue ?? []) as MatrixConfiguration[];

  for (const entry of includes) {
    const filterEntries = Object.entries(entry).filter(([key]) => dimensionNames.has(key));
    const extras = Object.fromEntries(
      Object.entries(entry).filter(([key]) => !dimensionNames.has(key)),
    ) as MatrixConfiguration;
    const filter = Object.fromEntries(filterEntries) as MatrixConfiguration;
    let matched = false;

    for (let position = 0; position < retainedIndexes.length; position += 1) {
      const base = original[retainedIndexes[position]!]!;
      if (matchesFilter(base, filter)) {
        matched = true;
        current[position] = { ...current[position]!, ...extras };
      }
    }

    if (!matched) {
      // 追加项不进入 current，因此后续 include 不会合并到它；重复条目也逐条保留。
      appended.push({ ...entry });
      if (appended.length > MAX_COMBINATIONS) {
        return {
          ok: false,
          error: `include 追加组合超过 ${MAX_COMBINATIONS.toLocaleString()} 组上限；请减少 include 条目。`,
        };
      }
    }
  }

  const expanded = [...current, ...appended];
  const warnings: string[] = [];

  if (emptyDimensions.length > 0) {
    warnings.push(
      `维度 ${emptyDimensions.map((key) => `"${key}"`).join('、')} 是空数组，基础笛卡尔积为 0；如有 include，其条目会作为新组合逐条追加。`,
    );
  }
  if (invalidExcludeIndexes.size > 0) {
    const indexes = [...invalidExcludeIndexes].slice(0, 10).map((index) => index + 1).join('、');
    const suffix = invalidExcludeIndexes.size > 10 ? ' 等' : '';
    warnings.push(
      `第 ${indexes}${suffix} 条 exclude 含有未在基础 matrix 中声明的键；该条不会匹配或删除任何原组合，已跳过。`,
    );
  }
  if (unmatchedExcludeIndexes.length > 0) {
    const indexes = unmatchedExcludeIndexes.slice(0, 10).join('、');
    const suffix = unmatchedExcludeIndexes.length > 10 ? ' 等' : '';
    warnings.push(
      `第 ${indexes}${suffix} 条 exclude 的键均属于基础维度，但没有匹配任何原组合。exclude 在 include 前执行，也不会删除后续追加的组合。`,
    );
  }
  if (original.length > 0 && expanded.length === 0) {
    warnings.push('所有原组合均被 exclude，且没有 include 追加新组合，最终为 0 组。');
  }

  const columns = dimensions.map(([key]) => key);
  const columnSet = new Set(columns);
  for (const combination of expanded) {
    for (const key of Object.keys(combination)) {
      if (!columnSet.has(key)) {
        columnSet.add(key);
        columns.push(key);
      }
    }
  }

  return {
    ok: true,
    value: {
      expanded,
      columns,
      warnings,
      stats: {
        baseProduct,
        excluded: baseProduct - retainedIndexes.length,
        retainedOriginal: retainedIndexes.length,
        appended: appended.length,
        total: expanded.length,
      },
    },
  };
}

export function analyzeMatrixInput(input: string): MatrixAnalysis {
  const parsed = parseMatrixInput(input);
  return parsed.ok ? expandMatrix(parsed.value) : parsed;
}

export function matrixToJson(combinations: MatrixConfiguration[]): string {
  return JSON.stringify(combinations, null, 2);
}

function csvCell(value: MatrixValue | undefined): string {
  if (value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function matrixToCsv(combinations: MatrixConfiguration[], columns: string[]): string {
  const lines = [columns.map(csvCell).join(',')];
  for (const combination of combinations) {
    lines.push(columns.map((column) => csvCell(combination[column])).join(','));
  }
  return lines.join('\r\n');
}
