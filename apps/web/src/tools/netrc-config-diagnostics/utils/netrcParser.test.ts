import { describe, expect, it } from 'vitest';
import { NETRC_DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  buildNetrcCsvExport,
  buildNetrcJsonExport,
  NETRC_PASSWORD_MASK,
  analyzeNetrc,
} from './netrcParser';

describe('analyzeNetrc lexical parsing', () => {
  it('handles token-start and common line comments without treating every # as a comment', () => {
    const input = [
      '  # whole-line comment',
      'machine example.test login alice # common trailing comment',
      'password p@ss#word',
      'account "a#c\\count"',
      '# only a comment',
    ].join('\n');
    const result = analyzeNetrc(input);
    const record = result.records[0]!;

    expect(record.name).toBe('example.test');
    expect(record.fields.map((field) => [field.name, field.value])).toEqual([
      ['login', 'alice'],
      ['password', 'p@ss#word'],
      ['account', 'a#ccount'],
    ]);
    expect(result.issues.filter((issue) => issue.code === 'unknown-directive')).toHaveLength(0);
  });

  it('decodes double-quote escapes and unquoted escapes', () => {
    const input = String.raw`machine host login alice\ bob password "s3\"cret\\x" account a\/b`;
    const record = analyzeNetrc(input).records[0]!;

    expect(record.fields.find((field) => field.name === 'login')?.value).toBe('alice bob');
    expect(record.fields.find((field) => field.name === 'password')?.value).toBe('s3"cret\\x');
    expect(record.fields.find((field) => field.name === 'account')?.value).toBe('a/b');
  });

  it('reports an unclosed quote with physical line and 1-based column', () => {
    const result = analyzeNetrc('machine "broken\nlogin alice\n');
    const issue = result.issues.find((item) => item.code === 'unclosed-quote');

    expect(issue).toMatchObject({
      severity: 'error',
      line: 1,
      column: 9,
      endColumn: 16,
    });
    expect(result.records[0]?.name).toBe('broken');
    expect(result.records[0]?.fields[0]).toMatchObject({ name: 'login', value: 'alice', line: 2 });
  });

  it('reports a trailing escape instead of looping or silently accepting it', () => {
    const result = analyzeNetrc('machine host login alice\\');
    expect(result.issues.some((issue) => issue.code === 'invalid-escape')).toBe(true);
    expect(result.records[0]?.fields[0]?.value).toBe('alice');
  });
});

describe('analyzeNetrc context and macros', () => {
  it('keeps macro body intact and never interprets machine-like lines inside it', () => {
    const input = [
      'machine example.test login alice',
      'macdef upload-all',
      'cd /publish',
      'machine not-a-new-record login nobody',
      'quit',
      '',
      'password after-blank-line',
      '',
    ].join('\n');
    const result = analyzeNetrc(input);

    expect(result.records).toHaveLength(1);
    const macro = result.records[0]!.macros[0]!;
    expect(macro.name).toBe('upload-all');
    expect(macro.body).toEqual([
      'cd /publish',
      'machine not-a-new-record login nobody',
      'quit',
    ]);
    expect(macro.bodyStartLine).toBe(3);
    expect(macro.bodyEndLine).toBe(5);
    expect(macro.terminatorLine).toBe(6);
    expect(result.records[0]!.fields.find((field) => field.name === 'password')?.line).toBe(7);
    expect(result.issues.some((issue) => issue.code === 'unknown-directive')).toBe(false);
  });

  it('accepts EOF as a macro terminator and reports missing macro names', () => {
    const eofResult = analyzeNetrc('machine host\nmacdef init\ncd pub\nquit\n');
    expect(eofResult.records[0]!.macros[0]!.body).toEqual(['cd pub', 'quit']);
    expect(eofResult.records[0]!.macros[0]!.terminatorLine).toBeNull();

    const missingName = analyzeNetrc('macdef\ncd pub\n\n');
    expect(missingName.records[0]?.issues.some((issue) => issue.code === 'macdef-missing-name')).toBe(true);
    expect(missingName.records[0]?.macros).toHaveLength(0);

    const orphanMacro = analyzeNetrc('macdef init\ncd pub\n\n');
    expect(orphanMacro.issues.some((issue) => issue.code === 'missing-machine-context')).toBe(true);
  });

  it('allows login, password and account in any order', () => {
    const result = analyzeNetrc('machine host account acct password secret login alice');
    expect(result.records[0]!.fields.map((field) => field.name)).toEqual([
      'account',
      'password',
      'login',
    ]);
  });

  it('reports orphan login and missing machine context', () => {
    const result = analyzeNetrc('login alice\npassword secret\naccount acct\n');
    expect(result.stats.unassignedCount).toBe(3);
    expect(result.issues.filter((issue) => issue.code === 'missing-machine-context')).toHaveLength(3);
  });
});

describe('analyzeNetrc duplicate and default risks', () => {
  it('lists duplicate machines separately and warns on every repeated record', () => {
    const result = analyzeNetrc('machine same login first\nmachine other\nmachine same login second\n');
    const same = result.records.filter((record) => record.name === 'same');

    expect(same).toHaveLength(2);
    expect(same[0]?.id).not.toBe(same[1]?.id);
    expect(same.map((record) => record.line)).toEqual([1, 3]);
    expect(same.every((record) => record.issues.some((issue) => issue.code === 'duplicate-machine'))).toBe(true);
    expect(result.stats.machineCount).toBe(3);
    expect(result.issues.filter((issue) => issue.code === 'duplicate-machine')).toHaveLength(2);
  });

  it('reports default matching risk, risky position and duplicate defaults', () => {
    const result = analyzeNetrc([
      'default login guest password fallback-secret',
      'machine example.test login alice',
      'default account second',
    ].join('\n'));

    expect(result.stats.defaultCount).toBe(2);
    expect(result.issues.filter((issue) => issue.code === 'default-automatic-match')).toHaveLength(2);
    expect(result.issues.filter((issue) => issue.code === 'default-position')).toHaveLength(1);
    expect(result.issues.filter((issue) => issue.code === 'duplicate-default')).toHaveLength(2);
    expect(result.issues.filter((issue) => issue.code === 'plaintext-password')).toHaveLength(1);
  });

  it('does not require a machine after a sole trailing default', () => {
    const result = analyzeNetrc('machine host login alice\ndefault login guest');
    expect(result.issues.some((issue) => issue.code === 'default-position')).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'default-automatic-match')).toBe(true);
  });
});

describe('analyzeNetrc malformed records and locations', () => {
  it('reports missing names, missing values and unknown directives with line numbers', () => {
    const input = [
      'machine',
      'machine broken login password',
      'account',
      'mystery value',
      'machine ok login bob',
    ].join('\n');
    const result = analyzeNetrc(input);

    expect(result.issues.find((issue) => issue.code === 'machine-missing-name')).toMatchObject({
      line: 1,
      column: 1,
    });
    const missingValues = result.issues.filter((issue) => issue.code === 'missing-value');
    expect(missingValues.map((issue) => issue.line)).toEqual([2, 2, 3]);
    expect(result.issues.find((issue) => issue.code === 'unknown-directive')).toMatchObject({
      line: 4,
      column: 1,
    });
    expect(result.records.at(-1)).toMatchObject({ kind: 'machine', name: 'ok', line: 5 });
  });

  it('keeps precise line and column information on field values', () => {
    const result = analyzeNetrc('machine host\n  login alice\n  password secret');
    expect(result.records[0]?.fields[0]).toMatchObject({
      name: 'login',
      line: 2,
      column: 3,
      valueColumn: 9,
    });
    expect(result.records[0]?.fields[1]).toMatchObject({ line: 3, valueColumn: 12 });
  });

  it('parses the built-in sample without lexical or structural errors', () => {
    const result = analyzeNetrc(NETRC_DEFAULT_SAMPLE_INPUT);
    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.stats.machineCount).toBe(3);
    expect(result.stats.defaultCount).toBe(1);
    expect(result.stats.macroCount).toBe(1);
    expect(result.records[0]?.fields.map((field) => field.name)).toEqual([
      'login',
      'password',
      'account',
    ]);
  });

  it('handles empty and comment-only input as non-error states', () => {
    const empty = analyzeNetrc('');
    expect(empty.isEmpty).toBe(true);
    expect(empty.records).toEqual([]);
    expect(empty.issues).toEqual([]);

    const comments = analyzeNetrc('  # comment one\n\n# comment two\n');
    expect(comments.isEmpty).toBe(false);
    expect(comments.onlyComments).toBe(true);
    expect(comments.issues).toEqual([]);
    expect(comments.records).toEqual([]);
  });
});

describe('safe exports', () => {
  const input = [
    'machine host login alice password SuperSecretValue account acct',
    'macdef deploy',
    'cd /secret-macro-body',
    'run SuperSecretValue',
    '',
    '',
  ].join('\n');

  it('never includes raw passwords or macro bodies in JSON, even when UI reveal is irrelevant', () => {
    const analysis = analyzeNetrc(input);
    const json = buildNetrcJsonExport(analysis.records);
    const parsed = JSON.parse(json) as Array<{
      fields: Array<{ name: string; value: string }>;
      macros: Array<Record<string, unknown>>;
    }>;

    expect(json).not.toContain('SuperSecretValue');
    expect(json).not.toContain('secret-macro-body');
    expect(json).not.toContain('run Super');
    expect(parsed[0]?.fields.find((field) => field.name === 'password')?.value).toBe(NETRC_PASSWORD_MASK);
    expect(parsed[0]?.macros[0]).not.toHaveProperty('body');
    expect(parsed[0]?.macros[0]).toMatchObject({ bodyLineCount: 2 });
  });

  it('masks every password in CSV and omits macro body and raw input', () => {
    const csv = buildNetrcCsvExport(analyzeNetrc(input).records);
    expect(csv).not.toContain('SuperSecretValue');
    expect(csv).not.toContain('secret-macro-body');
    expect(csv).toContain(NETRC_PASSWORD_MASK);
    expect(csv.split('\r\n')[0]).toContain('"password","password_locations"');
    expect(csv).toContain('login');
    expect(csv).toContain('1:35');
  });
});
