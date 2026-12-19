export const MAX_INPUT_BYTES = 1024 * 1024;
export const MAX_LANGUAGES = 8;

export type IssueSeverity = "error" | "warning" | "info";
export type PlaceholderKind = "named" | "printf";
export type PlaceholderSyntax = "brace" | "double-brace" | "printf";
export type MessageValueType =
  "string" | "number" | "boolean" | "null" | "object" | "array";

export interface LanguageInput {
  language: string;
  text: string;
}

export interface AnalyzeMessagesInput {
  baselineText: string;
  baselineLanguage?: string;
  comparisons?: LanguageInput[];
}

export interface I18nIssue {
  code:
    | "empty-input"
    | "input-too-large"
    | "json-syntax-error"
    | "invalid-root"
    | "required-language"
    | "duplicate-language"
    | "too-many-languages"
    | "missing-key"
    | "extra-key"
    | "non-string-value"
    | "unsupported-nested-value"
    | "missing-placeholder"
    | "extra-placeholder"
    | "placeholder-kind-mismatch"
    | "placeholder-type-mismatch"
    | "placeholder-count-mismatch"
    | "placeholder-position-mismatch"
    | "unsupported-icu"
    | "unsupported-printf";
  severity: IssueSeverity;
  language: string;
  key: string | null;
  pointer: string | null;
  message: string;
  expected?: string;
  actual?: string;
}

export interface PlaceholderSummary {
  id: string;
  kind: PlaceholderKind;
  syntax: PlaceholderSyntax;
  /** 花括号中是变量名；printf 中是带 % 的具体格式，例如 %s。 */
  format: string;
  count: number;
}

export interface MessageKeyAnalysis {
  key: string;
  pointer: string;
  valueType: MessageValueType;
  placeholders: PlaceholderSummary[];
}

export interface LanguageAnalysis {
  language: string;
  isBaseline: boolean;
  bytes: number;
  parseStatus: "empty" | "error" | "valid";
  keyCount: number;
  placeholderCount: number;
  keys: MessageKeyAnalysis[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

export interface AnalysisTotals {
  languages: number;
  baselineKeys: number;
  keys: number;
  placeholders: number;
  errors: number;
  warnings: number;
  infos: number;
  issues: number;
}

export interface AnalysisReport {
  baselineLanguage: string;
  issues: I18nIssue[];
  languages: LanguageAnalysis[];
  totals: AnalysisTotals;
}

interface PlaceholderOccurrence {
  id: string;
  kind: PlaceholderKind;
  syntax: PlaceholderSyntax;
  format: string;
  name?: string;
  position: number | null;
}

interface ParsedPlaceholders {
  occurrences: PlaceholderOccurrence[];
  warnings: Array<Pick<I18nIssue, "code" | "message">>;
}

interface InternalLanguage extends LanguageAnalysis {
  canCompare: boolean;
  rawText: string;
  parseError: Error | null;
  occurrenceMap: Map<string, PlaceholderOccurrence[]>;
  warningMap: Map<string, ParsedPlaceholders["warnings"]>;
  keyMap: Map<string, MessageKeyAnalysis>;
}

const NAMED_PATTERN = /(\{\{|\{)\s*([A-Za-z_][A-Za-z0-9_.-]*)\s*(\}\}|\})/g;
const ICU_PATTERN =
  /\{\s*[A-Za-z_][A-Za-z0-9_.-]*\s*,\s*(?:plural|select|selectordinal|number|date|time)\b/i;
const PRINTF_TOKEN =
  /^%(?:(\d+)\$)?(?:[-+ #0']|\d|\.(?=\d))*(?:\d+)?(?:\.\d+)?(?:hh|h|ll|l|L|j|z|t|q)?([diufFeEgGxXosc])/;
const UNSUPPORTED_PRINTF = /^%(?:\d+\$)?([A-Za-z@])/;

export function appendPointer(base: string, key: string): string {
  return `${base}/${key.replace(/~/g, "~0").replace(/\//g, "~1")}`;
}

export function formatPlaceholder(placeholder: PlaceholderSummary): string {
  if (placeholder.kind === "printf") {
    return placeholder.format;
  }
  return placeholder.syntax === "double-brace"
    ? `{{${placeholder.format}}}`
    : `{${placeholder.format}}`;
}

function utf8Bytes(text: string): number {
  // UTF-8 字节数不少于 UTF-16 code unit 数，可提前拦截明显超限的输入。
  if (text.length > MAX_INPUT_BYTES) {
    return text.length;
  }
  return new TextEncoder().encode(text).byteLength;
}

function sourcePosition(
  text: string,
  offset: number,
): { line: number; column: number } {
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < safeOffset; index += 1) {
    if (text[index] === "\n") {
      line += 1;
      lineStart = index + 1;
    } else if (text[index] === "\r") {
      if (text[index + 1] === "\n") {
        index += 1;
      }
      line += 1;
      lineStart = index + 1;
    }
  }
  return { line, column: safeOffset - lineStart + 1 };
}

function syntaxIssue(
  language: string,
  text: string,
  error: unknown,
): I18nIssue {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lineColumn = rawMessage.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  const positionMatch = rawMessage.match(/position\s+(\d+)/i);
  let location = "";

  if (lineColumn?.[1] && lineColumn[2]) {
    location = `（第 ${lineColumn[1]} 行，第 ${lineColumn[2]} 列）`;
  } else if (positionMatch?.[1]) {
    const position = sourcePosition(text, Number(positionMatch[1]));
    location = `（第 ${position.line} 行，第 ${position.column} 列）`;
  }

  return {
    code: "json-syntax-error",
    severity: "error",
    language,
    key: null,
    pointer: null,
    message: `JSON 语法错误${location}：${rawMessage}`,
  };
}

function valueType(value: unknown): MessageValueType {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "object") {
    return "object";
  }
  if (typeof value === "number") {
    return "number";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  return "string";
}

function summarize(occurrences: PlaceholderOccurrence[]): PlaceholderSummary[] {
  const groups = new Map<string, PlaceholderSummary>();
  for (const occurrence of occurrences) {
    const existing = groups.get(occurrence.id);
    if (existing) {
      existing.count += 1;
    } else {
      groups.set(occurrence.id, {
        id: occurrence.id,
        kind: occurrence.kind,
        syntax: occurrence.syntax,
        format: occurrence.format,
        count: 1,
      });
    }
  }
  return [...groups.values()];
}

/**
 * 解析基础 named/printf 占位符。%% 不产生参数；位置参数保留索引供额外核对。
 * ICU 与无法识别的 printf 只产生警告，不猜测其分支或参数。
 */
export function parsePlaceholders(text: string): ParsedPlaceholders {
  const occurrences: PlaceholderOccurrence[] = [];
  const warnings: ParsedPlaceholders["warnings"] = [];

  if (ICU_PATTERN.test(text)) {
    warnings.push({
      code: "unsupported-icu",
      message:
        "检测到 ICU plural/select 等消息语法；首版不解析嵌套分支，也不比较其中的占位符。",
    });
  } else {
    NAMED_PATTERN.lastIndex = 0;
    let namedMatch: RegExpExecArray | null;
    while ((namedMatch = NAMED_PATTERN.exec(text)) !== null) {
      const opening = namedMatch[1];
      const name = namedMatch[2];
      const closing = namedMatch[3];
      if (!opening || !closing || !name || opening.length !== closing.length) {
        continue;
      }
      const syntax: PlaceholderSyntax =
        opening.length === 2 ? "double-brace" : "brace";
      occurrences.push({
        id: `${syntax}:${name}`,
        kind: "named",
        syntax,
        format: name,
        name,
        position: null,
      });
    }
  }

  const unsupportedPrintf: string[] = [];
  let index = 0;
  while (index < text.length) {
    if (text[index] !== "%") {
      index += 1;
      continue;
    }
    if (text[index + 1] === "%") {
      index += 2;
      continue;
    }

    const rest = text.slice(index);
    const match = rest.match(PRINTF_TOKEN);
    if (match?.[2]) {
      const explicitPosition = match[1] ? Number(match[1]) : null;
      if (explicitPosition === 0) {
        unsupportedPrintf.push(rest.slice(0, match[0].length));
        index += match[0].length;
        continue;
      }
      const format = `%${match[2]}`;
      occurrences.push({
        id: `printf:${format}`,
        kind: "printf",
        syntax: "printf",
        format,
        position: explicitPosition,
      });
      index += match[0].length;
      continue;
    }

    const unsupported = rest.match(UNSUPPORTED_PRINTF);
    if (unsupported?.[1]) {
      unsupportedPrintf.push(unsupported[0]);
      index += unsupported[0].length;
      continue;
    }
    index += 1;
  }

  if (unsupportedPrintf.length > 0) {
    const samples = [...new Set(unsupportedPrintf)].slice(0, 4).join("、");
    warnings.push({
      code: "unsupported-printf",
      message: `未解析不支持或格式异常的 printf 片段：${samples}；请人工核对。`,
    });
  }

  return { occurrences, warnings };
}

function makeLanguage(
  language: string,
  isBaseline: boolean,
  text: string,
  canCompare: boolean,
): InternalLanguage {
  const bytes = utf8Bytes(text);
  const base: InternalLanguage = {
    language,
    isBaseline,
    bytes,
    parseStatus: "empty",
    keyCount: 0,
    placeholderCount: 0,
    keys: [],
    errorCount: 0,
    warningCount: 0,
    infoCount: 0,
    canCompare,
    rawText: text,
    parseError: null,
    occurrenceMap: new Map(),
    warningMap: new Map(),
    keyMap: new Map(),
  };

  if (!text.trim()) {
    return base;
  }
  if (bytes > MAX_INPUT_BYTES) {
    base.parseStatus = "error";
    return base;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    base.parseStatus = "error";
    base.parseError = error instanceof Error ? error : new Error(String(error));
    return base;
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    base.parseStatus = "error";
    return base;
  }

  const record = parsed as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  base.parseStatus = "valid";
  base.keyCount = keys.length;

  for (const key of keys) {
    const pointer = appendPointer("", key);
    const value = record[key];
    const type = valueType(value);
    let placeholders: PlaceholderSummary[] = [];
    const occurrences: PlaceholderOccurrence[] = [];

    if (type === "string") {
      const parsedPlaceholders = parsePlaceholders(value as string);
      occurrences.push(...parsedPlaceholders.occurrences);
      placeholders = summarize(occurrences);
      base.placeholderCount += occurrences.length;
      base.occurrenceMap.set(key, occurrences);
      base.warningMap.set(key, parsedPlaceholders.warnings);
    }

    const keyAnalysis: MessageKeyAnalysis = {
      key,
      pointer,
      valueType: type,
      placeholders,
    };
    base.keys.push(keyAnalysis);
    base.keyMap.set(key, keyAnalysis);
  }

  return base;
}

function countsById(occurrences: PlaceholderOccurrence[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const occurrence of occurrences) {
    counts.set(occurrence.id, (counts.get(occurrence.id) ?? 0) + 1);
  }
  return counts;
}

function describeCount(count: number): string {
  return `${count} 次`;
}

function compareKeys(
  baseline: InternalLanguage,
  target: InternalLanguage,
  issues: I18nIssue[],
): void {
  const keys = new Set([...baseline.keyMap.keys(), ...target.keyMap.keys()]);
  const sortedKeys = [...keys].sort();

  for (const key of sortedKeys) {
    const baseKey = baseline.keyMap.get(key);
    const targetKey = target.keyMap.get(key);
    const pointer =
      targetKey?.pointer ?? baseKey?.pointer ?? appendPointer("", key);

    if (!baseKey && targetKey) {
      issues.push({
        code: "extra-key",
        severity: "warning",
        language: target.language,
        key,
        pointer,
        message: `对照语言存在基准中没有的键：${key}。`,
      });
      continue;
    }
    if (baseKey && !targetKey) {
      issues.push({
        code: "missing-key",
        severity: "error",
        language: target.language,
        key,
        pointer,
        message: `对照语言缺少基准键：${key}。`,
        expected: key,
      });
      continue;
    }
    if (!baseKey || !targetKey) {
      continue;
    }
    if (baseKey.valueType !== "string" || targetKey.valueType !== "string") {
      // 非字符串问题已在各自语言解析时报告，不能据此可靠比较占位符。
      continue;
    }

    const baseOccurrences = baseline.occurrenceMap.get(key) ?? [];
    const targetOccurrences = target.occurrenceMap.get(key) ?? [];
    const baseCounts = countsById(baseOccurrences);
    const targetCounts = countsById(targetOccurrences);
    const ids = new Set([...baseCounts.keys(), ...targetCounts.keys()]);

    for (const id of ids) {
      const expectedCount = baseCounts.get(id) ?? 0;
      const actualCount = targetCounts.get(id) ?? 0;
      if (
        expectedCount > 0 &&
        actualCount > 0 &&
        expectedCount !== actualCount
      ) {
        const sample = baseOccurrences.find((item) => item.id === id);
        const label = sample ? formatPlaceholder(summarize([sample])[0]!) : id;
        issues.push({
          code: "placeholder-count-mismatch",
          severity: "warning",
          language: target.language,
          key,
          pointer,
          message: `占位符 ${label} 的重复次数不同：基准 ${describeCount(expectedCount)}，对照 ${describeCount(actualCount)}。`,
          expected: String(expectedCount),
          actual: String(actualCount),
        });
      }
    }

    let baseOnly = baseOccurrences.filter((item) => !targetCounts.has(item.id));
    let targetOnly = targetOccurrences.filter(
      (item) => !baseCounts.has(item.id),
    );

    // 同名的单/双花括号，以及同名但 printf 格式不同的占位符优先配对为类型差异。
    for (const expected of [...baseOnly]) {
      const candidateIndex = targetOnly.findIndex((actual) => {
        if (expected.kind !== actual.kind) {
          return true;
        }
        if (expected.kind === "named" && actual.kind === "named") {
          return (
            expected.name === actual.name && expected.syntax !== actual.syntax
          );
        }
        return expected.kind === "printf" && actual.kind === "printf";
      });
      if (candidateIndex < 0) {
        continue;
      }
      const actual = targetOnly[candidateIndex];
      if (!actual) {
        continue;
      }
      const expectedLabel = formatPlaceholder(summarize([expected])[0]!);
      const actualLabel = formatPlaceholder(summarize([actual])[0]!);
      const categoryMismatch = expected.kind !== actual.kind;
      const mechanismMismatch =
        expected.kind === "named" &&
        actual.kind === "named" &&
        expected.syntax !== actual.syntax;
      const isKindMismatch = categoryMismatch || mechanismMismatch;
      const mismatchMessage = categoryMismatch
        ? `占位符类别不同：基准 ${expectedLabel}（${expected.kind}），对照 ${actualLabel}（${actual.kind}）。`
        : mechanismMismatch
          ? `同名变量使用了不同花括号机制：基准 ${expectedLabel}，对照 ${actualLabel}。`
          : `printf 占位符类型不同：基准 ${expectedLabel}，对照 ${actualLabel}。`;
      issues.push({
        code: isKindMismatch
          ? "placeholder-kind-mismatch"
          : "placeholder-type-mismatch",
        severity: "error",
        language: target.language,
        key,
        pointer,
        message: mismatchMessage,
        expected: expectedLabel,
        actual: actualLabel,
      });
      baseOnly = baseOnly.filter((item) => item !== expected);
      targetOnly = targetOnly.filter((item) => item !== actual);
    }

    const missingCounts = countsById(baseOnly);
    for (const [id, count] of missingCounts) {
      const occurrence = baseOnly.find((item) => item.id === id);
      if (!occurrence) {
        continue;
      }
      const label = formatPlaceholder(summarize([occurrence])[0]!);
      issues.push({
        code: "missing-placeholder",
        severity: "error",
        language: target.language,
        key,
        pointer,
        message: `缺少占位符 ${label}${count > 1 ? `（剩余 ${describeCount(count)}）` : ""}。`,
        expected: label,
      });
    }

    const extraCounts = countsById(targetOnly);
    for (const [id, count] of extraCounts) {
      const occurrence = targetOnly.find((item) => item.id === id);
      if (!occurrence) {
        continue;
      }
      const label = formatPlaceholder(summarize([occurrence])[0]!);
      issues.push({
        code: "extra-placeholder",
        severity: "error",
        language: target.language,
        key,
        pointer,
        message: `存在基准没有的占位符 ${label}${count > 1 ? `（${describeCount(count)}）` : ""}。`,
        actual: label,
      });
    }

    comparePrintfPositions(
      baseOccurrences,
      targetOccurrences,
      target,
      key,
      pointer,
      issues,
    );
  }
}

function comparePrintfPositions(
  baseOccurrences: PlaceholderOccurrence[],
  targetOccurrences: PlaceholderOccurrence[],
  target: InternalLanguage,
  key: string,
  pointer: string,
  issues: I18nIssue[],
): void {
  const basePrintf = baseOccurrences.filter((item) => item.kind === "printf");
  const targetPrintf = targetOccurrences.filter(
    (item) => item.kind === "printf",
  );
  if (
    basePrintf.length === 0 ||
    targetPrintf.length === 0 ||
    basePrintf.some((item) => item.position === null) ||
    targetPrintf.some((item) => item.position === null)
  ) {
    return;
  }

  const baseFormatCounts = countsById(basePrintf);
  const targetFormatCounts = countsById(targetPrintf);
  if (
    baseFormatCounts.size !== targetFormatCounts.size ||
    [...baseFormatCounts].some(
      ([id, count]) => targetFormatCounts.get(id) !== count,
    )
  ) {
    return;
  }

  const positions = new Set(
    [...basePrintf, ...targetPrintf].map((item) => item.position ?? 0),
  );
  const differences: string[] = [];
  for (const position of [...positions].sort((a, b) => a - b)) {
    const expected = basePrintf
      .filter((item) => item.position === position)
      .map((item) => item.format)
      .sort();
    const actual = targetPrintf
      .filter((item) => item.position === position)
      .map((item) => item.format)
      .sort();
    if (expected.join(",") !== actual.join(",")) {
      differences.push(
        `%${position}$：${expected.join("/") || "无"} → ${actual.join("/") || "无"}`,
      );
    }
  }

  if (differences.length > 0) {
    issues.push({
      code: "placeholder-position-mismatch",
      severity: "error",
      language: target.language,
      key,
      pointer,
      message: `printf 位置参数不一致（基准 → 对照）：${differences.join("；")}。`,
    });
  }
}

/** 分析基准与最多 7 个对照语言；各语言独立解析，再与基准逐键比较。 */
export function analyzeMessages(input: AnalyzeMessagesInput): AnalysisReport {
  const baselineCode = (input.baselineLanguage ?? "en-US").trim();
  const comparisons = (input.comparisons ?? []).slice(0, MAX_LANGUAGES - 1);
  const issues: I18nIssue[] = [];

  if ((input.comparisons ?? []).length > comparisons.length) {
    issues.push({
      code: "too-many-languages",
      severity: "error",
      language: "",
      key: null,
      pointer: null,
      message: `最多支持 ${MAX_LANGUAGES} 种语言（含基准），已忽略超出的语言。`,
    });
  }

  const seenCodes = new Set<string>();
  let baselineCanCompare = true;
  if (!baselineCode) {
    baselineCanCompare = false;
    issues.push({
      code: "required-language",
      severity: "error",
      language: "基准语言",
      key: null,
      pointer: null,
      message: "基准语言代码不能为空。",
    });
  } else {
    seenCodes.add(baselineCode.toLowerCase());
  }

  const comparisonEligibility = comparisons.map((item, index) => {
    const code = item.language.trim();
    if (!code) {
      issues.push({
        code: "required-language",
        severity: "error",
        language: `对照 ${index + 1}`,
        key: null,
        pointer: null,
        message: `第 ${index + 1} 个对照语言代码不能为空。`,
      });
      return false;
    }
    const normalized = code.toLowerCase();
    if (seenCodes.has(normalized)) {
      issues.push({
        code: "duplicate-language",
        severity: "error",
        // 重复代码可能同时指向基准和多个编辑器，作为全局问题避免重复计入某一语言。
        language: "",
        key: null,
        pointer: null,
        message: `语言代码“${code}”重复（语言代码不区分大小写），请使用唯一代码。`,
      });
      return false;
    }
    seenCodes.add(normalized);
    return true;
  });

  const baseline = makeLanguage(
    baselineCode || "基准语言",
    true,
    input.baselineText,
    baselineCanCompare,
  );
  const targets = comparisons.map((item, index) =>
    makeLanguage(
      item.language.trim() || `对照 ${index + 1}`,
      false,
      item.text,
      baselineCanCompare && (comparisonEligibility[index] ?? false),
    ),
  );
  const allLanguages = [baseline, ...targets];

  for (const language of allLanguages) {
    if (language.bytes > MAX_INPUT_BYTES) {
      issues.push({
        code: "input-too-large",
        severity: "error",
        language: language.language,
        key: null,
        pointer: null,
        message: `输入超过 ${MAX_INPUT_BYTES} 字节（当前约 ${language.bytes} 字节），未解析。`,
      });
      continue;
    }
    if (language.parseStatus === "empty") {
      issues.push({
        code: "empty-input",
        severity: "info",
        language: language.language,
        key: null,
        pointer: null,
        message: "输入为空；请粘贴扁平 JSON 对象。",
      });
      continue;
    }
    if (language.parseStatus === "error") {
      if (language.parseError) {
        issues.push(
          syntaxIssue(language.language, language.rawText, language.parseError),
        );
        continue;
      }
      issues.push({
        code: "invalid-root",
        severity: "error",
        language: language.language,
        key: null,
        pointer: "",
        message:
          "顶层必须是 JSON 对象；不接受数组、字符串、数字或 null，也不会合并嵌套资源。",
      });
      continue;
    }

    for (const key of language.keys) {
      if (key.valueType === "object" || key.valueType === "array") {
        issues.push({
          code: "unsupported-nested-value",
          severity: "error",
          language: language.language,
          key: key.key,
          pointer: key.pointer,
          message:
            key.valueType === "array"
              ? "数组是不支持的值；请先扁平化为字符串键，工具不会按索引合并。"
              : "嵌套对象是不支持的值；请先扁平化为字符串键，工具不会递归合并。",
        });
        continue;
      }
      if (key.valueType !== "string") {
        issues.push({
          code: "non-string-value",
          severity: "error",
          language: language.language,
          key: key.key,
          pointer: key.pointer,
          message: `消息值必须是字符串，实际为 ${key.valueType}。`,
          actual: key.valueType,
        });
        continue;
      }
      for (const warning of language.warningMap.get(key.key) ?? []) {
        issues.push({
          ...warning,
          severity: "warning",
          language: language.language,
          key: key.key,
          pointer: key.pointer,
        });
      }
    }
  }

  if (baseline.parseStatus === "valid") {
    for (const target of targets) {
      if (target.canCompare && target.parseStatus === "valid") {
        compareKeys(baseline, target, issues);
      }
    }
  }

  const publicLanguages: LanguageAnalysis[] = allLanguages.map((language) => {
    const counts = issues.filter(
      (issue) => issue.language === language.language,
    );
    language.errorCount = counts.filter(
      (issue) => issue.severity === "error",
    ).length;
    language.warningCount = counts.filter(
      (issue) => issue.severity === "warning",
    ).length;
    language.infoCount = counts.filter(
      (issue) => issue.severity === "info",
    ).length;
    return {
      language: language.language,
      isBaseline: language.isBaseline,
      bytes: language.bytes,
      parseStatus: language.parseStatus,
      keyCount: language.keyCount,
      placeholderCount: language.placeholderCount,
      keys: language.keys,
      errorCount: language.errorCount,
      warningCount: language.warningCount,
      infoCount: language.infoCount,
    };
  });

  const errors = issues.filter((issue) => issue.severity === "error").length;
  const warnings = issues.filter(
    (issue) => issue.severity === "warning",
  ).length;
  const infos = issues.filter((issue) => issue.severity === "info").length;

  return {
    baselineLanguage: baseline.language,
    issues,
    languages: publicLanguages,
    totals: {
      languages: publicLanguages.length,
      baselineKeys: baseline.keyCount,
      keys: publicLanguages.reduce(
        (sum, language) => sum + language.keyCount,
        0,
      ),
      placeholders: publicLanguages.reduce(
        (sum, language) => sum + language.placeholderCount,
        0,
      ),
      errors,
      warnings,
      infos,
      issues: errors + warnings,
    },
  };
}

export function createJsonReport(report: AnalysisReport): string {
  return JSON.stringify(report, null, 2);
}

export function createTextReport(report: AnalysisReport): string {
  const lines: string[] = [
    "Flat i18n Placeholder Checker Report",
    `Baseline: ${report.baselineLanguage}`,
    `Languages: ${report.totals.languages}`,
    `Baseline keys: ${report.totals.baselineKeys}`,
    `Errors: ${report.totals.errors}; Warnings: ${report.totals.warnings}; Info: ${report.totals.infos}`,
    "",
    "ISSUES",
  ];

  if (report.issues.length === 0) {
    lines.push("No issues.");
  } else {
    for (const issue of report.issues) {
      const severity = issue.severity.toUpperCase();
      const pointer =
        issue.pointer === null ? "no-pointer" : issue.pointer || "/";
      lines.push(
        `[${severity}] ${issue.language} ${issue.code} key=${issue.key ?? "-"} pointer=${pointer}`,
      );
      lines.push(`  ${issue.message}`);
    }
  }

  lines.push("", "KEYS AND PLACEHOLDERS");
  for (const language of report.languages) {
    lines.push(
      `## ${language.language}${language.isBaseline ? " (baseline)" : ""} — ${language.keyCount} keys, ${language.placeholderCount} placeholder occurrences`,
    );
    for (const key of language.keys) {
      const placeholders = key.placeholders.length
        ? key.placeholders
            .map(
              (placeholder) =>
                `${formatPlaceholder(placeholder)}×${placeholder.count}`,
            )
            .join(", ")
        : "-";
      lines.push(`${key.pointer} [${key.valueType}] ${placeholders}`);
    }
  }

  return lines.join("\n");
}
