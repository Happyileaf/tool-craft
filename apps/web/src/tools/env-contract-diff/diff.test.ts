import { describe, expect, it } from 'vitest';
import { analyzeEnvContract, filterEnvIssues } from './diff';

function issue(report: ReturnType<typeof analyzeEnvContract>, key: string, status: string) {
  return report.issues.find((item) => item.key === key && item.status === status);
}

describe('analyzeEnvContract', () => {
  it('reports missing keys from the template with all template line numbers', () => {
    const report = analyzeEnvContract({ template: 'FOO=one', current: 'BAR=two' });

    expect(issue(report, 'FOO', 'missing')).toMatchObject({
      category: 'missing',
      side: 'template',
      templateLines: [1],
      currentLines: [],
    });
    expect(report.stats.missing).toBe(1);
  });

  it('reports extra keys from current with all current line numbers', () => {
    const report = analyzeEnvContract({ template: 'FOO=one', current: 'FOO=1\nBAR=2' });

    expect(issue(report, 'BAR', 'extra')).toMatchObject({
      category: 'extra',
      side: 'current',
      templateLines: [],
      currentLines: [2],
    });
    expect(report.stats.extra).toBe(1);
  });

  it('does not report changed non-empty values or include them in the report', () => {
    const report = analyzeEnvContract({
      template: 'SECRET=template-secret-value',
      current: 'SECRET=completely-different-current-secret',
    });

    expect(report.issues).toEqual([]);
    expect(report.stats.common).toBe(1);
    expect(report.stats.missing + report.stats.extra + report.stats.empty).toBe(0);
    expect(JSON.stringify(report)).not.toContain('secret-value');
    expect(JSON.stringify(report)).not.toContain('current-secret');
  });

  it('reports template-empty and current-empty separately', () => {
    const report = analyzeEnvContract({
      template: 'A=\nB=value\nC=""',
      current: 'A=value\nB=\nC=nonempty',
    });

    expect(issue(report, 'A', 'template-empty')).toMatchObject({
      side: 'template',
      templateLines: [1],
      currentLines: [],
    });
    expect(issue(report, 'B', 'current-empty')).toMatchObject({
      side: 'current',
      templateLines: [],
      currentLines: [2],
    });
    expect(issue(report, 'C', 'template-empty')).toBeDefined();
    expect(report.stats.empty).toBe(3);
  });

  it('reports both-empty once and marks both sides and all empty lines', () => {
    const report = analyzeEnvContract({
      template: 'A=\nA=nonempty',
      current: 'A=""\nA=also-nonempty',
    });

    expect(issue(report, 'A', 'both-empty')).toMatchObject({
      category: 'empty',
      side: 'both',
      templateLines: [1],
      currentLines: [1],
    });
    expect(report.stats.empty).toBe(1);
  });

  it('reports duplicates per key and side with every occurrence line', () => {
    const report = analyzeEnvContract({
      template: 'FOO=1\nFOO=2\nBAR=1',
      current: 'FOO=3\nBAR=2\nBAR=3\nBAR=4',
    });

    expect(issue(report, 'FOO', 'duplicate')).toMatchObject({
      side: 'template',
      templateLines: [1, 2],
      currentLines: [],
    });
    expect(issue(report, 'BAR', 'duplicate')).toMatchObject({
      side: 'current',
      templateLines: [],
      currentLines: [2, 3, 4],
    });
    expect(report.stats.duplicate).toBe(2);
    expect(report.stats.common).toBe(2);
  });

  it('does not let duplicates block set comparison', () => {
    const report = analyzeEnvContract({
      template: 'FOO=1\nFOO=2\nMISSING=3',
      current: 'FOO=4\nFOO=5\nEXTRA=6',
    });

    expect(issue(report, 'FOO', 'duplicate')).toBeDefined();
    expect(issue(report, 'MISSING', 'missing')).toBeDefined();
    expect(issue(report, 'EXTRA', 'extra')).toBeDefined();
    expect(report.stats.common).toBe(1);
  });

  it('reports invalid lines on each side with correct CRLF line numbers and no raw text', () => {
    const rawBadLine = 'BAD LINE WITH SUPER_SECRET_VALUE=do-not-echo';
    const report = analyzeEnvContract({
      template: `GOOD=1\r\n${rawBadLine}`,
      current: 'ALSO_BAD',
    });

    expect(report.issues.filter((item) => item.category === 'invalid')).toEqual([
      expect.objectContaining({ side: 'template', templateLines: [2], key: null }),
      expect.objectContaining({ side: 'current', currentLines: [1], key: null }),
    ]);
    expect(report.stats.invalid).toBe(2);
    expect(JSON.stringify(report)).not.toContain(rawBadLine);
    expect(JSON.stringify(report)).not.toContain('do-not-echo');
    expect(JSON.stringify(report)).not.toContain('SUPER_SECRET_VALUE');
  });

  it('combines missing, extra, empty, duplicate, and invalid counts deterministically', () => {
    const report = analyzeEnvContract({
      template: 'MISSING=\nDUP=1\nDUP=2\nEMPTY=\nBAD',
      current: 'EXTRA=1\nDUP=3\nEMPTY=value\nBROKEN="oops" trailing',
    });

    expect(report.stats).toEqual({
      missing: 1,
      extra: 1,
      empty: 2,
      duplicate: 1,
      invalid: 2,
      common: 2,
    });
    expect(report.issues.map((item) => `${item.key}:${item.status}`)).toEqual([
      'DUP:duplicate',
      'EMPTY:template-empty',
      'EXTRA:extra',
      'MISSING:missing',
      'MISSING:template-empty',
      'null:invalid',
      'null:invalid',
    ]);
  });

  it('counts unique keys and occurrences separately for source summaries', () => {
    const report = analyzeEnvContract({
      template: 'A=1\nA=2\nB=\nINVALID',
      current: '# only a comment\nC=3',
    });

    expect(report.template).toEqual({ definitionCount: 3, keyCount: 2, errorCount: 1 });
    expect(report.current).toEqual({ definitionCount: 1, keyCount: 1, errorCount: 0 });
  });

  it('filters by category and safely searches key, status, side, or error code', () => {
    const report = analyzeEnvContract({
      template: 'FOO=\nMISSING=1\nBAD',
      current: 'FOO=2\nEXTRA=3',
    });

    expect(filterEnvIssues(report.issues, 'missing')).toHaveLength(1);
    expect(filterEnvIssues(report.issues, 'all', 'foo')).toHaveLength(1);
    expect(filterEnvIssues(report.issues, 'all', 'current-empty')).toHaveLength(0);
    expect(filterEnvIssues(report.issues, 'invalid', 'missing-equals')).toHaveLength(1);
    expect(filterEnvIssues(report.issues, 'all', 'do-not-search-values')).toHaveLength(0);
  });
});
