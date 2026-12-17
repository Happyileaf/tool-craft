export interface GoTestLimits {
  maxLines: number;
  maxEvents: number;
  maxOutputCharsPerEvent: number;
  maxTotalOutputChars: number;
  maxDiagnostics: number;
  maxDiagnosticRawChars: number;
}

export type TestStatus =
  "pass" | "fail" | "skip" | "running" | "unknown" | "bench";
export type StatusFilter = TestStatus | "all";

export interface StatusCounts {
  pass: number;
  fail: number;
  skip: number;
  running: number;
  unknown: number;
  bench: number;
}

export interface TestCase {
  id: string;
  packageName: string;
  name: string;
  status: TestStatus;
  elapsed: number | null;
  output: string;
  outputEvents: number;
  outputChars: number;
  truncatedOutputEvents: number;
  lastAction: string;
}

export interface PackageSummary {
  name: string;
  status: TestStatus;
  elapsed: number | null;
  output: string;
  outputEvents: number;
  outputChars: number;
  truncatedOutputEvents: number;
  counts: StatusCounts;
  lastAction: string;
}

export interface Diagnostic {
  line: number;
  severity: "error" | "warning";
  code: "invalid-json" | "non-object" | "invalid-event" | "limit";
  message: string;
  raw?: string;
}

export interface ParseWarning {
  code:
    | "line-limit"
    | "event-limit"
    | "output-event-limit"
    | "output-total-limit"
    | "diagnostic-limit";
  message: string;
}

export interface ParseSummary {
  totalLines: number;
  processedLines: number;
  blankLines: number;
  validEvents: number;
  rejectedEvents: number;
  diagnosticCount: number;
  truncatedOutputEvents: number;
  outputChars: number;
  packages: number;
  tests: number;
  counts: StatusCounts;
}

export interface ParseResult {
  isEmpty: boolean;
  hasValidEvents: boolean;
  summary: ParseSummary;
  packages: PackageSummary[];
  tests: TestCase[];
  diagnostics: Diagnostic[];
  warnings: ParseWarning[];
  limits: GoTestLimits;
}

export interface GoTestFilters {
  packageName: string;
  status: StatusFilter;
  query: string;
}

export interface WorkerRequest {
  id: number;
  input: string;
  limits?: Partial<GoTestLimits>;
}

export interface WorkerResponse {
  id: number;
  result?: ParseResult;
  error?: string;
}
