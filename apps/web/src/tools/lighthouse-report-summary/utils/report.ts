export const CATEGORY_IDS = [
  'performance',
  'accessibility',
  'best-practices',
  'seo',
  'pwa',
] as const;

export const METRIC_IDS = [
  'first-contentful-paint',
  'largest-contentful-paint',
  'total-blocking-time',
  'cumulative-layout-shift',
  'speed-index',
] as const;

export const SCORE_FILTERS = ['critical', 'low', 'all'] as const;

export const AUDIT_RENDER_LIMIT = 100;
export const NODES_PER_AUDIT_LIMIT = 3;
export const AUDIT_ITEM_SCAN_LIMIT = 30;

export type CategoryId = (typeof CATEGORY_IDS)[number];
export type MetricId = (typeof METRIC_IDS)[number];
export type ScoreFilter = (typeof SCORE_FILTERS)[number];
export type CategoryFilter = CategoryId | 'all';
export type ReportLanguage = 'zh' | 'en';
export type ReportWarningCode = 'missing-categories' | 'missing-audits';
export type ReportErrorCode =
  | 'empty-input'
  | 'invalid-json'
  | 'invalid-root'
  | 'empty-report';

export interface LocalizedText {
  zh: string;
  en: string;
}

export interface LighthouseCategory {
  id: CategoryId;
  exists: boolean;
  score: number | null;
  percent: number | null;
  auditIds: string[];
}

export interface CoreMetric {
  id: MetricId;
  exists: boolean;
  title: string;
  displayValue: string;
  numericValue: number | null;
  score: number | null;
}

export interface AuditNodeSummary {
  selector: string;
  snippet: string;
  nodeLabel: string;
}

export interface LighthouseAudit {
  id: string;
  title: string;
  score: number | null;
  displayValue: string;
  numericValue: number | null;
  categories: CategoryId[];
  nodes: AuditNodeSummary[];
}

export interface LighthouseReport {
  fetchTime: string;
  finalUrl: string;
  categories: LighthouseCategory[];
  metrics: CoreMetric[];
  audits: LighthouseAudit[];
  warnings: ReportWarningCode[];
  totalAudits: number;
  lowScoreAudits: number;
}

export interface AuditFilters {
  score: ScoreFilter;
  category: CategoryFilter;
  query: string;
}

export type ParseLighthouseResult =
  | { ok: true; report: LighthouseReport }
  | {
      ok: false;
      code: ReportErrorCode;
      error: string;
      detail?: string;
    };

export interface WorkerRequest {
  id: number;
  input: string;
}

export interface WorkerResponse {
  id: number;
  result?: ParseLighthouseResult;
  error?: string;
}

export const CATEGORY_NAMES: Record<CategoryId, LocalizedText> = {
  performance: { zh: '性能', en: 'Performance' },
  accessibility: { zh: '无障碍', en: 'Accessibility' },
  'best-practices': { zh: '最佳实践', en: 'Best Practices' },
  seo: { zh: 'SEO', en: 'SEO' },
  pwa: { zh: 'PWA', en: 'PWA' },
};

export const METRIC_NAMES: Record<MetricId, LocalizedText> = {
  'first-contentful-paint': {
    zh: '首次内容绘制（FCP）',
    en: 'First Contentful Paint (FCP)',
  },
  'largest-contentful-paint': {
    zh: '最大内容绘制（LCP）',
    en: 'Largest Contentful Paint (LCP)',
  },
  'total-blocking-time': {
    zh: '总阻塞时间（TBT）',
    en: 'Total Blocking Time (TBT)',
  },
  'cumulative-layout-shift': {
    zh: '累积布局偏移（CLS）',
    en: 'Cumulative Layout Shift (CLS)',
  },
  'speed-index': { zh: '速度指数（SI）', en: 'Speed Index (SI)' },
};

export const DEFAULT_AUDIT_FILTERS: AuditFilters = {
  score: 'low',
  category: 'all',
  query: '',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 将 Lighthouse 的 0–1 score 规范化；null、缺失和越界值均为未知。 */
export function normalizeScore(value: unknown): number | null {
  const score = finiteNumber(value);
  return score !== null && score >= 0 && score <= 1 ? score : null;
}

/** 转换为四舍五入后的百分制整数；未知分数保持 null。 */
export function scoreToPercent(score: number | null): number | null {
  const normalized = normalizeScore(score);
  return normalized === null ? null : Math.round(normalized * 100);
}

export function formatScore(score: number | null): string {
  const percent = scoreToPercent(score);
  return percent === null ? '—' : String(percent);
}

export function formatRawScore(score: number | null): string {
  const normalized = normalizeScore(score);
  return normalized === null ? '—' : String(normalized);
}

export function formatScoreWithRaw(score: number | null): string {
  if (score === null) return formatScore(null);
  return `${formatScore(score)}% (${formatRawScore(score)})`;
}

export function formatNumericValue(value: number | null): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value);
}

function truncate(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function compactText(value: unknown, maxLength: number): string {
  return truncate(text(value).replace(/\s+/g, ' ').trim(), maxLength);
}

function snippetText(value: unknown): string {
  return truncate(text(value).trim(), 300);
}

/** 从 details.items 的常见节点结构中提取有限摘要，不解析或执行 HTML。 */
export function summarizeNodes(
  details: unknown,
  limit = NODES_PER_AUDIT_LIMIT,
): AuditNodeSummary[] {
  if (!isRecord(details) || !Array.isArray(details.items) || limit <= 0) return [];

  const nodes: AuditNodeSummary[] = [];
  const items = details.items.slice(0, AUDIT_ITEM_SCAN_LIMIT);

  for (const item of items) {
    if (!isRecord(item)) continue;
    const nestedNode = isRecord(item.node) ? item.node : null;
    const selector = compactText(
      item.selector ?? nestedNode?.selector,
      240,
    );
    const snippet = snippetText(item.snippet ?? nestedNode?.snippet);
    const nodeLabel = compactText(
      item.nodeLabel ?? nestedNode?.nodeLabel ?? item.label,
      160,
    );

    if (!selector && !snippet && !nodeLabel) continue;
    nodes.push({ selector, snippet, nodeLabel });
    if (nodes.length >= limit) break;
  }

  return nodes;
}

function buildCategories(rawCategories: unknown): {
  categories: LighthouseCategory[];
  auditCategories: Map<string, CategoryId[]>;
} {
  const categoryObject = isRecord(rawCategories) ? rawCategories : {};
  const auditCategories = new Map<string, CategoryId[]>();

  const categories = CATEGORY_IDS.map((id) => {
    const rawCategory = categoryObject[id];
    const category = isRecord(rawCategory) ? rawCategory : null;
    const auditIds: string[] = [];

    if (category && Array.isArray(category.auditRefs)) {
      for (const ref of category.auditRefs) {
        if (!isRecord(ref)) continue;
        const auditId = text(ref.id).trim();
        if (!auditId) continue;
        auditIds.push(auditId);
        const associated = auditCategories.get(auditId) ?? [];
        if (!associated.includes(id)) associated.push(id);
        auditCategories.set(auditId, associated);
      }
    }

    const score = normalizeScore(category?.score);
    return {
      id,
      exists: category !== null,
      score,
      percent: scoreToPercent(score),
      auditIds,
    };
  });

  return { categories, auditCategories };
}

function buildMetrics(rawAudits: Record<string, unknown>): CoreMetric[] {
  return METRIC_IDS.map((id) => {
    const rawAudit = rawAudits[id];
    const audit = isRecord(rawAudit) ? rawAudit : null;
    return {
      id,
      exists: audit !== null,
      title: compactText(audit?.title, 200),
      displayValue: compactText(audit?.displayValue, 200),
      numericValue: finiteNumber(audit?.numericValue),
      score: normalizeScore(audit?.score),
    };
  });
}

function buildAudits(
  rawAudits: Record<string, unknown>,
  auditCategories: Map<string, CategoryId[]>,
): LighthouseAudit[] {
  const audits: LighthouseAudit[] = [];

  for (const [auditId, rawAudit] of Object.entries(rawAudits)) {
    if (!isRecord(rawAudit)) continue;
    const id = auditId.trim() || text(rawAudit.id).trim();
    if (!id) continue;

    audits.push({
      id,
      title: compactText(rawAudit.title, 300) || id,
      score: normalizeScore(rawAudit.score),
      displayValue: compactText(rawAudit.displayValue, 200),
      numericValue: finiteNumber(rawAudit.numericValue),
      categories: [...(auditCategories.get(auditId) ?? [])],
      nodes: summarizeNodes(rawAudit.details),
    });
  }

  return audits;
}

/** 解析 Lighthouse 报告；只提取摘要，不执行审计或修复建议。 */
export function parseLighthouseReport(input: string | unknown): ParseLighthouseResult {
  let raw: unknown = input;
  let detail: string | undefined;

  if (typeof input === 'string') {
    if (!input.trim()) {
      return { ok: false, code: 'empty-input', error: 'Please paste a Lighthouse JSON report.' };
    }
    try {
      raw = JSON.parse(input);
    } catch (error) {
      detail = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        code: 'invalid-json',
        error: 'The report is not valid JSON.',
        detail,
      };
    }
  }

  if (!isRecord(raw)) {
    return {
      ok: false,
      code: 'invalid-root',
      error: 'The Lighthouse report root must be a JSON object.',
    };
  }

  const rawCategories = isRecord(raw.categories) ? raw.categories : {};
  const rawAudits = isRecord(raw.audits) ? raw.audits : {};
  if (Object.keys(rawCategories).length === 0 && Object.keys(rawAudits).length === 0) {
    return {
      ok: false,
      code: 'empty-report',
      error: 'No categories or audits were found in this report.',
    };
  }

  const { categories, auditCategories } = buildCategories(raw.categories);
  const metrics = buildMetrics(rawAudits);
  const audits = buildAudits(rawAudits, auditCategories);
  const warnings: ReportWarningCode[] = [];

  if (!categories.some((category) => category.exists)) warnings.push('missing-categories');
  if (audits.length === 0) warnings.push('missing-audits');

  return {
    ok: true,
    report: {
      fetchTime: text(raw.fetchTime).trim(),
      finalUrl: text(raw.finalUrl ?? raw.url).trim(),
      categories,
      metrics,
      audits,
      warnings,
      totalAudits: audits.length,
      lowScoreAudits: audits.filter(
        (audit) => audit.score !== null && audit.score < 0.9,
      ).length,
    },
  };
}

export function auditMatchesFilters(
  audit: LighthouseAudit,
  filters: Partial<AuditFilters> = {},
): boolean {
  const score = filters.score ?? DEFAULT_AUDIT_FILTERS.score;
  const category = filters.category ?? DEFAULT_AUDIT_FILTERS.category;
  const query = (filters.query ?? '').trim().toLocaleLowerCase();

  if (score === 'critical' && !(audit.score !== null && audit.score < 0.5)) {
    return false;
  }
  if (score === 'low' && !(audit.score !== null && audit.score < 0.9)) {
    return false;
  }
  if (category !== 'all' && !audit.categories.includes(category)) return false;

  if (query) {
    const haystack = [
      audit.id,
      audit.title,
      audit.displayValue,
      audit.numericValue === null ? '' : String(audit.numericValue),
      ...audit.categories,
      ...audit.nodes.flatMap((node) => [
        node.selector,
        node.snippet,
        node.nodeLabel,
      ]),
    ]
      .join('\n')
      .toLocaleLowerCase();
    if (!haystack.includes(query)) return false;
  }

  return true;
}

export function filterAudits(
  audits: readonly LighthouseAudit[],
  filters: Partial<AuditFilters> = {},
): LighthouseAudit[] {
  return audits.filter((audit) => auditMatchesFilters(audit, filters));
}

function escapeMarkdown(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function displayOrDash(value: string): string {
  return value || '—';
}

/** 导出当前筛选后的审计；文本会转义表格竖线并折叠换行。 */
export function reportToMarkdown(
  report: LighthouseReport,
  audits: readonly LighthouseAudit[] = report.audits,
  language: ReportLanguage = 'zh',
): string {
  const en = language === 'en';
  const lines: string[] = [
    en ? '# Lighthouse Report Summary' : '# Lighthouse 报告摘要',
    '',
  ];

  if (report.finalUrl) lines.push(`- URL: ${escapeMarkdown(report.finalUrl)}`);
  if (report.fetchTime) lines.push(`- ${en ? 'Fetched' : '生成时间'}: ${escapeMarkdown(report.fetchTime)}`);
  lines.push(
    `- ${en ? 'Audits shown' : '审计数量'}: ${audits.length} / ${report.totalAudits}`,
    '',
    `## ${en ? 'Categories' : '类别评分'}`,
    '',
    `| ${en ? 'Category' : '类别'} | ${en ? 'Score' : '分数'} |`,
    '| --- | ---: |',
  );

  for (const category of report.categories) {
    const name = CATEGORY_NAMES[category.id][language];
    const score = category.percent === null
      ? (en ? 'Unknown' : '未知')
      : `${category.percent}%`;
    lines.push(`| ${name} | ${score} |`);
  }

  lines.push(
    '',
    `## ${en ? 'Core metrics' : '核心指标'}`,
    '',
    `| ${en ? 'Metric' : '指标'} | ${en ? 'Score' : '评分'} | ${en ? 'Display value' : '显示值'} | ${en ? 'Numeric value' : '数值'} |`,
    '| --- | ---: | --- | ---: |',
  );

  for (const metric of report.metrics) {
    const score = formatScoreWithRaw(metric.score);
    lines.push(
      `| ${METRIC_NAMES[metric.id][language]} | ${score} | ${escapeMarkdown(displayOrDash(metric.displayValue))} | ${formatNumericValue(metric.numericValue)} |`,
    );
  }

  lines.push(
    '',
    `## ${en ? 'Audits' : '审计明细'}`,
    '',
  );

  if (audits.length === 0) {
    lines.push(en ? 'No audits match the current filters.' : '没有符合当前筛选条件的审计。', '');
    return lines.join('\n');
  }

  for (const audit of audits) {
    const categories = audit.categories
      .map((id) => CATEGORY_NAMES[id][language])
      .join(', ') || '—';
    lines.push(
      `### ${escapeMarkdown(audit.title)}`,
      '',
      `- ID: ${escapeMarkdown(audit.id)}`,
      `- ${en ? 'Score' : '评分'}: ${formatScoreWithRaw(audit.score)}`,
      `- ${en ? 'Categories' : '关联类别'}: ${categories}`,
      `- ${en ? 'Display value' : '显示值'}: ${escapeMarkdown(displayOrDash(audit.displayValue))}`,
      `- ${en ? 'Numeric value' : '数值'}: ${formatNumericValue(audit.numericValue)}`,
    );

    if (audit.nodes.length > 0) {
      lines.push(`- ${en ? 'Node summaries' : '节点摘要'}:`);
      for (const node of audit.nodes) {
        const summary = [node.selector, node.nodeLabel, node.snippet]
          .filter(Boolean)
          .join(' · ');
        lines.push(`  - ${escapeMarkdown(summary)}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

/** 复制结构化摘要而非原始报告，避免把未展示的 details 一并写入剪贴板。 */
export function reportToJson(
  report: LighthouseReport,
  audits: readonly LighthouseAudit[] = report.audits,
): string {
  return JSON.stringify(
    {
      format: 'lighthouse-report-summary',
      version: 1,
      fetchTime: report.fetchTime,
      finalUrl: report.finalUrl,
      categories: report.categories,
      metrics: report.metrics,
      audits,
      warnings: report.warnings,
      totalAudits: report.totalAudits,
      lowScoreAudits: report.lowScoreAudits,
    },
    null,
    2,
  );
}
