import type {
  ExportSummary,
  ParseResult,
  ThreadInfo,
  ThreadState,
} from './types';

function createStateCounts(): Record<ThreadState, number> {
  return {
    NEW: 0,
    RUNNABLE: 0,
    BLOCKED: 0,
    WAITING: 0,
    TIMED_WAITING: 0,
    TERMINATED: 0,
    UNKNOWN: 0,
  };
}

export function buildExportSummary(
  result: ParseResult,
  threads: readonly ThreadInfo[],
): ExportSummary {
  const exportedStateCounts = createStateCounts();
  for (const thread of threads) exportedStateCounts[thread.state] += 1;

  return {
    totalThreads: result.stats.totalThreads,
    stateCounts: { ...result.stats.stateCounts },
    exportedThreads: threads.length,
    exportedStateCounts,
  };
}

export function buildJsonExport(
  result: ParseResult,
  threads: readonly ThreadInfo[] = result.threads,
): string {
  return JSON.stringify(
    {
      schema: 'jstack-thread-summary/v1',
      format: result.format,
      summary: buildExportSummary(result, threads),
      warnings: result.warnings,
      threads,
    },
    null,
    2,
  );
}

function neutralizeSpreadsheetFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string | number | boolean | null): string {
  const text = value === null ? '' : String(value);
  const safe = neutralizeSpreadsheetFormula(text);
  return `"${safe.replace(/"/g, '""')}"`;
}

const CSV_HEADERS = [
  'index',
  'name',
  'state',
  'state_detail',
  'daemon',
  'priority',
  'os_priority',
  'tid',
  'nid',
  'start_line',
  'frame_count',
  'lock_count',
  'waiting_or_parking_objects',
  'locked_objects',
  'truncated',
  'frames',
  'locks',
] as const;

export function buildCsvExport(threads: readonly ThreadInfo[]): string {
  const rows = threads.map((thread) => {
    const waitingLocks = thread.locks.filter((lock) => lock.action !== 'locked');
    const heldLocks = thread.locks.filter((lock) => lock.action === 'locked');
    const formatLock = (lock: (typeof thread.locks)[number]) =>
      `${lock.action} ${lock.objectId ?? ''} ${lock.objectClass}`.trim();

    return [
      thread.index,
      thread.name,
      thread.state,
      thread.stateDetail,
      thread.daemon,
      thread.priority,
      thread.osPriority,
      thread.tid,
      thread.nid,
      thread.startLine,
      thread.frames.length,
      thread.locks.length,
      waitingLocks.map(formatLock).join('\n'),
      heldLocks.map(formatLock).join('\n'),
      thread.truncated,
      thread.frames.map((frame) => frame.text).join('\n'),
      thread.locks.map((lock) => `${lock.raw} (line ${lock.line})`).join('\n'),
    ]
      .map(csvCell)
      .join(',');
  });

  return `\uFEFF${[CSV_HEADERS.join(','), ...rows].join('\r\n')}`;
}
