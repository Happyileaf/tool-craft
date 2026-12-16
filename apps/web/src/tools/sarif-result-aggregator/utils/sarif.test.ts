import { beforeEach, describe, expect, it } from 'vitest';
import {
  filterIssues,
  groupIssues,
  issuesToCsv,
  issuesToJson,
  parseSarif,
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

function parse(input: unknown = report) {
  const result = parseSarif(typeof input === 'string' ? input : JSON.stringify(input));
  if (!result.ok) throw new Error(result.error);
  return result.analysis;
}

describe('parseSarif', () => {
  it('aggregates multiple runs and tools', () => {
    const analysis = parse();
    expect(analysis.runs).toHaveLength(2);
    expect(analysis.runs[0]).toMatchObject({ tool: 'Scanner A', results: 4 });
    expect(analysis.runs[1]).toMatchObject({ tool: 'Scanner B', results: 1 });
    expect(analysis.issues).toHaveLength(5);
  });

  it('counts severity levels including rule defaults and warning fallback', () => {
    expect(parse().counts).toEqual({ error: 2, warning: 2, note: 1, none: 0, unknown: 0 });
  });

  it('uses explicit ruleId before ruleIndex and resolves missing ruleId', () => {
    const issues = parse().issues;
    expect(issues[0].ruleId).toBe('A-EXPLICIT');
    expect(issues[1].ruleId).toBe('RULE-A');
    expect(issues[2].ruleId).toBe('RULE-B');
    expect(issues[3].ruleId).toBe('unknown');
  });

  it('extracts primary location and line', () => {
    expect(parse().issues[0]).toMatchObject({ uri: 'src/a.ts', line: 3, locations: ['src/a.ts:3'] });
    expect(parse().issues[1]).toMatchObject({ uri: 'src/a.ts', line: null });
    expect(parse().issues[3]).toMatchObject({ uri: '', line: null, locations: [] });
  });

  it('uses markdown when text is absent', () => {
    expect(parse().issues[2].message).toBe('**Note**');
  });

  it('accepts empty results in a run', () => {
    const analysis = parse({ version: '2.1.0', runs: [{ tool: { driver: {} }, results: [] }] });
    expect(analysis.issues).toEqual([]);
    expect(analysis.runs[0].tool).toBe('Run 1');
  });

  it('rejects empty input, malformed JSON and non-object roots', () => {
    expect(parseSarif('').ok).toBe(false);
    expect(parseSarif('{').ok).toBe(false);
    expect(parseSarif('[]').ok).toBe(false);
  });

  it('rejects unsupported version and missing runs', () => {
    expect(parseSarif('{"version":"1.0.0","runs":[]}').ok).toBe(false);
    expect(parseSarif('{"version":"2.1.0"}').ok).toBe(false);
    expect(parseSarif('{"version":"2.1.0","runs":[]}').ok).toBe(false);
  });

  it('does not crash on non-object results', () => {
    const analysis = parse({ version: '2.1.0', runs: [{ results: [null, 42, { message: { text: 'ok' } }] }] });
    expect(analysis.issues).toHaveLength(1);
  });
});

describe('filter and export', () => {
  let issues: SarifIssue[];
  beforeEach(() => { issues = parse().issues; });

  it('combines severity, rule, file and tool filters', () => {
    expect(filterIssues(issues, { severity: 'error' })).toHaveLength(2);
    expect(filterIssues(issues, { ruleId: 'RULE-A' })).toHaveLength(1);
    expect(filterIssues(issues, { uri: 'src/a.ts' })).toHaveLength(2);
    expect(filterIssues(issues, { tool: 'Scanner B' })).toHaveLength(1);
    expect(filterIssues(issues, { severity: 'error', uri: 'src/a.ts', query: 'First' })).toHaveLength(1);
  });

  it('searches messages and locations case-insensitively', () => {
    expect(filterIssues(issues, { query: 'SECOND RUN' })).toHaveLength(1);
    expect(filterIssues(issues, { query: 'SRC/B.TS' })).toHaveLength(1);
    expect(filterIssues(issues, { query: 'not-found' })).toHaveLength(0);
  });

  it('groups and sorts rules, files and tools', () => {
    expect(groupIssues(issues, 'ruleId')[0]).toMatchObject({ key: 'unknown', count: 1 });
    expect(groupIssues(issues, 'tool')).toEqual([
      { key: 'Scanner A', count: 4 },
      { key: 'Scanner B', count: 1 },
    ]);
    expect(groupIssues(issues, 'uri').find((group) => group.key === 'src/a.ts')?.count).toBe(2);
  });

  it('exports CSV with escaping and CRLF rows', () => {
    const csv = issuesToCsv([issues[0]]);
    expect(csv).toContain('tool,ruleId,severity,message,uri,line');
    expect(csv).toContain('"First, finding"');
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(issuesToCsv([]).split('\r\n')).toHaveLength(1);
  });

  it('exports JSON without run internals', () => {
    const json = issuesToJson(issues);
    const parsed = JSON.parse(json);
    expect(parsed).toHaveLength(5);
    expect(parsed[0]).not.toHaveProperty('runIndex');
    expect(parsed[0].locations).toEqual(['src/a.ts:3']);
  });
});
