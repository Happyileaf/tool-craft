import { describe, expect, it } from 'vitest';
import {
  calculateIntervalSets,
  durationMs,
  findCoverageGaps,
  formatDuration,
  intersectIntervals,
  mergeIntervals,
  subtractIntervals,
  type TimeInterval,
} from './intervals';

function interval(start: string, end: string): TimeInterval {
  return { start: Date.parse(start), end: Date.parse(end) };
}

function plain(intervals: readonly TimeInterval[]): Array<[string, string]> {
  return intervals.map((item) => [
    new Date(item.start).toISOString(),
    new Date(item.end).toISOString(),
  ]);
}

const base = {
  t0: '2026-01-01T00:00:00Z',
  t1: '2026-01-01T01:00:00Z',
  t2: '2026-01-01T02:00:00Z',
  t3: '2026-01-01T03:00:00Z',
  t4: '2026-01-01T04:00:00Z',
  t5: '2026-01-01T05:00:00Z',
  t6: '2026-01-01T06:00:00Z',
};

describe('mergeIntervals', () => {
  it('returns an empty array for empty input', () => {
    expect(mergeIntervals([])).toEqual([]);
  });

  it('merges overlapping and contained intervals', () => {
    const merged = mergeIntervals([
      interval(base.t2, base.t5),
      interval(base.t0, base.t4),
      interval(base.t1, base.t2),
    ]);
    expect(plain(merged)).toEqual([[base.t0.replace('Z', '.000Z'), base.t5.replace('Z', '.000Z')]]);
  });

  it('merges adjacent intervals because next.start <= current.end', () => {
    const merged = mergeIntervals([
      interval(base.t2, base.t3),
      interval(base.t0, base.t1),
      interval(base.t1, base.t2),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject(interval(base.t0, base.t3));
  });

  it('deduplicates repeated intervals without mutating the input', () => {
    const repeated = interval(base.t0, base.t2);
    const input = [repeated, { ...repeated }];
    const snapshot = structuredClone(input);
    expect(mergeIntervals(input)).toEqual([repeated]);
    expect(input).toEqual(snapshot);
  });

  it('keeps genuinely separate intervals sorted', () => {
    const merged = mergeIntervals([
      interval(base.t4, base.t5),
      interval(base.t0, base.t1),
      interval(base.t2, base.t3),
    ]);
    expect(plain(merged).map(([start]) => start)).toEqual([
      base.t0.replace('Z', '.000Z'),
      base.t2.replace('Z', '.000Z'),
      base.t4.replace('Z', '.000Z'),
    ]);
  });
});

describe('intersection and difference', () => {
  it('finds the intersection of multiple overlaps and contained ranges', () => {
    const a = [interval(base.t0, base.t4), interval(base.t5, base.t6)];
    const b = [interval(base.t1, base.t3), interval(base.t2, base.t6)];
    expect(plain(intersectIntervals(a, b))).toEqual([
      ['2026-01-01T01:00:00.000Z', '2026-01-01T04:00:00.000Z'],
      ['2026-01-01T05:00:00.000Z', '2026-01-01T06:00:00.000Z'],
    ]);
  });

  it('returns empty intersection for disjoint or merely adjacent sets', () => {
    const a = [interval(base.t0, base.t1)];
    const b = [interval(base.t1, base.t2)];
    expect(intersectIntervals(a, b)).toEqual([]);
  });

  it('subtracts several overlapping B intervals from one A interval', () => {
    const a = [interval(base.t0, base.t6)];
    const b = [interval(base.t1, base.t2), interval(base.t3, base.t5)];
    expect(plain(subtractIntervals(a, b))).toEqual([
      [base.t0.replace('Z', '.000Z'), base.t1.replace('Z', '.000Z')],
      [base.t2.replace('Z', '.000Z'), base.t3.replace('Z', '.000Z')],
      [base.t5.replace('Z', '.000Z'), base.t6.replace('Z', '.000Z')],
    ]);
  });

  it('handles B containment, edge trimming and duplicate coverage in subtraction', () => {
    const a = [interval(base.t1, base.t4)];
    const b = [
      interval(base.t0, base.t2),
      interval(base.t2, base.t3),
      interval(base.t2, base.t3),
      interval(base.t3, base.t5),
    ];
    expect(subtractIntervals(a, b)).toEqual([]);
  });

  it('does not let a removed interval erase later A intervals', () => {
    const a = [interval(base.t0, base.t1), interval(base.t3, base.t4)];
    const b = [interval(base.t0, base.t4)];
    expect(subtractIntervals(a, b)).toEqual([]);
    expect(subtractIntervals(b, [])).toEqual([interval(base.t0, base.t4)]);
  });

  it('computes symmetric difference as two directional differences', () => {
    const result = calculateIntervalSets(
      [interval(base.t0, base.t3), interval(base.t4, base.t5)],
      [interval(base.t2, base.t4)],
    );
    expect(plain(result.symmetricDifference)).toEqual([
      [base.t0.replace('Z', '.000Z'), base.t2.replace('Z', '.000Z')],
      [base.t3.replace('Z', '.000Z'), base.t5.replace('Z', '.000Z')],
    ]);
  });

  it('returns empty symmetric difference for identical duplicated inputs', () => {
    const result = calculateIntervalSets(
      [interval(base.t0, base.t2), interval(base.t0, base.t2)],
      [interval(base.t0, base.t2)],
    );
    expect(result.symmetricDifference).toEqual([]);
  });
});

describe('coverage gaps and summary', () => {
  it('finds gaps only between the overall min start and max end', () => {
    const a = [interval(base.t0, base.t1), interval(base.t4, base.t5)];
    const b = [interval(base.t2, base.t3)];
    expect(plain(findCoverageGaps(a, b))).toEqual([
      [base.t1.replace('Z', '.000Z'), base.t2.replace('Z', '.000Z')],
      [base.t3.replace('Z', '.000Z'), base.t4.replace('Z', '.000Z')],
    ]);
  });

  it('returns no gaps when intervals only touch or cover the entire range', () => {
    expect(
      findCoverageGaps(
        [interval(base.t0, base.t2)],
        [interval(base.t1, base.t4)],
      ),
    ).toEqual([]);
    expect(
      findCoverageGaps([interval(base.t0, base.t1)], [interval(base.t1, base.t2)]),
    ).toEqual([]);
  });

  it('returns explicit empty gaps when there is no valid input', () => {
    const result = calculateIntervalSets([], []);
    expect(result.gaps).toEqual([]);
    expect(result.overallStart).toBeNull();
    expect(result.overallEnd).toBeNull();
  });

  it('uses overall extrema even when an outermost interval belongs to only one group', () => {
    const result = calculateIntervalSets(
      [interval(base.t1, base.t2)],
      [interval(base.t0, base.t1), interval(base.t4, base.t5)],
    );
    expect(result.overallStart).toBe(Date.parse(base.t0));
    expect(result.overallEnd).toBe(Date.parse(base.t5));
    expect(plain(result.gaps)).toEqual([
      [base.t2.replace('Z', '.000Z'), base.t4.replace('Z', '.000Z')],
    ]);
  });

  it('sums durations after normalization and formats millisecond durations', () => {
    const merged = mergeIntervals([
      interval(base.t0, base.t2),
      interval(base.t1, base.t3),
      interval(base.t4, base.t5),
    ]);
    expect(durationMs(merged)).toBe(4 * 3_600_000);
    expect(formatDuration(3_723_004)).toBe('01:02:03.004');
    expect(formatDuration(90_000_000)).toBe('1d 01:00:00.000');
  });

  it('normalizes cross-timezone overlaps by instant', () => {
    const a = [interval('2026-01-01T08:00:00+08:00', '2026-01-01T10:00:00+08:00')];
    const b = [interval('2026-01-01T01:00:00Z', '2026-01-01T02:00:00Z')];
    const result = calculateIntervalSets(a, b);
    expect(result.intersection).toEqual([
      { start: Date.parse(base.t1), end: Date.parse(base.t2) },
    ]);
    expect(result.aMinusB).toEqual([
      { start: Date.parse(base.t0), end: Date.parse(base.t1) },
    ]);
  });
});
