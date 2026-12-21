export type JestTestStatus =
  | "passed"
  | "failed"
  | "skipped"
  | "pending"
  | "todo"
  | "disabled"
  | "unknown";

export type StatusFilter =
  | "all"
  | "failed"
  | "passed"
  | "skipped"
  | "pending"
  | "todo";

export interface StatusCounts {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  pending: number;
  todo: number;
  unknown: number;
}

export interface SnapshotSummary {
  added: number | null;
  matched: number | null;
  unmatched: number | null;
  updated: number | null;
  unchecked: number | null;
  total: number | null;
  filesAdded: number | null;
  filesRemoved: number | null;
  filesUnmatched: number | null;
  filesUpdated: number | null;
}

export interface JestLocation {
  file: string | null;
  line: number | null;
  column: number | null;
  text: string | null;
}

export interface AssertionResult {
  id: string;
  suiteIndex: number;
  suiteName: string;
  ancestorTitles: string[];
  title: string;
  fullName: string;
  status: JestTestStatus;
  duration: number | null;
  passingAsserts: number | null;
  failureMessages: string[];
  location: JestLocation | null;
  failureLocation: string | null;
}

export interface SuiteResult {
  id: string;
  index: number;
  name: string;
  status: JestTestStatus;
  statusProvided: boolean;
  duration: number | null;
  startTime: number | null;
  endTime: number | null;
  message: string;
  counts: StatusCounts;
  assertions: AssertionResult[];
  failureLocation: string | null;
}

export interface FailureItem {
  id: string;
  kind: "assertion" | "suite";
  suiteIndex: number;
  suiteName: string;
  testId: string | null;
  title: string;
  fullName: string;
  status: JestTestStatus;
  duration: number | null;
  failureMessages: string[];
  location: JestLocation | null;
  failureLocation: string | null;
}

export interface JestReport {
  success: boolean | null;
  numTotalTestSuites: number | null;
  numPassedTestSuites: number | null;
  numFailedTestSuites: number | null;
  numPendingTestSuites: number | null;
  numTotalTests: number | null;
  numPassedTests: number | null;
  numFailedTests: number | null;
  numPendingTests: number | null;
  numTodoTests: number | null;
  startTime: number | null;
  totalDuration: number | null;
  durationSource: "top-level" | "start-end" | "suite-range" | "suite-sum" | null;
  suiteDurationSum: number | null;
  snapshot: SnapshotSummary | null;
  suites: SuiteResult[];
  tests: AssertionResult[];
  failures: FailureItem[];
  suiteCounts: StatusCounts;
  testCounts: StatusCounts;
  warnings: string[];
  extractedFromText: boolean;
}

export interface ParseFailure {
  message: string;
  path: string;
}

export type ParseOutcome =
  | { ok: true; report: JestReport }
  | { ok: false; error: ParseFailure };

export interface JestFilters {
  query: string;
  status: StatusFilter;
}

export interface FilteredReport {
  tests: AssertionResult[];
  failures: FailureItem[];
}

export interface RankedItem<T> {
  item: T;
  duration: number;
}
