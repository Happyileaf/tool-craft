export const ALL_FILTER_VALUE = '__all__';
export const MISSING_FILTER_VALUE = '';
export const GROUP_RENDER_LIMIT = 200;
export const DIAGNOSTIC_RENDER_LIMIT = 100;

export const MISSING_FIELDS = [
  'directive',
  'blockedUri',
  'documentUrl',
  'sourceFile',
] as const;

export type CspMissingField = (typeof MISSING_FIELDS)[number];
export type CspSortField =
  | 'count'
  | 'documentCount'
  | 'directive'
  | 'blockedUri'
  | 'documentUrl'
  | 'sourceFile';
export type CspSortOrder = 'ascend' | 'descend';

export interface CspSource {
  line: number | null;
  path: string;
}

export interface NormalizedCspReport {
  id: string;
  directive: string;
  effectiveDirective: string;
  violatedDirective: string;
  blockedUri: string;
  documentUrl: string;
  sourceFile: string;
  lineNumber: number | null;
  columnNumber: number | null;
  statusCode: number | null;
  referrer: string;
  originalPolicy: string;
  scriptSample: string;
  disposition: string;
  missingFields: CspMissingField[];
  source: CspSource;
}

export interface CspGroup {
  key: string;
  directive: string;
  blockedUri: string;
  documentUrl: string;
  sourceFile: string;
  count: number;
  documentCount: number;
  documents: string[];
  sample: NormalizedCspReport;
}

export type CspInvalidReason =
  | 'not-object'
  | 'invalid-csp-report-envelope'
  | 'invalid-body'
  | 'unsupported-type'
  | 'unrecognized-report';

export type CspDiagnosticCode = 'invalid-json' | 'invalid-item' | 'missing-fields';

export interface CspDiagnostic {
  id: string;
  severity: 'error' | 'warning';
  code: CspDiagnosticCode;
  line: number | null;
  path: string;
  detail?: string;
  reason?: CspInvalidReason;
  fields?: CspMissingField[];
}

export interface CspAnalysis {
  total: number;
  valid: number;
  invalid: number;
  groupCount: number;
  groups: CspGroup[];
  diagnostics: CspDiagnostic[];
  emptyInput: boolean;
}

export interface CspFilters {
  directive: string;
  document: string;
  query: string;
}

export interface CspSort {
  field: CspSortField;
  order: CspSortOrder;
}

export const DEFAULT_CSP_FILTERS: CspFilters = {
  directive: ALL_FILTER_VALUE,
  document: ALL_FILTER_VALUE,
  query: '',
};

export const DEFAULT_CSP_SORT: CspSort = {
  field: 'count',
  order: 'descend',
};

type CanonicalField =
  | 'effectiveDirective'
  | 'violatedDirective'
  | 'blockedUri'
  | 'documentUrl'
  | 'sourceFile'
  | 'lineNumber'
  | 'columnNumber'
  | 'statusCode'
  | 'referrer'
  | 'originalPolicy'
  | 'scriptSample'
  | 'disposition';

const FIELD_ALIASES: Record<string, CanonicalField> = {
  effectivedirective: 'effectiveDirective',
  violateddirective: 'violatedDirective',
  blockeduri: 'blockedUri',
  blockedurl: 'blockedUri',
  documenturl: 'documentUrl',
  documenturi: 'documentUrl',
  sourcefile: 'sourceFile',
  linenumber: 'lineNumber',
  columnnumber: 'columnNumber',
  statuscode: 'statusCode',
  referrer: 'referrer',
  originalpolicy: 'originalPolicy',
  scriptsample: 'scriptSample',
  disposition: 'disposition',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeKey(key: string): string {
  return key.trim().replace(/[-_\s]/g, '').toLowerCase();
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeFields(raw: Record<string, unknown>): Map<CanonicalField, unknown> {
  const fields = new Map<CanonicalField, unknown>();
  for (const [key, value] of Object.entries(raw)) {
    const canonical = FIELD_ALIASES[normalizeKey(key)];
    if (canonical && !fields.has(canonical)) fields.set(canonical, value);
  }
  return fields;
}

function readField(
  fields: Map<CanonicalField, unknown>,
  key: CanonicalField,
): unknown {
  return fields.get(key);
}

/**
 * 将 legacy kebab-case、camelCase 以及 Reporting API 字段统一。
 * 非对象或完全无法识别为 CSP 报告的输入返回 null；缺字段不会编造值。
 */
export function normalizeCspReport(
  raw: unknown,
  source: CspSource = { line: null, path: '$' },
  id = 'report',
): NormalizedCspReport | null {
  if (!isRecord(raw)) return null;

  const fields = normalizeFields(raw);
  if (fields.size === 0) return null;

  const effectiveDirective = stringValue(readField(fields, 'effectiveDirective'));
  const violatedDirective = stringValue(readField(fields, 'violatedDirective'));
  const directive = effectiveDirective || violatedDirective;
  const blockedUri = stringValue(readField(fields, 'blockedUri'));
  const documentUrl = stringValue(readField(fields, 'documentUrl'));
  const sourceFile = stringValue(readField(fields, 'sourceFile'));
  const missingFields: CspMissingField[] = [];

  if (!directive) missingFields.push('directive');
  if (!blockedUri) missingFields.push('blockedUri');
  if (!documentUrl) missingFields.push('documentUrl');
  if (!sourceFile) missingFields.push('sourceFile');

  return {
    id,
    directive,
    effectiveDirective,
    violatedDirective,
    blockedUri,
    documentUrl,
    sourceFile,
    lineNumber: numberValue(readField(fields, 'lineNumber')),
    columnNumber: numberValue(readField(fields, 'columnNumber')),
    statusCode: numberValue(readField(fields, 'statusCode')),
    referrer: stringValue(readField(fields, 'referrer')),
    originalPolicy: stringValue(readField(fields, 'originalPolicy')),
    scriptSample: stringValue(readField(fields, 'scriptSample')),
    disposition: stringValue(readField(fields, 'disposition')),
    missingFields,
    source,
  };
}

interface ExtractedReport {
  body?: Record<string, unknown>;
  reason?: CspInvalidReason;
}

function extractReportBody(item: unknown): ExtractedReport {
  if (!isRecord(item)) return { reason: 'not-object' };

  if (Object.hasOwn(item, 'csp-report')) {
    const body = item['csp-report'];
    return isRecord(body)
      ? { body }
      : { reason: 'invalid-csp-report-envelope' };
  }

  const type = stringValue(item.type);
  if (Object.hasOwn(item, 'body') || type) {
    if (type && type !== 'csp-violation') return { reason: 'unsupported-type' };
    return isRecord(item.body) ? { body: item.body } : { reason: 'invalid-body' };
  }

  return { body: item };
}

function groupKey(report: NormalizedCspReport): string {
  return JSON.stringify([
    report.directive,
    report.blockedUri,
    report.documentUrl,
    report.sourceFile,
  ]);
}

/** 按指令、blocked URI、document URL 与 source file 聚合。 */
export function aggregateReports(
  reports: readonly NormalizedCspReport[],
): CspGroup[] {
  const groups = new Map<string, CspGroup>();
  const documentSets = new Map<string, Set<string>>();

  for (const report of reports) {
    const key = groupKey(report);
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      if (report.documentUrl) documentSets.get(key)?.add(report.documentUrl);
      continue;
    }

    const documents = new Set<string>();
    if (report.documentUrl) documents.add(report.documentUrl);
    documentSets.set(key, documents);
    groups.set(key, {
      key,
      directive: report.directive,
      blockedUri: report.blockedUri,
      documentUrl: report.documentUrl,
      sourceFile: report.sourceFile,
      count: 1,
      documentCount: documents.size,
      documents: [],
      sample: report,
    });
  }

  for (const [key, group] of groups) {
    const documents = [...(documentSets.get(key) ?? [])].sort();
    group.documents = documents;
    group.documentCount = documents.length;
  }

  return sortGroups([...groups.values()]);
}

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** 排序不修改原数组；计数为空时以稳定的分组键作为次序。 */
export function sortGroups(
  groups: readonly CspGroup[],
  sort: CspSort = DEFAULT_CSP_SORT,
): CspGroup[] {
  const direction = sort.order === 'ascend' ? 1 : -1;
  return [...groups].sort((left, right) => {
    let comparison = 0;
    if (sort.field === 'count') comparison = left.count - right.count;
    else if (sort.field === 'documentCount') {
      comparison = left.documentCount - right.documentCount;
    } else {
      comparison = compareText(left[sort.field], right[sort.field]);
    }

    if (comparison !== 0) return comparison * direction;
    return compareText(left.key, right.key);
  });
}

function selectedMatches(value: string, selected: string | undefined): boolean {
  const filter = selected ?? ALL_FILTER_VALUE;
  return filter === ALL_FILTER_VALUE || value === filter;
}

export function filterGroups(
  groups: readonly CspGroup[],
  filters: Partial<CspFilters> = {},
): CspGroup[] {
  const query = (filters.query ?? '').trim().toLocaleLowerCase();

  return groups.filter((group) => {
    if (!selectedMatches(group.directive, filters.directive)) return false;
    if (!selectedMatches(group.documentUrl, filters.document)) return false;

    if (query) {
      const haystack = [
        group.directive,
        group.blockedUri,
        group.documentUrl,
        group.sourceFile,
        ...group.documents,
        group.sample.effectiveDirective,
        group.sample.violatedDirective,
        group.sample.referrer,
        group.sample.originalPolicy,
        group.sample.scriptSample,
        group.sample.source.path,
        group.sample.source.line === null ? '' : String(group.sample.source.line),
      ]
        .join('\n')
        .toLocaleLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

function createEmptyAnalysis(emptyInput: boolean): CspAnalysis {
  return {
    total: 0,
    valid: 0,
    invalid: 0,
    groupCount: 0,
    groups: [],
    diagnostics: [],
    emptyInput,
  };
}

/**
 * 解析单条 legacy/CSP-report 包装、Reporting API 对象/数组、普通 JSON 数组或 NDJSON。
 * 无效项只进入诊断，不阻断其他有效项；不根据缺失时间生成时间字段。
 */
export function parseCspReports(input: string): CspAnalysis {
  if (input.trim() === '') return createEmptyAnalysis(true);

  let root: unknown;
  try {
    root = JSON.parse(input);
  } catch (error) {
    const lines = input.split(/\r?\n/);
    const nonBlankLines = lines
      .map((content, index) => ({ content: content.trim(), line: index + 1 }))
      .filter((entry) => entry.content !== '');

    if (nonBlankLines.length > 1) {
      return parseNdjson(lines);
    }

    const line = nonBlankLines[0]?.line ?? 1;
    const analysis = createEmptyAnalysis(false);
    analysis.total = 1;
    analysis.invalid = 1;
    analysis.diagnostics.push({
      id: 'diagnostic-1',
      severity: 'error',
      code: 'invalid-json',
      line,
      path: '$',
      detail: error instanceof Error ? error.message : String(error),
    });
    return analysis;
  }

  return parseJsonRoot(root);
}

function parseJsonRoot(root: unknown): CspAnalysis {
  const analysis = createEmptyAnalysis(false);
  const reports: NormalizedCspReport[] = [];
  let sequence = 0;

  const addDiagnostic = (diagnostic: Omit<CspDiagnostic, 'id'>) => {
    sequence += 1;
    analysis.diagnostics.push({ ...diagnostic, id: `diagnostic-${sequence}` });
  };

  const processItem = (item: unknown, source: CspSource) => {
    analysis.total += 1;
    const extracted = extractReportBody(item);
    if (!extracted.body) {
      analysis.invalid += 1;
      addDiagnostic({
        severity: 'error',
        code: 'invalid-item',
        line: source.line,
        path: source.path,
        reason: extracted.reason ?? 'invalid-body',
      });
      return;
    }

    analysis.valid += 1;
    const report = normalizeCspReport(
      extracted.body,
      source,
      `report-${analysis.total}`,
    );
    if (!report) {
      analysis.valid -= 1;
      analysis.invalid += 1;
      addDiagnostic({
        severity: 'error',
        code: 'invalid-item',
        line: source.line,
        path: source.path,
        reason: 'unrecognized-report',
      });
      return;
    }

    reports.push(report);
    if (report.missingFields.length > 0) {
      addDiagnostic({
        severity: 'warning',
        code: 'missing-fields',
        line: source.line,
        path: source.path,
        fields: report.missingFields,
      });
    }
  };

  if (Array.isArray(root)) {
    root.forEach((item, index) => {
      processItem(item, { line: null, path: `$[${index}]` });
    });
  } else {
    processItem(root, { line: 1, path: '$' });
  }

  analysis.groups = aggregateReports(reports);
  analysis.groupCount = analysis.groups.length;
  return analysis;
}

function parseNdjson(lines: readonly string[]): CspAnalysis {
  const analysis = createEmptyAnalysis(false);
  const reports: NormalizedCspReport[] = [];
  let sequence = 0;

  const addDiagnostic = (diagnostic: Omit<CspDiagnostic, 'id'>) => {
    sequence += 1;
    analysis.diagnostics.push({ ...diagnostic, id: `diagnostic-${sequence}` });
  };

  const processItem = (item: unknown, source: CspSource) => {
    analysis.total += 1;
    const extracted = extractReportBody(item);
    if (!extracted.body) {
      analysis.invalid += 1;
      addDiagnostic({
        severity: 'error',
        code: 'invalid-item',
        line: source.line,
        path: source.path,
        reason: extracted.reason ?? 'invalid-body',
      });
      return;
    }

    const report = normalizeCspReport(
      extracted.body,
      source,
      `report-${analysis.total}`,
    );
    if (!report) {
      analysis.invalid += 1;
      addDiagnostic({
        severity: 'error',
        code: 'invalid-item',
        line: source.line,
        path: source.path,
        reason: 'unrecognized-report',
      });
      return;
    }

    analysis.valid += 1;
    reports.push(report);
    if (report.missingFields.length > 0) {
      addDiagnostic({
        severity: 'warning',
        code: 'missing-fields',
        line: source.line,
        path: source.path,
        fields: report.missingFields,
      });
    }
  };

  lines.forEach((lineContent, lineIndex) => {
    if (lineContent.trim() === '') return;
    const line = lineIndex + 1;
    let parsed: unknown;
    try {
      parsed = JSON.parse(lineContent);
    } catch (error) {
      analysis.total += 1;
      analysis.invalid += 1;
      addDiagnostic({
        severity: 'error',
        code: 'invalid-json',
        line,
        path: '$',
        detail: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    if (Array.isArray(parsed)) {
      parsed.forEach((item, index) => {
        processItem(item, { line, path: `$[${index}]` });
      });
    } else {
      processItem(parsed, { line, path: '$' });
    }
  });

  analysis.groups = aggregateReports(reports);
  analysis.groupCount = analysis.groups.length;
  return analysis;
}

function csvCell(value: string | number): string {
  const string = String(value);
  return /[",\r\n]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string;
}

/** 导出当前筛选后的全部分组，不受表格分页和渲染上限影响。 */
export function groupsToCsv(groups: readonly CspGroup[]): string {
  const header = [
    'directive',
    'blockedUri',
    'documentUrl',
    'sourceFile',
    'count',
    'documentCount',
    'documents',
    'sampleLocation',
  ];
  const rows = groups.map((group) => [
    group.directive,
    group.blockedUri,
    group.documentUrl,
    group.sourceFile,
    group.count,
    group.documentCount,
    group.documents.join(' | '),
    group.sample.source.line === null
      ? group.sample.source.path
      : `line ${group.sample.source.line} ${group.sample.source.path}`,
  ]);
  return [header, ...rows]
    .map((row) => row.map((cell) => csvCell(cell)).join(','))
    .join('\r\n');
}

/** 结构化导出包含原始计数总览、筛选条件、分组、代表样本和诊断，不生成时间戳。 */
export function groupsToJson(
  analysis: CspAnalysis,
  groups: readonly CspGroup[] = analysis.groups,
  filters: Partial<CspFilters> = {},
): string {
  const normalizedFilters: Required<CspFilters> = {
    directive: filters.directive ?? ALL_FILTER_VALUE,
    document: filters.document ?? ALL_FILTER_VALUE,
    query: filters.query ?? '',
  };

  return JSON.stringify(
    {
      format: 'csp-violation-report-aggregator',
      version: 1,
      summary: {
        totalReports: analysis.total,
        validReports: analysis.valid,
        invalidReports: analysis.invalid,
        groupCount: analysis.groupCount,
      },
      filters: normalizedFilters,
      filtered: {
        groupCount: groups.length,
        reportCount: groups.reduce((sum, group) => sum + group.count, 0),
      },
      groups,
      diagnostics: analysis.diagnostics,
    },
    null,
    2,
  );
}
