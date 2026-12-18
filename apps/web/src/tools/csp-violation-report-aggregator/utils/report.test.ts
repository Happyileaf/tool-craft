import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../sample';
import {
  ALL_FILTER_VALUE,
  MISSING_FILTER_VALUE,
  aggregateReports,
  filterGroups,
  groupsToCsv,
  groupsToJson,
  normalizeCspReport,
  parseCspReports,
  sortGroups,
} from './report';
import type { NormalizedCspReport } from './report';

function legacyReport(overrides: Record<string, unknown> = {}) {
  return {
    'document-uri': 'https://example.com/page',
    'effective-directive': 'script-src',
    'violated-directive': "script-src 'self'",
    'blocked-uri': 'https://cdn.example.net/a.js',
    'source-file': 'https://example.com/page',
    'line-number': 12,
    'column-number': 4,
    'status-code': 200,
    ...overrides,
  };
}

function camelReport(overrides: Record<string, unknown> = {}) {
  return {
    documentURL: 'https://example.com/page',
    effectiveDirective: 'script-src',
    violatedDirective: "script-src 'self'",
    blockedURI: 'https://cdn.example.net/a.js',
    sourceFile: 'https://example.com/page',
    lineNumber: 12,
    columnNumber: 4,
    statusCode: 200,
    ...overrides,
  };
}

function normalized(
  overrides: Partial<NormalizedCspReport> = {},
): NormalizedCspReport {
  const report = normalizeCspReport(camelReport())!;
  return { ...report, ...overrides };
}

describe('parseCspReports input formats', () => {
  it('parses a single legacy csp-report envelope', () => {
    const result = parseCspReports(JSON.stringify({ 'csp-report': legacyReport() }));
    expect(result.total).toBe(1);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
    expect(result.groups[0]).toMatchObject({
      directive: 'script-src',
      blockedUri: 'https://cdn.example.net/a.js',
      documentUrl: 'https://example.com/page',
      sourceFile: 'https://example.com/page',
      count: 1,
    });
  });

  it('parses a direct report object', () => {
    const result = parseCspReports(JSON.stringify(legacyReport()));
    expect(result.valid).toBe(1);
    expect(result.groups[0]?.sample.violatedDirective).toBe("script-src 'self'");
    expect(result.diagnostics).toHaveLength(0);
  });

  it('parses a Reporting API array with csp-violation entries', () => {
    const input = [
      { type: 'csp-violation', body: camelReport() },
      { type: 'csp-violation', body: camelReport({ blockedURI: 'https://cdn.example.net/b.js' }) },
    ];
    const result = parseCspReports(JSON.stringify(input));
    expect(result.total).toBe(2);
    expect(result.valid).toBe(2);
    expect(result.groupCount).toBe(2);
  });

  it('parses one Reporting API object', () => {
    const result = parseCspReports(
      JSON.stringify({ type: 'csp-violation', body: camelReport() }),
    );
    expect(result.valid).toBe(1);
    expect(result.groups[0]?.sample.documentUrl).toBe('https://example.com/page');
  });

  it('parses a plain JSON array and keeps item paths for invalid entries', () => {
    const result = parseCspReports(
      JSON.stringify([legacyReport(), 42, { unrelated: true }]),
    );
    expect(result.total).toBe(3);
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(2);
    expect(result.diagnostics[0]).toMatchObject({ path: '$[1]', reason: 'not-object' });
    expect(result.diagnostics[1]).toMatchObject({
      path: '$[2]',
      reason: 'unrecognized-report',
    });
  });

  it('parses NDJSON and continues after malformed lines', () => {
    const ndjson = [
      JSON.stringify(legacyReport()),
      '{broken json',
      JSON.stringify({ type: 'csp-violation', body: camelReport() }),
      'null',
    ].join('\n');
    const result = parseCspReports(ndjson);
    expect(result.total).toBe(4);
    expect(result.valid).toBe(2);
    expect(result.invalid).toBe(2);
    expect(result.groups[0]?.count).toBe(2);
    expect(result.diagnostics[0]).toMatchObject({ code: 'invalid-json', line: 2 });
    expect(result.diagnostics[1]).toMatchObject({ line: 4, path: '$' });
  });

  it('accepts JSON arrays written over multiple lines and skips blank NDJSON lines', () => {
    const prettyArray = JSON.stringify([legacyReport(), camelReport()], null, 2);
    expect(parseCspReports(prettyArray).valid).toBe(2);

    const ndjson = `\n${JSON.stringify(legacyReport())}\n  \n${JSON.stringify(camelReport())}\n`;
    const result = parseCspReports(ndjson);
    expect(result.total).toBe(2);
    expect(result.invalid).toBe(0);
  });
});

describe('normalization and diagnostics', () => {
  it('normalizes legacy kebab-case and camelCase to the same aggregation fields', () => {
    const legacy = normalizeCspReport(legacyReport())!;
    const camel = normalizeCspReport(camelReport())!;
    expect(legacy).toMatchObject({
      effectiveDirective: camel.effectiveDirective,
      violatedDirective: camel.violatedDirective,
      blockedUri: camel.blockedUri,
      documentUrl: camel.documentUrl,
      sourceFile: camel.sourceFile,
      lineNumber: 12,
      columnNumber: 4,
      statusCode: 200,
    });
    expect(aggregateReports([legacy, camel])[0]?.count).toBe(2);
  });

  it('normalizes alternate URI casing and numeric strings', () => {
    const report = normalizeCspReport({
      'document-uri': 'https://example.com/alt',
      'blocked-url': 'https://cdn.example.net/alt.js',
      'source-file': 'app.js',
      'violated-directive': 'img-src',
      'line-number': '88',
      'column-number': '9',
      'status-code': '200',
    })!;
    expect(report.directive).toBe('img-src');
    expect(report.blockedUri).toBe('https://cdn.example.net/alt.js');
    expect(report.lineNumber).toBe(88);
    expect(report.columnNumber).toBe(9);
    expect(report.statusCode).toBe(200);
  });

  it('falls back to violated directive and leaves missing values empty', () => {
    const report = normalizeCspReport({
      'violated-directive': "object-src 'none'",
      'blocked-uri': 'https://example.com/object.swf',
    })!;
    expect(report.directive).toBe("object-src 'none'");
    expect(report.effectiveDirective).toBe('');
    expect(report.documentUrl).toBe('');
    expect(report.sourceFile).toBe('');
    expect(report.missingFields).toEqual(['documentUrl', 'sourceFile']);
  });

  it('emits missing-field warnings but keeps the report valid without inventing data', () => {
    const result = parseCspReports(JSON.stringify({ 'blocked-uri': 'https://cdn.example.net/x' }));
    expect(result.valid).toBe(1);
    expect(result.invalid).toBe(0);
    expect(result.groups[0]).toMatchObject({ directive: '', documentUrl: '', sourceFile: '' });
    expect(result.groups[0]?.sample.lineNumber).toBeNull();
    expect(result.diagnostics[0]).toMatchObject({
      severity: 'warning',
      code: 'missing-fields',
      fields: ['directive', 'documentUrl', 'sourceFile'],
    });
  });

  it('rejects malformed wrappers, unsupported Reporting API types, and unknown objects', () => {
    const result = parseCspReports(JSON.stringify([
      { 'csp-report': 'not-object' },
      { type: 'network-error', body: {} },
      { type: 'csp-violation' },
      { foo: 'bar' },
    ]));
    expect(result.valid).toBe(0);
    expect(result.invalid).toBe(4);
    expect(result.diagnostics.map((item) => item.reason)).toEqual([
      'invalid-csp-report-envelope',
      'unsupported-type',
      'invalid-body',
      'unrecognized-report',
    ]);
  });

  it('reports invalid JSON and its line without throwing', () => {
    const single = parseCspReports('{"csp-report":');
    expect(single).toMatchObject({ total: 1, valid: 0, invalid: 1, emptyInput: false });
    expect(single.diagnostics[0]?.code).toBe('invalid-json');

    const multiple = parseCspReports('{bad}\n{also bad}');
    expect(multiple.total).toBe(2);
    expect(multiple.invalid).toBe(2);
    expect(multiple.diagnostics.map((item) => item.line)).toEqual([1, 2]);
  });

  it('treats empty and whitespace-only input as empty', () => {
    for (const input of ['', '   \n\t']) {
      expect(parseCspReports(input)).toMatchObject({
        total: 0,
        valid: 0,
        invalid: 0,
        groupCount: 0,
        emptyInput: true,
      });
    }
  });
});

describe('aggregation filtering sorting and exports', () => {
  const first = normalized({
    directive: 'script-src',
    blockedUri: 'https://cdn.example.net/a.js',
    documentUrl: 'https://example.com/a',
    sourceFile: 'a.js',
  });
  const second = normalized({
    id: 'r2',
    directive: 'script-src',
    blockedUri: 'https://cdn.example.net/a.js',
    documentUrl: 'https://example.com/a',
    sourceFile: 'a.js',
  });
  it('counts duplicate reports once and uses representative samples only for display', () => {
    const groups = aggregateReports([first, second]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.count).toBe(2);
    expect(groups[0]?.documentCount).toBe(1);
    expect(groups[0]?.documents).toEqual(['https://example.com/a']);
    expect(groups[0]?.sample.id).toBe(first.id);
  });

  it('keeps different document or source dimensions in separate groups', () => {
    const differentDocument = normalized({
      id: 'r4',
      documentUrl: 'https://example.com/other',
    });
    const differentSource = normalized({ id: 'r5', sourceFile: 'other.js' });
    const groups = aggregateReports([first, differentDocument, differentSource]);
    expect(groups).toHaveLength(3);
    expect(groups.map((group) => group.count)).toEqual([1, 1, 1]);
  });

  it('filters by directive, exact document, and free-text search', () => {
    const thirdReport = normalizeCspReport(camelReport({
      effectiveDirective: 'img-src',
      blockedURI: 'https://img.example.net/a.png',
      documentURL: 'https://example.com/b',
      sourceFile: 'b.js',
    }))!;
    const groups = aggregateReports([first, thirdReport]);

    expect(filterGroups(groups, { directive: 'img-src' })).toHaveLength(1);
    expect(filterGroups(groups, { document: 'https://example.com/b' })[0]?.directive).toBe('img-src');
    expect(filterGroups(groups, { query: 'A.PNG' })).toHaveLength(1);
    expect(filterGroups(groups, { query: 'b.js' })).toHaveLength(1);
    expect(filterGroups(groups, { query: 'not-present' })).toHaveLength(0);
    expect(filterGroups(groups, {
      directive: ALL_FILTER_VALUE,
      document: ALL_FILTER_VALUE,
      query: '',
    })).toHaveLength(2);
  });

  it('filters explicit missing values without conflating them with all', () => {
    const missing = normalized({ directive: '', documentUrl: '' });
    const groups = aggregateReports([first, missing]);
    expect(filterGroups(groups, { directive: MISSING_FILTER_VALUE })).toHaveLength(1);
    expect(filterGroups(groups, { document: MISSING_FILTER_VALUE })).toHaveLength(1);
    expect(filterGroups(groups, { directive: 'script-src' })).toHaveLength(1);
  });

  it('sorts by count and text without mutating the source array', () => {
    const low = normalized({ id: 'low', directive: 'img-src' });
    const high1 = normalized({ id: 'h1' });
    const high2 = normalized({ id: 'h2' });
    const groups = aggregateReports([low, high1, high2]);
    const original = [...groups];
    const descending = sortGroups(groups, { field: 'count', order: 'descend' });
    expect(descending[0]?.count).toBe(2);
    expect(groups).toEqual(original);
    expect(sortGroups(groups, { field: 'count', order: 'ascend' })[0]?.count).toBe(1);
    expect(sortGroups(groups, { field: 'directive', order: 'ascend' })[0]?.directive).toBe('img-src');
  });

  it('exports CSV with escaping and all group columns', () => {
    const report = normalized({
      directive: "script-src 'self'",
      blockedUri: 'https://cdn.example.net/a.js?x=1,2',
      documentUrl: 'https://example.com/"quoted"',
      sourceFile: 'a.js',
      source: { line: 7, path: '$[0]' },
    });
    const csv = groupsToCsv(aggregateReports([report]));
    expect(csv.split('\r\n')[0]).toBe(
      'directive,blockedUri,documentUrl,sourceFile,count,documentCount,documents,sampleLocation',
    );
    expect(csv).toContain('"https://cdn.example.net/a.js?x=1,2"');
    expect(csv).toContain('"https://example.com/""quoted"""');
    expect(csv).toContain('line 7 $[0]');
  });

  it('exports filtered JSON with totals, filters, groups, samples, and diagnostics', () => {
    const analysis = parseCspReports(JSON.stringify([
      camelReport(),
      camelReport({ effectiveDirective: 'img-src', blockedURI: 'https://img.example.net/a.png' }),
      null,
    ]));
    const filtered = filterGroups(analysis.groups, { directive: 'img-src' });
    const exported = JSON.parse(groupsToJson(analysis, filtered, { directive: 'img-src' }));
    expect(exported.summary).toEqual({ totalReports: 3, validReports: 2, invalidReports: 1, groupCount: 2 });
    expect(exported.filters.directive).toBe('img-src');
    expect(exported.filtered).toEqual({ groupCount: 1, reportCount: 1 });
    expect(exported.groups).toHaveLength(1);
    expect(exported.groups[0].sample).toBeDefined();
    expect(exported.diagnostics).toHaveLength(1);
    expect(exported.generatedAt).toBeUndefined();
  });

  it('keeps the built-in sample parseable and internally consistent', () => {
    const result = parseCspReports(DEFAULT_SAMPLE_INPUT);
    expect(result.total).toBe(6);
    expect(result.valid).toBe(5);
    expect(result.invalid).toBe(1);
    expect(result.groupCount).toBe(4);
    expect(result.groups.reduce((sum, group) => sum + group.count, 0)).toBe(result.valid);
    expect(result.diagnostics.some((item) => item.code === 'missing-fields')).toBe(true);
  });
});
