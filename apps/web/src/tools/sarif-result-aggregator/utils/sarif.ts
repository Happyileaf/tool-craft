export const SEVERITIES = ['error', 'warning', 'note', 'none'] as const;

export type Severity = (typeof SEVERITIES)[number];
export type SeverityFilter = Severity | 'all';

export interface SarifLocation {
  uri: string;
  startLine: number | null;
  startColumn: number | null;
}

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
  column: number | null;
  locations: string[];
  physicalLocations: SarifLocation[];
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

export type FilterDimension = 'severity' | 'ruleId' | 'uri' | 'tool';

export type ParseSarifResult =
  | { ok: true; analysis: SarifAnalysis }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function nonEmptyText(value: unknown): string {
  return text(value).trim();
}

function normalizeSeverity(value: unknown): Severity | null {
  return SEVERITIES.includes(value as Severity) ? (value as Severity) : null;
}

function createSeverityCounts(): Record<Severity, number> {
  return { error: 0, warning: 0, note: 0, none: 0 };
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function ruleIndex(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function readLocation(location: unknown): SarifLocation | null {
  if (!isRecord(location)) return null;
  const physical = isRecord(location.physicalLocation) ? location.physicalLocation : null;
  if (!physical) return null;

  const artifact = isRecord(physical.artifactLocation) ? physical.artifactLocation : null;
  const region = isRecord(physical.region) ? physical.region : null;
  return {
    uri: text(artifact?.uri),
    startLine: positiveInteger(region?.startLine),
    startColumn: positiveInteger(region?.startColumn),
  };
}

function formatLocation(location: SarifLocation): string {
  if (location.uri) {
    let formatted = location.uri;
    if (location.startLine !== null) formatted += `:${location.startLine}`;
    if (location.startColumn !== null) {
      formatted += location.startLine === null
        ? `::${location.startColumn}`
        : `:${location.startColumn}`;
    }
    return formatted;
  }

  if (location.startLine !== null || location.startColumn !== null) {
    return `URI 未提供（行 ${location.startLine ?? ''}，列 ${location.startColumn ?? ''}）`;
  }
  return '位置信息不完整';
}

function ruleIdentifier(rule: Record<string, unknown> | null): string {
  return nonEmptyText(rule?.id) || nonEmptyText(rule?.name);
}

function findRuleById(rules: readonly unknown[], ruleId: string): Record<string, unknown> | null {
  if (!ruleId) return null;
  for (const rule of rules) {
    if (!isRecord(rule)) continue;
    if (nonEmptyText(rule.id) === ruleId || nonEmptyText(rule.name) === ruleId) return rule;
  }
  return null;
}

function resolveSeverity(
  result: Record<string, unknown>,
  rule: Record<string, unknown> | null,
  runIndex: number,
  resultIndex: number,
): Severity {
  const path = `runs[${runIndex}].results[${resultIndex}]`;
  if (result.level !== undefined) {
    const severity = normalizeSeverity(result.level);
    if (!severity) {
      throw new Error(`${path} 的 level 非法：${JSON.stringify(result.level)}；仅支持 error、warning、note、none。`);
    }
    return severity;
  }

  const defaultConfiguration = isRecord(rule?.defaultConfiguration)
    ? rule.defaultConfiguration
    : null;
  if (defaultConfiguration?.level !== undefined) {
    const severity = normalizeSeverity(defaultConfiguration.level);
    if (!severity) {
      throw new Error(
        `${path} 所引用规则的 defaultConfiguration.level 非法：${JSON.stringify(defaultConfiguration.level)}；`
        + '仅支持 error、warning、note、none。',
      );
    }
    return severity;
  }

  return 'warning';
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
    return { ok: false, error: 'SARIF 必须至少包含一个 run，且 runs 必须是数组。' };
  }

  const issues: SarifIssue[] = [];
  const runs: SarifRunSummary[] = [];

  try {
    raw.runs.forEach((run, runIndex) => {
      if (!isRecord(run)) throw new Error(`runs[${runIndex}] 必须是对象。`);

      const toolObject = isRecord(run.tool) ? run.tool : null;
      const driver = isRecord(toolObject?.driver) ? toolObject.driver : null;
      const tool = nonEmptyText(driver?.name) || 'unknown';
      if (driver?.rules !== undefined && !Array.isArray(driver.rules)) {
        throw new Error(`runs[${runIndex}].tool.driver.rules 必须是数组。`);
      }
      const rules = Array.isArray(driver?.rules) ? driver.rules : [];
      if (run.results !== undefined && !Array.isArray(run.results)) {
        throw new Error(`runs[${runIndex}].results 必须是数组。`);
      }
      const results = Array.isArray(run.results) ? run.results : [];
      runs.push({ runIndex, tool, results: results.length });

      results.forEach((result, resultIndex) => {
        if (!isRecord(result)) return;

        const nestedRule = isRecord(result.rule) ? result.rule : null;
        const directRuleIndex = ruleIndex(result.ruleIndex);
        const nestedRuleIndex = ruleIndex(nestedRule?.index);
        const indexedRule = (directRuleIndex !== null && isRecord(rules[directRuleIndex]))
          ? rules[directRuleIndex]
          : (nestedRuleIndex !== null && isRecord(rules[nestedRuleIndex]))
            ? rules[nestedRuleIndex]
            : null;

        const explicitRuleId = nonEmptyText(result.ruleId);
        const nestedRuleId = nonEmptyText(nestedRule?.id);
        const referencedRule = indexedRule
          ?? findRuleById(rules, explicitRuleId)
          ?? findRuleById(rules, nestedRuleId);
        const ruleId = explicitRuleId
          || ruleIdentifier(indexedRule)
          || nestedRuleId
          || 'unknown';
        const severity = resolveSeverity(result, referencedRule, runIndex, resultIndex);

        const messageObject = isRecord(result.message) ? result.message : null;
        const message = text(messageObject?.text)
          || text(messageObject?.markdown)
          || '（无消息）';
        const physicalLocations = Array.isArray(result.locations)
          ? result.locations.map(readLocation).filter((location): location is SarifLocation => location !== null)
          : [];
        const locations = physicalLocations.map(formatLocation);
        const primary = physicalLocations[0] ?? null;

        issues.push({
          id: `${runIndex}:${resultIndex}`,
          runIndex,
          resultIndex,
          tool,
          ruleId,
          severity,
          message,
          uri: primary?.uri ?? '',
          line: primary?.startLine ?? null,
          column: primary?.startColumn ?? null,
          locations,
          physicalLocations,
        });
      });
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'SARIF run 结构无效。' };
  }

  const counts = createSeverityCounts();
  for (const issue of issues) counts[issue.severity] += 1;
  return { ok: true, analysis: { runs, issues, counts } };
}

function issueFileKey(issue: SarifIssue): string {
  return issue.uri || 'unknown';
}

function matchesFileFilter(issue: SarifIssue, uri: string): boolean {
  if (uri === 'unknown') return issueFileKey(issue) === uri;
  if (uri === '') return issue.uri === '';
  return issue.uri === uri;
}

export function countSeverities(issues: readonly SarifIssue[]): Record<Severity, number> {
  const counts = createSeverityCounts();
  for (const issue of issues) counts[issue.severity] += 1;
  return counts;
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
    if (uri !== 'all' && !matchesFileFilter(issue, uri)) return false;
    if (tool !== 'all' && issue.tool !== tool) return false;
    if (query) {
      const haystack = `${issue.ruleId} ${issue.message} ${issue.tool} ${issue.locations.join(' ')}`
        .toLocaleLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function filtersWithoutDimension(filters: SarifFilters, dimension: FilterDimension): SarifFilters {
  const next = { ...filters };
  if (dimension === 'severity') next.severity = 'all';
  if (dimension === 'ruleId') next.ruleId = 'all';
  if (dimension === 'uri') next.uri = 'all';
  if (dimension === 'tool') next.tool = 'all';
  return next;
}

export function countFilterValues(
  issues: readonly SarifIssue[],
  filters: SarifFilters,
  dimension: FilterDimension,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of filterIssues(issues, filtersWithoutDimension(filters, dimension))) {
    const key = dimension === 'severity'
      ? issue.severity
      : dimension === 'uri'
        ? issueFileKey(issue)
        : issue[dimension];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function groupIssues(issues: readonly SarifIssue[], field: 'ruleId' | 'uri' | 'tool'): SarifGroup[] {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    const key = field === 'uri' ? issueFileKey(issue) : (issue[field] || 'unknown');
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

function issuesForExport(issues: readonly SarifIssue[], filters?: SarifFilters): readonly SarifIssue[] {
  return filters ? filterIssues(issues, filters) : issues;
}

export function issuesToCsv(issues: readonly SarifIssue[], filters?: SarifFilters): string {
  const header = ['run', 'tool', 'ruleId', 'severity', 'message', 'uri', 'line', 'column'];
  const rows = issuesForExport(issues, filters).map((issue) => [
    issue.runIndex + 1,
    issue.tool,
    issue.ruleId,
    issue.severity,
    issue.message,
    issue.uri,
    issue.line,
    issue.column,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function normalizeFilters(filters: SarifFilters = {}): Required<SarifFilters> {
  return {
    severity: filters.severity ?? 'all',
    ruleId: filters.ruleId ?? 'all',
    uri: filters.uri ?? 'all',
    tool: filters.tool ?? 'all',
    query: filters.query ?? '',
  };
}

export function issuesToJson(issues: readonly SarifIssue[], filters?: SarifFilters): string {
  const filtered = issuesForExport(issues, filters);
  const counts = createSeverityCounts();
  for (const issue of filtered) counts[issue.severity] += 1;

  return JSON.stringify({
    filters: normalizeFilters(filters),
    summary: {
      total: filtered.length,
      counts,
      rules: groupIssues(filtered, 'ruleId'),
      files: groupIssues(filtered, 'uri'),
      tools: groupIssues(filtered, 'tool'),
    },
    results: filtered.map((issue) => ({
      runIndex: issue.runIndex,
      resultIndex: issue.resultIndex,
      tool: issue.tool,
      ruleId: issue.ruleId,
      severity: issue.severity,
      message: issue.message,
      uri: issue.uri,
      line: issue.line,
      column: issue.column,
      locations: issue.physicalLocations,
    })),
  }, null, 2);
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
