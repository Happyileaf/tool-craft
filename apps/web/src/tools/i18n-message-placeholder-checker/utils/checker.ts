import {
  locateJsonParseError,
  locateTopLevelKeys,
  messagePointer,
} from './locations';
import { extractPlaceholders } from './placeholders';
import type {
  CheckOptions,
  CheckResult,
  CheckStats,
  Issue,
  LanguageCheck,
  LanguageInput,
  MessageLocation,
  PlaceholderInfo,
} from './types';

export const DEFAULT_MAX_INPUT_BYTES = 512_000;
export const DEFAULT_MAX_KEYS = 2_000;
export const MAX_LANGUAGES = 12;

interface ParsedEntry {
  value: unknown;
  location: MessageLocation;
  placeholders: PlaceholderInfo[];
  supportsPlaceholders: boolean;
}

interface InternalLanguage extends LanguageCheck {
  label: string;
  rootUsable: boolean;
  entries: Map<string, ParsedEntry>;
  order: string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function emptyStats(): CheckStats {
  return {
    activeLanguages: 0,
    parsedLanguages: 0,
    baseKeys: 0,
    unionKeys: 0,
    missingKeys: 0,
    extraKeys: 0,
    emptyValues: 0,
    placeholderMismatches: 0,
    errors: 0,
    warnings: 0,
  };
}

function publicLanguage(language: InternalLanguage): LanguageCheck {
  return {
    language: language.language,
    status: language.status,
    keyCount: language.keyCount,
    stringValueCount: language.stringValueCount,
    emptyValueCount: language.emptyValueCount,
    errorCount: language.errorCount,
    warningCount: language.warningCount,
  };
}

function finalize(
  languages: InternalLanguage[],
  issues: Issue[],
  stats: CheckStats,
  limits: CheckResult['limits'],
  baseLanguage?: string,
): CheckResult {
  stats.emptyValues = languages.reduce((total, language) => total + language.emptyValueCount, 0);
  stats.errors = issues.filter((issue) => issue.severity === 'error').length;
  stats.warnings = issues.length - stats.errors;

  for (const language of languages) {
    language.errorCount = issues.filter(
      (issue) => issue.language === language.label && issue.severity === 'error',
    ).length;
    language.warningCount = issues.filter(
      (issue) => issue.language === language.label && issue.severity === 'warning',
    ).length;
  }

  const status: CheckResult['status'] =
    stats.activeLanguages === 0
      ? 'empty'
      : stats.errors > 0
        ? 'invalid'
        : stats.warnings > 0
          ? 'warning'
          : 'valid';

  return {
    status,
    baseLanguage,
    languages: languages.map(publicLanguage),
    issues,
    stats,
    limits,
  };
}

function parseLanguage(
  input: LanguageInput,
  maxInputBytes: number,
  maxKeys: number,
  issues: Issue[],
): InternalLanguage {
  const label = input.language.trim();
  const base: InternalLanguage = {
    label,
    language: label,
    status: 'empty',
    keyCount: 0,
    stringValueCount: 0,
    emptyValueCount: 0,
    errorCount: 0,
    warningCount: 0,
    rootUsable: false,
    entries: new Map(),
    order: [],
  };

  if (input.json.trim() === '') return base;
  base.status = 'invalid';

  if (byteLength(input.json) > maxInputBytes) {
    issues.push({
      code: 'input-too-large',
      category: 'structure',
      severity: 'error',
      language: label,
      pointer: '',
      message: `输入超过 ${maxInputBytes} 字节上限；请拆分或精简该语言的消息表后重试。`,
      limit: maxInputBytes,
    });
    return base;
  }

  let value: unknown;
  try {
    value = JSON.parse(input.json);
  } catch (error) {
    const nativeMessage = (error instanceof Error ? error.message.split('\n')[0] : String(error)) ?? '';
    const position = locateJsonParseError(input.json, nativeMessage);
    issues.push({
      code: 'json-parse',
      category: 'structure',
      severity: 'error',
      language: label,
      pointer: '',
      line: position?.line,
      column: position?.column,
      locationLanguage: label,
      message: `JSON 解析失败：请检查引号、逗号、冒号及括号。${nativeMessage.slice(0, 240)}`,
      detail: nativeMessage.slice(0, 240),
    });
    return base;
  }

  if (!isObject(value)) {
    issues.push({
      code: 'root-type',
      category: 'structure',
      severity: 'error',
      language: label,
      pointer: '',
      locationLanguage: label,
      message: '顶层必须是语言标签到消息值的扁平 JSON 对象；数组、null、字符串和数字均不支持。',
    });
    return base;
  }

  const keys = Object.keys(value);
  base.keyCount = keys.length;
  if (keys.length > maxKeys) {
    issues.push({
      code: 'too-many-keys',
      category: 'structure',
      severity: 'error',
      language: label,
      pointer: '',
      locationLanguage: label,
      message: `顶层键数 ${keys.length} 超过 ${maxKeys} 的保护上限；未继续比较，以免产生过量结果。`,
      count: keys.length,
      limit: maxKeys,
    });
    return base;
  }

  base.status = 'valid';
  base.rootUsable = true;
  base.order = keys;
  const locations = locateTopLevelKeys(input.json);

  for (const key of keys) {
    const entryValue = value[key];
    const source = locations.get(key);
    const location: MessageLocation = {
      pointer: messagePointer(key),
      line: source?.line,
      column: source?.column,
    };
    const entry: ParsedEntry = {
      value: entryValue,
      location,
      placeholders: [],
      supportsPlaceholders: true,
    };
    base.entries.set(key, entry);

    if (Array.isArray(entryValue) || isObject(entryValue)) {
      entry.supportsPlaceholders = false;
      const kind = Array.isArray(entryValue) ? '数组' : '对象';
      issues.push({
        code: 'unsupported-value',
        category: 'structure',
        severity: 'error',
        language: label,
        key,
        pointer: location.pointer,
        line: location.line,
        column: location.column,
        locationLanguage: label,
        message: `键 ${JSON.stringify(key)} 的值是${kind}；仅支持一层扁平消息，不递归展开或比较嵌套资源。该键仍参与顶层键集合检查，但跳过占位符比较。`,
        valueType: Array.isArray(entryValue) ? 'array' : 'object',
      });
      continue;
    }

    if (typeof entryValue === 'string') {
      base.stringValueCount += 1;
      entry.placeholders = extractPlaceholders(entryValue);
    }

    if (
      entryValue === null ||
      (typeof entryValue === 'string' && entryValue.trim() === '')
    ) {
      base.emptyValueCount += 1;
      issues.push({
        code: 'empty-value',
        category: 'empty',
        severity: 'warning',
        language: label,
        key,
        pointer: location.pointer,
        line: location.line,
        column: location.column,
        locationLanguage: label,
        message: `语言 ${JSON.stringify(label)} 的键 ${JSON.stringify(key)} 为空字符串、纯空白或 null。`,
      });
    }
  }

  return base;
}

function compareKeysAndPlaceholders(
  base: InternalLanguage,
  targets: InternalLanguage[],
  languagesForLocations: InternalLanguage[],
  issues: Issue[],
  stats: CheckStats,
): void {
  const union = new Set(base.order);
  for (const target of targets) {
    for (const key of target.order) union.add(key);
  }
  stats.baseKeys = base.keyCount;
  stats.unionKeys = union.size;

  const buildLocations = (key: string): Record<string, MessageLocation | null> => {
    const locations: Record<string, MessageLocation | null> = {};
    for (const language of languagesForLocations) {
      locations[language.label] = language.entries.get(key)?.location ?? null;
    }
    return locations;
  };

  const buildPlaceholders = (key: string): Record<string, string[]> => {
    const placeholders: Record<string, string[]> = {};
    for (const language of languagesForLocations) {
      placeholders[language.label] =
        language.entries.get(key)?.placeholders.map((placeholder) => placeholder.token) ?? [];
    }
    return placeholders;
  };

  for (const key of base.order) {
    const baseEntry = base.entries.get(key);
    if (!baseEntry) continue;

    for (const target of targets) {
      const targetEntry = target.entries.get(key);
      if (!targetEntry) {
        stats.missingKeys += 1;
        issues.push({
          code: 'missing-key',
          category: 'keys',
          severity: 'error',
          language: target.label,
          targetLanguage: target.label,
          key,
          pointer: baseEntry.location.pointer,
          line: baseEntry.location.line,
          column: baseEntry.location.column,
          locationLanguage: base.label,
          locations: buildLocations(key),
          placeholders: buildPlaceholders(key),
          message: `语言 ${JSON.stringify(target.label)} 缺少基准语言 ${JSON.stringify(base.label)} 的键 ${JSON.stringify(key)}。`,
        });
        continue;
      }

      if (!baseEntry.supportsPlaceholders || !targetEntry.supportsPlaceholders) continue;

      const baseSignatures = new Map(
        baseEntry.placeholders.map((placeholder) => [placeholder.signature, placeholder]),
      );
      const targetSignatures = new Map(
        targetEntry.placeholders.map((placeholder) => [placeholder.signature, placeholder]),
      );
      const missing = baseEntry.placeholders
        .filter((placeholder) => !targetSignatures.has(placeholder.signature))
        .map((placeholder) => placeholder.token);
      const extra = targetEntry.placeholders
        .filter((placeholder) => !baseSignatures.has(placeholder.signature))
        .map((placeholder) => placeholder.token);

      if (missing.length === 0 && extra.length === 0) continue;

      stats.placeholderMismatches += 1;
      const placeholders = buildPlaceholders(key);

      issues.push({
        code: 'placeholder-mismatch',
        category: 'placeholders',
        severity: 'error',
        language: target.label,
        targetLanguage: target.label,
        key,
        pointer: baseEntry.location.pointer,
        line: baseEntry.location.line,
        column: baseEntry.location.column,
        locationLanguage: base.label,
        locations: buildLocations(key),
        missingPlaceholders: missing,
        extraPlaceholders: extra,
        placeholders,
        message: `键 ${JSON.stringify(key)} 在语言 ${JSON.stringify(target.label)} 中的基础占位符集合不一致；缺少：${missing.join(', ') || '无'}；多出：${extra.join(', ') || '无'}。不同格式（如 %s 与 %d、{name} 与 {{name}}）分别比较。`,
      });
    }
  }

  for (const target of targets) {
    for (const key of target.order) {
      if (base.entries.has(key)) continue;
      const targetEntry = target.entries.get(key);
      if (!targetEntry) continue;
      stats.extraKeys += 1;
      issues.push({
        code: 'extra-key',
        category: 'keys',
        severity: 'error',
        language: target.label,
        targetLanguage: target.label,
        key,
        pointer: targetEntry.location.pointer,
        line: targetEntry.location.line,
        column: targetEntry.location.column,
        locationLanguage: target.label,
        locations: buildLocations(key),
        placeholders: buildPlaceholders(key),
        message: `语言 ${JSON.stringify(target.label)} 包含基准语言 ${JSON.stringify(base.label)} 没有的额外键 ${JSON.stringify(key)}。`,
      });
    }
  }
}

/**
 * 检查多组扁平 JSON 消息表。空白语言整组忽略；全部为空白时返回 empty。
 * 所有计算均为同步纯函数，不读取 DOM、不访问网络。
 */
export function checkI18nMessages(
  inputs: LanguageInput[],
  options: CheckOptions = {},
): CheckResult {
  const maxInputBytes = options.maxInputBytes ?? DEFAULT_MAX_INPUT_BYTES;
  const maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
  const stats = emptyStats();
  const issues: Issue[] = [];
  const limits = { maxInputBytes, maxKeys };
  const activeInputs = inputs.filter((input) => input.json.trim() !== '');
  stats.activeLanguages = activeInputs.length;

  if (activeInputs.length === 0) {
    return finalize([], issues, stats, limits);
  }

  if (activeInputs.length > MAX_LANGUAGES) {
    issues.push({
      code: 'too-many-languages',
      category: 'languages',
      severity: 'error',
      pointer: '',
      message: `最多支持 ${MAX_LANGUAGES} 个非空语言；当前为 ${activeInputs.length} 个，未继续比较。`,
      limit: MAX_LANGUAGES,
      count: activeInputs.length,
    });
    return finalize([], issues, stats, limits);
  }

  const labelsValid = activeInputs.every((input, index) => {
    if (input.language.trim() !== '') return true;
    issues.push({
      code: 'language-label-required',
      category: 'languages',
      severity: 'error',
      pointer: '',
      message: `第 ${index + 1} 个非空语言输入缺少语言标签。`,
      count: index + 1,
    });
    return false;
  });

  const labelCounts = new Map<string, number>();
  for (const input of activeInputs) {
    const label = input.language.trim();
    if (label) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  }
  let hasDuplicateLabels = false;
  for (const [label, count] of labelCounts) {
    if (count <= 1) continue;
    hasDuplicateLabels = true;
    issues.push({
      code: 'duplicate-language',
      category: 'languages',
      severity: 'error',
      language: label,
      pointer: '',
      message: `语言标签 ${JSON.stringify(label)} 重复 ${count} 次；请使用唯一标签，避免报告无法对应编辑器。`,
      count,
    });
  }

  const languages = inputs.map((input) => parseLanguage(input, maxInputBytes, maxKeys, issues));
  const activeLanguages = languages.filter((language) => language.status !== 'empty');
  stats.parsedLanguages = activeLanguages.filter((language) => language.rootUsable).length;

  if (!labelsValid || hasDuplicateLabels) {
    return finalize(languages, issues, stats, limits);
  }

  if (activeLanguages.length < 2) {
    issues.push({
      code: 'language-required',
      category: 'languages',
      severity: 'warning',
      pointer: '',
      message: `至少需要两个非空语言 JSON 才能比较；当前为 ${activeLanguages.length} 个。已完成单语言结构检查。`,
      count: activeLanguages.length,
    });
  }

  const requestedBase = options.baseLanguage?.trim();
  const baseLabel = requestedBase || activeLanguages[0]?.label;
  const base = activeLanguages.find((language) => language.label === baseLabel);

  if (!baseLabel || !base || !base.rootUsable) {
    issues.push({
      code: 'base-unavailable',
      category: 'languages',
      severity: 'error',
      language: baseLabel,
      pointer: '',
      message: `基准语言 ${JSON.stringify(baseLabel ?? '')} 不存在、为空白或顶层结构不可用；未执行跨语言键与占位符比较。`,
    });
    return finalize(languages, issues, stats, limits, baseLabel);
  }

  const comparable = activeLanguages.filter((language) => language.rootUsable);
  const targets = comparable.filter((language) => language.label !== base.label);
  compareKeysAndPlaceholders(base, targets, comparable, issues, stats);

  return finalize(languages, issues, stats, limits, base.label);
}

/** 生成不含消息正文和原始 JSON 的可复制结构化报告。 */
export function buildReport(
  result: CheckResult,
  formatIssue?: (issue: Issue) => string,
): string {
  return JSON.stringify(
    {
      format: 'i18n-message-placeholder-checker',
      version: 1,
      ...result,
      issues: formatIssue ? result.issues.map((issue) => ({ ...issue, message: formatIssue(issue) })) : result.issues,
    },
    null,
    2,
  );
}
