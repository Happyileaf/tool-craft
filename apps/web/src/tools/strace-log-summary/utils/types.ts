export interface StraceTimestamp {
  raw: string;
  /** 当天经过的秒数，仅用于 HH:MM:SS 时间戳 */
  secondsOfDay: number | null;
  /** Unix 毫秒；只有可确定绝对时间的时间戳才提供 */
  epochMs: number | null;
  /** 带时区的日期时间会转换为 ISO；未带时区时保留不含时区的 ISO 日期时间 */
  iso: string | null;
}

export interface StraceCall {
  id: string;
  /** 开始行；普通完成调用与 resume 行相同时也是完成行 */
  line: number;
  /** 配对的 resume 完成行 */
  resumeLine: number | null;
  pid: string | null;
  syscall: string;
  timestamp: string | null;
  returnValue: string;
  returnCode: number | null;
  errno: string | null;
  /** 仅来自行尾 <seconds>，单位毫秒；绝不根据时间戳或 unfinished 行推测 */
  durationMs: number | null;
  isError: boolean;
  resumed: boolean;
}

export type DiagnosticCode =
  | 'unfinished'
  | 'unmatched-resume'
  | 'duplicate-resume'
  | 'truncated-call'
  | 'truncated-resume'
  | 'malformed-line'
  | 'invalid-duration'
  | 'invalid-timestamp'
  | 'invalid-return';

export interface ParseDiagnostic {
  line: number;
  pid: string | null;
  syscall: string | null;
  code: DiagnosticCode;
  message: string;
}

export interface StraceEvent {
  line: number;
  pid: string | null;
  timestamp: string | null;
  kind: 'exit' | 'signal' | 'process';
  exitCode: number | null;
  signal: string | null;
  action: 'attached' | 'detached' | null;
}

export interface CountItem {
  key: string;
  count: number;
}

export interface CallAggregate {
  name: string;
  callCount: number;
  errorCount: number;
  errorRate: number;
  durationCount: number;
  /** 没有任何已知耗时时为 null；部分缺失时仅汇总已知耗时 */
  totalDurationMs: number | null;
  averageDurationMs: number | null;
  maxDurationMs: number | null;
  errnoCounts: CountItem[];
  returnCounts: CountItem[];
}

export interface SyscallSummary extends CallAggregate {
  syscall: string;
}

export interface PidSummary extends CallAggregate {
  pid: string | null;
}

export interface ErrnoSummary extends CallAggregate {
  errno: string;
  syscallCounts: CountItem[];
}

export interface ReturnValueSummary extends CallAggregate {
  returnValue: string;
  syscallCounts: CountItem[];
}

export interface ParseStats {
  totalLines: number;
  blankLines: number;
  completedCalls: number;
  errorCalls: number;
  durationSamples: number;
  totalDurationMs: number | null;
  exitEvents: number;
  signalEvents: number;
  processEvents: number;
  diagnostics: number;
  diagnosticsByCode: Record<DiagnosticCode, number>;
}

export interface ParseLimits {
  maxCharacters: number;
  maxLines: number;
}

export interface ParseResult {
  status: 'empty' | 'no-calls' | 'ok';
  rejected: boolean;
  limitFailure: 'characters' | 'lines' | null;
  limits: ParseLimits;
  stats: ParseStats;
  calls: StraceCall[];
  syscalls: SyscallSummary[];
  pids: PidSummary[];
  errno: ErrnoSummary[];
  returnValues: ReturnValueSummary[];
  events: StraceEvent[];
  diagnostics: ParseDiagnostic[];
}

export interface CallFilters {
  syscall: string;
  pid: string;
  errno: string;
  query: string;
  errorsOnly: boolean;
  /** 启用后仅保留 durationMs !== null 且大于等于该值的调用 */
  minDurationMs: number | null;
}

export type AggregateSortKey =
  | 'name'
  | 'callCount'
  | 'errorCount'
  | 'errorRate'
  | 'durationCount'
  | 'totalDurationMs'
  | 'averageDurationMs'
  | 'maxDurationMs';

export type CallSortKey =
  | 'line'
  | 'pid'
  | 'syscall'
  | 'returnValue'
  | 'errno'
  | 'timestamp'
  | 'durationMs'
  | 'isError';

export type SortDirection = 'asc' | 'desc';
