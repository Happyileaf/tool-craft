export type TestStatus = "passed" | "failed" | "error" | "skipped" | "unknown";
export type StatusFilter = "all" | TestStatus;

export interface TestIssue {
  kind: "failure" | "error";
  message: string;
  type: string;
  text: string;
}

export interface TestCase {
  id: string;
  reportId: string;
  fileName: string;
  sourceName: string;
  suiteId: string;
  suiteName: string;
  suitePath: string;
  suiteIds: string[];
  classname: string;
  name: string;
  file: string;
  time: number | null;
  timeMs: number | null;
  status: TestStatus;
  issues: TestIssue[];
  skipReason: string;
  hasSystemOut: boolean;
  hasSystemErr: boolean;
}

export interface TestCounts {
  tests: number;
  failures: number;
  errors: number;
  skipped: number;
  passed: number;
  unknown: number;
}

export type DurationSource = "report" | "suites" | "testcases" | "mixed" | "none";

export interface TestSummary extends TestCounts {
  passRate: number | null;
  executedPassRate: number | null;
  durationMs: number | null;
  durationSeconds: number | null;
  durationComplete: boolean;
  durationSource: DurationSource;
}

export interface SuiteSummary extends TestSummary {
  id: string;
  parentId: string | null;
  reportId: string;
  fileName: string;
  sourceName: string;
  name: string;
  path: string;
  file: string;
  classNames: string[];
}

export interface ReportSummary extends TestSummary {
  id: string;
  fileName: string;
  sourceName: string;
  rootName: string;
  suiteCount: number;
}

export interface FileSummary extends TestSummary {
  name: string;
  reports: number;
  suiteCount: number;
}

export interface ClassSummary extends TestSummary {
  classname: string;
  suiteNames: string[];
  fileNames: string[];
}

export interface AnalysisIssue {
  severity: "error" | "warning";
  source: string;
  message: string;
}

export interface JUnitAnalysis extends TestSummary {
  reports: ReportSummary[];
  files: FileSummary[];
  suites: SuiteSummary[];
  classes: ClassSummary[];
  testCases: TestCase[];
  issues: AnalysisIssue[];
  warnings: AnalysisIssue[];
}

export interface XmlInput {
  content: string;
  name?: string;
  size?: number;
  readError?: string;
}

export interface AnalysisLimits {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
}

export interface TestFilters {
  query: string;
  status: StatusFilter;
  suiteId: string;
}

export interface FailureDetail {
  testCase: TestCase;
  issue: TestIssue;
}
