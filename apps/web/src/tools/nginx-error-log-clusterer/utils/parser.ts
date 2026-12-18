/**
 * Nginx 单行 error log 解析、消息模板归一化与聚类。
 * 本模块不依赖 React 或 DOM，可直接在 Node/Vitest 中运行。
 */

export const MAX_INPUT_CHARACTERS = 2_000_000;
export const MAX_INPUT_LINES = 20_000;
export const UNPARSED_LEVEL = 'unparsed';
export const ALL_LEVELS = 'all';

export interface NormalizeOptions {
  /** 是否把独立数字替换为 <n>；错误码和标识符中的数字会保留。默认 true。 */
  normalizeNumbers?: boolean;
}

export interface ParseOptions extends NormalizeOptions {
  lineNumber?: number;
}

export interface ParsedErrorLine {
  parsed: true;
  lineNumber: number;
  raw: string;
  timestamp: string;
  /** 可比较的 UTC 时间戳；非法日期为 null，原始终端时间仍保留。 */
  time: number | null;
  level: string;
  rawLevel: string;
  pid: number | null;
  tid: number | null;
  connectionId: number | null;
  component: string | null;
  stage: string | null;
  message: string;
  template: string;
}

export interface UnparsedErrorLine {
  parsed: false;
  lineNumber: number;
  raw: string;
  reason: 'unrecognized-header';
}

export type ErrorLogLine = ParsedErrorLine | UnparsedErrorLine;

export interface LogCluster {
  id: number;
  key: string;
  level: string;
  component: string | null;
  stage: string | null;
  template: string;
  count: number;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  firstTime: number | null;
  lastTime: number | null;
  firstLineNumber: number;
  lastLineNumber: number;
  sample: string;
  entries: ParsedErrorLine[];
}

export interface LevelCount {
  level: string;
  count: number;
}

export interface InputLimits {
  maxCharacters: number;
  maxLines: number;
}

export interface ClusterAnalysis {
  status: 'empty' | 'completed';
  text: string;
  totalLines: number;
  blankLines: number;
  processedLines: number;
  parsedLines: number;
  unparsedLines: number;
  ignoredLines: number;
  characterTruncated: boolean;
  truncated: boolean;
  limits: InputLimits;
  entries: ErrorLogLine[];
  parsedEntries: ParsedErrorLine[];
  unparsedEntries: UnparsedErrorLine[];
  clusters: LogCluster[];
  levelCounts: Record<string, number>;
  levels: LevelCount[];
}

export interface FilteredAnalysis {
  clusters: LogCluster[];
  unparsedEntries: UnparsedErrorLine[];
  entries: ErrorLogLine[];
}

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

// 2026/12/19 06:00:00 [error] 123#0: *456 ...
// 部分发行版会在级别后附加 PID；只接受稳定的常见头部，避免把任意文本误判为日志。
const HEADER_PATTERN =
  /^(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}) \[([A-Za-z]+)\] (\d+)#(\d+):(?: \*(\d+))? ?([\s\S]*)$/;

const LEVEL_ALIASES: Record<string, string> = {
  emerg: 'emerg',
  emergency: 'emerg',
  alert: 'alert',
  crit: 'crit',
  critical: 'crit',
  error: 'error',
  err: 'error',
  warn: 'warn',
  warning: 'warn',
  notice: 'notice',
  info: 'info',
  information: 'info',
  debug: 'debug',
};

const LEVEL_ORDER = ['emerg', 'alert', 'crit', 'error', 'warn', 'notice', 'info', 'debug'];

const STAGE_RULES: Array<{ component: string | null; stage: string; pattern: RegExp }> = [
  {
    component: 'upstream',
    stage: 'reading response header from upstream',
    pattern: /while reading response header from upstream/i,
  },
  {
    component: 'upstream',
    stage: 'sending request to upstream',
    pattern: /while sending request to upstream/i,
  },
  {
    component: 'upstream',
    stage: 'connecting to upstream',
    pattern: /while connecting to upstream|\bconnect\(\) failed\b/i,
  },
  {
    component: 'upstream',
    stage: 'SSL handshaking with upstream',
    pattern: /SSL_do_handshake\(\) failed|while SSL handshaking(?: to upstream)?/i,
  },
  {
    component: 'upstream',
    stage: 'reading from upstream',
    pattern: /while reading upstream|\bSSL_read\(\) failed\b/i,
  },
  {
    component: 'upstream',
    stage: 'sending to upstream',
    pattern: /while sending to upstream|\bSSL_write\(\) failed\b/i,
  },
  {
    component: 'upstream',
    stage: 'upstream response',
    pattern: /upstream timed out|upstream prematurely closed|upstream sent invalid|upstream sent too big/i,
  },
  {
    component: 'file',
    stage: 'opening file',
    pattern: /\bopen\(\) (?:failed\b|"\S*" failed)|while opening file|CreateFile\(\) failed/i,
  },
  {
    component: 'file',
    stage: 'checking file',
    pattern: /\b(?:stat|lstat|fstat|access)\(\) failed\b/i,
  },
  {
    component: 'client',
    stage: 'reading request headers',
    pattern: /while reading request headers/i,
  },
  {
    component: 'client',
    stage: 'reading client request body',
    pattern: /while reading client request body|client intended to send too large body/i,
  },
  {
    component: 'client',
    stage: 'sending to client',
    pattern: /while sending to client|write\(\) failed/i,
  },
  {
    component: null,
    stage: 'logging',
    pattern: /while logging/i,
  },
];

const QUOTED_VALUE_PATTERN = String.raw`"(?:\\.|[^"\\])*"`;
const FIELD_VALUE_PATTERN = String.raw`(?:${QUOTED_VALUE_PATTERN}|[^,\s]+)`;

function normalizeLevel(rawLevel: string): string {
  return LEVEL_ALIASES[rawLevel.toLowerCase()] ?? rawLevel.toLowerCase();
}

/** 将 Nginx 时间按 UTC 解析为可比较时间；不猜测服务器本地时区。 */
export function parseNginxTimestamp(timestamp: string): number | null {
  const match = timestamp.match(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText);
  const month = Number(monthText) - 1;
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (month < 0 || month > 11 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const value = Date.UTC(year, month, day, hour, minute, second);
  const date = new Date(value);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second
  ) {
    return null;
  }
  return value;
}

function extractComponentAndStage(message: string): {
  component: string | null;
  stage: string | null;
} {
  for (const rule of STAGE_RULES) {
    if (rule.pattern.test(message)) {
      return { component: rule.component, stage: rule.stage };
    }
  }
  return { component: null, stage: null };
}

function replaceKnownField(
  message: string,
  field: string,
  placeholder: string,
  transform?: (value: string) => string,
): string {
  const pattern = new RegExp(
    String.raw`(\b${field}:\s*)(${FIELD_VALUE_PATTERN})`,
    'gi',
  );

  return message.replace(pattern, (_full, prefix: string, original: string) => {
    if (transform && original.startsWith('"') && original.endsWith('"')) {
      const body = original.slice(1, -1);
      return `${prefix}"${transform(body)}"`;
    }
    return `${prefix}${placeholder}`;
  });
}

function normalizeRequestValue(value: string): string {
  const match = value.match(/^(\S+)\s+(\S+)(\s+HTTP\/\d+(?:\.\d+)?)?$/i);
  if (!match) return '<request>';

  const method = match[1] ?? '';
  const target = match[2] ?? '';
  const protocol = match[3] ?? '';
  let normalizedTarget = '<path>';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
    normalizedTarget = '<url>';
  } else if (target === '*') {
    normalizedTarget = '*';
  } else if (!target.startsWith('/')) {
    normalizedTarget = '<authority>';
  }
  return `${method} ${normalizedTarget}${protocol}`;
}

function normalizeUpstreamValue(value: string): string {
  return value.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"']+/gi, '<url>');
}

function replaceUrls(message: string): string {
  return message.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, (url: string) => {
    const trailing = url.match(/[),.;!?]+$/)?.[0] ?? '';
    return `<url>${trailing}`;
  });
}

function replaceQuotedPaths(message: string): string {
  return message.replace(
    /(["'])((?:\/|[A-Za-z]:\\)(?:\\.|(?!\1)[^"\\])*)\1/g,
    '$1<path>$1',
  );
}

function replaceIpAddresses(message: string): string {
  let result = message.replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g, '<ip>');

  result = result.replace(
    /\[(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\](?::\d{1,5})?/gi,
    '<ip>',
  );

  const bareIpv6 =
    /(?<![0-9a-z:])(?:(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}|(?=[0-9a-f:]*::)(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4})(?![0-9a-z:])/gi;
  return result.replace(bareIpv6, '<ip>');
}

function replaceDynamicNumbers(message: string): string {
  return message.replace(/\d+(?:\.\d+)*/g, (number, offset: number, whole: string) => {
    const before = whole[offset - 1] ?? '';
    const after = whole[offset + number.length] ?? '';

    // Nginx errno 形如 (111: Connection refused)，必须保留以区分拒绝、超时等错误。
    if (before === '(' && after === ':') return number;

    // 保留 error code / errno 后的数字以及标识符、函数名中的数字。
    const prefix = whole.slice(Math.max(0, offset - 32), offset);
    if (/(?:error\s+code|errno)\s*[:=]?\s*$/i.test(prefix)) return number;
    if (/[a-z_]/i.test(before) || /[a-z_]/i.test(after)) return number;
    if (/HTTP\/\d*(?:\.\d*)?$/i.test(prefix)) return number;

    return '<n>';
  });
}

/**
 * 归一化动态值，同时保留固定错误短语、errno 和函数名。
 * 已知字段先整体替换，因此 request/upstream 中的查询串、地址不会泄漏为模板差异。
 */
export function normalizeMessageTemplate(message: string, options: NormalizeOptions = {}): string {
  let template = message.trim();

  template = replaceKnownField(template, 'request', '<request>', normalizeRequestValue);
  template = replaceKnownField(template, 'upstream', '<upstream>', normalizeUpstreamValue);

  for (const field of ['client', 'server', 'host', 'referrer', 'referer', 'request_id']) {
    template = replaceKnownField(template, field, `<${field}>`);
  }

  template = replaceUrls(template);
  template = replaceQuotedPaths(template);
  template = replaceIpAddresses(template);
  if (options.normalizeNumbers !== false) {
    template = replaceDynamicNumbers(template);
  }

  return template.replace(/\s+/g, ' ').trim();
}

/** 解析一行；无法识别标准头部时返回 parsed:false，而不是丢弃。 */
export function parseNginxErrorLine(
  rawLine: string,
  lineNumber = 1,
  options: ParseOptions = {},
): ErrorLogLine {
  const raw = rawLine.replace(/\r$/, '');
  const match = raw.match(HEADER_PATTERN);
  if (!match) {
    return { parsed: false, lineNumber, raw, reason: 'unrecognized-header' };
  }

  const [, timestamp, rawLevel, pidText, tidText, connectionText, message] = match;
  if (
    timestamp === undefined ||
    rawLevel === undefined ||
    pidText === undefined ||
    tidText === undefined ||
    message === undefined ||
    message.trim().length === 0
  ) {
    return { parsed: false, lineNumber, raw, reason: 'unrecognized-header' };
  }

  const { component, stage } = extractComponentAndStage(message);
  return {
    parsed: true,
    lineNumber,
    raw,
    timestamp,
    time: parseNginxTimestamp(timestamp),
    level: normalizeLevel(rawLevel),
    rawLevel,
    pid: Number(pidText),
    tid: Number(tidText),
    connectionId: connectionText === undefined ? null : Number(connectionText),
    component,
    stage,
    message,
    template: normalizeMessageTemplate(message, options),
  };
}

function shouldReplaceFirst(cluster: LogCluster, entry: ParsedErrorLine): boolean {
  if (cluster.firstTime === null) return entry.time !== null;
  return entry.time !== null && entry.time < cluster.firstTime;
}

function shouldReplaceLast(cluster: LogCluster, entry: ParsedErrorLine): boolean {
  if (cluster.lastTime === null) {
    return entry.time !== null || entry.lineNumber > cluster.lastLineNumber;
  }
  return (
    entry.time !== null &&
    (entry.time > cluster.lastTime ||
      (entry.time === cluster.lastTime && entry.lineNumber > cluster.lastLineNumber))
  );
}

function splitInput(text: string): { lines: string[]; finalEmptyLine: boolean } {
  if (text.length === 0) return { lines: [], finalEmptyLine: false };
  const lines = text.split(/\r\n|\n|\r/);
  const finalEmptyLine = lines.length > 1 && lines[lines.length - 1] === '';
  if (finalEmptyLine) lines.pop();
  return { lines, finalEmptyLine };
}

/** 分析整段日志；空白行不计入日志行，畸形行单独保留。 */
export function analyzeNginxErrorLog(
  text: string,
  options: NormalizeOptions & Partial<InputLimits> = {},
): ClusterAnalysis {
  const maxCharacters = options.maxCharacters ?? MAX_INPUT_CHARACTERS;
  const maxLines = options.maxLines ?? MAX_INPUT_LINES;
  const characterTruncated = text.length > maxCharacters;
  const boundedText = characterTruncated ? text.slice(0, maxCharacters) : text;
  const { lines } = splitInput(boundedText);
  const ignoredLines = Math.max(0, lines.length - maxLines);
  const boundedLines = lines.slice(0, maxLines);

  const entries: ErrorLogLine[] = [];
  const parsedEntries: ParsedErrorLine[] = [];
  const unparsedEntries: UnparsedErrorLine[] = [];
  const clusterMap = new Map<string, LogCluster>();
  const levelCounts: Record<string, number> = {};
  let blankLines = 0;

  boundedLines.forEach((rawLine, index) => {
    if (rawLine.trim().length === 0) {
      blankLines += 1;
      return;
    }

    const lineNumber = index + 1;
    const entry = parseNginxErrorLine(rawLine, lineNumber, options);
    entries.push(entry);

    if (!entry.parsed) {
      unparsedEntries.push(entry);
      return;
    }

    parsedEntries.push(entry);
    levelCounts[entry.level] = (levelCounts[entry.level] ?? 0) + 1;

    const key = JSON.stringify([
      entry.level,
      entry.component,
      entry.stage,
      entry.template,
    ]);
    let cluster = clusterMap.get(key);
    if (!cluster) {
      cluster = {
        id: clusterMap.size + 1,
        key,
        level: entry.level,
        component: entry.component,
        stage: entry.stage,
        template: entry.template,
        count: 0,
        firstTimestamp: entry.time === null ? null : entry.timestamp,
        lastTimestamp: entry.time === null ? null : entry.timestamp,
        firstTime: entry.time,
        lastTime: entry.time,
        firstLineNumber: entry.lineNumber,
        lastLineNumber: entry.lineNumber,
        sample: entry.raw,
        entries: [],
      };
      clusterMap.set(key, cluster);
    }

    if (shouldReplaceFirst(cluster, entry)) {
      cluster.firstTimestamp = entry.timestamp;
      cluster.firstTime = entry.time;
      cluster.firstLineNumber = entry.lineNumber;
    }
    if (shouldReplaceLast(cluster, entry)) {
      cluster.lastTimestamp = entry.timestamp;
      cluster.lastTime = entry.time;
      cluster.lastLineNumber = entry.lineNumber;
    }

    cluster.count += 1;
    cluster.entries.push(entry);
  });

  const clusters = [...clusterMap.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.firstLineNumber - b.firstLineNumber;
  });

  const levels = Object.entries(levelCounts)
    .map(([level, count]) => ({ level, count }))
    .sort((a, b) => {
      const aIndex = LEVEL_ORDER.indexOf(a.level);
      const bIndex = LEVEL_ORDER.indexOf(b.level);
      if (aIndex === -1 && bIndex === -1) return a.level.localeCompare(b.level);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });

  const processedLines = entries.length;
  return {
    status: processedLines === 0 ? 'empty' : 'completed',
    text,
    totalLines: lines.length,
    blankLines,
    processedLines,
    parsedLines: parsedEntries.length,
    unparsedLines: unparsedEntries.length,
    ignoredLines,
    characterTruncated,
    truncated: characterTruncated || ignoredLines > 0,
    limits: { maxCharacters, maxLines },
    entries,
    parsedEntries,
    unparsedEntries,
    clusters,
    levelCounts,
    levels,
  };
}

/** 过滤只影响展示/导出的数据，不改变分析中的全局计数。 */
export function filterAnalysisByLevel(
  analysis: ClusterAnalysis,
  level: string = ALL_LEVELS,
): FilteredAnalysis {
  if (level === ALL_LEVELS || !level) {
    return {
      clusters: analysis.clusters,
      unparsedEntries: analysis.unparsedEntries,
      entries: analysis.entries,
    };
  }

  if (level === UNPARSED_LEVEL) {
    return {
      clusters: [],
      unparsedEntries: analysis.unparsedEntries,
      entries: analysis.unparsedEntries,
    };
  }

  const clusters = analysis.clusters.filter((cluster) => cluster.level === level);
  return {
    clusters,
    unparsedEntries: [],
    entries: clusters.flatMap((cluster) => cluster.entries),
  };
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function reportSummary(analysis: ClusterAnalysis) {
  return {
    totalLines: analysis.totalLines,
    blankLines: analysis.blankLines,
    processedLines: analysis.processedLines,
    parsedLines: analysis.parsedLines,
    unparsedLines: analysis.unparsedLines,
    clusterCount: analysis.clusters.length,
    ignoredLines: analysis.ignoredLines,
    characterTruncated: analysis.characterTruncated,
    truncated: analysis.truncated,
    limits: analysis.limits,
  };
}

/** JSON 报告包含过滤后每组的全部原始行，便于离线排查。 */
export function buildJsonReport(analysis: ClusterAnalysis, level = ALL_LEVELS): string {
  const filtered = filterAnalysisByLevel(analysis, level);
  const report = {
    format: 'nginx-error-log-clusterer',
    version: 1,
    summary: reportSummary(analysis),
    levels: analysis.levels,
    filter: level,
    clusters: filtered.clusters.map((cluster) => ({
      level: cluster.level,
      component: cluster.component,
      stage: cluster.stage,
      template: cluster.template,
      count: cluster.count,
      firstTimestamp: cluster.firstTimestamp,
      lastTimestamp: cluster.lastTimestamp,
      firstLineNumber: cluster.firstLineNumber,
      lastLineNumber: cluster.lastLineNumber,
      sample: cluster.sample,
      lines: cluster.entries.map((entry) => ({
        lineNumber: entry.lineNumber,
        timestamp: entry.timestamp,
        level: entry.level,
        pid: entry.pid,
        tid: entry.tid,
        connectionId: entry.connectionId,
        message: entry.message,
        raw: entry.raw,
      })),
    })),
    unparsed: filtered.unparsedEntries.map((entry) => ({
      lineNumber: entry.lineNumber,
      raw: entry.raw,
    })),
  };
  return JSON.stringify(report, null, 2);
}

/** CSV 每行一个模板；无法识别的行以 unparsed 类型逐条列出。 */
export function buildCsvReport(analysis: ClusterAnalysis, level = ALL_LEVELS): string {
  const filtered = filterAnalysisByLevel(analysis, level);
  const header = [
    'type',
    'level',
    'component',
    'stage',
    'count',
    'first_time',
    'last_time',
    'first_line',
    'last_line',
    'template',
    'sample',
  ];
  const rows: Array<Array<string | number | null>> = [header];

  for (const cluster of filtered.clusters) {
    rows.push([
      'cluster',
      cluster.level,
      cluster.component,
      cluster.stage,
      cluster.count,
      cluster.firstTimestamp,
      cluster.lastTimestamp,
      cluster.firstLineNumber,
      cluster.lastLineNumber,
      cluster.template,
      cluster.sample,
    ]);
  }

  for (const entry of filtered.unparsedEntries) {
    rows.push([
      UNPARSED_LEVEL,
      UNPARSED_LEVEL,
      null,
      null,
      1,
      null,
      null,
      entry.lineNumber,
      entry.lineNumber,
      null,
      entry.raw,
    ]);
  }

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
