import { describe, expect, it } from 'vitest';
import { parseEnvText } from './parser';

describe('parseEnvText', () => {
  it('ignores blank lines and full-line comments while retaining original line numbers', () => {
    const result = parseEnvText('\n# comment\n\nFOO=bar\n  # indented comment\nBAZ=qux');

    expect(result.errors).toEqual([]);
    expect(result.definitions).toEqual([
      { key: 'FOO', line: 4, isEmpty: false },
      { key: 'BAZ', line: 6, isEmpty: false },
    ]);
  });

  it('supports leading export and whitespace around keys and equals', () => {
    const result = parseEnvText('export FOO=bar\n  export   BAR = baz  \n\t_UNDER_SCORE =x');

    expect(result.errors).toEqual([]);
    expect(result.definitions.map(({ key, line }) => ({ key, line }))).toEqual([
      { key: 'FOO', line: 1 },
      { key: 'BAR', line: 2 },
      { key: '_UNDER_SCORE', line: 3 },
    ]);
  });

  it('reports export without equals and other malformed lines by line number only', () => {
    const result = parseEnvText('export FOO\nNOT AN ASSIGNMENT\n1BAD=value\nBAD-NAME=value');

    expect(result.definitions).toEqual([]);
    expect(result.errors).toEqual([
      { line: 1, code: 'missing-equals' },
      { line: 2, code: 'missing-equals' },
      { line: 3, code: 'invalid-key' },
      { line: 4, code: 'invalid-key' },
    ]);
    expect(JSON.stringify(result)).not.toContain('value');
  });

  it('accepts unquoted, single-quoted, and double-quoted values', () => {
    const result = parseEnvText('A=plain\nB=\'single value\'\nC="double value"');

    expect(result.errors).toEqual([]);
    expect(result.definitions.map((item) => [item.key, item.isEmpty])).toEqual([
      ['A', false],
      ['B', false],
      ['C', false],
    ]);
  });

  it('supports common inline comments after unquoted and quoted values', () => {
    const result = parseEnvText(
      'A=value # comment\nB=value#comment\nC="value" # comment\nD=\'value\'#comment',
    );

    expect(result.errors).toEqual([]);
    expect(result.definitions.every((item) => !item.isEmpty)).toBe(true);
  });

  it('recognizes unquoted whitespace, empty double quotes, and empty single quotes as empty', () => {
    const result = parseEnvText('A=\nB=   \t\nC=""\nD=\'\'\nE=   # comment\nF="" # comment');

    expect(result.errors).toEqual([]);
    expect(result.definitions.map((item) => item.isEmpty)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it('does not treat spaces inside quotes as empty', () => {
    const result = parseEnvText('A=" "\nB=\'   \'\nC="  # not a comment  "');

    expect(result.errors).toEqual([]);
    expect(result.definitions.map((item) => item.isEmpty)).toEqual([false, false, false]);
  });

  it('does not expand escapes or interpolate variables and keeps quoted content opaque', () => {
    const result = parseEnvText('A="$HOME"\nB=\'${OTHER}\'\nC="a\\"b"');

    expect(result.errors).toEqual([]);
    expect(result.definitions.map((item) => item.key)).toEqual(['A', 'B', 'C']);
  });

  it('rejects unclosed quotes and unexpected trailing characters after quotes', () => {
    const result = parseEnvText('A="unclosed\nB=\'unclosed\nC="value" trailing\nD=\'value\'x');

    expect(result.definitions).toEqual([]);
    expect(result.errors).toEqual([
      { line: 1, code: 'invalid-value' },
      { line: 2, code: 'invalid-value' },
      { line: 3, code: 'invalid-value' },
      { line: 4, code: 'invalid-value' },
    ]);
  });

  it('keeps every occurrence of a duplicate key with its own line number', () => {
    const result = parseEnvText('FOO=first\nBAR=one\nFOO=\nFOO=last');

    expect(result.definitions.filter((item) => item.key === 'FOO')).toEqual([
      { key: 'FOO', line: 1, isEmpty: false },
      { key: 'FOO', line: 3, isEmpty: true },
      { key: 'FOO', line: 4, isEmpty: false },
    ]);
  });

  it('handles CRLF and old Mac CR line endings without off-by-one errors', () => {
    const crlf = parseEnvText('A=1\r\n\r\nB=2\r\nBAD\r\nC=3');
    expect(crlf.definitions.map((item) => [item.key, item.line])).toEqual([
      ['A', 1],
      ['B', 3],
      ['C', 5],
    ]);
    expect(crlf.errors).toEqual([{ line: 4, code: 'missing-equals' }]);

    const cr = parseEnvText('A=1\rB=2');
    expect(cr.definitions.map((item) => item.line)).toEqual([1, 2]);
  });

  it('removes a UTF-8 BOM only before the first key', () => {
    const result = parseEnvText('\uFEFFFOO=bar\nBAR=baz');

    expect(result.errors).toEqual([]);
    expect(result.definitions[0]?.key).toBe('FOO');
  });

  it('treats a hash at the start of an unquoted value as an inline comment', () => {
    const result = parseEnvText('A=#comment\nB= # another comment');

    expect(result.errors).toEqual([]);
    expect(result.definitions.every((item) => item.isEmpty)).toBe(true);
  });
});
