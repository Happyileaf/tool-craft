import type { CallFilters, ParseResult } from './types';

const CSV_HEADERS = [
  'recordType',
  'name',
  'pid',
  'syscall',
  'errno',
  'line',
  'resumeLine',
  'returnValue',
  'returnCode',
  'isError',
  'durationMs',
  'timestamp',
  'callCount',
  'errorCount',
  'errorRate',
  'durationCount',
  'totalDurationMs',
  'averageDurationMs',
  'maxDurationMs',
  'errnoCounts',
  'returnCounts',
  'code',
  'message',
  'exitCode',
  'signal',
  'action',
] as const;

type CsvCell = string | number | boolean | null;

function escapeCsvCell(value: CsvCell): string {
  let text = value === null ? '' : String(value);
  if (/^[\s]*[=+@]/.test(text) || /^[\s]*-(?!\d+(?:\.\d+)?(?:\s|$))/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

function countList(items: ReadonlyArray<{ key: string; count: number }>): string {
  return items.map((item) => `${item.key}:${item.count}`).join(';');
}

/** JSON 始终包含完整 result；filters 仅记录导出时的视图条件，不裁剪数据。 */
export function summaryToJson(result: ParseResult, filters?: CallFilters): string {
  return JSON.stringify(
    {
      format: 'strace-log-summary',
      version: 1,
      scope: {
        description: '完整解析结果，不含完整调用参数或原始整行；filters 不裁剪导出数据。',
        filters: filters ?? null,
      },
      limits: result.limits,
      limitFailure: result.limitFailure,
      stats: result.stats,
      syscalls: result.syscalls,
      pids: result.pids,
      errno: result.errno,
      returnValues: result.returnValues,
      calls: result.calls,
      events: result.events,
      diagnostics: result.diagnostics,
    },
    null,
    2,
  );
}

/** 长表 CSV：syscall / pid / errno / call / event / diagnostic 记录使用同一组列。 */
export function resultToCsv(result: ParseResult): string {
  const rows: CsvCell[][] = [];

  for (const item of result.syscalls) {
    rows.push([
      'syscall', item.syscall, null, item.syscall, null, null, null, null, null, null,
      null, null, item.callCount, item.errorCount, item.errorRate, item.durationCount,
      item.totalDurationMs, item.averageDurationMs, item.maxDurationMs,
      countList(item.errnoCounts), countList(item.returnCounts), null, null, null, null, null,
    ]);
  }
  for (const item of result.pids) {
    rows.push([
      'pid', item.pid ?? '', item.pid, null, null, null, null, null, null, null,
      null, null, item.callCount, item.errorCount, item.errorRate, item.durationCount,
      item.totalDurationMs, item.averageDurationMs, item.maxDurationMs,
      countList(item.errnoCounts), countList(item.returnCounts), null, null, null, null, null,
    ]);
  }
  for (const item of result.errno) {
    rows.push([
      'errno', item.errno, null, null, item.errno, null, null, null, null, null,
      null, null, item.callCount, item.errorCount, item.errorRate, item.durationCount,
      item.totalDurationMs, item.averageDurationMs, item.maxDurationMs,
      countList(item.syscallCounts), countList(item.returnCounts), null, null, null, null, null,
    ]);
  }
  for (const item of result.returnValues) {
    rows.push([
      'returnValue', item.returnValue, null, null, null, null, null, item.returnValue, null, null,
      null, null, item.callCount, item.errorCount, item.errorRate, item.durationCount,
      item.totalDurationMs, item.averageDurationMs, item.maxDurationMs,
      countList(item.errnoCounts), countList(item.returnCounts), null, null, null, null, null,
    ]);
  }
  for (const call of result.calls) {
    rows.push([
      'call', null, call.pid, call.syscall, call.errno, call.line, call.resumeLine,
      call.returnValue, call.returnCode, call.isError, call.durationMs, call.timestamp,
      null, null, null, null, null, null, null, null, null, null, null, null, null, null,
    ]);
  }
  for (const event of result.events) {
    rows.push([
      'event', event.kind, event.pid, null, null, event.line, null, null, null, null,
      null, event.timestamp, null, null, null, null, null, null, null, null, null, null,
      null, event.exitCode, event.signal, event.action,
    ]);
  }
  for (const diagnostic of result.diagnostics) {
    rows.push([
      'diagnostic', null, diagnostic.pid, diagnostic.syscall, null, diagnostic.line, null,
      null, null, null, null, null, null, null, null, null, null, null, null, null, null,
      diagnostic.code, diagnostic.message, null, null, null,
    ]);
  }

  return [CSV_HEADERS, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}
