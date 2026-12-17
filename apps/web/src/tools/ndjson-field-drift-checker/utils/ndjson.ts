/**
 * NDJSON 顶层字段统计与报告导出。
 * 不依赖 DOM、React 或 Worker，便于在 Vitest 中直接验证。
 */

export type FieldType = 'string' | 'number' | 'boolean' | 'object' | 'array';
export type TypeFilter = 'all' | FieldType;
export type DriftFilter = 'all' | 'drifted' | 'stable';
export type SortOrder =
  | 'missingRateDesc'
  | 'missingRateAsc'
  | 'occurrencesDesc'
  | 'occurrencesAsc'
  | 'nameAsc'
  | 'nameDesc';

export interface InputLimits {
  maxLines: number;
  maxCharacters: number;
}

export interface AnalysisOptions {
  limits?: Partial<InputLimits>;
}

export interface ParseError {
  line: number;
  kind: 'invalid_json' | 'non_object';
  message: string;
}

export interface FieldStat {
  key: string;
  occurrences: number;
  missing: number;
  /** missing / validObjects，范围 0–1。 */
  missingRate: number;
  nulls: number;
  /** nulls / occurrences；字段未出现时为 0。 */
  nullRate: number;
  /** nulls / validObjects，范围 0–1。 */
  nullRateOfObjects: number;
  types: FieldType[];
  typeCounts: Record<FieldType, number>;
  /** 相邻非 null 值的类型变化次数；缺失和 null 不重置比较基准。 */
  typeChanges: number;
  firstLine: number;
  lastLine: number;
  inFirstObject: boolean;
  inLastObject: boolean;
  /** 首个有效对象没有、后续至少一个有效对象有。 */
  newAfterFirst: boolean;
  /** 首个有效对象有、最后一个有效对象没有。 */
  missingFromLast: boolean;
}

export interface AnalysisSummary {
  physicalLines: number;
  validObjects: number;
  ignoredBlankLines: number;
  errorLines: number;
  fieldCount: number;
  typeDriftFields: number;
  newFields: number;
  missingFromLastFields: number;
  firstObjectLine: number | null;
  lastObjectLine: number | null;
}

export interface NdjsonReport {
  summary: AnalysisSummary;
  fields: FieldStat[];
  errors: ParseError[];
  /** 与 FieldStat.newAfterFirst / missingFromLast 对应的字段名列表。 */
  newFields: string[];
  missingFromLast: string[];
  limits: InputLimits;
}

export interface FieldFilters {
  query: string;
  type: TypeFilter;
  drift: DriftFilter;
  sort: SortOrder;
}

export const DEFAULT_LIMITS: InputLimits = {
  maxLines: 200_000,
  maxCharacters: 20_000_000,
};

const FIELD_TYPE_ORDER: readonly FieldType[] = [
  'string',
  'number',
  'boolean',
  'object',
  'array',
];

export class InputLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputLimitError';
  }
}

interface MutableFieldStat {
  key: string;
  occurrences: number;
  nulls: number;
  typeCounts: Record<FieldType, number>;
  typeSet: Set<FieldType>;
  lastNonNullType: FieldType | null;
  typeChanges: number;
  firstLine: number;
  lastLine: number;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function classifyType(value: unknown): FieldType {
  if (Array.isArray(value)) return 'array';
  if (value === null || typeof value === 'object') return 'object';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  throw new Error('不支持的 JSON 值类型');
}

function createTypeCounts(): Record<FieldType, number> {
  return { string: 0, number: 0, boolean: 0, object: 0, array: 0 };
}

function createField(key: string, line: number): MutableFieldStat {
  return {
    key,
    occurrences: 0,
    nulls: 0,
    typeCounts: createTypeCounts(),
    typeSet: new Set<FieldType>(),
    lastNonNullType: null,
    typeChanges: 0,
    firstLine: line,
    lastLine: line,
  };
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function resolveLimits(overrides?: Partial<InputLimits>): InputLimits {
  return { ...DEFAULT_LIMITS, ...overrides };
}

function splitPhysicalLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split(/\r\n|\n|\r/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export type ParsedLineEvent =
  | { kind: 'blank'; line: number }
  | { kind: 'error'; error: ParseError }
  | { kind: 'object'; line: number; value: Record<string, unknown> };

/** 独立的逐行 JSON 解析器：不聚合、不保存对象集合，也不触碰 DOM。 */
export function* parseNdjsonLines(lines: readonly string[]): Generator<ParsedLineEvent> {
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const currentLine = lines[index];
    if (currentLine === undefined) continue;
    let line = currentLine;
    if (index === 0 && line.charCodeAt(0) === 0xfeff) line = line.slice(1);
    if (line.trim() === '') {
      yield { kind: 'blank', line: lineNumber };
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      yield {
        kind: 'error',
        error: {
          line: lineNumber,
          kind: 'invalid_json',
          message: 'JSON 语法错误，请检查引号、逗号、括号与 JSON 标准格式',
        },
      };
      continue;
    }

    if (!isJsonObject(parsed)) {
      const actualType = Array.isArray(parsed)
        ? '数组'
        : parsed === null
          ? 'null'
          : typeof parsed;
      yield {
        kind: 'error',
        error: {
          line: lineNumber,
          kind: 'non_object',
          message: `该行是 JSON ${actualType}，不是对象；不纳入有效对象分母`,
        },
      };
      continue;
    }

    yield { kind: 'object', line: lineNumber, value: parsed };
  }
}

/** 消费逐行解析事件并聚合顶层字段；所有累计状态均为函数内部状态。 */
export function aggregateNdjsonLines(
  lines: readonly string[],
  limits: InputLimits,
): NdjsonReport {
  const fields = new Map<string, MutableFieldStat>();
  const errors: ParseError[] = [];
  let validObjects = 0;
  let ignoredBlankLines = 0;
  let firstObjectLine: number | null = null;
  let lastObjectLine: number | null = null;
  let firstObjectKeys = new Set<string>();
  let lastObjectKeys = new Set<string>();

  for (const event of parseNdjsonLines(lines)) {
    if (event.kind === 'blank') {
      ignoredBlankLines += 1;
      continue;
    }
    if (event.kind === 'error') {
      errors.push(event.error);
      continue;
    }

    const lineNumber = event.line;
    const parsed = event.value;
    validObjects += 1;
    lastObjectLine = lineNumber;
    const keys = new Set(Object.keys(parsed));
    if (firstObjectLine === null) {
      firstObjectLine = lineNumber;
      firstObjectKeys = keys;
    }
    lastObjectKeys = keys;

    for (const key of keys) {
      let stat = fields.get(key);
      if (!stat) {
        stat = createField(key, lineNumber);
        fields.set(key, stat);
      }
      stat.occurrences += 1;
      stat.lastLine = lineNumber;

      const value = parsed[key];
      if (value === null) {
        stat.nulls += 1;
        continue;
      }

      const type = classifyType(value);
      stat.typeCounts[type] += 1;
      stat.typeSet.add(type);
      if (stat.lastNonNullType !== null && stat.lastNonNullType !== type) {
        stat.typeChanges += 1;
      }
      stat.lastNonNullType = type;
    }
  }

  const fieldStats: FieldStat[] = [];
  const newFields: string[] = [];
  const missingFromLast: string[] = [];
  let typeDriftFields = 0;

  for (const mutable of fields.values()) {
    const inFirstObject = firstObjectKeys.has(mutable.key);
    const inLastObject = lastObjectKeys.has(mutable.key);
    const newAfterFirst = validObjects > 0 && !inFirstObject;
    const missingFromLastField = inFirstObject && !inLastObject;
    const missing = validObjects - mutable.occurrences;

    if (newAfterFirst) newFields.push(mutable.key);
    if (missingFromLastField) missingFromLast.push(mutable.key);
    if (mutable.typeChanges > 0) typeDriftFields += 1;

    fieldStats.push({
      key: mutable.key,
      occurrences: mutable.occurrences,
      missing,
      missingRate: validObjects === 0 ? 0 : missing / validObjects,
      nulls: mutable.nulls,
      nullRate: mutable.occurrences === 0 ? 0 : mutable.nulls / mutable.occurrences,
      nullRateOfObjects: validObjects === 0 ? 0 : mutable.nulls / validObjects,
      types: FIELD_TYPE_ORDER.filter((type) => mutable.typeSet.has(type)),
      typeCounts: mutable.typeCounts,
      typeChanges: mutable.typeChanges,
      firstLine: mutable.firstLine,
      lastLine: mutable.lastLine,
      inFirstObject,
      inLastObject,
      newAfterFirst,
      missingFromLast: missingFromLastField,
    });
  }

  newFields.sort(compareKeys);
  missingFromLast.sort(compareKeys);
  fieldStats.sort((a, b) => compareKeys(a.key, b.key));

  return {
    summary: {
      physicalLines: lines.length,
      validObjects,
      ignoredBlankLines,
      errorLines: errors.length,
      fieldCount: fieldStats.length,
      typeDriftFields,
      newFields: newFields.length,
      missingFromLastFields: missingFromLast.length,
      firstObjectLine,
      lastObjectLine,
    },
    fields: fieldStats,
    errors,
    newFields,
    missingFromLast,
    limits,
  };
}

/**
 * 校验输入规模后组合解析与聚合。非法行不会中断其他行；
 * 只有有效 JSON 对象进入分母，超限时明确报错且不静默截断。
 */
export function analyzeNdjson(text: string, options: AnalysisOptions = {}): NdjsonReport {
  const limits = resolveLimits(options.limits);
  if (text.length > limits.maxCharacters) {
    throw new InputLimitError(
      `输入为 ${text.length.toLocaleString('zh-CN')} 个字符，超过上限 ${limits.maxCharacters.toLocaleString('zh-CN')}；请拆分文件后重试，不会静默截断。`,
    );
  }

  const lines = splitPhysicalLines(text);
  if (lines.length > limits.maxLines) {
    throw new InputLimitError(
      `输入约有 ${lines.length.toLocaleString('zh-CN')} 行，超过上限 ${limits.maxLines.toLocaleString('zh-CN')} 行；请拆分后重试，不会静默截断。`,
    );
  }

  return aggregateNdjsonLines(lines, limits);
}

function matchesType(field: FieldStat, filter: TypeFilter): boolean {
  return filter === 'all' || field.types.includes(filter);
}

function compareFields(a: FieldStat, b: FieldStat, sort: SortOrder): number {
  let result = 0;
  switch (sort) {
    case 'missingRateDesc':
      result = b.missingRate - a.missingRate || b.missing - a.missing;
      break;
    case 'missingRateAsc':
      result = a.missingRate - b.missingRate || a.missing - b.missing;
      break;
    case 'occurrencesDesc':
      result = b.occurrences - a.occurrences;
      break;
    case 'occurrencesAsc':
      result = a.occurrences - b.occurrences;
      break;
    case 'nameAsc':
      return compareKeys(a.key, b.key);
    case 'nameDesc':
      return compareKeys(b.key, a.key);
  }
  return result || compareKeys(a.key, b.key);
}

/** 搜索、类型/漂移筛选与排序；不修改原数组。 */
export function filterAndSortFields(
  fields: readonly FieldStat[],
  filters: FieldFilters,
): FieldStat[] {
  const query = filters.query.trim().toLowerCase();
  return fields
    .filter((field) => query === '' || field.key.toLowerCase().includes(query))
    .filter((field) => matchesType(field, filters.type))
    .filter((field) => {
      if (filters.drift === 'drifted') return field.typeChanges > 0;
      if (filters.drift === 'stable') return field.typeChanges === 0;
      return true;
    })
    .sort((a, b) => compareFields(a, b, filters.sort));
}

function shouldGuardFormula(value: string): boolean {
  return /^\s*[=+\-@]/.test(value);
}

/** 防止 Excel/Sheets 将字段名等文本当成公式；固定表头与数字不受影响。 */
export function csvCell(value: string | number | boolean): string {
  let text = String(value);
  if (typeof value === 'string' && shouldGuardFormula(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

const CSV_HEADERS = [
  'field',
  'occurrences',
  'missing',
  'missing_rate',
  'nulls',
  'null_rate_of_occurrences',
  'null_rate_of_objects',
  'types',
  'type_changes',
  'first_line',
  'last_line',
  'in_first_object',
  'in_last_object',
  'new_after_first',
  'missing_from_last',
] as const;

export interface CsvOptions {
  includeBom?: boolean;
}

/** 生成字段级 CSV；默认带 UTF-8 BOM，便于电子表格识别中文键名。 */
export function fieldsToCsv(
  fields: readonly FieldStat[],
  options: CsvOptions = {},
): string {
  const rows = fields.map((field) =>
    [
      field.key,
      field.occurrences,
      field.missing,
      field.missingRate,
      field.nulls,
      field.nullRate,
      field.nullRateOfObjects,
      field.types.join('|'),
      field.typeChanges,
      field.firstLine,
      field.lastLine,
      field.inFirstObject,
      field.inLastObject,
      field.newAfterFirst,
      field.missingFromLast,
    ]
      .map(csvCell)
      .join(','),
  );
  const bom = options.includeBom === false ? '' : '\uFEFF';
  return `${bom}${CSV_HEADERS.join(',')}\n${rows.join('\n')}`;
}

/** 完整 JSON 报告：全部字段、全部行号错误、首末差异、统计口径与上限。 */
export function reportToJson(report: NdjsonReport): string {
  return JSON.stringify(
    {
      format: 'ndjson-top-level-field-drift-report',
      version: 1,
      scope: 'top-level-only',
      denominator: 'valid JSON objects',
      typeChangeDefinition: 'changes between adjacent non-null types; missing and null do not reset the baseline',
      ...report,
    },
    null,
    2,
  );
}
