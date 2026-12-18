export const THREAD_STATE_ORDER = [
  'NEW',
  'RUNNABLE',
  'BLOCKED',
  'WAITING',
  'TIMED_WAITING',
  'TERMINATED',
  'UNKNOWN',
] as const;

export type ThreadState = (typeof THREAD_STATE_ORDER)[number];
export type StateFilter = ThreadState | 'all';
export type LockAction =
  | 'waiting_to_lock'
  | 'parking_to_wait_for'
  | 'waiting_on'
  | 'locked';

export interface LockReference {
  action: LockAction;
  objectClass: string;
  objectId: string | null;
  raw: string;
  line: number;
}

export interface StackFrame {
  text: string;
  line: number;
  locks: LockReference[];
}

export interface ThreadInfo {
  id: string;
  index: number;
  startLine: number;
  name: string;
  rawHeader: string;
  daemon: boolean | null;
  priority: number | null;
  osPriority: number | null;
  tid: string | null;
  nid: string | null;
  state: ThreadState;
  stateDetail: string | null;
  stateLine: string | null;
  frames: StackFrame[];
  locks: LockReference[];
  truncated: boolean;
}

export interface ParseWarning {
  code:
    | 'input-limit'
    | 'thread-limit'
    | 'frame-limit'
    | 'frame-chars'
    | 'header-chars'
    | 'preamble-limit';
  limit?: number;
}

export interface ParseLimits {
  maxInputChars: number;
  maxThreads: number;
  maxFramesPerThread: number;
  maxPreambleLines: number;
  maxFrameChars: number;
}

export interface ParseStats {
  totalThreads: number;
  stateCounts: Record<ThreadState, number>;
  daemonThreads: number;
  blockedThreads: number;
  threadsWithLocks: number;
  lockReferences: number;
  totalFrames: number;
}

export interface ParseResult {
  isEmpty: boolean;
  hasThreads: boolean;
  format: 'jstack' | 'jcmd' | 'unknown';
  preamble: string[];
  threads: ThreadInfo[];
  stats: ParseStats;
  warnings: ParseWarning[];
  limits: ParseLimits;
}

export interface ThreadFilters {
  query: string;
  state: StateFilter;
  lock: 'all' | 'with-locks' | 'blocked-on-lock';
}

export interface ExportSummary {
  totalThreads: number;
  stateCounts: Record<ThreadState, number>;
  exportedThreads: number;
  exportedStateCounts: Record<ThreadState, number>;
}
