import { beforeEach, describe, expect, it } from 'vitest';
import {
  countFilterValues,
  filterIssues,
  groupIssues,
  issuesToCsv,
  issuesToJson,
  parseSarif,
  type SarifAnalysis,
  type SarifIssue,
} from './sarif';

const report = {
  version: '2.1.0',
  runs: [
    {
      tool: {
        driver: {
          name: 'Scanner A',
          rules: [
            { id: 'RULE-A', defaultConfiguration: { level: 'error' } },
            { id: 'RULE-B', defaultConfiguration: { level: 'note' } },
          ],
        },
      },
      results: [
        {
          ruleId: 'A-EXPLICIT',
          level: 'error',
          message: { text: 'First, finding' },
          locations: [{ physicalLocation: { artifactLocation: { uri: 'src/a.ts' }, region: { startLine: 3 } } }],
        },
        {
          ruleIndex: 0,
          message: { text: 'Rule default error' },
          locations: [{ physicalLocation: { artifactLocation: { uri: 'src/a.ts' } } }],
        },
        {
          ruleIndex: 1,
          message: { markdown: '**Note**' },
        },
        { message: { text: 'Fallback warning' } },
      ],
    },
    {
      tool: { driver: { name: 'Scanner B' } },
      results: [
        {
          ruleId: 'RULE-A',
          level: 'warning',
          message: { text: 'Second run' },
          locations: [{ physicalLocation: { artifactLocation: { uri: 'src/b.ts' }, region: { startLine: 9 } } }],
        },
      ],
    },
  ],
};

function parse(input: unknown = report): SarifAnalysis {
  const result = parseSarif(typeof input === 'string' ? input : JSON.stringify(input));
  if (!result.ok) throw new Error(result.error);
  return result.analysis;
}

function issueAt(analysis: SarifAnalysis, index: number): SarifIssue {
  const issue = analysis.issues[index];
  if (!issue) throw new Error(`缺少第 ${index} 条结果`);
  return issue;
}

describe('parseSarif', () => {
  it('aggregates multiple runs and tools without deduplicating results', () => {
    const analysis = parse();
    expect(analysis.runs).toHaveLength(2);
    expect(analysis.runs[0]).toMatchObject({ tool: 'Scanner A', results: 4 });
    expect(analysis.runs[1]).toMatchObject({ tool: 'Scanner B', results: 1 });
    expect(analysis.issues).toHaveLength(5);
    expect(groupIssues(analysis.issues, 'ruleId').find((group) => group.key === 'RULE-A')?.count).toBe(2);
  });

  it('counts severity levels including rule defaults and warning fallback', () => {
    expect(parse().counts).toEqual({ error: 2, warning: 2, note: 1, none: 0 });
  });

  it('uses explicit ruleId before ruleIndex and resolves missing ruleId', () => {
    const issues = parse().issues;
    expect(issueAt(parse(), 0).ruleId).toBe('A-EXPLICIT');
    expect(issueAt(parse(), 1).ruleId).toBe('RULE-A');
    expect(issueAt(parse(), 2).ruleId).toBe('RULE-B');
    expect(issueAt(parse(), 3).ruleId).toBe('unknown');
    expect(issues).toHaveLength(5);
  });

  it('resolves rule name, nested rule index/id and dangling indexes', () => {
    const analysis = parse({
      version: '2.1.0',
      runs: [{
        tool: {
          driver: {
            rules: [
              { id: 'RULE-ID', name: 'RULE-NAME', defaultConfiguration: { level: 'note' } },
              { name: 'SECOND-NAME' },
            ],
          },
        },
        results: [
          { ruleIndex: 0, message: { text: 'id' } },
          { ruleIndex: 1, message: { text: 'name' } },
          { ruleIndex: 99, rule: { id: 'RESULT-RULE' }, message: { text: 'nested id' } },
          { rule: { index: 0 }, message: { text: 'nested index' } },
          { ruleIndex: 99, message: { text: 'dangling' } },
        ],
      }],
    });

    expect(analysis.issues.map((issue) => issue.ruleId)).toEqual([
      'RULE-ID',
      'SECOND-NAME',
      'RESULT-RULE',
      'RULE-ID',
      'unknown',
    ]);
    expect(analysis.issues).toHaveLength(5);
    expect(issueAt(analysis, 0).severity).toBe('note');
  });

  it('resolves rule defaults through an explicit ruleId', () => {
    const analysis = parse({
      version: '2.1.0',
      runs: [{
        tool: { driver: { rules: [{ id: 'KNOWN', defaultConfiguration: { level: 'note' } }] } },
        results: [{ ruleId: 'KNOWN', message: { text: 'default' } }],
      }],
    });
    expect(issueAt(analysis, 0).severity).toBe('note');
  });

  it('prefers result.level over the rule default and supports none', () => {
    const analysis = parse({
      version: '2.1.0',
      runs: [{
        tool: { driver: { rules: [{ id: 'RULE', defaultConfiguration: { level: 'error' } }] } },
        results: [
          { ruleIndex: 0, level: 'warning' },
          { ruleIndex: 0, level: 'none' },
          { ruleIndex: 0 },
        ],
      }],
    });
    expect(analysis.issues.map((issue) => issue.severity)).toEqual(['warning', 'none', 'error']);
  });

  it('reports invalid result and rule-default levels with run/result indexes', () => {
    const invalidResult = parseSarif(JSON.stringify({
      version: '2.1.0',
      runs: [{ results: [{ level: 'critical' }] }],
    }));
    expect(invalidResult.ok).toBe(false);
    if (!invalidResult.ok) {
      expect(invalidResult.error).toContain('runs[0].results[0]');
      expect(invalidResult.error).toContain('critical');
    }

    const invalidDefault = parseSarif(JSON.stringify({
      version: '2.1.0',
      runs: [{
        tool: { driver: { rules: [{ defaultConfiguration: { level: 'unknown' } }] } },
        results: [{ ruleIndex: 0 }],
      }],
    }));
    expect(invalidDefault.ok).toBe(false);
    if (!invalidDefault.ok) expect(invalidDefault.error).toContain('runs[0].results[0]');
  });

  it('extracts primary location, line and column', () => {
    const analysis = parse();
    expect(issueAt(analysis, 0)).toMatchObject({
      uri: 'src/a.ts',
      line: 3,
      column: null,
      locations: ['src/a.ts:3'],
    });
    expect(issueAt(analysis, 1)).toMatchObject({ uri: 'src/a.ts', line: null, column: null });
    expect(issueAt(analysis, 3)).toMatchObject({ uri: '', line: null, column: null, locations: [] });
  });

  it('extracts every physical location and leaves missing fields blank', () => {
    const analysis = parse({
      version: '2.1.0',
      runs: [{
        results: [{
          message: { text: 'locations' },
          locations: [
            { physicalLocation: { artifactLocation: { uri: 'src/a.ts' }, region: { startLine: 3, startColumn: 7 } } },
            { physicalLocation: { artifactLocation: { uri: 'src/b.ts' }, region: { startLine: 9 } } },
            { physicalLocation: { artifactLocation: { uri: 'src/c.ts' }, region: { startColumn: 4 } } },
            { physicalLocation: { artifactLocation: { uri: 'src/d.ts' } } },
          ],
        }],
      }],
    });

    const issue = issueAt(analysis, 0);
    expect(issue.physicalLocations).toEqual([
      { uri: 'src/a.ts', startLine: 3, startColumn: 7 },
      { uri: 'src/b.ts', startLine: 9, startColumn: null },
      { uri: 'src/c.ts', startLine: null, startColumn: 4 },
      { uri: 'src/d.ts', startLine: null, startColumn: null },
    ]);
    expect(issue.locations).toEqual(['src/a.ts:3:7', 'src/b.ts:9', 'src/c.ts::4', 'src/d.ts']);
    expect(issue).toMatchObject({ uri: 'src/a.ts', line: 3, column: 7 });
  });

  it('uses markdown when text is absent', () => {
    expect(issueAt(parse(), 2).message).toBe('**Note**');
  });

  it('accepts empty results and uses unknown when the tool name is missing', () => {
    const analysis = parse({ version: '2.1.0', runs: [{ tool: { driver: {} }, results: [] }] });
    expect(analysis.issues).toEqual([]);
    expect(analysis.runs[0]?.tool).toBe('unknown');
  });

  it('rejects empty input, malformed JSON and non-object roots', () => {
    expect(parseSarif('').ok).toBe(false);
    expect(parseSarif('{').ok).toBe(false);
    expect(parseSarif('[]').ok).toBe(false);
  });

  it('rejects unsupported version and missing or non-array runs', () => {
    expect(parseSarif('{"version":"1.0.0","runs":[]}').ok).toBe(false);
    expect(parseSarif('{"version":"2.1.0"}').ok).toBe(false);
    expect(parseSarif('{"version":"2.1.0","runs":{}}').ok).toBe(false);
    expect(parseSarif('{"version":"2.1.0","runs":[]}').ok).toBe(false);
  });

  it('returns a clear error for a non-object run', () => {
    const result = parseSarif('{"version":"2.1.0","runs":[null]}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('runs[0]');
  });

  it('does not crash on non-object results and skips them', () => {
    const analysis = parse({ version: '2.1.0', runs: [{ results: [null, 42, { message: { text: 'ok' } }] }] });
    expect(analysis.issues).toHaveLength(1);
  });
});

describe('filter and export', () => {
  let issues: SarifIssue[];
  beforeEach(() => { issues = parse().issues; });

  it('combines severity, rule, file and tool filters and resets to all', () => {
    expect(filterIssues(issues, { severity: 'error' })).toHaveLength(2);
    expect(filterIssues(issues, { ruleId: 'RULE-A' })).toHaveLength(2);
    expect(filterIssues(issues, { uri: 'src/a.ts' })).toHaveLength(2);
    expect(filterIssues(issues, { tool: 'Scanner B' })).toHaveLength(1);
    expect(filterIssues(issues, { severity: 'error', uri: 'src/a.ts', query: 'First' })).toHaveLength(1);
    expect(filterIssues(issues, {
      severity: 'error',
      ruleId: 'A-EXPLICIT',
      uri: 'src/a.ts',
      tool: 'Scanner A',
    })).toHaveLength(1);
    expect(filterIssues(issues, {
      severity: 'error',
      ruleId: 'RULE-A',
      uri: 'src/a.ts',
      tool: 'Scanner A',
    })).toHaveLength(1);
    expect(filterIssues(issues)).toHaveLength(5);
  });

  it('updates each dimension counts from the other active filters', () => {
    const ruleCounts = countFilterValues(issues, { severity: 'error' }, 'ruleId');
    expect(ruleCounts.get('A-EXPLICIT')).toBe(1);
    expect(ruleCounts.get('RULE-A')).toBe(1);
    expect(ruleCounts.has('RULE-B')).toBe(false);

    const severityCounts = countFilterValues(issues, { ruleId: 'RULE-A' }, 'severity');
    expect(severityCounts.get('error')).toBe(1);
    expect(severityCounts.get('warning')).toBe(1);

    const fileCounts = countFilterValues(issues, { tool: 'Scanner A' }, 'uri');
    expect(fileCounts.get('src/a.ts')).toBe(2);
    expect(fileCounts.get('unknown')).toBe(2);
    expect(fileCounts.has('src/b.ts')).toBe(false);
  });

  it('searches messages, tools and locations case-insensitively', () => {
    expect(filterIssues(issues, { query: 'SECOND RUN' })).toHaveLength(1);
    expect(filterIssues(issues, { query: 'SCANNER B' })).toHaveLength(1);
    expect(filterIssues(issues, { query: 'SRC/B.TS' })).toHaveLength(1);
    expect(filterIssues(issues, { query: 'not-found' })).toHaveLength(0);
  });

  it('groups and sorts by count before key', () => {
    expect(groupIssues(issues, 'ruleId')[0]).toMatchObject({ key: 'RULE-A', count: 2 });
    expect(groupIssues(issues, 'tool')).toEqual([
      { key: 'Scanner A', count: 4 },
      { key: 'Scanner B', count: 1 },
    ]);
    expect(groupIssues(issues, 'uri').find((group) => group.key === 'src/a.ts')?.count).toBe(2);
    expect(groupIssues(issues, 'uri').find((group) => group.key === 'unknown')?.count).toBe(2);
  });

  it('exports CSV with run, tool, rule, level, message, file, line and column', () => {
    const csv = issuesToCsv([issueAt(parse(), 0)]);
    expect(csv).toContain('run,tool,ruleId,severity,message,uri,line,column');
    expect(csv).toContain('1,Scanner A,A-EXPLICIT,error,"First, finding",src/a.ts,3,');
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(issuesToCsv([]).split('\r\n')).toHaveLength(1);
  });

  it('escapes CSV quotes, commas and line breaks', () => {
    const issue = { ...issueAt(parse(), 0), message: 'a,"b"\nnext' };
    const csv = issuesToCsv([issue]);
    expect(csv).toContain('"a,""b""\nnext"');
  });

  it('exports only issues matching the current filters to CSV', () => {
    const csv = issuesToCsv(issues, { tool: 'Scanner B' });
    expect(csv).toContain('Second run');
    expect(csv).not.toContain('First, finding');
    expect(csv.split('\r\n')).toHaveLength(2);
  });

  it('exports JSON with filters, summary, results and structured locations', () => {
    const filters = { severity: 'error' as const, tool: 'Scanner A' };
    const parsed = JSON.parse(issuesToJson(issues, filters)) as {
      filters: Record<string, string>;
      summary: { total: number; counts: Record<string, number>; rules: Array<{ key: string; count: number }> };
      results: Array<Record<string, unknown>>;
    };

    expect(parsed.filters).toMatchObject({ severity: 'error', tool: 'Scanner A', ruleId: 'all', uri: 'all' });
    expect(parsed.summary.total).toBe(2);
    expect(parsed.summary.counts.error).toBe(2);
    expect(parsed.summary.rules).toEqual(expect.arrayContaining([
      { key: 'A-EXPLICIT', count: 1 },
      { key: 'RULE-A', count: 1 },
    ]));
    expect(parsed.results).toHaveLength(2);
    expect(parsed.results[0]).toMatchObject({
      runIndex: 0,
      resultIndex: 0,
      tool: 'Scanner A',
      uri: 'src/a.ts',
      line: 3,
      column: null,
    });
    expect(parsed.results[0]?.locations).toEqual([
      { uri: 'src/a.ts', startLine: 3, startColumn: null },
    ]);
  });

  it('keeps all physical locations in JSON export', () => {
    const analysis = parse({
      version: '2.1.0',
      runs: [{
        results: [{
          message: { text: 'locations' },
          locations: [
            { physicalLocation: { artifactLocation: { uri: 'src/a.ts' }, region: { startLine: 3, startColumn: 7 } } },
            { physicalLocation: { artifactLocation: { uri: 'src/b.ts' }, region: { startLine: 9 } } },
          ],
        }],
      }],
    });
    const parsed = JSON.parse(issuesToJson(analysis.issues)) as { results: Array<{ locations: unknown }> };
    expect(parsed.results[0]?.locations).toEqual([
      { uri: 'src/a.ts', startLine: 3, startColumn: 7 },
      { uri: 'src/b.ts', startLine: 9, startColumn: null },
    ]);
  });
});
