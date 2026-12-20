export type JestStatus =
  | "passed"
  | "failed"
  | "pending"
  | "todo"
  | "skipped"
  | "disabled"
  | "unknown";

export type StatusFilter = "all" | JestStatus;

export interface StatusCounts {
  total: number;
  passed: number;
  failed: number;
  pending: number;
  todo: number;
  skipped: number;
  disabled: number;
  unknown: number;
}

export interface RawReportCounts {
  numTotalTests: number | null;
  numPassedTests: number | null;
  numFailedTests: number | null;
  numPendingTests: number | null;
  numTodoTests: number | null;
  numTotalTestSuites: number | null;
}

export interface SnapshotSummary {
  total: number | null;
  matched: number | null;
  unmatched: number | null;
  updated: number | null;
  added: number | null;
}

export interface ReportOverview extends RawReportCounts {
  success: boolean | null;
  startTime: number | null;
  endTime: number | null;
  /** 可选的顶层 duration / testDuration，单位毫秒。 */
  reportedDurationMs: number | null;
  snapshot: SnapshotSummary | null;
}

export type DurationSource =
  | "suite-sum"
  | "global-duration"
  | "global-range"
  | null;

export interface DurationSummary {
  /** 页面主耗时；套件合计只包含具有有效耗时的套件。 */
  totalMs: number | null;
  source: DurationSource;
  /** 所有可读取到耗时的套件 endTime - startTime（或 duration）之和。 */
  suiteSumMs: number | null;
  suitesWithDuration: number;
  suitesMissingDuration: number;
  suiteTimingComplete: boolean;
  /** 套件最早开始到最晚结束的跨度，适合观察并行执行的墙钟时间。 */
  wallClockMs: number | null;
  /** 顶层 endTime - startTime。 */
  globalRangeMs: number | null;
}

export interface Assertion {
  id: string;
  suiteId: string;
  suiteName: string;
  fullName: string;
  title: string;
  ancestorTitles: string[];
  status: JestStatus;
  rawStatus: string | null;
  durationMs: number | null;
  failureMessages: string[];
  failureDetails: unknown[] | null;
}

export interface Suite {
  id: string;
  index: number;
  name: string;
  status: JestStatus;
  rawStatus: string | null;
  startTime: number | null;
  endTime: number | null;
  durationMs: number | null;
  failureMessages: string[];
  counts: StatusCounts;
}

export interface JestReport {
  overview: ReportOverview;
  duration: DurationSummary;
  suites: Suite[];
  assertions: Assertion[];
  suiteCounts: StatusCounts;
  assertionCounts: StatusCounts;
}

export type DiagnosticSeverity = "error" | "warning";

export interface Diagnostic {
  severity: DiagnosticSeverity;
  code: string;
  path: string;
  message: string;
}

export interface DiagnosticCounts {
  error: number;
  warning: number;
}

export interface ParseResult {
  isEmpty: boolean;
  report: JestReport | null;
  fatal: string | null;
  diagnostics: Diagnostic[];
  diagnosticCounts: DiagnosticCounts;
  diagnosticsTruncated: boolean;
}

export interface JestFilters {
  suiteId: string;
  status: StatusFilter;
  query: string;
}

export interface FilteredReport {
  assertions: Assertion[];
  failures: Assertion[];
  suites: Suite[];
  slowestAssertions: Assertion[];
  slowestSuites: Suite[];
}
