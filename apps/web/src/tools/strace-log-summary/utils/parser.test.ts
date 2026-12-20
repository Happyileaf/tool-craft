import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, SAMPLE_INPUT } from '../constants';
import { resultToCsv, summaryToJson } from './exporters';
import {
  filterCalls,
  parseStraceLog,
  parseStraceTimestamp,
  sortAggregates,
  sortCalls,
} from './parser';

const MIXED_LOG = [
  '[pid 101] 12:00:00.000000 openat(AT_FDCWD, "/srv/a", O_RDONLY) = 3 <0.001000>',
  '[pid 102] 12:00:00.001000 read(4, 0x1000, 16) = 5 <0.002000>',
  '[pid 101] 12:00:00.002000 openat(AT_FDCWD, "/srv/missing", O_RDONLY) = -1 ENOENT (No such file) <0.010000>',
  '[pid 102] 12:00:00.003000 read(5, 0x2000, 16) = -1 EAGAIN (Try again) <0.020000>',
  '[pid 101] 12:00:00.004000 close(3) = 0',
  '[pid 102] 12:00:00.005000 write(1, "ok", 2) = 2 <0.000500>',
  '[pid 101] 12:00:00.006000 openat(AT_FDCWD, "/srv/b", O_RDONLY <unfinished ...>',
  '[pid 101] 12:00:00.007000 <... openat resumed>) = 4 <0.030000>',
  '[pid 101] 12:00:00.008000 +++ exited with 0 +++',
  'not an strace line',
].join('\n');

function parseLines(...lines: string[]) {
  return parseStraceLog(lines.join('\n'));
}

describe('strace parser core', () => {
  it('aggregates a multi-PID mixed log consistently with independent totals', () => {
    const result = parseStraceLog(MIXED_LOG);
    expect(result.calls).toHaveLength(7);
    expect(result.stats.completedCalls).toBe(7);
    expect(result.stats.errorCalls).toBe(2);
    expect(result.stats.durationSamples).toBe(6);
    expect(result.stats.totalDurationMs).toBeCloseTo(63.5, 8);
    expect(result.stats.exitEvents).toBe(1);
    expect(result.stats.diagnostics).toBe(1);

    const openat = result.syscalls.find((item) => item.syscall === 'openat');
    expect(openat).toMatchObject({
      callCount: 3,
      errorCount: 1,
      durationCount: 3,
      maxDurationMs: 30,
    });
    expect(openat?.errorRate).toBeCloseTo(1 / 3, 8);
    expect(openat?.totalDurationMs).toBeCloseTo(41, 8);
    expect(openat?.averageDurationMs).toBeCloseTo(41 / 3, 8);

    const read = result.syscalls.find((item) => item.syscall === 'read');
    expect(read).toMatchObject({ callCount: 2, errorCount: 1, totalDurationMs: 22, maxDurationMs: 20 });

    const pid101 = result.pids.find((item) => item.pid === '101');
    expect(pid101).toMatchObject({ callCount: 4, errorCount: 1, durationCount: 3, maxDurationMs: 30 });
    expect(pid101?.totalDurationMs).toBeCloseTo(41, 8);
    const pid102 = result.pids.find((item) => item.pid === '102');
    expect(pid102).toMatchObject({ callCount: 3, errorCount: 1, totalDurationMs: 22.5 });
    expect(result.returnValues.find((item) => item.returnValue === '-1')).toMatchObject({
      callCount: 2,
      errorCount: 2,
      totalDurationMs: 30,
      maxDurationMs: 20,
    });
  });

  it('parses successful and failed return codes and errno values', () => {
    const result = parseLines(
      'openat(1, "x", 0) = 3 <0.000010>',
      'openat(1, "y", 0) = -1 ENOENT (No such file or directory) <0.000020>',
      'read(2, 0x1, 4) = -1 EAGAIN (Resource temporarily unavailable)',
    );
    expect(result.calls[0]).toMatchObject({ returnValue: '3', returnCode: 3, isError: false, errno: null });
    expect(result.calls[1]).toMatchObject({ returnValue: '-1', returnCode: -1, isError: true, errno: 'ENOENT' });
    expect(result.calls[2]).toMatchObject({ returnCode: -1, isError: true, errno: 'EAGAIN' });
    expect(result.errno.map((item) => [item.errno, item.callCount])).toEqual([
      ['EAGAIN', 1],
      ['ENOENT', 1],
    ]);
    expect(result.errno.find((item) => item.errno === 'ENOENT')).toMatchObject({
      errorRate: 1,
      durationCount: 1,
      totalDurationMs: 0.02,
      maxDurationMs: 0.02,
    });
    expect(result.errno.find((item) => item.errno === 'EAGAIN')).toMatchObject({
      totalDurationMs: null,
      maxDurationMs: null,
    });
  });

  it('preserves physical source lines and pairs resume lines with start and finish rows', () => {
    const result = parseStraceLog(MIXED_LOG);
    const resumed = result.calls.find((call) => call.resumed);
    expect(resumed).toMatchObject({ line: 7, resumeLine: 8, durationMs: 30, pid: '101' });
    expect(result.calls.find((call) => call.syscall === 'close')?.line).toBe(5);
    expect(result.diagnostics[0]?.line).toBe(10);
  });

  it('supports bracketed and bare PID prefixes in either common timestamp order', () => {
    const result = parseLines(
      '[pid 42] 12:00:00.1 openat(1, 2, 3) = 1',
      '43 12:00:00.2 read(1, 2, 3) = 2',
      '12:00:00.3 [pid 44] write(1, 2, 3) = 3',
      '12:00:00.4 45 close(1) = 0',
    );
    expect(result.calls.map((call) => call.pid)).toEqual(['42', '43', '44', '45']);
    expect(result.calls.map((call) => call.timestamp)).toEqual([
      '12:00:00.1', '12:00:00.2', '12:00:00.3', '12:00:00.4',
    ]);
  });

  it('accepts calls without PID and without duration while keeping both fields null', () => {
    const result = parseLines('close(3) = 0', '[pid 9] close(4) = 0');
    expect(result.calls[0]).toMatchObject({ pid: null, timestamp: null, durationMs: null });
    expect(result.calls[1]?.durationMs).toBeNull();
    const close = result.syscalls[0];
    expect(close?.totalDurationMs).toBeNull();
    expect(close?.averageDurationMs).toBeNull();
    expect(close?.maxDurationMs).toBeNull();
    expect(close?.durationCount).toBe(0);
  });

  it('converts time-only, epoch, and ISO timestamps without inventing dates', () => {
    expect(parseStraceTimestamp('12:34:56.123456')).toMatchObject({
      secondsOfDay: 45296.123456,
      epochMs: null,
      iso: null,
    });
    expect(parseStraceTimestamp('1767225600.5')).toMatchObject({
      epochMs: 1767225600500,
      iso: '2026-01-01T00:00:00.500Z',
    });
    expect(parseStraceTimestamp('2026-01-02T03:04:05.123456Z')).toMatchObject({
      epochMs: 1767323045123,
      iso: '2026-01-02T03:04:05.123Z',
    });
    expect(parseStraceTimestamp('2026-02-30T03:04:05Z')).toBeNull();
    const result = parseLines('2026-01-02T03:04:05Z close(1) = 0');
    expect(result.calls).toHaveLength(1);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('warns for an invalid timestamp but still aggregates the valid syscall', () => {
    const result = parseLines('2026-02-30T03:04:05Z close(1) = 0 <0.001>');
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0]?.timestamp).toBe('2026-02-30T03:04:05Z');
    expect(result.diagnostics[0]).toMatchObject({ code: 'invalid-timestamp', line: 1 });
  });

  it('does not treat a missing duration as zero in global and group totals', () => {
    const result = parseLines('close(1) = 0', 'close(2) = 0 <0>');
    expect(result.stats.durationSamples).toBe(1);
    expect(result.stats.totalDurationMs).toBe(0);
    expect(result.calls[0]?.durationMs).toBeNull();
    expect(result.calls[1]?.durationMs).toBe(0);
    expect(result.syscalls[0]).toMatchObject({ totalDurationMs: 0, durationCount: 1 });
  });

  it('normalizes duration seconds to milliseconds and warns on invalid values', () => {
    const result = parseLines(
      'close(1) = 0 <0.012345>',
      'close(2) = 0 <fast>',
      'close(3) = 0 <-1>',
    );
    expect(result.calls[0]?.durationMs).toBeCloseTo(12.345, 8);
    expect(result.calls[1]?.durationMs).toBeNull();
    expect(result.calls[2]?.durationMs).toBeNull();
    expect(result.stats.diagnosticsByCode['invalid-duration']).toBe(2);
  });

  it('reports unfinished starts and excludes them from completed calls', () => {
    const result = parseLines('[pid 7] read(3, 0x1, 2 <unfinished ...>');
    expect(result.calls).toHaveLength(0);
    expect(result.stats.completedCalls).toBe(0);
    expect(result.diagnostics[0]).toMatchObject({ line: 1, code: 'unfinished', syscall: 'read', pid: '7' });
  });

  it('matches resumed calls by PID and syscall while allowing different PIDs', () => {
    const result = parseLines(
      '[pid 1] read(3, 0x1, 2 <unfinished ...>',
      '[pid 2] read(3, 0x1, 2 <unfinished ...>',
      '[pid 2] <... read resumed>) = 2 <0.002>',
      '[pid 1] <... read resumed>) = 1 <0.001>',
    );
    expect(result.calls.map((call) => [call.pid, call.line, call.resumeLine])).toEqual([
      ['2', 2, 3],
      ['1', 1, 4],
    ]);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('diagnoses an unmatched resume without creating a phantom call', () => {
    const result = parseLines('[pid 8] <... read resumed>) = 1 <0.001>');
    expect(result.calls).toHaveLength(0);
    expect(result.diagnostics[0]?.code).toBe('unmatched-resume');
  });

  it('diagnoses duplicate resume lines without double counting', () => {
    const result = parseLines(
      'read(3, 0x1, 2 <unfinished ...>',
      '<... read resumed>) = 1 <0.001>',
      '<... read resumed>) = 1 <0.001>',
    );
    expect(result.calls).toHaveLength(1);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({ line: 3, code: 'duplicate-resume' });
  });

  it('separates truncated calls and truncated resumes from malformed mixed text', () => {
    const result = parseLines(
      'read(3, 0xdeadbeef, 4096',
      '<... write resumed>',
      'this is ltrace or arbitrary text',
    );
    expect(result.calls).toHaveLength(0);
    expect(result.diagnostics.map((item) => item.code)).toEqual([
      'truncated-call', 'truncated-resume', 'malformed-line',
    ]);
    expect(result.diagnostics.map((item) => item.line)).toEqual([1, 2, 3]);
  });

  it('handles invalid return text and unsupported records without NaN or Infinity', () => {
    const result = parseLines('read(3, buf) = ???', 'close(1) = 0 <0.001>');
    expect(result.calls).toHaveLength(1);
    expect(result.diagnostics[0]?.code).toBe('invalid-return');
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('NaN');
    expect(serialized).not.toContain('Infinity');
  });

  it('recognizes exit, kill, signal, and process lifecycle lines', () => {
    const result = parseLines(
      '[pid 5] +++ exited with 0 +++',
      '[pid 5] +++ killed by SIGKILL +++',
      '[pid 6] --- SIGCHLD {si_pid=5} ---',
      'strace: Process 7 attached',
      'strace: Process 7 detached',
    );
    expect(result.stats.exitEvents).toBe(2);
    expect(result.stats.signalEvents).toBe(1);
    expect(result.stats.processEvents).toBe(2);
    expect(result.events[0]).toMatchObject({ kind: 'exit', exitCode: 0, pid: '5', line: 1 });
    expect(result.events[1]).toMatchObject({ signal: 'SIGKILL' });
    expect(result.diagnostics).toHaveLength(0);
  });

  it('handles empty input, blank lines, and BOM', () => {
    expect(parseStraceLog('')).toMatchObject({ status: 'empty', calls: [], stats: { totalLines: 0 } });
    expect(parseStraceLog('  \n\r\n').stats.blankLines).toBe(2);
    const bom = parseStraceLog('\uFEFFclose(1) = 0\n');
    expect(bom.calls).toHaveLength(1);
    expect(bom.calls[0]?.line).toBe(1);
  });

  it('rejects oversized character and line input instead of publishing partial aggregates', () => {
    const characterLimited = parseStraceLog('close(1) = 0', { maxCharacters: 5, maxLines: 100 });
    expect(characterLimited).toMatchObject({ rejected: true, limitFailure: 'characters', calls: [] });
    const lineLimited = parseStraceLog('close(1) = 0\nclose(2) = 0', { maxCharacters: 1000, maxLines: 1 });
    expect(lineLimited).toMatchObject({ rejected: true, limitFailure: 'lines', calls: [] });
  });

  it('parses the exported sample and never produces non-finite aggregate numbers', () => {
    const result = parseStraceLog(SAMPLE_INPUT);
    expect(result.calls.length).toBeGreaterThanOrEqual(6);
    expect(result.calls.some((call) => call.resumed)).toBe(true);
    expect(result.events.some((event) => event.kind === 'exit')).toBe(true);
    for (const row of [...result.syscalls, ...result.pids]) {
      for (const value of [row.errorRate, row.totalDurationMs, row.averageDurationMs, row.maxDurationMs]) {
        if (value !== null) expect(Number.isFinite(value)).toBe(true);
      }
    }
  });
});

describe('filtering and stable sorting', () => {
  const result = parseStraceLog(MIXED_LOG);

  it('filters by errno, syscall and PID together', () => {
    const filtered = filterCalls(result.calls, {
      ...DEFAULT_FILTERS,
      syscall: 'openat', pid: '101', errno: 'ENOENT',
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.line).toBe(3);
  });

  it('applies the slow-call threshold and excludes unknown durations rather than treating them as zero', () => {
    const slow = filterCalls(result.calls, { ...DEFAULT_FILTERS, minDurationMs: 20 });
    expect(slow.map((call) => call.line)).toEqual([4, 7]);
    const atThreshold = filterCalls(result.calls, { ...DEFAULT_FILTERS, minDurationMs: 20, syscall: 'read' });
    expect(atThreshold.map((call) => call.line)).toEqual([4]);
    const zero = filterCalls(result.calls, { ...DEFAULT_FILTERS, minDurationMs: 0 });
    expect(zero).toHaveLength(6);
    expect(zero.some((call) => call.durationMs === null)).toBe(false);
  });

  it('supports error-only and text search across safe structured fields', () => {
    expect(filterCalls(result.calls, { ...DEFAULT_FILTERS, errorsOnly: true }).map((call) => call.line)).toEqual([3, 4]);
    expect(filterCalls(result.calls, { ...DEFAULT_FILTERS, query: '12:00:00.006' }).map((call) => call.line)).toEqual([7]);
    expect(filterCalls(result.calls, { ...DEFAULT_FILTERS, query: 'EAGAIN' }).map((call) => call.line)).toEqual([4]);
    expect(filterCalls(result.calls, { ...DEFAULT_FILTERS, query: 'openat' })).toHaveLength(3);
  });

  it('sorts call columns and keeps exact ties in original physical-line order in both directions', () => {
    const tied = parseLines(
      'close(1) = 0 <0.001>',
      'close(2) = 0 <0.001>',
      'close(3) = 0 <0.001>',
    ).calls;
    expect(sortCalls(tied, 'durationMs', 'desc').map((call) => call.line)).toEqual([1, 2, 3]);
    expect(sortCalls(tied, 'durationMs', 'asc').map((call) => call.line)).toEqual([1, 2, 3]);
    expect(sortCalls(result.calls, 'durationMs', 'desc')[0]?.line).toBe(7);
  });

  it('places missing durations last regardless of direction and stably sorts aggregates', () => {
    expect(sortCalls(result.calls, 'durationMs', 'asc').at(-1)?.durationMs).toBeNull();
    expect(sortCalls(result.calls, 'durationMs', 'desc').at(-1)?.durationMs).toBeNull();
    const rows = result.syscalls;
    const descending = sortAggregates(rows, 'callCount', 'desc');
    expect(descending.map((row) => [row.syscall, row.callCount])).toEqual([
      ['openat', 3], ['read', 2], ['close', 1], ['write', 1],
    ]);
    expect(sortAggregates(rows, 'callCount', 'asc')[0]?.callCount).toBe(1);
  });
});

describe('privacy-safe complete exports', () => {
  const privateLog = [
    '[pid 11] 12:00:00.000000 openat(AT_FDCWD, "/private/secret-token", O_RDONLY) = -1 ENOENT (No such file) <0.010000>',
    '[pid 11] 12:00:00.001000 read(3, 0xdeadbeef, 4096 <unfinished ...>',
    'garbage with /private/secret-token',
  ].join('\n');

  it('exports the full result even when current filters and visible rows are narrowed', () => {
    const result = parseStraceLog(MIXED_LOG);
    const json = summaryToJson(result, { ...DEFAULT_FILTERS, errorsOnly: true });
    const report = JSON.parse(json) as {
      scope: { filters: { errorsOnly: boolean } };
      calls: unknown[];
      syscalls: unknown[];
      pids: unknown[];
      diagnostics: unknown[];
    };
    expect(report.scope.filters.errorsOnly).toBe(true);
    expect(report.calls).toHaveLength(7);
    expect(report.syscalls).toHaveLength(4);
    expect(report.pids).toHaveLength(2);
    expect(report.diagnostics).toHaveLength(1);
    const fullJson = JSON.parse(json) as { returnValues: unknown[] };
    expect(fullJson.returnValues.length).toBeGreaterThan(0);

    const csv = resultToCsv(result);
    expect(csv).toContain('"call"');
    expect(csv).toContain('"syscall"');
    expect(csv).toContain('"pid"');
    expect(csv).toContain('"diagnostic"');
    expect(csv.match(/"call"/g)).toHaveLength(7);
    expect(csv.match(/"diagnostic"/g)).toHaveLength(1);
  });

  it('omits complete arguments, raw lines and private paths from JSON and CSV', () => {
    const result = parseStraceLog(privateLog);
    const json = summaryToJson(result);
    const csv = resultToCsv(result);
    for (const exported of [json, csv]) {
      expect(exported).not.toContain('secret-token');
      expect(exported).not.toContain('/private/');
      expect(exported).not.toContain('deadbeef');
      expect(exported).not.toContain('garbage with');
      expect(exported).not.toContain('0x');
    }
    expect(json).toContain('"line": 2');
    expect(json).toContain('"code": "unfinished"');
    expect(csv).toContain('unfinished');
  });

  it('escapes CSV quotes and formula-like diagnostic text', () => {
    const result = parseStraceLog('[pid =cmd|calc] close(1) = 0');
    const csv = resultToCsv(result);
    expect(csv).toContain("'=cmd|calc");
    expect(csv.startsWith('"recordType","name"')).toBe(true);
    const headerColumns = csv.split('\r\n')[0]?.split(',').length;
    for (const row of csv.split('\r\n').slice(1)) {
      expect(row.split(',').length).toBe(headerColumns);
    }
  });
});
