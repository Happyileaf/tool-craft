export type DiagnosticSeverity = 'error' | 'warning' | 'info';
export type RowSeverity = DiagnosticSeverity | 'ok';
export type SeverityFilter = 'all' | RowSeverity;

export type IssueCode =
  | 'invalid-ip'
  | 'missing-hostname'
  | 'malformed-line'
  | 'invalid-hostname'
  | 'duplicate-hostname-ip'
  | 'duplicate-mapping'
  | 'multiple-addresses';

export interface ParsedIp {
  kind: 'ipv4' | 'ipv6';
  normalized: string;
}

export interface HostIssue {
  severity: DiagnosticSeverity;
  code: IssueCode;
  /** First physical line associated with this issue. */
  lineNumber: number;
  ip: string;
  hostname: string;
  firstLineNumber?: number;
  addresses?: string[];
}

export interface ParsedHostname {
  raw: string;
  normalized: string | null;
}

export interface HostSource {
  lineNumber: number;
  ip: string;
  normalizedIp: string | null;
  hostname: string;
  normalizedHostname: string | null;
  issues: HostIssue[];
}

export interface ParsedLine {
  lineNumber: number;
  ip: string;
  normalizedIp: string | null;
  hostnames: ParsedHostname[];
  issues: HostIssue[];
}

export interface DiagnosticRow {
  key: string;
  kind: 'host' | 'line';
  hostname: string;
  normalizedHostname: string | null;
  validHostname: boolean;
  ipAddresses: string[];
  lineNumbers: number[];
  sources: HostSource[];
  issues: HostIssue[];
}

export interface HostsStats {
  totalLines: number;
  activeLines: number;
  validLines: number;
  validMappings: number;
  uniqueHosts: number;
  errors: number;
  warnings: number;
  infos: number;
  duplicateAssignments: number;
  duplicateMappings: number;
}

export interface HostsAnalysis {
  lines: ParsedLine[];
  rows: DiagnosticRow[];
  issues: HostIssue[];
  stats: HostsStats;
}

export interface RowFilters {
  severity?: SeverityFilter;
  query?: string;
}

const IPV4_PART = /^(?:0|[1-9]\d{0,2})$/;
const HOSTNAME_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const MALFORMED_CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

function parseIPv4Part(value: string): number | null {
  if (!IPV4_PART.test(value)) return null;
  const number = Number(value);
  return number <= 255 ? number : null;
}

/** Strict dotted-quad IPv4: four decimal octets, no signs, whitespace or leading zeroes. */
export function parseIPv4(value: string): ParsedIp | null {
  const parts = value.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => parseIPv4Part(part ?? ''));
  if (octets.some((octet) => octet === null)) return null;
  return { kind: 'ipv4', normalized: octets.join('.') };
}

function parseEmbeddedIPv4(address: string): { address: string; ipv4: ParsedIp } | null {
  if (!address.includes('.')) return null;
  const lastColon = address.lastIndexOf(':');
  if (lastColon === -1) return null;
  const ipv4 = parseIPv4(address.slice(lastColon + 1));
  if (!ipv4) return null;
  const first = (Number(ipv4.normalized.split('.')[0]) << 8) |
    Number(ipv4.normalized.split('.')[1]);
  const second = (Number(ipv4.normalized.split('.')[2]) << 8) |
    Number(ipv4.normalized.split('.')[3]);
  const prefix = address.slice(0, lastColon + 1);
  return { address: `${prefix}${first.toString(16)}:${second.toString(16)}`, ipv4 };
}

/**
 * Browser-only IPv6 parser. Accepts 8 groups or one :: compression and an
 * embedded strict IPv4 tail. Zone identifiers, brackets and ports are rejected.
 */
export function parseIPv6(value: string): ParsedIp | null {
  if (value.length === 0 || !/^[0-9A-Fa-f:.]+$/.test(value)) return null;

  let address = value;
  if (address.includes('.')) {
    const embedded = parseEmbeddedIPv4(address);
    if (!embedded) return null;
    address = embedded.address;
  }

  const halves = address.split('::');
  if (halves.length > 2) return null;
  const compressed = halves.length === 2;
  const left = halves[0] ?? '';
  const right = compressed ? (halves[1] ?? '') : address;
  const leftGroups = compressed && left !== '' ? left.split(':') : [];
  const rightGroups = right === '' ? [] : right.split(':');
  const groups = [...leftGroups, ...rightGroups];

  if (groups.some((group) => !/^[0-9A-Fa-f]{1,4}$/.test(group))) return null;
  if (compressed ? groups.length >= 8 : groups.length !== 8) return null;

  const words = groups.map((group) => parseInt(group, 16));
  if (compressed) {
    const missing = 8 - words.length;
    words.splice(leftGroups.length, 0, ...Array<number>(missing).fill(0));
  }

  let bestStart = -1;
  let bestLength = 0;
  for (let index = 0; index < words.length;) {
    if (words[index] !== 0) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < words.length && words[end] === 0) end += 1;
    const length = end - index;
    if (length > bestLength) {
      bestStart = index;
      bestLength = length;
    }
    index = end;
  }

  let normalized = '';
  for (let index = 0; index < words.length;) {
    if (index === bestStart && bestLength >= 2) {
      normalized += '::';
      index += bestLength;
      if (index === words.length && !normalized.endsWith('::')) normalized += ':';
      continue;
    }
    if (index > 0 && !normalized.endsWith(':')) normalized += ':';
    normalized += (words[index] ?? 0).toString(16);
    index += 1;
  }

  if (normalized === '') normalized = '::';
  return { kind: 'ipv6', normalized };
}

export function parseIpAddress(value: string): ParsedIp | null {
  return parseIPv4(value) ?? parseIPv6(value);
}

export function isValidIPv4(value: string): boolean {
  return parseIPv4(value) !== null;
}

export function isValidIPv6(value: string): boolean {
  return parseIPv6(value) !== null;
}

/**
 * RFC-style ASCII hostname: labels of 1–63 chars, total without the optional
 * final dot <= 253, alphanumeric at both ends, hyphens inside. A single final
 * dot denotes an FQDN and is removed for comparisons. Underscores are errors.
 */
export function normalizeHostname(value: string): string | null {
  if (value.length === 0) return null;
  const hostname = value.endsWith('.') ? value.slice(0, -1) : value;
  if (hostname.length === 0 || hostname.length > 253) return null;
  const labels = hostname.split('.');
  if (labels.some((label) => label.length < 1 || label.length > 63 || !HOSTNAME_LABEL.test(label))) {
    return null;
  }
  return hostname.toLowerCase();
}

function issue(
  severity: DiagnosticSeverity,
  code: IssueCode,
  lineNumber: number,
  ip: string,
  hostname = '',
  extra: Partial<Pick<HostIssue, 'firstLineNumber' | 'addresses'>> = {},
): HostIssue {
  return { severity, code, lineNumber, ip, hostname, ...extra };
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}

export function getRowSeverity(row: DiagnosticRow): RowSeverity {
  if (row.issues.some((item) => item.severity === 'error')) return 'error';
  if (row.issues.some((item) => item.severity === 'warning')) return 'warning';
  if (row.issues.some((item) => item.severity === 'info')) return 'info';
  return 'ok';
}

function defaultFormatIssue(item: HostIssue): string {
  return item.code;
}

export function analyzeHosts(input: string): HostsAnalysis {
  const text = typeof input === 'string' ? input : '';
  const totalLines = text.length === 0 ? 0 : text.split(/\r\n|\n|\r/).length;
  const lines: ParsedLine[] = [];
  const issues: HostIssue[] = [];
  const firstAssignmentLines = new Map<string, number>();
  const firstMappingLines = new Map<string, number>();
  const hostAddresses = new Map<string, Set<string>>();
  const hostFirstLines = new Map<string, number>();
  const hostRows = new Map<string, DiagnosticRow>();
  let activeLines = 0;
  let validLines = 0;
  let validMappings = 0;
  let duplicateAssignments = 0;
  let duplicateMappings = 0;

  const addIssue = (target: HostIssue[], item: HostIssue): void => {
    target.push(item);
    issues.push(item);
  };

  const physicalLines = text.length === 0 ? [] : text.split(/\r\n|\n|\r/);
  physicalLines.forEach((physicalLine, index) => {
    const lineNumber = index + 1;
    const withoutComment = physicalLine.split('#', 1)[0] ?? '';
    if (withoutComment.trim() === '') return;
    activeLines += 1;

    const ip = withoutComment.trim().split(/\s+/, 1)[0] ?? '';
    const remainder = withoutComment.trim().slice(ip.length).trim();
    const rawHostnames = remainder === '' ? [] : remainder.split(/\s+/);
    const parsedIp = parseIpAddress(ip);
    const lineIssues: HostIssue[] = [];
    const hostnames: ParsedHostname[] = [];
    let lineHasError = false;

    if (MALFORMED_CONTROL.test(withoutComment)) {
      addIssue(lineIssues, issue('error', 'malformed-line', lineNumber, ip));
      lineHasError = true;
    }
    if (!parsedIp) {
      addIssue(lineIssues, issue('error', 'invalid-ip', lineNumber, ip));
      lineHasError = true;
    }
    if (rawHostnames.length === 0) {
      addIssue(lineIssues, issue('error', 'missing-hostname', lineNumber, ip));
      lineHasError = true;
    }

    const lineSources: Array<{ row: DiagnosticRow; source: HostSource }> = [];

    rawHostnames.forEach((rawHostname) => {
      const normalizedHostname = normalizeHostname(rawHostname);
      const parsedHostname = { raw: rawHostname, normalized: normalizedHostname };
      hostnames.push(parsedHostname);
      const sourceIssues: HostIssue[] = [];

      if (!normalizedHostname) {
        const invalid = issue('error', 'invalid-hostname', lineNumber, ip, rawHostname);
        addIssue(sourceIssues, invalid);
        lineHasError = true;
      } else {
        validMappings += 1;
        const hostKey = normalizedHostname;
        if (!hostAddresses.has(hostKey)) hostAddresses.set(hostKey, new Set());
        if (!hostFirstLines.has(hostKey)) hostFirstLines.set(hostKey, lineNumber);
        if (parsedIp) {
          hostAddresses.get(hostKey)?.add(parsedIp.normalized);
          const assignmentKey = `${parsedIp.normalized}\0${normalizedHostname}`;
          const firstLineNumber = firstAssignmentLines.get(assignmentKey);
          if (firstLineNumber !== undefined) {
            const duplicate = issue(
              'warning',
              'duplicate-hostname-ip',
              lineNumber,
              parsedIp.normalized,
              normalizedHostname,
              { firstLineNumber },
            );
            addIssue(sourceIssues, duplicate);
            duplicateAssignments += 1;
          } else {
            firstAssignmentLines.set(assignmentKey, lineNumber);
          }
        }
      }

      const hostMapKey = normalizedHostname ?? `invalid:${rawHostname.toLowerCase()}`;
      let row = hostRows.get(hostMapKey);
      if (!row) {
        row = {
          key: hostMapKey,
          kind: 'host',
          hostname: rawHostname,
          normalizedHostname,
          validHostname: normalizedHostname !== null,
          ipAddresses: [],
          lineNumbers: [],
          sources: [],
          issues: [],
        };
        hostRows.set(hostMapKey, row);
      }

      const source: HostSource = {
        lineNumber,
        ip,
        normalizedIp: parsedIp?.normalized ?? null,
        hostname: rawHostname,
        normalizedHostname,
        issues: sourceIssues,
      };
      row.sources.push(source);
      row.lineNumbers.push(lineNumber);
      row.ipAddresses.push(parsedIp?.normalized ?? ip);
      row.issues.push(...sourceIssues);
      lineSources.push({ row, source });
    });

    if (parsedIp && rawHostnames.length > 0 && hostnames.every((host) => host.normalized !== null)) {
      const mappingSignature = JSON.stringify([
        parsedIp.normalized,
        [...new Set(hostnames.map((host) => host.normalized))].sort(),
      ]);
      const firstLineNumber = firstMappingLines.get(mappingSignature);
      if (firstLineNumber !== undefined) {
        const duplicate = issue('warning', 'duplicate-mapping', lineNumber, parsedIp.normalized, '', {
          firstLineNumber,
        });
        addIssue(lineIssues, duplicate);
        duplicateMappings += 1;
      } else {
        firstMappingLines.set(mappingSignature, lineNumber);
      }
    }

    for (const { row, source } of lineSources) {
      source.issues.push(...lineIssues);
      row.issues.push(...lineIssues);
    }

    if (rawHostnames.length === 0) {
      const row: DiagnosticRow = {
        key: `line:${lineNumber}`,
        kind: 'line',
        hostname: '',
        normalizedHostname: null,
        validHostname: false,
        ipAddresses: [parsedIp?.normalized ?? ip],
        lineNumbers: [lineNumber],
        sources: [],
        issues: [...lineIssues],
      };
      hostRows.set(row.key, row);
    }

    if (!lineHasError) validLines += 1;
    lines.push({
      lineNumber,
      ip,
      normalizedIp: parsedIp?.normalized ?? null,
      hostnames,
      issues: lineIssues,
    });
  });

  for (const [hostname, addressesSet] of hostAddresses) {
    const addresses = [...addressesSet];
    if (addresses.length <= 1) continue;
    const firstLineNumber = hostFirstLines.get(hostname) ?? 1;
    const multiple = issue('info', 'multiple-addresses', firstLineNumber, '', hostname, {
      addresses,
    });
    issues.push(multiple);
    const row = hostRows.get(hostname);
    row?.issues.push(multiple);
  }

  const rows = [...hostRows.values()].map((row) => {
    const seenIssueIdentities = new Set<string>();
    return {
      ...row,
      ipAddresses: uniqueStrings(row.ipAddresses),
      lineNumbers: uniqueStrings(row.lineNumbers.map(String)).map(Number),
      issues: row.issues.filter((item) => {
        const identity = `${item.code}\0${item.lineNumber}\0${item.hostname}\0${item.firstLineNumber ?? ''}`;
        if (seenIssueIdentities.has(identity)) return false;
        seenIssueIdentities.add(identity);
        return true;
      }),
    };
  });

  const stats: HostsStats = {
    totalLines,
    activeLines,
    validLines,
    validMappings,
    uniqueHosts: hostAddresses.size,
    errors: issues.filter((item) => item.severity === 'error').length,
    warnings: issues.filter((item) => item.severity === 'warning').length,
    infos: issues.filter((item) => item.severity === 'info').length,
    duplicateAssignments,
    duplicateMappings,
  };

  return { lines, rows, issues, stats };
}

export function filterRows(
  rows: readonly DiagnosticRow[],
  filters: RowFilters = {},
  formatIssue: (item: HostIssue) => string = defaultFormatIssue,
): DiagnosticRow[] {
  const severity = filters.severity ?? 'all';
  const query = (filters.query ?? '').trim().toLocaleLowerCase();
  return rows.filter((row) => {
    if (severity !== 'all' && getRowSeverity(row) !== severity) return false;
    if (!query) return true;
    const searchable = [
      row.hostname,
      row.normalizedHostname ?? '',
      ...row.ipAddresses,
      ...row.lineNumbers.map(String),
      ...row.issues.map((item) => `${item.code} ${formatIssue(item)} ${(item.addresses ?? []).join(' ')}`),
    ].join('\n').toLocaleLowerCase();
    return searchable.includes(query);
  });
}

export function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function reportRow(row: DiagnosticRow, formatIssue: (item: HostIssue) => string) {
  return {
    ipAddresses: row.ipAddresses,
    hostname: row.hostname,
    lineNumbers: row.lineNumbers,
    issues: row.issues.map((item) => ({
      severity: item.severity,
      lineNumber: item.lineNumber,
      ip: item.ip,
      hostname: item.hostname,
      message: formatIssue(item),
      ...(item.firstLineNumber === undefined ? {} : { firstLineNumber: item.firstLineNumber }),
      ...(item.addresses === undefined ? {} : { addresses: item.addresses }),
    })),
  };
}

/** JSON contains only addresses, hostnames, line numbers and diagnostics; never source text. */
export function rowsToJson(
  rows: readonly DiagnosticRow[],
  formatIssue: (item: HostIssue) => string = defaultFormatIssue,
): string {
  return JSON.stringify(rows.map((row) => reportRow(row, formatIssue)), null, 2);
}

export function rowsToCsv(
  rows: readonly DiagnosticRow[],
  formatIssue: (item: HostIssue) => string = defaultFormatIssue,
): string {
  const header = ['ipAddresses', 'hostname', 'lineNumbers', 'issues'];
  const lines = rows.map((row) => {
    const issues = row.issues.map((item) => formatIssue(item)).join(' | ');
    return [
      row.ipAddresses.join(' '),
      row.hostname,
      row.lineNumbers.join(' '),
      issues,
    ].map((cell) => escapeCsvCell(cell)).join(',');
  });
  return [header.join(','), ...lines].join('\r\n');
}
