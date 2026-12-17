export type DiagnosticSeverity = 'error' | 'warning' | 'info';
export type RecordSeverity = DiagnosticSeverity | 'ok';
export type SeverityFilter = 'all' | RecordSeverity;
export type KnownHostsMarker = '@cert-authority' | '@revoked';

export type DiagnosticIssueCode =
  | 'missing-fields'
  | 'invalid-base64'
  | 'duplicate-key'
  | 'hashed-host-skipped'
  | 'marker-skipped'
  | 'multiple-keys'
  | 'multiple-types';

export interface DiagnosticIssue {
  severity: DiagnosticSeverity;
  code: DiagnosticIssueCode;
  message: string;
}

export interface KnownHostsRecord {
  lineNumber: number;
  raw: string;
  marker: KnownHostsMarker | null;
  host: string;
  keyType: string;
  publicKey: string;
  /** atob 解码后的二进制字符串；公钥缺失或编码无效时为 null。 */
  decodedKey: string | null;
  comment: string;
  issues: DiagnosticIssue[];
  duplicateOf: number | null;
  isDuplicate: boolean;
  /** hashed host 或显式 marker 行不参与明文主机分组与判重。 */
  skipHostAnalysis: boolean;
}

export interface DiagnosticStats {
  totalLines: number;
  totalRecords: number;
  validRecords: number;
  errors: number;
  warnings: number;
  infos: number;
  duplicates: number;
}

export interface KnownHostsAnalysis {
  records: KnownHostsRecord[];
  stats: DiagnosticStats;
}

export interface RecordFilters {
  severity?: SeverityFilter;
  query?: string;
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const HASHED_HOST_PATTERN = /(?:^|,)\|1\|/;

/**
 * 严格检查标准 Base64：仅允许字母、数字、+、/ 与末尾至多两个 =，
 * 长度 mod 4 不能为 1。known_hosts 常见的无 padding 形式（长度 mod 4 为 2 或 3）也可解码。
 */
export function isValidBase64(value: string): boolean {
  if (!value || value.length % 4 === 1 || !BASE64_PATTERN.test(value)) {
    return false;
  }

  const paddingMatch = value.match(/=+$/);
  const padding = paddingMatch?.[0].length ?? 0;
  if (padding === 0) {
    return true;
  }

  if (value.length % 4 !== 0) {
    return false;
  }
  const dataLength = value.length - padding;
  return (
    (padding === 1 && dataLength % 4 === 3) ||
    (padding === 2 && dataLength % 4 === 2)
  );
}

/** 解码 Base64 为二进制字符串；输入不合法或浏览器拒绝解码时返回 null，不向调用方抛错。 */
export function decodeBase64(value: string): string | null {
  if (!isValidBase64(value)) {
    return null;
  }
  try {
    const padded = value.padEnd(Math.ceil(value.length / 4) * 4, '=');
    return atob(padded);
  } catch {
    return null;
  }
}

function parseLine(line: string, lineNumber: number): KnownHostsRecord | null {
  if (!line.trim() || /^\s*#/.test(line)) {
    return null;
  }

  const tokens = line.trim().split(/\s+/);
  const first = tokens[0] ?? '';
  const marker: KnownHostsMarker | null =
    first === '@cert-authority' || first === '@revoked' ? first : null;
  const offset = marker ? 1 : 0;
  const host = tokens[offset] ?? '';
  const keyType = tokens[offset + 1] ?? '';
  const publicKey = tokens[offset + 2] ?? '';
  const comment = tokens.slice(offset + 3).join(' ');
  const issues: DiagnosticIssue[] = [];
  const missing: string[] = [];

  if (!host) {
    missing.push('host');
  }
  if (!keyType) {
    missing.push('key type');
  }
  if (!publicKey) {
    missing.push('base64 公钥');
  }
  if (missing.length > 0) {
    issues.push({
      severity: 'error',
      code: 'missing-fields',
      message: `核心字段不足，缺少：${missing.join('、')}。至少需要 host、key type、base64 公钥；其后内容均视为 comment。`,
    });
  }

  let decodedKey: string | null = null;
  if (publicKey) {
    if (!isValidBase64(publicKey)) {
      issues.push({
        severity: 'error',
        code: 'invalid-base64',
        message:
          'base64 公钥无效：请检查字符集、长度和末尾 padding；公钥字段中不能包含空格。',
      });
    } else {
      decodedKey = decodeBase64(publicKey);
      if (decodedKey === null) {
        issues.push({
          severity: 'error',
          code: 'invalid-base64',
          message: 'base64 公钥无法解码，请检查字符集、长度和 padding。',
        });
      }
    }
  }

  const hashedHost = HASHED_HOST_PATTERN.test(host);
  const skipHostAnalysis = hashedHost || marker !== null;

  if (hashedHost) {
    issues.push({
      severity: 'info',
      code: 'hashed-host-skipped',
      message:
        '检测到 |1| hashed host：暂不支持解析哈希或按明文主机判重/分组；本行仍检查字段、key type 与 base64。',
    });
  }

  if (marker) {
    issues.push({
      severity: 'info',
      code: 'marker-skipped',
      message:
        `检测到 ${marker}：暂不支持解析其主机范围或${marker === '@revoked' ? '撤销' : '证书授权'}语义，已跳过主机维度的重复判断与分组；仍检查后续字段和公钥编码。`,
    });
  }

  return {
    lineNumber,
    raw: line,
    marker,
    host,
    keyType,
    publicKey,
    decodedKey,
    comment,
    issues,
    duplicateOf: null,
    isDuplicate: false,
    skipHostAnalysis,
  };
}

function addHostGroupIssues(records: KnownHostsRecord[]): void {
  const duplicateFirstLines = new Map<string, number>();
  const hostTypeGroups = new Map<
    string,
    { keyType: string; keys: Set<string>; records: KnownHostsRecord[] }
  >();
  const hostKeyTypes = new Map<string, Set<string>>();

  for (const record of records) {
    if (
      record.skipHostAnalysis ||
      !record.host ||
      !record.keyType ||
      record.decodedKey === null ||
      record.issues.some((issue) => issue.severity === 'error')
    ) {
      continue;
    }

    const duplicateKey = JSON.stringify([
      record.host,
      record.keyType,
      record.decodedKey,
    ]);
    const firstLine = duplicateFirstLines.get(duplicateKey);
    if (firstLine !== undefined) {
      record.isDuplicate = true;
      record.duplicateOf = firstLine;
      record.issues.push({
        severity: 'warning',
        code: 'duplicate-key',
        message: `与第 ${firstLine} 行的 host 列表、key type 和解码后公钥完全重复（Base64 padding 差异不影响判重）。`,
      });
    } else {
      duplicateFirstLines.set(duplicateKey, record.lineNumber);
    }

    const hostTypeKey = JSON.stringify([record.host, record.keyType]);
    let hostTypeGroup = hostTypeGroups.get(hostTypeKey);
    if (!hostTypeGroup) {
      hostTypeGroup = { keyType: record.keyType, keys: new Set(), records: [] };
      hostTypeGroups.set(hostTypeKey, hostTypeGroup);
    }
    hostTypeGroup.keys.add(record.decodedKey);
    hostTypeGroup.records.push(record);

    let keyTypes = hostKeyTypes.get(record.host);
    if (!keyTypes) {
      keyTypes = new Set();
      hostKeyTypes.set(record.host, keyTypes);
    }
    keyTypes.add(record.keyType);
  }

  for (const group of hostTypeGroups.values()) {
    if (group.keys.size <= 1) {
      continue;
    }
    for (const record of group.records) {
      record.issues.push({
        severity: 'info',
        code: 'multiple-keys',
        message: `同一 host 列表与 ${group.keyType} 下存在 ${group.keys.size} 把不同公钥；这是信息性分组，不是完全重复。`,
      });
    }
  }

  for (const record of records) {
    if (record.skipHostAnalysis || !record.host) {
      continue;
    }
    const keyTypes = hostKeyTypes.get(record.host);
    if (!keyTypes || keyTypes.size <= 1) {
      continue;
    }
    record.issues.push({
      severity: 'info',
      code: 'multiple-types',
      message: `同一 host 列表出现 ${keyTypes.size} 种 key type：${[...keyTypes].join(', ')}。`,
    });
  }
}

export function analyzeKnownHosts(input: string): KnownHostsAnalysis {
  const lines = input.length === 0 ? [] : input.split(/\r\n|\n|\r/);
  const records: KnownHostsRecord[] = [];

  lines.forEach((line, index) => {
    const record = parseLine(line, index + 1);
    if (record) {
      records.push(record);
    }
  });

  addHostGroupIssues(records);

  const stats: DiagnosticStats = {
    totalLines: lines.length,
    totalRecords: records.length,
    validRecords: records.filter(
      (record) => !record.issues.some((issue) => issue.severity === 'error'),
    ).length,
    errors: records.reduce(
      (count, record) =>
        count + record.issues.filter((issue) => issue.severity === 'error').length,
      0,
    ),
    warnings: records.reduce(
      (count, record) =>
        count + record.issues.filter((issue) => issue.severity === 'warning').length,
      0,
    ),
    infos: records.reduce(
      (count, record) =>
        count + record.issues.filter((issue) => issue.severity === 'info').length,
      0,
    ),
    duplicates: records.filter((record) => record.isDuplicate).length,
  };

  return { records, stats };
}

export function getRecordSeverity(record: KnownHostsRecord): RecordSeverity {
  if (record.issues.some((issue) => issue.severity === 'error')) {
    return 'error';
  }
  if (record.issues.some((issue) => issue.severity === 'warning')) {
    return 'warning';
  }
  if (record.issues.some((issue) => issue.severity === 'info')) {
    return 'info';
  }
  return 'ok';
}

export function filterRecords(
  records: readonly KnownHostsRecord[],
  filters: RecordFilters = {},
): KnownHostsRecord[] {
  const severity = filters.severity ?? 'all';
  const query = (filters.query ?? '').trim().toLocaleLowerCase();

  return records.filter((record) => {
    if (severity !== 'all' && getRecordSeverity(record) !== severity) {
      return false;
    }
    if (!query) {
      return true;
    }
    const searchable = [
      String(record.lineNumber),
      record.marker ?? '',
      record.host,
      record.keyType,
      record.publicKey,
      record.comment,
      ...record.issues.map((issue) => issue.message),
    ]
      .join('\n')
      .toLocaleLowerCase();
    return searchable.includes(query);
  });
}

export function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(value)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 导出与当前表格一致的记录；同一行的多个问题以 " | " 连接。 */
export function diagnosticsToCsv(records: readonly KnownHostsRecord[]): string {
  const header = ['行号', '严重级别', 'Host', 'Key Type', 'Comment', '问题'];
  const rows = records.map((record) => [
    record.lineNumber,
    getRecordSeverity(record),
    record.host,
    record.keyType,
    record.comment,
    record.issues.map((issue) => issue.message).join(' | '),
  ]);

  return [header, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}

export function buildSummaryText(analysis: KnownHostsAnalysis): string {
  const { stats } = analysis;
  return [
    'known_hosts 诊断摘要',
    `总行数：${stats.totalLines}`,
    `非空记录：${stats.totalRecords}`,
    `有效记录（无错误）：${stats.validRecords}`,
    `错误：${stats.errors}`,
    `警告：${stats.warnings}`,
    `提示：${stats.infos}`,
    `重复行（后续重复项）：${stats.duplicates}`,
  ].join('\n');
}

export const toCsv = diagnosticsToCsv;
export const buildSummary = buildSummaryText;
