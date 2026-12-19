import { describe, expect, it } from 'vitest';
import {
  formatUtcIso,
  parseIntervalGroup,
  parseIntervalInputs,
  parseIsoDatetime,
} from './parser';

describe('ISO datetime parsing', () => {
  it('accepts Z, numeric offsets, minute precision and milliseconds', () => {
    expect(parseIsoDatetime('2026-01-01T00:00:00Z')).toBe(Date.parse('2026-01-01T00:00:00Z'));
    expect(parseIsoDatetime('2026-01-01T08:00:00.123+08:00')).toBe(
      Date.parse('2026-01-01T00:00:00.123Z'),
    );
    expect(parseIsoDatetime('2026-01-01T00:00-05:30')).toBe(
      Date.parse('2026-01-01T05:30:00.000Z'),
    );
  });

  it('rejects missing timezone, date-only values and space-separated datetimes', () => {
    expect(parseIsoDatetime('2026-01-01T00:00:00')).toBeNull();
    expect(parseIsoDatetime('2026-01-01')).toBeNull();
    expect(parseIsoDatetime('2026-01-01 00:00:00Z')).toBeNull();
    expect(parseIsoDatetime('2026-01-01T00:00:00 UTC')).toBeNull();
  });

  it('rejects impossible calendar dates instead of accepting Date.parse rollover', () => {
    expect(parseIsoDatetime('2026-02-30T00:00:00Z')).toBeNull();
    expect(parseIsoDatetime('2026-13-01T00:00:00Z')).toBeNull();
    expect(parseIsoDatetime('2026-04-31T00:00:00Z')).toBeNull();
    expect(parseIsoDatetime('2026-02-29T00:00:00Z')).toBeNull();
    expect(parseIsoDatetime('2024-02-29T00:00:00Z')).not.toBeNull();
  });

  it('rejects invalid time and offset components', () => {
    expect(parseIsoDatetime('2026-01-01T24:00:00Z')).toBeNull();
    expect(parseIsoDatetime('2026-01-01T23:60:00Z')).toBeNull();
    expect(parseIsoDatetime('2026-01-01T23:59:60Z')).toBeNull();
    expect(parseIsoDatetime('2026-01-01T00:00:00+24:00')).toBeNull();
    expect(parseIsoDatetime('2026-01-01T00:00:00+01:60')).toBeNull();
  });
});

describe('interval input parsing', () => {
  it('returns no intervals or errors for empty and whitespace-only input', () => {
    expect(parseIntervalGroup('', 'A')).toEqual({
      intervals: [],
      errors: [],
      nonEmptyLines: 0,
    });
    expect(parseIntervalGroup('\n  \r\n\t\r\n', 'B').errors).toEqual([]);
  });

  it('parses comma and Tab separators and ignores blank lines', () => {
    const result = parseIntervalGroup(
      '\n2026-01-01T00:00:00Z, 2026-01-01T01:00:00Z\n' +
        '2026-01-01T02:00:00Z\t2026-01-01T03:00:00Z\n',
      'A',
    );
    expect(result.intervals).toHaveLength(2);
    expect(result.errors).toEqual([]);
    expect(result.nonEmptyLines).toBe(2);
    expect(formatUtcIso(result.intervals[0]!.start)).toBe('2026-01-01T00:00:00.000Z');
  });

  it('does not accept a space between start and end as the separator', () => {
    const result = parseIntervalGroup(
      '2026-01-01T00:00:00Z 2026-01-01T01:00:00Z',
      'A',
    );
    expect(result.intervals).toEqual([]);
    expect(result.errors).toEqual([{ group: 'A', line: 1, code: 'separator' }]);
  });

  it('reports missing, duplicate and mixed separators without echoing source text', () => {
    const result = parseIntervalGroup(
      '2026-01-01T00:00:00Z\n' +
        '2026-01-01T00:00:00Z,2026-01-01T01:00:00Z,extra\n' +
        '2026-01-01T00:00:00Z,\t2026-01-01T01:00:00Z',
      'B',
    );
    expect(result.errors.map((error) => [error.group, error.line, error.code])).toEqual([
      ['B', 1, 'separator'],
      ['B', 2, 'separator'],
      ['B', 3, 'separator'],
    ]);
    expect(JSON.stringify(result)).not.toContain('2026-01-01');
  });

  it('reports invalid start and end datetimes on their original line numbers', () => {
    const result = parseIntervalGroup(
      '\n2026-02-30T00:00:00Z,2026-03-01T00:00:00Z\n' +
        '2026-01-01T00:00:00Z,not-a-date',
      'A',
    );
    expect(result.errors).toEqual([
      { group: 'A', line: 2, code: 'startDatetime' },
      { group: 'A', line: 3, code: 'endDatetime' },
    ]);
  });

  it('rejects zero-length and reversed intervals', () => {
    const result = parseIntervalGroup(
      '2026-01-01T00:00:00Z,2026-01-01T00:00:00Z\n' +
        '2026-01-02T00:00:00Z,2026-01-01T00:00:00Z',
      'B',
    );
    expect(result.intervals).toEqual([]);
    expect(result.errors.map((error) => error.code)).toEqual(['order', 'order']);
  });

  it('keeps valid rows and invalid-row metadata from both groups separate', () => {
    const result = parseIntervalInputs(
      '2026-01-01T00:00:00Z,2026-01-01T01:00:00Z\nbad',
      'bad\n2026-01-01T02:00:00Z,2026-01-01T03:00:00Z',
    );
    expect(result.A.intervals).toHaveLength(1);
    expect(result.B.intervals).toHaveLength(1);
    expect(result.A.errors[0]).toMatchObject({ group: 'A', line: 2 });
    expect(result.B.errors[0]).toMatchObject({ group: 'B', line: 1 });
  });

  it('normalizes equivalent offsets to the same UTC instant', () => {
    const result = parseIntervalGroup(
      '2026-01-01T08:00:00+08:00,2026-01-01T09:00:00+08:00',
      'A',
    );
    expect(formatUtcIso(result.intervals[0]!.start)).toBe('2026-01-01T00:00:00.000Z');
    expect(formatUtcIso(result.intervals[0]!.end)).toBe('2026-01-01T01:00:00.000Z');
  });
});
