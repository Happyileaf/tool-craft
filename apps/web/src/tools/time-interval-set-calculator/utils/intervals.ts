import type { TimeInterval } from './parser';

export type { TimeInterval } from './parser';

export type OperationKey =
  | 'aUnion'
  | 'bUnion'
  | 'intersection'
  | 'aMinusB'
  | 'bMinusA'
  | 'symmetricDifference'
  | 'gaps';

export interface IntervalSetResult {
  aUnion: TimeInterval[];
  bUnion: TimeInterval[];
  intersection: TimeInterval[];
  aMinusB: TimeInterval[];
  bMinusA: TimeInterval[];
  symmetricDifference: TimeInterval[];
  gaps: TimeInterval[];
  allUnion: TimeInterval[];
  overallStart: number | null;
  overallEnd: number | null;
}

export function durationMs(intervals: readonly TimeInterval[]): number {
  return intervals.reduce((total, interval) => total + interval.end - interval.start, 0);
}

/** 排序并合并重叠、包含、相邻及重复区间，不修改输入数组。 */
export function mergeIntervals(intervals: readonly TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) {
    return [];
  }

  const sorted = [...intervals].sort(
    (left, right) => left.start - right.start || left.end - right.end,
  );
  const merged: TimeInterval[] = [];

  for (const interval of sorted) {
    const current = merged[merged.length - 1];
    if (current && interval.start <= current.end) {
      current.end = Math.max(current.end, interval.end);
    } else {
      merged.push({ start: interval.start, end: interval.end });
    }
  }

  return merged;
}

/** 两个已合并区间集合的交集。 */
export function intersectIntervals(
  intervalsA: readonly TimeInterval[],
  intervalsB: readonly TimeInterval[],
): TimeInterval[] {
  const a = mergeIntervals(intervalsA);
  const b = mergeIntervals(intervalsB);
  const result: TimeInterval[] = [];
  let indexA = 0;
  let indexB = 0;

  while (indexA < a.length && indexB < b.length) {
    const intervalA = a[indexA]!;
    const intervalB = b[indexB]!;
    const start = Math.max(intervalA.start, intervalB.start);
    const end = Math.min(intervalA.end, intervalB.end);

    if (start < end) {
      result.push({ start, end });
    }

    if (intervalA.end < intervalB.end) {
      indexA += 1;
    } else if (intervalB.end < intervalA.end) {
      indexB += 1;
    } else {
      indexA += 1;
      indexB += 1;
    }
  }

  return result;
}

/** 从 A 中减去 A∩B；B 的多重叠区间不会导致重复片段。 */
export function subtractIntervals(
  intervalsA: readonly TimeInterval[],
  intervalsB: readonly TimeInterval[],
): TimeInterval[] {
  const a = mergeIntervals(intervalsA);
  const b = mergeIntervals(intervalsB);
  const result: TimeInterval[] = [];
  let firstB = 0;

  for (const interval of a) {
    while (firstB < b.length && b[firstB]!.end <= interval.start) {
      firstB += 1;
    }

    let cursor = interval.start;
    for (let index = firstB; index < b.length; index += 1) {
      const removal = b[index]!;
      if (removal.start >= interval.end) {
        break;
      }

      if (removal.start > cursor) {
        result.push({ start: cursor, end: Math.min(removal.start, interval.end) });
      }
      cursor = Math.max(cursor, removal.end);
      if (cursor >= interval.end) {
        break;
      }
    }

    if (cursor < interval.end) {
      result.push({ start: cursor, end: interval.end });
    }
  }

  return result;
}

/**
 * 总覆盖范围为全部有效输入的最小起点到最大终点，空档只取该范围内、
 * 合并后的 A∪B 未覆盖部分；首尾之外不补空档。
 */
export function findCoverageGaps(
  intervalsA: readonly TimeInterval[],
  intervalsB: readonly TimeInterval[],
): TimeInterval[] {
  const all = [...intervalsA, ...intervalsB];
  if (all.length === 0) {
    return [];
  }

  let overallStart = Number.POSITIVE_INFINITY;
  let overallEnd = Number.NEGATIVE_INFINITY;
  for (const interval of all) {
    overallStart = Math.min(overallStart, interval.start);
    overallEnd = Math.max(overallEnd, interval.end);
  }

  const covered = mergeIntervals(all);
  const gaps: TimeInterval[] = [];
  let cursor = overallStart;

  for (const interval of covered) {
    if (interval.start > cursor) {
      gaps.push({ start: cursor, end: Math.min(interval.start, overallEnd) });
    }
    cursor = Math.max(cursor, interval.end);
    if (cursor >= overallEnd) {
      break;
    }
  }

  if (cursor < overallEnd) {
    gaps.push({ start: cursor, end: overallEnd });
  }

  return gaps;
}

export function calculateIntervalSets(
  intervalsA: readonly TimeInterval[],
  intervalsB: readonly TimeInterval[],
): IntervalSetResult {
  const aUnion = mergeIntervals(intervalsA);
  const bUnion = mergeIntervals(intervalsB);
  const aMinusB = subtractIntervals(aUnion, bUnion);
  const bMinusA = subtractIntervals(bUnion, aUnion);
  const allUnion = mergeIntervals([...aUnion, ...bUnion]);
  let overallStart: number | null = null;
  let overallEnd: number | null = null;
  for (const interval of [...intervalsA, ...intervalsB]) {
    overallStart = overallStart === null ? interval.start : Math.min(overallStart, interval.start);
    overallEnd = overallEnd === null ? interval.end : Math.max(overallEnd, interval.end);
  }

  return {
    aUnion,
    bUnion,
    intersection: intersectIntervals(aUnion, bUnion),
    aMinusB,
    bMinusA,
    symmetricDifference: mergeIntervals([...aMinusB, ...bMinusA]),
    gaps: findCoverageGaps(aUnion, bUnion),
    allUnion,
    overallStart,
    overallEnd,
  };
}

/** 精确到毫秒的持续时间，例如 01:02:03.004；超过 24 小时增加天数前缀。 */
export function formatDuration(milliseconds: number): string {
  const days = Math.floor(milliseconds / 86_400_000);
  const remainder = milliseconds % 86_400_000;
  const hours = Math.floor(remainder / 3_600_000);
  const minutes = Math.floor((remainder % 3_600_000) / 60_000);
  const seconds = Math.floor((remainder % 60_000) / 1_000);
  const millis = remainder % 1_000;
  const pad = (value: number, length = 2) => String(value).padStart(length, '0');
  const time = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(millis, 3)}`;
  return days > 0 ? `${days}d ${time}` : time;
}
