import type {
  Assertion,
  DurationSummary,
  JestStatus,
  StatusCounts,
  Suite,
} from "./types";

export function createStatusCounts(): StatusCounts {
  return {
    total: 0,
    passed: 0,
    failed: 0,
    pending: 0,
    todo: 0,
    skipped: 0,
    disabled: 0,
    unknown: 0,
  };
}

export function countStatuses(statuses: readonly JestStatus[]): StatusCounts {
  const counts = createStatusCounts();
  counts.total = statuses.length;
  for (const status of statuses) counts[status] += 1;
  return counts;
}

export function aggregateAssertions(
  assertions: readonly Assertion[],
): StatusCounts {
  return countStatuses(assertions.map((assertion) => assertion.status));
}

export function aggregateSuites(suites: readonly Suite[]): StatusCounts {
  return countStatuses(suites.map((suite) => suite.status));
}

function sum(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((total, value) => total + value, 0);
}

/**
 * 耗时统一使用毫秒。套件合计优先于顶层范围：
 * - suiteSumMs：具有有效耗时的套件之和，不把缺失耗时当成 0；
 * - wallClockMs：套件最早开始到最晚结束的跨度；
 * - globalRangeMs：顶层 endTime - startTime。
 */
export function summarizeDuration(input: {
  suites: readonly Suite[];
  startTime: number | null;
  endTime: number | null;
  reportedDurationMs: number | null;
}): DurationSummary {
  const durations = input.suites
    .map((suite) => suite.durationMs)
    .filter((value): value is number => value !== null);
  const suiteSumMs = sum(durations);
  const starts = input.suites
    .map((suite) => suite.startTime)
    .filter((value): value is number => value !== null);
  const ends = input.suites
    .map((suite) => suite.endTime)
    .filter((value): value is number => value !== null);
  const earliestStart =
    starts.length > 0
      ? starts.reduce((earliest, value) => Math.min(earliest, value))
      : null;
  const latestEnd =
    ends.length > 0
      ? ends.reduce((latest, value) => Math.max(latest, value))
      : null;
  const wallClockMs =
    earliestStart !== null && latestEnd !== null && latestEnd >= earliestStart
      ? latestEnd - earliestStart
      : null;
  const globalRangeMs =
    input.startTime !== null &&
    input.endTime !== null &&
    input.endTime >= input.startTime
      ? input.endTime - input.startTime
      : null;

  let totalMs: number | null = null;
  let source: DurationSummary["source"] = null;
  if (suiteSumMs !== null) {
    totalMs = suiteSumMs;
    source = "suite-sum";
  } else if (input.reportedDurationMs !== null) {
    totalMs = input.reportedDurationMs;
    source = "global-duration";
  } else if (globalRangeMs !== null) {
    totalMs = globalRangeMs;
    source = "global-range";
  }

  return {
    totalMs,
    source,
    suiteSumMs,
    suitesWithDuration: durations.length,
    suitesMissingDuration: input.suites.length - durations.length,
    suiteTimingComplete:
      input.suites.length > 0 && durations.length === input.suites.length,
    wallClockMs,
    globalRangeMs,
  };
}

export function compareByDurationDesc(
  a: { durationMs: number | null },
  b: { durationMs: number | null },
): number {
  const left = a.durationMs ?? Number.NEGATIVE_INFINITY;
  const right = b.durationMs ?? Number.NEGATIVE_INFINITY;
  return right - left;
}
