import { JSTACK_LIMITS } from '../constants';
import { THREAD_STATE_ORDER } from './types';
import type {
  LockAction,
  LockReference,
  ParseLimits,
  ParseResult,
  ParseStats,
  ParseWarning,
  StackFrame,
  ThreadFilters,
  ThreadInfo,
  ThreadState,
} from './types';

const KNOWN_STATES = new Set<string>(THREAD_STATE_ORDER);
const MAX_HEADER_SCAN_CHARS = 16_384;
const PREAMBLE_RAW_CHARS = 500;

interface ParsedHeader {
  name: string;
  rest: string;
}

function normalizeLimits(overrides: Partial<ParseLimits>): ParseLimits {
  return {
    maxInputChars: Math.max(
      1,
      Math.floor(overrides.maxInputChars ?? JSTACK_LIMITS.maxInputChars),
    ),
    maxThreads: Math.max(
      1,
      Math.floor(overrides.maxThreads ?? JSTACK_LIMITS.maxThreads),
    ),
    maxFramesPerThread: Math.max(
      1,
      Math.floor(
        overrides.maxFramesPerThread ?? JSTACK_LIMITS.maxFramesPerThread,
      ),
    ),
    maxPreambleLines: Math.max(
      0,
      Math.floor(overrides.maxPreambleLines ?? JSTACK_LIMITS.maxPreambleLines),
    ),
    maxFrameChars: Math.max(
      80,
      Math.floor(overrides.maxFrameChars ?? JSTACK_LIMITS.maxFrameChars),
    ),
  };
}

function emptyStats(): ParseStats {
  const stateCounts = {
    NEW: 0,
    RUNNABLE: 0,
    BLOCKED: 0,
    WAITING: 0,
    TIMED_WAITING: 0,
    TERMINATED: 0,
    UNKNOWN: 0,
  } satisfies Record<ThreadState, number>;

  return {
    totalThreads: 0,
    stateCounts,
    daemonThreads: 0,
    blockedThreads: 0,
    threadsWithLocks: 0,
    lockReferences: 0,
    totalFrames: 0,
  };
}

function emptyResult(limits: ParseLimits, isEmpty: boolean): ParseResult {
  return {
    isEmpty,
    hasThreads: false,
    format: 'unknown',
    preamble: [],
    threads: [],
    stats: emptyStats(),
    warnings: [],
    limits,
  };
}

function readNumber(rest: string, key: 'prio' | 'os_prio'): number | null {
  const match = new RegExp(`(?:^|\\s)${key}=(-?\\d+)(?:\\s|$)`).exec(rest);
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) ? value : null;
}

function readIdentifier(rest: string, key: 'tid' | 'nid'): string | null {
  const match = new RegExp(`(?:^|\\s)${key}=([^\\s]+)`).exec(rest);
  return match?.[1] ?? null;
}

function validUnquotedRest(rest: string): boolean {
  return /^(?:#\d+\s+)?(?:daemon\s+)?(?:prio=|os_prio=|cpu=|elapsed=|tid=|nid=|runnable\b|waiting\b|in\s+Object\.wait\b|virtual\b)/.test(
    rest,
  );
}

function hasThreadBody(lines: readonly string[], nextLineIndex: number): boolean {
  for (let index = nextLineIndex; index < Math.min(nextLineIndex + 4, lines.length); index += 1) {
    const next = lines[index] ?? '';
    if (next.trim() === '') continue;
    return /^\s*(?:java\.lang\.Thread\.State:|at\s+\S)/.test(next);
  }
  return false;
}

function parseHeader(line: string): ParsedHeader | null {
  if (line.length === 0 || line.length > MAX_HEADER_SCAN_CHARS) return null;
  const trimmed = line.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('"')) {
    const match = /^"([\s\S]*)"(?:\s+([\s\S]*))?$/.exec(trimmed);
    if (!match) return null;
    const rest = match[2]?.trim() ?? '';
    if (rest && !validUnquotedRest(rest)) return null;
    return { name: match[1] ?? '', rest };
  }

  const marker = /\s+(?=(?:daemon\s+)?(?:prio|os_prio|cpu|elapsed|tid|nid)=)/.exec(
    trimmed,
  );
  if (!marker || marker.index === undefined) return null;
  const name = trimmed.slice(0, marker.index).trim();
  const rest = trimmed.slice(marker.index + 1).trim();
  if (!name || name.includes('"') || !validUnquotedRest(rest)) return null;
  if (!/(?:^|\s)(?:tid=|nid=|os_prio=|prio=)/.test(rest)) return null;
  return { name, rest };
}

function parseStateLine(raw: string): { state: ThreadState; detail: string | null } | null {
  const match = /^\s*java\.lang\.Thread\.State:\s*([A-Za-z_]+)\s*([\s\S]*)$/.exec(raw);
  if (!match?.[1]) return null;
  const token = match[1].toUpperCase();
  const rawDetail = match[2]?.trim() ?? '';
  const detail =
    rawDetail.replace(/^\(([\s\S]*)\)$/, '$1').trim() || null;
  return {
    state: KNOWN_STATES.has(token) ? (token as ThreadState) : 'UNKNOWN',
    detail,
  };
}

function parseLockLine(raw: string, line: number): LockReference | null {
  const match = /^\s*-\s*(waiting to lock|parking to wait for|waiting on|locked)\b([\s\S]*)$/.exec(
    raw,
  );
  if (!match?.[1]) return null;

  const actionText = match[1];
  const remainder = match[2] ?? '';
  const objectId = /<([^<>]+)>/.exec(remainder)?.[1]?.trim() ?? null;
  const classMatch = /\(a\s+([\s\S]*?)\)\s*$/.exec(remainder);
  const objectClass = classMatch?.[1]?.trim() ?? '';
  const action: LockAction =
    actionText === 'waiting to lock'
      ? 'waiting_to_lock'
      : actionText === 'parking to wait for'
        ? 'parking_to_wait_for'
        : actionText === 'waiting on'
          ? 'waiting_on'
          : 'locked';

  return { action, objectClass, objectId, raw: raw.trim(), line };
}

function detectFormat(preamble: readonly string[]): ParseResult['format'] {
  const text = preamble.join('\n');
  if (/^\s*\d+:\s*$/m.test(text) && /Full thread dump|Thread\.print/i.test(text)) {
    return 'jcmd';
  }
  if (/Full thread dump|java\.lang\.Thread\.State|^"[^"]+"/m.test(text)) {
    return 'jstack';
  }
  return 'unknown';
}

/**
 * 解析单次 jstack / jcmd Thread.print 快照。
 *
 * 无法识别的前言、截断行和额外段只会被忽略或标记，不会抛出异常。
 * 本函数不推断死锁，也不会连接 JVM；缺失字段保持 null，未知状态为 UNKNOWN。
 */
export function parseJstackThreadDump(
  input: string,
  limitOverrides: Partial<ParseLimits> = {},
): ParseResult {
  const limits = normalizeLimits(limitOverrides);
  const withoutBom = input.replace(/^\uFEFF/, '');
  if (withoutBom.trim() === '') return emptyResult(limits, true);

  const inputTruncated = withoutBom.length > limits.maxInputChars;
  const source = inputTruncated
    ? withoutBom.slice(0, limits.maxInputChars)
    : withoutBom;
  const lines = source.split(/\r\n|\n|\r/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

  const warnings: ParseWarning[] = [];
  const addWarning = (code: ParseWarning['code'], limit?: number) => {
    if (!warnings.some((warning) => warning.code === code)) {
      warnings.push({ code, limit });
    }
  };
  if (inputTruncated) addWarning('input-limit', limits.maxInputChars);

  const preamble: string[] = [];
  const threads: ThreadInfo[] = [];
  let active: ThreadInfo | null = null;
  let currentFrame: StackFrame | null = null;
  let beforeFirstThread = true;
  let preambleOverflow = false;
  let threadLimitHit = false;

  const finishThread = () => {
    if (!active) return;
    threads.push(active);
    active = null;
    currentFrame = null;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const raw = lines[index] ?? '';
    if (raw.trim() === '') {
      currentFrame = null;
      continue;
    }

    // jstack 末尾的 deadlock 复述段包含额外锁行；本工具不做死锁推断，直接跳过该段。
    if (!beforeFirstThread && /^Found (?:one Java-level deadlock|\d+ deadlocks?)\b/.test(raw)) {
      break;
    }

    const parsedHeader = parseHeader(raw);
    const header =
      parsedHeader &&
      (parsedHeader.rest.length > 0 || hasThreadBody(lines, index + 1))
        ? parsedHeader
        : null;
    if (header) {
      finishThread();
      if (threads.length >= limits.maxThreads) {
        threadLimitHit = true;
        break;
      }
      beforeFirstThread = false;

      const originalLength = raw.length;
      if (originalLength > limits.maxFrameChars) addWarning('header-chars');
      const name = header.name.slice(0, limits.maxFrameChars);
      const rawHeader = raw.trim().slice(0, limits.maxFrameChars);
      const rest = header.rest;
      const thread: ThreadInfo = {
        id: `thread-${lineNumber}-${threads.length + 1}`,
        index: threads.length + 1,
        startLine: lineNumber,
        name,
        rawHeader,
        daemon: /(?:^|\s)daemon(?:\s|$)/.test(rest),
        priority: readNumber(rest, 'prio'),
        osPriority: readNumber(rest, 'os_prio'),
        tid: readIdentifier(rest, 'tid'),
        nid: readIdentifier(rest, 'nid'),
        state: 'UNKNOWN',
        stateDetail: null,
        stateLine: null,
        frames: [],
        locks: [],
        truncated: originalLength > limits.maxFrameChars,
      };
      active = thread;
      continue;
    }

    if (beforeFirstThread) {
      if (preamble.length < limits.maxPreambleLines) {
        preamble.push(raw.trim().slice(0, PREAMBLE_RAW_CHARS));
      } else {
        preambleOverflow = true;
      }
      continue;
    }

    if (!active) continue;

    const parsedState = parseStateLine(raw);
    if (parsedState) {
      if (raw.length > limits.maxFrameChars) addWarning('header-chars');
      active.state = parsedState.state;
      active.stateDetail = parsedState.detail;
      active.stateLine = raw.trim().slice(0, limits.maxFrameChars);
      currentFrame = null;
      continue;
    }

    const lock = parseLockLine(raw, lineNumber);
    if (lock) {
      if (raw.length > limits.maxFrameChars) addWarning('frame-chars');
      lock.raw = lock.raw.slice(0, limits.maxFrameChars);
      active.locks.push(lock);
      if (currentFrame) currentFrame.locks.push(lock);
      continue;
    }

    const frameMatch = /^\s+at\s+([\s\S]+)$/.exec(raw);
    if (frameMatch) {
      if (active.frames.length >= limits.maxFramesPerThread) {
        active.truncated = true;
        addWarning('frame-limit', limits.maxFramesPerThread);
        currentFrame = null;
        continue;
      }

      if (raw.length > limits.maxFrameChars) addWarning('frame-chars');
      const frame: StackFrame = {
        text: raw.trim().slice(0, limits.maxFrameChars),
        line: lineNumber,
        locks: [],
      };
      active.frames.push(frame);
      currentFrame = frame;
      continue;
    }

    // 未知的缩进说明、JNI 段和堆信息不会中断当前线程，但也不会伪装成栈帧。
    if (!/^\s/.test(raw)) currentFrame = null;
  }

  if (active) {
    if (inputTruncated && !/[\r\n]$/.test(source)) active.truncated = true;
    finishThread();
  }

  if (threadLimitHit) addWarning('thread-limit', limits.maxThreads);
  if (preambleOverflow) addWarning('preamble-limit', limits.maxPreambleLines);

  const stats = emptyStats();
  stats.totalThreads = threads.length;
  for (const thread of threads) {
    stats.stateCounts[thread.state] += 1;
    if (thread.daemon) stats.daemonThreads += 1;
    if (thread.state === 'BLOCKED') stats.blockedThreads += 1;
    if (thread.locks.length > 0) stats.threadsWithLocks += 1;
    stats.lockReferences += thread.locks.length;
    stats.totalFrames += thread.frames.length;
  }

  return {
    isEmpty: false,
    hasThreads: threads.length > 0,
    format: detectFormat(preamble),
    preamble,
    threads,
    stats,
    warnings,
    limits,
  };
}

function includesQuery(thread: ThreadInfo, query: string): boolean {
  if (!query) return true;
  const lockText = thread.locks
    .map((lock) => `${lock.action} ${lock.objectClass} ${lock.objectId ?? ''} ${lock.raw}`)
    .join('\n');
  const frameText = thread.frames.map((frame) => frame.text).join('\n');
  const haystack = [
    thread.name,
    thread.rawHeader,
    thread.state,
    thread.stateDetail ?? '',
    thread.stateLine ?? '',
    thread.tid ?? '',
    thread.nid ?? '',
    frameText,
    lockText,
  ]
    .join('\n')
    .toLocaleLowerCase();
  return haystack.includes(query);
}

export function filterThreads(
  threads: readonly ThreadInfo[],
  filters: ThreadFilters,
): ThreadInfo[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return threads.filter((thread) => {
    if (filters.state !== 'all' && thread.state !== filters.state) return false;
    if (filters.lock === 'with-locks' && thread.locks.length === 0) return false;
    if (
      filters.lock === 'blocked-on-lock' &&
      !thread.locks.some((lock) => lock.action !== 'locked')
    ) {
      return false;
    }
    return includesQuery(thread, query);
  });
}
