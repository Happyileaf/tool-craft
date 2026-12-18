import { describe, expect, it } from 'vitest';
import {
  AUDIT_RENDER_LIMIT,
  CATEGORY_IDS,
  METRIC_IDS,
  auditMatchesFilters,
  filterAudits,
  formatScore,
  normalizeScore,
  parseLighthouseReport,
  reportToJson,
  reportToMarkdown,
  scoreToPercent,
  summarizeNodes,
  type AuditFilters,
  type LighthouseReport,
} from './report';

function makeReport() {
  const audit = (
    id: string,
    score: number | null,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    title: `Title ${id}`,
    score,
    displayValue: `${id} display`,
    numericValue: 123.456,
    ...extra,
  });

  return {
    fetchTime: '2026-12-18T08:00:00.000Z',
    finalUrl: 'https://example.com',
    categories: {
      performance: {
        score: 0.55,
        auditRefs: [
          { id: 'first-contentful-paint' },
          { id: 'largest-contentful-paint' },
          { id: 'unused-js' },
          { id: 'failed-audit' },
          { id: 'unknown-score' },
        ],
      },
      accessibility: {
        score: 0.92,
        auditRefs: [{ id: 'color-contrast' }],
      },
      'best-practices': { score: null, auditRefs: [] },
      seo: { score: 1, auditRefs: [] },
    },
    audits: {
      'first-contentful-paint': audit('first-contentful-paint', 0.8, {
        title: 'First Contentful Paint',
        displayValue: '1.8 s',
        numericValue: 1800,
      }),
      'largest-contentful-paint': audit('largest-contentful-paint', 0.4, {
        title: 'Largest Contentful Paint',
        displayValue: '4.2 s',
        numericValue: 4200,
      }),
      'total-blocking-time': audit('total-blocking-time', 0.7, {
        title: 'Total Blocking Time',
        displayValue: '300 ms',
        numericValue: 300,
      }),
      'cumulative-layout-shift': audit('cumulative-layout-shift', null, {
        title: 'Cumulative Layout Shift',
        displayValue: '0.25',
        numericValue: 0.25,
      }),
      'speed-index': audit('speed-index', 0.99, {
        title: 'Speed Index',
        displayValue: '2.1 s',
        numericValue: 2100,
      }),
      'unused-js': audit('unused-js', 0.5, {
        details: {
          items: [
            {
              node: {
                selector: 'script.app',
                snippet: '<script src="/app.js"></script>',
                nodeLabel: 'Application bundle',
              },
            },
          ],
        },
      }),
      'failed-audit': audit('failed-audit', 0, {
        details: {
          items: [
            {
              selector: 'img.hero',
              snippet: '<img src="hero.png">',
              nodeLabel: 'Hero image',
            },
          ],
        },
      }),
      'color-contrast': audit('color-contrast', 1),
      'unknown-score': audit('unknown-score', null, { scoreDisplayMode: 'informative' }),
      'missing-score': { id: 'missing-score', title: 'Missing score' },
      'not-an-audit': null,
    },
  };
}

function parse(input: unknown = makeReport()): LighthouseReport {
  const result = parseLighthouseReport(
    typeof input === 'string' ? input : JSON.stringify(input),
  );
  if (!result.ok) throw new Error(`${result.code}: ${result.error}`);
  return result.report;
}

describe('category and score mapping', () => {
  it('maps the five requested categories and converts scores to percentages', () => {
    const report = parse();
    expect(report.categories.map((category) => category.id)).toEqual(CATEGORY_IDS);
    expect(report.categories.map((category) => category.score)).toEqual([
      0.55, 0.92, null, 1, null,
    ]);
    expect(report.categories.map((category) => category.percent)).toEqual([
      55, 92, null, 100, null,
    ]);
    expect(report.categories[4]).toMatchObject({ id: 'pwa', exists: false });
    expect(formatScore(null)).toBe('—');
  });

  it('treats null, missing, non-finite and out-of-range scores as unknown', () => {
    expect(normalizeScore(null)).toBeNull();
    expect(normalizeScore(undefined)).toBeNull();
    expect(normalizeScore(Number.NaN)).toBeNull();
    expect(normalizeScore(Number.POSITIVE_INFINITY)).toBeNull();
    expect(normalizeScore(-0.01)).toBeNull();
    expect(normalizeScore(1.01)).toBeNull();
    expect(scoreToPercent(0.876)).toBe(88);
    expect(scoreToPercent(0)).toBe(0);
    expect(formatScore(0)).toBe('0');
  });

  it('maps all core metrics and keeps displayValue, numericValue and score', () => {
    const report = parse();
    expect(report.metrics.map((metric) => metric.id)).toEqual(METRIC_IDS);
    expect(report.metrics[0]).toMatchObject({
      displayValue: '1.8 s',
      numericValue: 1800,
      score: 0.8,
    });
    expect(report.metrics[1]).toMatchObject({
      displayValue: '4.2 s',
      numericValue: 4200,
      score: 0.4,
    });
    expect(report.metrics[3]).toMatchObject({
      displayValue: '0.25',
      numericValue: 0.25,
      score: null,
    });
  });

  it('does not invent missing metrics or audit values', () => {
    const report = parse({ categories: { seo: { score: 1 } }, audits: {} });
    expect(report.metrics).toHaveLength(5);
    for (const metric of report.metrics) {
      expect(metric.exists).toBe(false);
      expect(metric.displayValue).toBe('');
      expect(metric.numericValue).toBeNull();
      expect(metric.score).toBeNull();
    }
    expect(report.warnings).toContain('missing-audits');
  });
});

describe('audit filtering', () => {
  it('includes only known scores below 0.9 for low and below 0.5 for critical', () => {
    const report = parse();
    const low = filterAudits(report.audits, { score: 'low' });
    const critical = filterAudits(report.audits, { score: 'critical' });

    expect(low.map((audit) => audit.id)).toEqual([
      'first-contentful-paint',
      'largest-contentful-paint',
      'total-blocking-time',
      'unused-js',
      'failed-audit',
    ]);
    expect(critical.map((audit) => audit.id)).toEqual([
      'largest-contentful-paint',
      'failed-audit',
    ]);
    expect(filterAudits(report.audits, { score: 'low' }).some((audit) => audit.id === 'unknown-score')).toBe(false);
    expect(filterAudits(report.audits, { score: 'low' }).some((audit) => audit.id === 'missing-score')).toBe(false);
  });

  it('uses the strict 0.5 and 0.9 boundaries and supports all scores', () => {
    const report = parse({
      categories: {},
      audits: {
        exact05: { score: 0.5 },
        exact09: { score: 0.9 },
        justBelow09: { score: 0.89 },
        perfect: { score: 1 },
        unknown: { score: null },
      },
    });
    expect(filterAudits(report.audits, { score: 'critical' }).map((a) => a.id)).toEqual([]);
    expect(filterAudits(report.audits, { score: 'low' }).map((a) => a.id)).toEqual([
      'exact05', 'justBelow09',
    ]);
    expect(filterAudits(report.audits, { score: 'all' })).toHaveLength(5);
  });

  it('filters by category and searches id, title, display value and node text', () => {
    const report = parse();
    expect(filterAudits(report.audits, {
      score: 'all', category: 'accessibility',
    }).map((audit) => audit.id)).toEqual(['color-contrast']);

    expect(filterAudits(report.audits, {
      score: 'low', query: 'largest content',
    }).map((audit) => audit.id)).toEqual(['largest-contentful-paint']);
    expect(filterAudits(report.audits, {
      score: 'all', query: 'script.app',
    }).map((audit) => audit.id)).toEqual(['unused-js']);
    expect(filterAudits(report.audits, {
      score: 'all', query: 'HERO IMAGE',
    }).map((audit) => audit.id)).toEqual(['failed-audit']);
    expect(filterAudits(report.audits, {
      score: 'all', category: 'seo', query: 'contrast',
    })).toEqual([]);
  });

  it('exposes an individual predicate consistent with the selected filters', () => {
    const report = parse();
    const filters: AuditFilters = { score: 'critical', category: 'performance', query: 'img' };
    const match = report.audits.find((audit) => audit.id === 'failed-audit');
    expect(match).toBeDefined();
    expect(auditMatchesFilters(match!, filters)).toBe(true);
    expect(auditMatchesFilters(match!, { ...filters, query: 'nothing' })).toBe(false);
  });
});

describe('node summaries and rendering limits', () => {
  it('reads top-level and nested node fields and collapses whitespace', () => {
    const nodes = summarizeNodes({
      items: [
        {
          node: {
            selector: '  main > h1  ',
            snippet: '<h1>\n Hello\n</h1>',
            nodeLabel: 'Main heading',
          },
        },
        { selector: 'img', snippet: '<img>', nodeLabel: 'Image' },
      ],
    });
    expect(nodes).toEqual([
      {
        selector: 'main > h1',
        snippet: '<h1>\n Hello\n</h1>',
        nodeLabel: 'Main heading',
      },
      { selector: 'img', snippet: '<img>', nodeLabel: 'Image' },
    ]);
  });

  it('skips invalid items and limits nodes and scanned detail items', () => {
    const items = Array.from({ length: 35 }, (_, index) => ({
      node: { selector: `.node-${index}`, snippet: `<div>${index}</div>` },
    }));
    expect(summarizeNodes({ items })).toHaveLength(3);

    const lateOnly = summarizeNodes({ items: [null, ...items] });
    expect(lateOnly.map((node) => node.selector)).toEqual([
      '.node-0', '.node-1', '.node-2',
    ]);

    const beyondScanLimit = summarizeNodes({
      items: [...Array.from({ length: 31 }, () => null), items[0]],
    });
    expect(beyondScanLimit).toEqual([]);
    expect(AUDIT_RENDER_LIMIT).toBe(100);
  });
});

describe('invalid and incomplete reports', () => {
  it('returns errors for empty input, invalid JSON, non-object roots and empty reports', () => {
    expect(parseLighthouseReport('   ')).toMatchObject({ ok: false, code: 'empty-input' });
    const invalidJson = parseLighthouseReport('{not json');
    expect(invalidJson.ok).toBe(false);
    if (!invalidJson.ok) {
      expect(invalidJson.code).toBe('invalid-json');
      expect(invalidJson.detail).toBeTruthy();
    }
    expect(parseLighthouseReport('[]')).toMatchObject({ ok: false, code: 'invalid-root' });
    expect(parseLighthouseReport('null')).toMatchObject({ ok: false, code: 'invalid-root' });
    expect(parseLighthouseReport('{}')).toMatchObject({ ok: false, code: 'empty-report' });
    expect(parseLighthouseReport({ categories: {}, audits: {} })).toMatchObject({
      ok: false, code: 'empty-report',
    });
  });

  it('warns separately for missing standard categories and missing audits', () => {
    const noCategories = parse({ audits: { seo: { title: 'SEO', score: 1 } } });
    expect(noCategories.warnings).toContain('missing-categories');
    expect(noCategories.warnings).not.toContain('missing-audits');

    const noAudits = parse({ categories: { performance: { score: 0.8 } } });
    expect(noAudits.warnings).toContain('missing-audits');
    expect(noAudits.warnings).not.toContain('missing-categories');
  });
});

describe('exports', () => {
  it('exports Markdown category scores, metrics, audit values and node summaries', () => {
    const report = parse();
    const audits = filterAudits(report.audits, { score: 'low' });
    const markdown = reportToMarkdown(report, audits);

    expect(markdown).toContain('# Lighthouse 报告摘要');
    expect(markdown).toContain('| 性能 | 55% |');
    expect(markdown).toContain('| 最佳实践 | 未知 |');
    expect(markdown).toContain('首次内容绘制（FCP）');
    expect(markdown).toContain('80% (0.8)');
    expect(markdown).toContain('1.8 s');
    expect(markdown).toContain('### Largest Contentful Paint');
    expect(markdown).toContain('### Title unused-js');
    expect(markdown).toContain('script.app');
    expect(markdown).toContain('<script src="/app.js"></script>');
    expect(markdown).not.toContain('### Title fcp');
    expect(markdown.endsWith('\n')).toBe(true);
  });

  it('supports English and safely escapes Markdown table and heading text', () => {
    const report = parse({
      categories: { performance: { score: 0.2, auditRefs: [{ id: 'pipe' }] } },
      audits: {
        pipe: {
          title: 'A | B\nNext',
          score: 0.2,
          displayValue: '1 | 2',
          details: { items: [{ selector: 'x|y', snippet: '<b>x</b>' }] },
        },
      },
    });
    const markdown = reportToMarkdown(report, report.audits, 'en');
    expect(markdown).toContain('# Lighthouse Report Summary');
    expect(markdown).toContain('| Performance | 20% |');
    expect(markdown).toContain('A \\| B Next');
    expect(markdown).toContain('1 \\| 2');
    expect(markdown).toContain('x\\|y');
  });

  it('exports an empty filtered Markdown result and structured JSON', () => {
    const report = parse();
    const markdown = reportToMarkdown(report, [], 'en');
    expect(markdown).toContain('No audits match the current filters.');

    const json = reportToJson(report, []);
    const exported = JSON.parse(json) as {
      format: string;
      categories: unknown[];
      metrics: unknown[];
      audits: unknown[];
      totalAudits: number;
    };
    expect(exported.format).toBe('lighthouse-report-summary');
    expect(exported.categories).toHaveLength(5);
    expect(exported.metrics).toHaveLength(5);
    expect(exported.audits).toEqual([]);
    expect(exported.totalAudits).toBe(10);
  });
});
