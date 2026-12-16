export const SEVERITIES = ['error', 'warning', 'note', 'none', 'unknown'] as const;

export type Severity = (typeof SEVERITIES)[number];
export type SeverityFilter = Severity | 'all';

export interface SarifIssue {
  id: string;
  runIndex: number;
  resultIndex: number;
  tool: string;
  ruleId: string;
  severity: Severity;
  message: string;
  uri: string;
  line: number | null;
  locations: string[];
}

export interface SarifRunSummary {
  runIndex: number;
  tool: string;
  results: number;
}

export interface SarifGroup {
  key: string;
  count: number;
}

export interface SarifAnalysis {
  runs: SarifRunSummary[];
  issues: SarifIssue[];
  counts: Record<Severity, number>;
}

export interface SarifFilters {
  severity?: SeverityFilter;
  ruleId?: string;
  uri?: string;
  tool?: string;
  query?: string;
}

export type ParseSarifResult =
  | { ok: true; analysis: SarifAnalysis }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalizeSeverity(value: unknown): Severity | null {
  return SEVERITIES.includes(value as Severity) ? (value as Severity) : null;
}

function formatLocation(location: unknown): string {
  if (!isRecord(location)) return '';
  const physical = isRecord(location.physicalLocation) ? location.physicalLocation : null;
  if (!physical) return '';
  const artifact = isRecord(physical.artifactLocation) ? physical.artifactLocation : null;
  const uri = text(artifact?.uri);
  const region = isRecord(physical.region) ? physical.region : null;
  const lineValue = region?.startLine;
  const line = typeof lineValue === 'number' && Number.isInteger(lineValue) && lineValue > 0
    ? lineValue
    : null;
  if (!uri) return line ? `第 ${line} 行` : '';
  return line ? `${uri}:${line}` : uri;
}

export function parseSarif(input: string): ParseSarifResult {
  if (!input.trim()) return { ok: false, error: '请输入 SARIF JSON 报告。' };

  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `SARIF 不是合法 JSON：${detail}` };
  }

  if (!isRecord(raw)) return { ok: false, error: 'SARIF 顶层必须是对象。' };
  if (raw.version !== '2.1.0') {
    return { ok: false, error: '仅支持 SARIF version 2.1.0；请检查报告版本。' };
  }
  if (!Array.isArray(raw.runs) || raw.runs.length === 0) {
    return { ok: false, error: 'SARIF 必须至少包含一个 run。' };
  }

  const issues: SarifIssue[] = [];
  const runs: SarifRunSummary[] = [];

  raw.runs.forEach((run, runIndex) => {
    if (!isRecord(run)) throw new Error(`runs[${runIndex}] 必须是对象。`);
    const toolObject = isRecord(run.tool) ? run.tool : null;
    const driver = isRecord(toolObject?.driver) ? toolObject.driver : null;
    const tool = text(driver?.name) || `Run ${runIndex + 1}`;
    const rules = Array.isArray(driver?.rules) ? driver.rules : [];
    const results = Array.isArray(run.results) ? run.results : [];
    runs.push({ runIndex, tool, results: results.length });

    results.forEach((result, resultIndex) => {
      if (!isRecord(result)) return;
      const ruleIndex = typeof result.ruleIndex === 'number' ? result.ruleIndex : -1;
      const rule = ruleIndex >= 0 && isRecord(rules[ruleIndex]) ? rules[ruleIndex] : null;
      const ruleId = text(result.ruleId) || text(rule?.id) || 'unknown';
      const ruleProperties = isRecord(rule?.defaultConfiguration)
        ? rule.defaultConfiguration
        : null;
      const severity = normalizeSeverity(result.level)
        ?? normalizeSeverity(ruleProperties?.level)
        ?? 'warning';
      const messageObject = isRecord(result.message) ? result.message : null;
      const message = text(messageObject?.text)
        || text(messageObject?.markdown)
        || '（无消息）';
      const locations = Array.isArray(result.locations)
        ? result.locations.map(formatLocation).filter(Boolean)
        : [];
      const primary = locations[0] ?? '';
      const lineMatch = primary.match(/:(\d+)$/);
      const uri = primary.replace(/:\d+$/, '');

      issues.push({
        id: `${runIndex}:${resultIndex}`,
        runIndex,
        resultIndex,
        tool,
        ruleId,
        severity,
        message,
        uri,
        line: lineMatch ? Number(lineMatch[1]) : null,
        locations,
      });
    });
  });

  const counts = Object.fromEntries(SEVERITIES.map((severity) => [severity, 0])) as Record<Severity, number>;
  for (const issue of issues) counts[issue.severity] += 1;
  return { ok: true, analysis: { runs, issues, counts } };
}

export function filterIssues(issues: readonly SarifIssue[], filters: SarifFilters = {}): SarifIssue[] {
  const severity = filters.severity ?? 'all';
  const ruleId = filters.ruleId ?? 'all';
  const uri = filters.uri ?? 'all';
  const tool = filters.tool ?? 'all';
  const query = (filters.query ?? '').trim().toLocaleLowerCase();

  return issues.filter((issue) => {
    if (severity !== 'all' && issue.severity !== severity) return false;
    if (ruleId !== 'all' && issue.ruleId !== ruleId) return false;
    if (uri !== 'all' && issue.uri !== uri) return false;
    if (tool !== 'all' && issue.tool !== tool) return false;
    if (query) {
      const haystack = `${issue.ruleId} ${issue.message} ${issue.locations.join(' ')}`.toLocaleLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function groupIssues(issues: readonly SarifIssue[], field: 'ruleId' | 'uri' | 'tool'): SarifGroup[] {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    const key = issue[field] || 'unknown';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key));
}

function csvCell(value: string | number | null): string {
  const string = value === null ? '' : String(value);
  return /[",\r\n]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string;
}

export function issuesToCsv(issues: readonly SarifIssue[]): string {
  const header = ['tool', 'ruleId', 'severity', 'message', 'uri', 'line'];
  const rows = issues.map((issue) => [
    issue.tool,
    issue.ruleId,
    issue.severity,
    issue.message,
    issue.uri,
    issue.line,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function issuesToJson(issues: readonly SarifIssue[]): string {
  return JSON.stringify(issues.map((issue) => ({
    tool: issue.tool,
    ruleId: issue.ruleId,
    severity: issue.severity,
    message: issue.message,
    locations: issue.locations,
  })), null, 2);
}

export const DEFAULT_SAMPLE_INPUT = JSON.stringify({
  version: '2.1.0',
  runs: [
    {
      tool: { driver: { name: 'Example Scanner', rules: [{ id: 'EX001' }] } },
      results: [
        {
          ruleId: 'EX001',
          level: 'error',
          message: { text: 'Potential issue' },
          locations: [{ physicalLocation: { artifactLocation: { uri: 'src/index.ts' }, region: { startLine: 12 } } }],
        },
        { ruleIndex: 0, message: { text: 'Default warning' } },
      ],
    },
  ],
}, null, 2);
