/**
 * 零依赖 Server-Timing 字段解析、聚合与导出。
 * 仅处理粘贴到浏览器中的文本，不发起请求，也不采集 Resource Timing。
 */

export interface SourceLocation {
  /** Server-Timing 字段序号；裸字段行也按字段计数，无法识别的头为 null */
  headerIndex: number | null;
  /** 原始头名；裸字段值为 null */
  headerName: string | null;
  /** 从 1 开始的物理行号 */
  lineNumber: number;
  /** 从 1 开始的物理列号 */
  column: number;
  /** 相对输入开头、从 0 开始的 UTF-16 字符偏移 */
  offset: number;
}

export interface TimingParameter {
  /** 归一为小写的参数名，未知参数也会保留 */
  name: string;
  /** 原始参数名大小写 */
  rawName: string;
  /** 解码后的值；引号语法无效或缺少值时为 null */
  value: string | null;
  /** 原始参数值，包含引号；不包含等号两侧空白 */
  rawValue: string;
  quoted: boolean;
  known: boolean;
  valid: boolean;
  source: SourceLocation;
}

export interface TimingMetric {
  id: string;
  /** 保留原始大小写的 metric 名称 */
  name: string;
  valid: boolean;
  /** 唯一 dur 的原始值（含可能存在的引号）；缺失或重复时为 null */
  durationRaw: string | null;
  /** 唯一、合法且无重复的 dur 毫秒数；不会把非法值修正为 0 */
  durationMs: number | null;
  /** 唯一、合法且无重复的 desc 解码值 */
  description: string | null;
  parameters: TimingParameter[];
  /** 按出现顺序保存原始参数名 */
  parameterOrder: string[];
  /** 完整 metric 成员原文，包括首尾空白 */
  raw: string;
  source: SourceLocation;
}

export type IssueSeverity = 'error' | 'warning';

export interface ParseIssue {
  id: string;
  severity: IssueSeverity;
  code: string;
  /** 不含 header / 行号前缀的通用原因 */
  message: string;
  metricId: string | null;
  source: SourceLocation;
}

export interface NameAggregate {
  name: string;
  /** 所有保留的同名 metric，包括带错误的 dur / 参数 */
  count: number;
  validCount: number;
  durationSampleCount: number;
  totalDurationMs: number | null;
  maxDurationMs: number | null;
  /** 至少两个有效时长样本时才显示平均值，否则为 null */
  averageDurationMs: number | null;
  sources: SourceLocation[];
}

export interface ParseSummary {
  metricCount: number;
  validMetricCount: number;
  errorCount: number;
  warningCount: number;
  headerCount: number;
  durationSampleCount: number;
  totalDurationMs: number | null;
  maxDurationMs: number | null;
  averageDurationMs: number | null;
  names: NameAggregate[];
}

export interface ParseResult {
  metrics: TimingMetric[];
  errors: ParseIssue[];
  warnings: ParseIssue[];
  summary: ParseSummary;
}

export interface MetricMember {
  raw: string;
  /** 相对当前字段值起点的偏移 */
  start: number;
}

export interface QuotedStringError {
  index: number;
  message: string;
}

export interface QuotedStringResult {
  value: string | null;
  /** 闭合引号之后的位置；未闭合时为输入末尾 */
  end: number;
  closed: boolean;
  valid: boolean;
  errors: QuotedStringError[];
}

interface PhysicalLine {
  text: string;
  lineNumber: number;
  start: number;
}

interface FieldContext {
  line: PhysicalLine;
  headerIndex: number;
  headerName: string | null;
  /** 字段值第一个字符在物理行中的 0 基位置 */
  valueStart: number;
}

const TOKEN_CHAR_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]$/;
const TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const DURATION_PATTERN = /^\d+(?:\.\d+)?$/;
const KNOWN_PARAMETERS = new Set(['dur', 'desc']);
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

function isTokenCharacter(char: string | undefined): boolean {
  return char !== undefined && TOKEN_CHAR_PATTERN.test(char);
}

function skipWhitespace(text: string, position: number): number {
  let cursor = position;
  while (cursor < text.length && (text[cursor] === ' ' || text[cursor] === '\t')) {
    cursor += 1;
  }
  return cursor;
}

function readToken(text: string, position: number): { value: string; end: number } {
  let cursor = position;
  while (isTokenCharacter(text[cursor])) {
    cursor += 1;
  }
  return { value: text.slice(position, cursor), end: cursor };
}

function toSource(context: FieldContext, localIndex: number): SourceLocation {
  const safeIndex = Math.max(0, Math.min(localIndex, context.line.text.length));
  return {
    headerIndex: context.headerIndex,
    headerName: context.headerName,
    lineNumber: context.line.lineNumber,
    column: context.valueStart + safeIndex + 1,
    offset: context.line.start + context.valueStart + safeIndex,
  };
}

function unrelatedSource(line: PhysicalLine, columnIndex: number): SourceLocation {
  return {
    headerIndex: null,
    headerName: null,
    lineNumber: line.lineNumber,
    column: columnIndex + 1,
    offset: line.start + columnIndex,
  };
}

function splitPhysicalLines(input: string): PhysicalLine[] {
  if (input === '') return [];

  const lines: PhysicalLine[] = [];
  const newlinePattern = /\r\n|\n|\r/g;
  let lineStart = 0;
  let lineNumber = 1;
  let match: RegExpExecArray | null;

  while ((match = newlinePattern.exec(input)) !== null) {
    lines.push({
      text: input.slice(lineStart, match.index),
      lineNumber,
      start: lineStart,
    });
    lineStart = match.index + match[0].length;
    lineNumber += 1;
  }

  if (lineStart < input.length) {
    lines.push({ text: input.slice(lineStart), lineNumber, start: lineStart });
  }

  return lines;
}

/**
 * 在引号外按逗号拆分 metric；引号内的逗号不拆分，反斜杠转义引号不会提前结束引号。
 */
export function splitMetricMembers(value: string): MetricMember[] {
  const members: MetricMember[] = [];
  let start = 0;
  let cursor = 0;
  let quoted = false;
  let escaped = false;

  while (cursor < value.length) {
    const char = value[cursor];

    if (quoted) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        quoted = false;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      members.push({ raw: value.slice(start, cursor), start });
      start = cursor + 1;
    }

    cursor += 1;
  }

  members.push({ raw: value.slice(start), start });
  return members;
}

/**
 * 解析 HTTP quoted-string。合法 quoted-pair 会解码为被转义字符；
 * 非法控制字符、末尾反斜杠和未闭合引号均通过 errors 报告，不做静默修复。
 */
export function parseQuotedString(input: string, start = 0): QuotedStringResult {
  const errors: QuotedStringError[] = [];
  const characters: string[] = [];
  let cursor = start + 1;
  let closed = false;

  while (cursor < input.length) {
    const char = input.charAt(cursor);

    if (char === '"') {
      closed = true;
      cursor += 1;
      break;
    }

    if (char === '\\') {
      if (cursor + 1 >= input.length) {
        errors.push({ index: cursor, message: '转义反斜杠后缺少字符' });
        cursor += 1;
        continue;
      }

      const escaped = input[cursor + 1] as string;
      const code = escaped.charCodeAt(0);
      if (escaped !== '\t' && (code < 0x20 || code === 0x7f)) {
        errors.push({ index: cursor, message: '转义序列包含非法控制字符' });
      } else {
        characters.push(escaped);
      }
      cursor += 2;
      continue;
    }

    const code = char.charCodeAt(0);
    if (char !== '\t' && (code < 0x20 || code === 0x7f)) {
      errors.push({ index: cursor, message: '引号内包含非法控制字符' });
    } else {
      characters.push(char);
    }
    cursor += 1;
  }

  if (!closed) {
    errors.push({ index: start, message: '引号未闭合' });
  }

  const valid = closed && errors.length === 0;
  return {
    value: valid ? characters.join('') : null,
    end: cursor,
    closed,
    valid,
    errors,
  };
}

/**
 * 校验未加引号的 dur。单位按 Server-Timing 定义为毫秒；
 * 拒绝负数、NaN、Infinity、指数/十六进制等非该 decimal 形式及溢出值。
 */
export function parseDurationValue(raw: string): number | null {
  if (!DURATION_PATTERN.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function emptyAggregate(name: string): NameAggregate {
  return {
    name,
    count: 0,
    validCount: 0,
    durationSampleCount: 0,
    totalDurationMs: null,
    maxDurationMs: null,
    averageDurationMs: null,
    sources: [],
  };
}

function finalizeDurationAggregate(aggregate: NameAggregate): void {
  if (aggregate.durationSampleCount > 1 && aggregate.totalDurationMs !== null) {
    aggregate.averageDurationMs = aggregate.totalDurationMs / aggregate.durationSampleCount;
  }
}

/** 按首次出现顺序聚合；count 保留所有 metric，时长只统计合法且无重复的 dur。 */
export function summarizeMetrics(metrics: TimingMetric[], headerCount = 0): ParseSummary {
  const byName = new Map<string, NameAggregate>();
  let validMetricCount = 0;
  let durationSampleCount = 0;
  let totalDurationMs = 0;
  let totalFinite = true;
  let maxDurationMs: number | null = null;

  for (const metric of metrics) {
    if (metric.valid) validMetricCount += 1;

    let aggregate = byName.get(metric.name);
    if (!aggregate) {
      aggregate = emptyAggregate(metric.name);
      byName.set(metric.name, aggregate);
    }

    aggregate.count += 1;
    if (metric.valid) aggregate.validCount += 1;
    aggregate.sources.push(metric.source);

    if (metric.durationMs !== null) {
      aggregate.durationSampleCount += 1;
      durationSampleCount += 1;

      if (aggregate.durationSampleCount === 1) {
        aggregate.totalDurationMs = metric.durationMs;
      } else if (aggregate.totalDurationMs !== null) {
        const nextTotal = aggregate.totalDurationMs + metric.durationMs;
        aggregate.totalDurationMs = Number.isFinite(nextTotal) ? nextTotal : null;
      }
      if (aggregate.maxDurationMs === null || metric.durationMs > aggregate.maxDurationMs) {
        aggregate.maxDurationMs = metric.durationMs;
      }

      const nextTotal = totalDurationMs + metric.durationMs;
      if (!Number.isFinite(nextTotal)) totalFinite = false;
      else totalDurationMs = nextTotal;
      if (maxDurationMs === null || metric.durationMs > maxDurationMs) {
        maxDurationMs = metric.durationMs;
      }
    }
  }

  const names = [...byName.values()];
  for (const aggregate of names) {
    finalizeDurationAggregate(aggregate);
  }

  const globalTotal = durationSampleCount > 0 && totalFinite ? totalDurationMs : null;
  return {
    metricCount: metrics.length,
    validMetricCount,
    errorCount: 0,
    warningCount: 0,
    headerCount,
    durationSampleCount,
    totalDurationMs: globalTotal,
    maxDurationMs,
    averageDurationMs:
      durationSampleCount > 1 && globalTotal !== null ? globalTotal / durationSampleCount : null,
    names,
  };
}

interface SegmentParseResult {
  metric: TimingMetric | null;
  issues: ParseIssue[];
}

function parseSegment(
  text: string,
  segmentStart: number,
  context: FieldContext,
  metricNumber: number,
  issueNumber: () => number,
): SegmentParseResult {
  const issues: ParseIssue[] = [];
  const metricId = `metric-${metricNumber}`;
  let structuralError = false;

  const addIssue = (
    severity: IssueSeverity,
    code: string,
    message: string,
    localIndex: number,
    associatedMetric: boolean,
    explicitSource?: SourceLocation,
  ): void => {
    issues.push({
      id: `issue-${issueNumber()}`,
      severity,
      code,
      message,
      metricId: associatedMetric ? metricId : null,
      source: explicitSource ?? toSource(context, segmentStart + localIndex),
    });
  };

  let cursor = skipWhitespace(text, 0);
  if (cursor >= text.length) {
    addIssue('error', 'empty-member', '空 metric 成员；请删除多余逗号或补全指标。', cursor, false);
    return { metric: null, issues };
  }

  const nameStart = cursor;
  const token = readToken(text, cursor);
  if (token.value === '') {
    addIssue(
      'error',
      'invalid-metric-name',
      'metric 名称缺失或不是合法 token；名称应由 RFC token 字符组成。',
      nameStart,
      false,
    );
    return { metric: null, issues };
  }

  const name = token.value;
  cursor = skipWhitespace(text, token.end);
  const parameters: TimingParameter[] = [];
  const parameterOrder: string[] = [];
  const parameterIndexes = new Map<string, number[]>();
  const duplicateNames = new Set<string>();

  const recoverToSemicolon = (position: number): number => {
    const semicolon = text.indexOf(';', position);
    return semicolon === -1 ? text.length : semicolon;
  };

  if (cursor < text.length && text[cursor] !== ';') {
    structuralError = true;
    addIssue(
      'error',
      'invalid-name-suffix',
      'metric 名称后存在非法字符；名称与参数之间应使用分号。',
      cursor,
      true,
    );
    cursor = recoverToSemicolon(cursor);
  }

  while (cursor < text.length) {
    if (text[cursor] !== ';') {
      structuralError = true;
      addIssue(
        'error',
        'invalid-parameter-separator',
        '参数之间存在非法内容；请使用分号分隔参数。',
        cursor,
        true,
      );
      cursor = recoverToSemicolon(cursor);
      if (cursor >= text.length) break;
    }

    cursor += 1; // 消费分号
    const parameterStart = cursor;
    cursor = skipWhitespace(text, cursor);

    if (cursor >= text.length) {
      structuralError = true;
      addIssue('error', 'empty-parameter', '分号后缺少参数名和值。', parameterStart, true);
      break;
    }

    if (text[cursor] === ';') {
      structuralError = true;
      addIssue('error', 'empty-parameter', '两个分号之间存在空参数。', cursor, true);
      continue;
    }

    const nameToken = readToken(text, cursor);
    if (nameToken.value === '') {
      structuralError = true;
      addIssue('error', 'invalid-parameter-name', '参数名缺失或不是合法 token。', cursor, true);
      cursor = recoverToSemicolon(cursor);
      continue;
    }

    const rawName = nameToken.value;
    const parameterName = rawName.toLowerCase();
    const parameterNameStart = cursor;
    cursor = skipWhitespace(text, nameToken.end);
    parameterOrder.push(rawName);

    const indexes = parameterIndexes.get(parameterName) ?? [];
    if (indexes.length > 0) {
      duplicateNames.add(parameterName);
      structuralError = true;
      addIssue(
        'error',
        'duplicate-parameter',
        `参数「${parameterName}」重复；所有重复值均保留，汇总时不任选其一。`,
        parameterNameStart,
        true,
      );
    }
    indexes.push(parameters.length);
    parameterIndexes.set(parameterName, indexes);

    if (cursor >= text.length || text[cursor] !== '=') {
      structuralError = true;
      addIssue(
        'error',
        'missing-equals',
        `参数「${parameterName}」缺少 = 和参数值。`,
        cursor,
        true,
      );
      parameters.push({
        name: parameterName,
        rawName,
        value: null,
        rawValue: '',
        quoted: false,
        known: KNOWN_PARAMETERS.has(parameterName),
        valid: false,
        source: toSource(context, segmentStart + parameterNameStart),
      });
      if (cursor < text.length && text[cursor] !== ';') {
        cursor = recoverToSemicolon(cursor);
      }
      continue;
    }

    cursor += 1; // 消费等号
    cursor = skipWhitespace(text, cursor);
    const valueStart = cursor;

    if (cursor >= text.length || text[cursor] === ';') {
      structuralError = true;
      addIssue(
        'error',
        'missing-parameter-value',
        `参数「${parameterName}」缺少参数值。`,
        cursor,
        true,
      );
      parameters.push({
        name: parameterName,
        rawName,
        value: null,
        rawValue: '',
        quoted: false,
        known: KNOWN_PARAMETERS.has(parameterName),
        valid: false,
        source: toSource(context, segmentStart + parameterNameStart),
      });
      continue;
    }

    let value: string | null = null;
    let rawValue = '';
    let quoted = false;
    let parameterValid = true;

    if (text[cursor] === '"') {
      quoted = true;
      const quotedResult = parseQuotedString(text, cursor);
      rawValue = text.slice(valueStart, quotedResult.end);
      value = quotedResult.value;
      cursor = quotedResult.end;

      for (const quotedError of quotedResult.errors) {
        structuralError = true;
        parameterValid = false;
        addIssue(
          'error',
          quotedError.message.includes('未闭合') ? 'unclosed-quote' : 'invalid-quoted-string',
          `参数「${parameterName}」的 quoted-string 无效：${quotedError.message}。`,
          quotedError.index,
          true,
        );
      }

      if (quotedResult.closed) {
        const suffixStart = skipWhitespace(text, cursor);
        if (suffixStart < text.length && text[suffixStart] !== ';') {
          structuralError = true;
          parameterValid = false;
          addIssue(
            'error',
            'invalid-after-quote',
            `参数「${parameterName}」的闭合引号后存在非法字符；引号后只允许空白、分号或字段结束。`,
            suffixStart,
            true,
          );
          cursor = recoverToSemicolon(suffixStart);
        } else {
          cursor = suffixStart;
        }
      }

    } else {
      const semicolon = text.indexOf(';', cursor);
      const valueEnd = semicolon === -1 ? text.length : semicolon;
      const rawRegion = text.slice(cursor, valueEnd);
      const trailingWhitespace = rawRegion.match(/[ \t]+$/)?.[0].length ?? 0;
      const contentEnd = valueEnd - trailingWhitespace;
      rawValue = text.slice(valueStart, contentEnd);
      value = rawValue;
      cursor = valueEnd;

      if (rawValue === '') {
        structuralError = true;
        parameterValid = false;
        addIssue('error', 'missing-parameter-value', `参数「${parameterName}」缺少参数值。`, valueStart, true);
      } else if (parameterName !== 'dur' && !TOKEN_PATTERN.test(rawValue)) {
        structuralError = true;
        parameterValid = false;
        addIssue(
          'error',
          'invalid-parameter-value',
          parameterName === 'desc'
            ? 'desc 必须是合法 token，或使用双引号 quoted-string；内部空格、逗号、分号及转义需按 quoted-string 处理。'
            : `未知参数「${parameterName}」的值必须是合法 token，或使用双引号 quoted-string。`,
          valueStart,
          true,
        );
      }
    }

    if (parameterValid && parameterName === 'dur' && parseDurationValue(value ?? '') === null) {
      structuralError = true;
      parameterValid = false;
      addIssue(
        'error',
        'invalid-duration',
        `dur「${value ?? rawValue}」不是合法的非负十进制毫秒数值；拒绝负数、NaN、Infinity、指数形式及数值溢出。`,
        valueStart,
        true,
      );
    }

    parameters.push({
      name: parameterName,
      rawName,
      value,
      rawValue,
      quoted,
      known: KNOWN_PARAMETERS.has(parameterName),
      valid: parameterValid,
      source: toSource(context, segmentStart + parameterNameStart),
    });
  }

  for (const parameter of parameters) {
    if (duplicateNames.has(parameter.name)) parameter.valid = false;
  }

  for (const parameter of parameters) {
    if (!parameter.known) {
      addIssue(
        'warning',
        'unknown-parameter',
        `未知扩展参数「${parameter.name}」；已保留原值，但不做语义解释。`,
        0,
        true,
        parameter.source,
      );
    }
  }

  const uniqueDuration = parameters.filter((parameter) => parameter.name === 'dur');
  const uniqueDescription = parameters.filter((parameter) => parameter.name === 'desc');
  const durationParameter = uniqueDuration.length === 1 ? uniqueDuration[0] : undefined;
  const descriptionParameter = uniqueDescription.length === 1 ? uniqueDescription[0] : undefined;
  const allParametersValid = parameters.every((parameter) => parameter.valid);
  const valid = !structuralError && allParametersValid;

  const metric: TimingMetric = {
    id: metricId,
    name,
    valid,
    durationRaw: durationParameter ? durationParameter.rawValue : null,
    durationMs:
      durationParameter?.valid && durationParameter.value !== null
        ? parseDurationValue(durationParameter.value)
        : null,
    description:
      descriptionParameter?.valid && descriptionParameter.value !== null
        ? descriptionParameter.value
        : null,
    parameters,
    parameterOrder,
    raw: text,
    source: toSource(context, segmentStart + nameStart),
  };

  return { metric, issues };
}

/**
 * 解析完整输入。每行可以是裸字段值，也可以是 `Server-Timing: ...`；
 * 其他 HTTP 头、整个响应状态行及非法行都会产生定位明确的错误。
 */
export function parseServerTiming(input: string): ParseResult {
  const metrics: TimingMetric[] = [];
  const errors: ParseIssue[] = [];
  const warnings: ParseIssue[] = [];
  const lines = splitPhysicalLines(input);
  let headerCount = 0;
  let issueNumber = 0;

  const nextIssueId = (): number => {
    issueNumber += 1;
    return issueNumber;
  };

  const appendIssues = (issues: ParseIssue[]): void => {
    for (const issue of issues) {
      if (issue.severity === 'error') errors.push(issue);
      else warnings.push(issue);
    }
  };

  for (const line of lines) {
    const leading = line.text.match(/^[ \t]*/)?.[0].length ?? 0;
    if (line.text.trim() === '') continue;

    if (/^HTTP\/\d/i.test(line.text.slice(leading))) {
      errors.push({
        id: `issue-${nextIssueId()}`,
        severity: 'error',
        code: 'unsupported-response',
        message: '检测到 HTTP 响应状态行；请勿粘贴整个响应，只保留 Server-Timing 头行或字段值。',
        metricId: null,
        source: unrelatedSource(line, leading),
      });
      continue;
    }

    const colon = line.text.indexOf(':');
    if (colon > leading) {
      const headerName = line.text.slice(leading, colon).trim();
      if (HEADER_NAME_PATTERN.test(headerName)) {
        if (headerName.toLowerCase() !== 'server-timing') {
          errors.push({
            id: `issue-${nextIssueId()}`,
            severity: 'error',
            code: 'unsupported-header',
            message: `不支持 HTTP 头「${headerName}」；本工具仅解析 Server-Timing。`,
            metricId: null,
            source: unrelatedSource(line, leading),
          });
          continue;
        }

        headerCount += 1;
        const context: FieldContext = {
          line,
          headerIndex: headerCount,
          headerName,
          valueStart: colon + 1,
        };
        const fieldValue = line.text.slice(colon + 1);
        if (fieldValue.trim() === '') {
          errors.push({
            id: `issue-${nextIssueId()}`,
            severity: 'error',
            code: 'empty-member',
            message: 'Server-Timing 字段值为空，未找到 metric。',
            metricId: null,
            source: toSource(context, 0),
          });
          continue;
        }

        for (const member of splitMetricMembers(fieldValue)) {
          const parsed = parseSegment(
            member.raw,
            member.start,
            context,
            metrics.length + 1,
            nextIssueId,
          );
          if (parsed.metric) metrics.push(parsed.metric);
          appendIssues(parsed.issues);
        }
        continue;
      }
    }

    headerCount += 1;
    const context: FieldContext = {
      line,
      headerIndex: headerCount,
      headerName: null,
      valueStart: 0,
    };
    for (const member of splitMetricMembers(line.text)) {
      const parsed = parseSegment(
        member.raw,
        member.start,
        context,
        metrics.length + 1,
        nextIssueId,
      );
      if (parsed.metric) metrics.push(parsed.metric);
      appendIssues(parsed.issues);
    }
  }

  const summary = summarizeMetrics(metrics, headerCount);
  summary.errorCount = errors.length;
  summary.warningCount = warnings.length;
  return { metrics, errors, warnings, summary };
}

/** 完整报告 JSON；不接受筛选结果，因此导出始终包含全部指标、错误和警告。 */
export function reportToJson(result: ParseResult): string {
  return JSON.stringify(
    {
      format: 'server-timing-parser',
      version: 1,
      ...result,
    },
    null,
    2,
  );
}

const CSV_COLUMNS = [
  'record_type',
  'id',
  'metric_id',
  'name',
  'valid',
  'description',
  'duration_raw',
  'duration_ms',
  'parameter_order',
  'parameters_json',
  'header_index',
  'header_name',
  'line',
  'column',
  'offset',
  'severity',
  'code',
  'message',
  'raw',
] as const;

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 指标与诊断的统一 CSV；每行均可通过 record_type 区分，不受界面筛选影响。 */
export function reportToCsv(result: ParseResult): string {
  const rows: (string | number | boolean | null)[][] = [];

  for (const metric of result.metrics) {
    rows.push([
      'metric',
      metric.id,
      metric.id,
      metric.name,
      metric.valid,
      metric.description,
      metric.durationRaw,
      metric.durationMs,
      metric.parameterOrder.join(' -> '),
      JSON.stringify(metric.parameters),
      metric.source.headerIndex,
      metric.source.headerName,
      metric.source.lineNumber,
      metric.source.column,
      metric.source.offset,
      '',
      '',
      '',
      metric.raw,
    ]);
  }

  for (const issue of [...result.errors, ...result.warnings]) {
    rows.push([
      issue.severity,
      issue.id,
      issue.metricId,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      issue.source.headerIndex,
      issue.source.headerName,
      issue.source.lineNumber,
      issue.source.column,
      issue.source.offset,
      issue.severity,
      issue.code,
      issue.message,
      '',
    ]);
  }

  return [CSV_COLUMNS.join(','), ...rows.map((row) => row.map(csvCell).join(','))].join('\r\n');
}
