import { describe, expect, it } from 'vitest';
import { calculateIntervalSets, type TimeInterval } from './intervals';
import { intervalsToCsv, intervalsToJson } from './exporters';

function interval(start: string, end: string): TimeInterval {
  return { start: Date.parse(start), end: Date.parse(end) };
}

const result = calculateIntervalSets(
  [interval('2026-01-01T00:00:00Z', '2026-01-01T02:00:00Z')],
  [interval('2026-01-01T01:00:00Z', '2026-01-01T03:00:00Z')],
);

describe('result exporters', () => {
  it('serializes selected operations with normalized UTC ISO and millisecond durations', () => {
    const json = JSON.parse(intervalsToJson(result, ['intersection'])) as {
      intervalSemantics: string;
      operations: Record<string, Array<Record<string, string | number>>>;
    };
    expect(json.intervalSemantics).toBe('[start,end)');
    expect(json.operations.intersection).toEqual([
      {
        start: '2026-01-01T01:00:00.000Z',
        end: '2026-01-01T02:00:00.000Z',
        durationMs: 3_600_000,
      },
    ]);
    expect(json.operations.aUnion).toBeUndefined();
  });

  it('writes escaped CSV rows for every interval in the selected operation', () => {
    const csv = intervalsToCsv(result, ['aMinusB']);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('"operation","start_utc","end_utc","duration_ms","duration"');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"aMinusB"');
    expect(lines[1]).toContain('"2026-01-01T00:00:00.000Z"');
    expect(lines[1]).toContain('"2026-01-01T01:00:00.000Z"');
    expect(lines[1]).toContain('3600000');
  });

  it('keeps export safe for an empty result and excludes parse diagnostics/raw input', () => {
    const empty = calculateIntervalSets([], []);
    const json = intervalsToJson(empty);
    const csv = intervalsToCsv(empty);
    expect(JSON.parse(json).overallRange).toBeNull();
    expect(csv.split('\r\n')).toHaveLength(1);
    expect(json).not.toContain('error');
    expect(json).not.toContain('raw');
  });
});
