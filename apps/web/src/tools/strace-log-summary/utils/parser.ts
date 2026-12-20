import { STRACE_LIMITS } from '../constants';
import type {
  CallAggregate,
  CallFilters,
  ParseDiagnostic,
  ParseResult,
  ParseStats,
  StraceCall,
  StraceEvent,
  StraceTimestamp,
  SyscallSummary,
  PidSummary,
  ErrnoSummary,
  ReturnValueSummary,
  CountItem,
  CallSortKey,
  SortDirection,
  DiagnosticCode,
} from './types';

const SYSCALL_NAME = /^[A-Za-z_][A-Za-z0-9_$]*\(/;
const MAX_DURATION_SECONDS = 1e12;

interface Prefix {
  pid: string | null;
  timestamp: string | null;
  body: string;
}

interface ParsedResult {
  returnValue: string;
  returnCode: number | null;
  errno: string | null;
  isError: boolean;
  durationMs: number | null;
  durationIssue: boolean;
}

type Body =
  | { kind: 'complete'; syscall: string; result: ParsedResult }
  | { kind: 'unfinished'; syscall: string }
  | { kind: 'resume'; syscall: string; result: ParsedResult }
  | { kind: 'event'; event: Omit<StraceEvent, 'line' | 'pid' | 'timestamp'> }
  | { kind: 'diagnostic'; code: DiagnosticCode; message: string; syscall: string | null }
  | { kind: 'unsupported' };

interface PendingCall {
  line: number;
  pid: string | null;
  syscall: string;
  timestamp: string | null;
}

function emptyDiagnosticCounts(): Record<DiagnosticCode, number> {
  return {
    unfinished: 0,
    'unmatched-resume': 0,
    'duplicate-resume': 0,
    'truncated-call': 0,
    'truncated-resume': 0,
    'malformed-line': 0,
    'invalid-duration': 0,
    'invalid-timestamp': 0,
    'invalid-return': 0,
  };
}

function emptyStats(): ParseStats {
  return {
    totalLines: 0,
    blankLines: 0,
    completedCalls: 0,
    errorCalls: 0,
    durationSamples: 0,
    totalDurationMs: null,
    exitEvents: 0,
    signalEvents: 0,
    processEvents: 0,
    diagnostics: 0,
    diagnosticsByCode: emptyDiagnosticCounts(),
  };
}

function emptyResult(
  status: ParseResult['status'],
  limits = STRACE_LIMITS,
): ParseResult {
  return {
    status,
    rejected: false,
    limitFailure: null,
    limits,
    stats: emptyStats(),
    calls: [],
    syscalls: [],
    pids: [],
    errno: [],
    returnValues: [],
    events: [],
    diagnostics: [],
  };
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function validDateParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): boolean {
  if (year < 1000 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

function normalizeFraction(fraction: string | undefined): string {
  return (fraction ?? '').slice(0, 3).padEnd(3, '0');
}

/** 解析常见 epoch、HH:MM:SS[.微秒] 和 ISO/日期时间前缀；非法日期返回 null。 */
export function parseStraceTimestamp(raw: string): StraceTimestamp | null {
  const value = raw.trim();
  const epochMatch = /^(\d{10}(?:\.\d+)?)$/.exec(value);
  if (epochMatch?.[1]) {
    const seconds = Number(epochMatch[1]);
    const epochMs = seconds * 1000;
    if (!Number.isFinite(epochMs) || Math.abs(epochMs) > 8.64e15) return null;
    const date = new Date(epochMs);
    if (Number.isNaN(date.getTime())) return null;
    return {
      raw: value,
      secondsOfDay: null,
      epochMs,
      iso: date.toISOString(),
    };
  }

  const dateTime = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  if (dateTime) {
    const year = Number(dateTime[1]);
    const month = Number(dateTime[2]);
    const day = Number(dateTime[3]);
    const hour = Number(dateTime[4]);
    const minute = Number(dateTime[5]);
    const second = Number(dateTime[6]);
    if (!validDateParts(year, month, day, hour, minute, second)) return null;

    const zone = dateTime[8];
    let offsetMinutes = 0;
    if (zone && zone !== 'Z') {
      const sign = zone[0] === '-' ? -1 : 1;
      const zoneHour = Number(zone.slice(1, 3));
      const zoneMinute = Number(zone.slice(-2));
      if (zoneHour > 23 || zoneMinute > 59) return null;
      offsetMinutes = sign * (zoneHour * 60 + zoneMinute);
    }
    const fractionMs = Number(normalizeFraction(dateTime[7]));
    const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) + fractionMs;
    const epochMs = zone ? utcMs - offsetMinutes * 60_000 : null;
    const localIso = `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}.${normalizeFraction(dateTime[7])}`;
    if (epochMs !== null) {
      const date = new Date(epochMs);
      if (Number.isNaN(date.getTime())) return null;
      return { raw: value, secondsOfDay: hour * 3600 + minute * 60 + second + fractionMs / 1000, epochMs, iso: date.toISOString() };
    }
    return { raw: value, secondsOfDay: hour * 3600 + minute * 60 + second + fractionMs / 1000, epochMs: null, iso: localIso };
  }

  const timeOnly = /^(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:\s([+-]\d{4}))?$/.exec(value);
  if (!timeOnly) return null;
  const hour = Number(timeOnly[1]);
  const minute = Number(timeOnly[2]);
  const second = Number(timeOnly[3]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const fraction = timeOnly[4] ? Number(`0.${timeOnly[4].slice(0, 9)}`) : 0;
  return {
    raw: value,
    secondsOfDay: hour * 3600 + minute * 60 + second + fraction,
    epochMs: null,
    iso: null,
  };
}

function consumePrefix(raw: string): { prefix: Prefix; invalidTimestamp: string | null } {
  let rest = raw.trimStart();
  let pid: string | null = null;
  let timestamp: string | null = null;
  let invalidTimestamp: string | null = null;

  for (let pass = 0; pass < 2; pass += 1) {
    if (timestamp === null) {
      const dateTime = /^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)(?:\s+|$)/.exec(rest);
      const timeOnly = /^(\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:\s[+-]\d{4})?)(?:\s+|$)/.exec(rest);
      const epoch = /^(\d{10}(?:\.\d+)?)(?:\s+|$)/.exec(rest);
      const match = dateTime ?? timeOnly ?? epoch;
      if (match?.[1]) {
        timestamp = match[1];
        if (parseStraceTimestamp(timestamp) === null) invalidTimestamp = timestamp;
        rest = rest.slice(match[0].length).trimStart();
        continue;
      }
    }

    if (pid === null) {
      const bracketed = /^\[pid\s+([^\]\s]+)\]\s*/i.exec(rest);
      const bare = /^(\d+)\s+/.exec(rest);
      const match = bracketed ?? bare;
      if (match?.[1]) {
        pid = match[1];
        rest = rest.slice(match[0].length);
      }
    }
  }

  return { prefix: { pid, timestamp, body: rest.trimEnd() }, invalidTimestamp };
}

function parseDuration(value: string): number | null {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) return null;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_DURATION_SECONDS) return null;
  const milliseconds = seconds * 1000;
  return Number.isFinite(milliseconds) ? milliseconds : null;
}

function parseResult(rawResult: string): ParsedResult {
  let result = rawResult.trim();
  let durationMs: number | null = null;
  let durationIssue = false;
  const durationMatch = /\s*<([^<>]*)>\s*$/.exec(result);
  if (durationMatch) {
    const durationRaw = durationMatch[1] ?? '';
    durationMs = parseDuration(durationRaw);
    if (durationMs === null) durationIssue = true;
    result = result.slice(0, durationMatch.index).trim();
  }

  const match = /^(-?(?:0|[1-9]\d*)|0[xX][0-9a-fA-F]+|\?)(?:\s+([A-Za-z][A-Za-z0-9_]*))?(?:\s+.*)?$/.exec(result);
  if (!match?.[1]) {
    return { returnValue: '', returnCode: null, errno: null, isError: false, durationMs, durationIssue };
  }
  const returnValue = match[1];
  const possibleErrno = match[2];
  const errno = possibleErrno && /^E[A-Z0-9_]+$/.test(possibleErrno) ? possibleErrno : null;

  let returnCode: number | null = null;
  if (returnValue !== '?') {
    const parsed = returnValue.startsWith('0x') || returnValue.startsWith('0X')
      ? Number.parseInt(returnValue, 16)
      : Number(returnValue);
    if (Number.isSafeInteger(parsed)) returnCode = parsed;
  }
  const negative = returnValue.startsWith('-');
  const isError = negative || (returnValue === '?' && errno !== null);

  return { returnValue, returnCode, errno, isError, durationMs, durationIssue };
}

function parseResultAfterSeparator(syscall: string, resultText: string): Body {
  const result = parseResult(resultText);
  if (!result.returnValue) {
    return {
      kind: 'diagnostic',
      code: 'invalid-return',
      syscall,
      message: '返回码无法解析；该行未计入已完成调用统计',
    };
  }
  return { kind: 'complete', syscall, result };
}

function parseBody(body: string): Body {
  const exit = /^\+\+\+\s+exited with\s+(-?\d+)\s+\+\+\+$/i.exec(body);
  if (exit) {
    const code = Number(exit[1]);
    return {
      kind: 'event',
      event: {
        kind: 'exit',
        exitCode: Number.isSafeInteger(code) ? code : null,
        signal: null,
        action: null,
      },
    };
  }

  const killed = /^\+\+\+\s+killed by\s+([A-Za-z][A-Za-z0-9_]*)(?:\s+\([^)]*\))?\s+\+\+\+$/i.exec(body);
  if (killed?.[1]) {
    return { kind: 'event', event: { kind: 'exit', exitCode: null, signal: killed[1], action: null } };
  }

  const signal = /^---\s+([A-Za-z][A-Za-z0-9_]*)\b.*---$/.exec(body);
  if (signal?.[1]) {
    return { kind: 'event', event: { kind: 'signal', exitCode: null, signal: signal[1], action: null } };
  }

  const process = /^strace:\s+Process\s+(\d+)\s+(attached|detached)\b/i.exec(body);
  if (process?.[2]) {
    return {
      kind: 'event',
      event: {
        kind: 'process',
        exitCode: null,
        signal: null,
        action: process[2].toLowerCase() === 'attached' ? 'attached' : 'detached',
      },
    };
  }

  const unfinished = /^([A-Za-z_][A-Za-z0-9_$]*)\(/.exec(body);
  if (unfinished?.[1] && /<unfinished\s+\.\.\.>\s*$/.test(body)) {
    return { kind: 'unfinished', syscall: unfinished[1] };
  }

  const resume = /^<\.\.\.\s*([A-Za-z_][A-Za-z0-9_$]*)\s+resumed>\s*(.*)$/.exec(body);
  if (resume?.[1]) {
    const syscall = resume[1];
    const remainder = (resume[2] ?? '').trim();
    const separator = /\)\s*=\s*/.exec(remainder);
    if (!separator || separator.index === undefined) {
      return {
        kind: 'diagnostic',
        code: 'truncated-resume',
        syscall,
        message: 'resumed 行缺少完整返回结果；未计入已完成调用统计',
      };
    }
    const parsed = parseResultAfterSeparator(syscall, remainder.slice(separator.index + separator[0].length));
    if (parsed.kind === 'complete') return { ...parsed, kind: 'resume' };
    if (parsed.kind === 'diagnostic' && parsed.code === 'invalid-return') {
      return { ...parsed, code: 'truncated-resume', message: 'resumed 行返回结果截断或无法解析' };
    }
    return parsed;
  }

  const start = SYSCALL_NAME.exec(body);
  if (start?.[0]) {
    const syscall = start[0].slice(0, -1);
    const separators = [...body.matchAll(/\)\s*=\s*/g)];
    const separator = separators[separators.length - 1];
    if (!separator || separator.index === undefined) {
      return {
        kind: 'diagnostic',
        code: 'truncated-call',
        syscall,
        message: '系统调用缺少完整的 ) = 返回结果；未计入已完成调用统计',
      };
    }
    const resultStart = separator.index + separator[0].length;
    return parseResultAfterSeparator(syscall, body.slice(resultStart));
  }

  if (/<unfinished|<\.\.\.|resumed>/.test(body)) {
    return {
      kind: 'diagnostic',
      code: 'truncated-call',
      syscall: null,
      message: 'unfinished / resumed 记录格式不完整，未计入已完成调用统计',
    };
  }

  return { kind: 'unsupported' };
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function sortedCounts(map: Map<string, number>): CountItem[] {
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function aggregate(rows: readonly StraceCall[], name: string): CallAggregate {
  const errnoCounts = new Map<string, number>();
  const returnCounts = new Map<string, number>();
  let errorCount = 0;
  let durationCount = 0;
  let totalDurationMs = 0;
  let maxDurationMs: number | null = null;

  for (const call of rows) {
    if (call.isError) errorCount += 1;
    if (call.errno) bump(errnoCounts, call.errno);
    bump(returnCounts, call.returnValue);
    if (call.durationMs !== null) {
      durationCount += 1;
      totalDurationMs += call.durationMs;
      maxDurationMs = maxDurationMs === null ? call.durationMs : Math.max(maxDurationMs, call.durationMs);
    }
  }

  return {
    name,
    callCount: rows.length,
    errorCount,
    errorRate: rows.length > 0 ? errorCount / rows.length : 0,
    durationCount,
    totalDurationMs: durationCount > 0 ? totalDurationMs : null,
    averageDurationMs: durationCount > 0 ? totalDurationMs / durationCount : null,
    maxDurationMs,
    errnoCounts: sortedCounts(errnoCounts),
    returnCounts: sortedCounts(returnCounts),
  };
}

function buildAggregates(calls: readonly StraceCall[]): {
  syscalls: SyscallSummary[];
  pids: PidSummary[];
  errno: ErrnoSummary[];
  returnValues: ReturnValueSummary[];
} {
  const bySyscall = new Map<string, StraceCall[]>();
  const byPid = new Map<string, StraceCall[]>();
  const byErrno = new Map<string, StraceCall[]>();
  const byReturnValue = new Map<string, StraceCall[]>();

  for (const call of calls) {
    const syscallRows = bySyscall.get(call.syscall) ?? [];
    syscallRows.push(call);
    bySyscall.set(call.syscall, syscallRows);

    const pidKey = call.pid ?? '';
    const pidRows = byPid.get(pidKey) ?? [];
    pidRows.push(call);
    byPid.set(pidKey, pidRows);

    if (call.errno) {
      const errnoRows = byErrno.get(call.errno) ?? [];
      errnoRows.push(call);
      byErrno.set(call.errno, errnoRows);
    }

    const returnRows = byReturnValue.get(call.returnValue) ?? [];
    returnRows.push(call);
    byReturnValue.set(call.returnValue, returnRows);
  }

  const syscalls = [...bySyscall.entries()]
    .map(([syscall, rows]) => ({ ...aggregate(rows, syscall), syscall }))
    .sort((a, b) => a.syscall.localeCompare(b.syscall));
  const pids = [...byPid.entries()]
    .map(([pidKey, rows]) => {
      const pid = rows[0]?.pid ?? null;
      return { ...aggregate(rows, pid ?? '(无 PID)'), pid };
    })
    .sort((a, b) => (a.pid ?? '').localeCompare(b.pid ?? '', undefined, { numeric: true }));
  const errno = [...byErrno.entries()]
    .map(([name, rows]) => {
      const syscallCounts = new Map<string, number>();
      for (const row of rows) bump(syscallCounts, row.syscall);
      return {
        ...aggregate(rows, name),
        errno: name,
        syscallCounts: sortedCounts(syscallCounts),
      };
    })
    .sort((a, b) => b.callCount - a.callCount || a.errno.localeCompare(b.errno));

  const returnValues = [...byReturnValue.entries()]
    .map(([returnValue, rows]) => {
      const syscallCounts = new Map<string, number>();
      for (const row of rows) bump(syscallCounts, row.syscall);
      return {
        ...aggregate(rows, returnValue),
        returnValue,
        syscallCounts: sortedCounts(syscallCounts),
      };
    })
    .sort((a, b) => b.callCount - a.callCount || a.returnValue.localeCompare(b.returnValue, undefined, { numeric: true }));

  return { syscalls, pids, errno, returnValues };
}

function pendingKey(pid: string | null, syscall: string): string {
  return `${pid ?? ''}\u0000${syscall}`;
}

/**
 * 解析 strace 文本。只接受文本，不执行 strace；参数不进入调用记录、诊断或导出。
 * 超过字符/行数上限时拒绝给出部分统计，避免把截断结果误认为完整报告。
 */
export function parseStraceLog(input: string, limits = STRACE_LIMITS): ParseResult {
  if (input.length > limits.maxCharacters) {
    return {
      ...emptyResult('no-calls', limits),
      rejected: true,
      limitFailure: 'characters',
      stats: { ...emptyStats(), totalLines: input.split(/\r\n|\n|\r/).length },
    };
  }

  const normalized = input.replace(/^\uFEFF/, '');
  if (normalized === '') return emptyResult('empty', limits);

  const lines = normalized.split(/\r\n|\n|\r/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length > limits.maxLines) {
    return {
      ...emptyResult('no-calls', limits),
      rejected: true,
      limitFailure: 'lines',
      stats: { ...emptyStats(), totalLines: lines.length },
    };
  }

  const result = emptyResult('no-calls', limits);
  result.stats.totalLines = lines.length;
  const calls: StraceCall[] = [];
  const events: StraceEvent[] = [];
  const diagnostics: ParseDiagnostic[] = [];
  const pending = new Map<string, PendingCall[]>();
  const matchedResumes = new Set<string>();

  const addDiagnostic = (
    line: number,
    pid: string | null,
    syscall: string | null,
    code: DiagnosticCode,
    message: string,
  ) => {
    diagnostics.push({ line, pid, syscall, code, message });
    result.stats.diagnostics += 1;
    result.stats.diagnosticsByCode[code] += 1;
  };

  const acceptCall = (
    line: number,
    resumeLine: number | null,
    pid: string | null,
    timestamp: string | null,
    syscall: string,
    parsed: ParsedResult,
    resumed: boolean,
  ) => {
    calls.push({
      id: `${line}-${resumeLine ?? line}`,
      line,
      resumeLine,
      pid,
      syscall,
      timestamp,
      returnValue: parsed.returnValue,
      returnCode: parsed.returnCode,
      errno: parsed.errno,
      durationMs: parsed.durationMs,
      isError: parsed.isError,
      resumed,
    });
    result.stats.completedCalls += 1;
    if (parsed.isError) result.stats.errorCalls += 1;
    if (parsed.durationMs !== null) {
      result.stats.durationSamples += 1;
      result.stats.totalDurationMs = (result.stats.totalDurationMs ?? 0) + parsed.durationMs;
    }
    if (parsed.durationIssue) {
      addDiagnostic(line, pid, syscall, 'invalid-duration', '耗时标记不是有限的非负数；该调用耗时记为未知，未按 0 处理');
    }
  };

  lines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    if (rawLine.trim() === '') {
      result.stats.blankLines += 1;
      return;
    }

    const { prefix, invalidTimestamp } = consumePrefix(rawLine);
    const { pid, timestamp } = prefix;
    if (invalidTimestamp) {
      addDiagnostic(lineNumber, pid, null, 'invalid-timestamp', '时间戳无法识别；已保留原始时间文本，不推测绝对时间');
    }

    const body = parseBody(prefix.body);
    if (body.kind === 'unsupported') {
      addDiagnostic(lineNumber, pid, null, 'malformed-line', '无法识别为 strace 调用、恢复行、信号或退出事件');
      return;
    }
    if (body.kind === 'diagnostic') {
      addDiagnostic(lineNumber, pid, body.syscall, body.code, body.message);
      return;
    }
    if (body.kind === 'event') {
      events.push({ line: lineNumber, pid, timestamp, ...body.event });
      if (body.event.kind === 'exit') result.stats.exitEvents += 1;
      else if (body.event.kind === 'signal') result.stats.signalEvents += 1;
      else result.stats.processEvents += 1;
      return;
    }
    if (body.kind === 'unfinished') {
      const key = pendingKey(pid, body.syscall);
      const queue = pending.get(key) ?? [];
      queue.push({ line: lineNumber, pid, syscall: body.syscall, timestamp });
      pending.set(key, queue);
      return;
    }
    if (body.kind === 'resume') {
      const key = pendingKey(pid, body.syscall);
      const queue = pending.get(key);
      const start = queue?.shift();
      if (queue && queue.length === 0) pending.delete(key);
      if (!start) {
        const code = matchedResumes.has(key) ? 'duplicate-resume' : 'unmatched-resume';
        addDiagnostic(
          lineNumber,
          pid,
          body.syscall,
          code,
          code === 'duplicate-resume'
            ? '该 resumed 行没有对应的新 unfinished 起始行（疑似重复恢复）；未计入调用统计'
            : '找到 resumed 行但缺少同 PID、同 syscall 的 unfinished 起始行；未计入调用统计',
        );
        if (body.result.durationIssue) {
          addDiagnostic(lineNumber, pid, body.syscall, 'invalid-duration', '恢复行耗时格式无效，且该行未形成完整调用');
        }
        return;
      }
      matchedResumes.add(key);
      acceptCall(start.line, lineNumber, start.pid, start.timestamp, body.syscall, body.result, true);
      return;
    }

    acceptCall(lineNumber, null, pid, timestamp, body.syscall, body.result, false);
  });

  for (const queue of pending.values()) {
    for (const start of queue) {
      addDiagnostic(
        start.line,
        start.pid,
        start.syscall,
        'unfinished',
        '未找到匹配的 resumed 完成行；未计入已完成调用统计，耗时保持未知',
      );
    }
  }

  const aggregates = buildAggregates(calls);
  diagnostics.sort((a, b) => a.line - b.line);
  result.calls = calls;
  result.events = events;
  result.diagnostics = diagnostics;
  result.syscalls = aggregates.syscalls;
  result.pids = aggregates.pids;
  result.errno = aggregates.errno;
  result.returnValues = aggregates.returnValues;
  result.status = calls.length > 0
    ? 'ok'
    : result.stats.blankLines === lines.length ? 'empty' : 'no-calls';
  return result;
}

function compareValues(a: string | number | null, b: string | number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function comparable(value: unknown): string | number | boolean | null {
  if (value === undefined) return null;
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return String(value);
}

function compareColumnValues(
  rawA: unknown,
  rawB: unknown,
  direction: SortDirection,
): number {
  const a = comparable(rawA);
  const b = comparable(rawB);
  if (a === null || b === null) return compareValues(a as string | number | null, b as string | number | null);
  if (typeof a === 'boolean' && typeof b === 'boolean') return (Number(a) - Number(b)) * (direction === 'asc' ? 1 : -1);
  const factor = direction === 'asc' ? 1 : -1;
  return compareValues(a as string | number, b as string | number) * factor;
}

export function sortCalls(
  calls: readonly StraceCall[],
  key: CallSortKey,
  direction: SortDirection,
): StraceCall[] {
  return calls
    .map((call, index) => ({ call, index }))
    .sort((a, b) => {
      const primary = compareColumnValues(a.call[key], b.call[key], direction);
      return primary !== 0 ? primary : a.index - b.index;
    })
    .map(({ call }) => call);
}

export function sortAggregates<T>(
  rows: readonly T[],
  key: keyof T,
  direction: SortDirection,
): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const primary = compareColumnValues(a.row[key], b.row[key], direction);
      return primary !== 0 ? primary : a.index - b.index;
    })
    .map(({ row }) => row);
}

export function filterCalls(calls: readonly StraceCall[], filters: CallFilters): StraceCall[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return calls.filter((call) => {
    if (filters.syscall !== 'all' && call.syscall !== filters.syscall) return false;
    if (filters.pid === '__no_pid__' && call.pid !== null) return false;
    if (filters.pid !== 'all' && filters.pid !== '__no_pid__' && call.pid !== filters.pid) return false;
    if (filters.errno === '__no_errno__' && call.errno !== null) return false;
    if (filters.errno !== 'all' && filters.errno !== '__no_errno__' && call.errno !== filters.errno) return false;
    if (filters.errorsOnly && !call.isError) return false;
    if (filters.minDurationMs !== null && (call.durationMs === null || call.durationMs < filters.minDurationMs)) {
      return false;
    }
    if (query) {
      const haystack = [
        call.line,
        call.resumeLine ?? '',
        call.pid ?? '',
        call.syscall,
        call.returnValue,
        call.errno ?? '',
        call.timestamp ?? '',
      ].join('\n').toLocaleLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}
