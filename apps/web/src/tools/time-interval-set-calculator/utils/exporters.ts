import type { IntervalSetResult, OperationKey } from './intervals';
import { formatDuration } from './intervals';
import { formatUtcIso } from './parser';

export const ALL_OPERATION_KEYS: readonly OperationKey[] = [
  'aUnion',
  'bUnion',
  'intersection',
  'aMinusB',
  'bMinusA',
  'symmetricDifference',
  'gaps',
];

function csvCell(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}

/** 导出当前选择的运算；所有时间均为标准化 UTC ISO，不包含原始输入或错误行。 */
export function intervalsToJson(
  result: IntervalSetResult,
  operations: readonly OperationKey[] = ALL_OPERATION_KEYS,
): string {
  const operationIntervals = Object.fromEntries(
    operations.map((key) => [
      key,
      result[key].map((interval) => ({
        start: formatUtcIso(interval.start),
        end: formatUtcIso(interval.end),
        durationMs: interval.end - interval.start,
      })),
    ]),
  );

  return JSON.stringify(
    {
      format: 'time-interval-set-calculator',
      version: 1,
      intervalSemantics: '[start,end)',
      overallRange:
        result.overallStart === null || result.overallEnd === null
          ? null
          : {
              start: formatUtcIso(result.overallStart),
              end: formatUtcIso(result.overallEnd),
            },
      operations: operationIntervals,
    },
    null,
    2,
  );
}

export function intervalsToCsv(
  result: IntervalSetResult,
  operations: readonly OperationKey[] = ALL_OPERATION_KEYS,
): string {
  const rows: Array<Array<string | number>> = [
    ['operation', 'start_utc', 'end_utc', 'duration_ms', 'duration'],
  ];

  for (const operation of operations) {
    for (const interval of result[operation]) {
      rows.push([
        operation,
        formatUtcIso(interval.start),
        formatUtcIso(interval.end),
        interval.end - interval.start,
        formatDuration(interval.end - interval.start),
      ]);
    }
  }

  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
