export type DiagnosticSeverity = "error" | "warning";
export type SeverityFilter = DiagnosticSeverity | "all";

export interface SourceLocation {
  file: string | null;
  line: number | null;
  column: number | null;
}

export interface TscDiagnostic extends SourceLocation {
  id: string;
  startLine: number;
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  raw: string;
  truncated: boolean;
}

export interface UnrecognizedLine {
  line: number;
  raw: string;
}

export interface SeverityCounts {
  error: number;
  warning: number;
}

export interface AggregateRow extends SeverityCounts {
  key: string;
  total: number;
}

export interface ParseSummary {
  totalLines: number;
  processedLines: number;
  blankLines: number;
  recognizedLines: number;
  unrecognizedLines: number;
  diagnosticCount: number;
  fileCount: number;
  counts: SeverityCounts;
}

export type ParseWarningCode =
  | "input-limit"
  | "line-limit"
  | "diagnostic-limit"
  | "message-limit";

export interface ParseWarning {
  code: ParseWarningCode;
  limit?: number;
}

export interface TscLimits {
  maxInputChars: number;
  maxLines: number;
  maxDiagnostics: number;
  maxMessageChars: number;
  maxUnrecognizedExamples: number;
  maxUnrecognizedRawChars: number;
}

export interface ParseResult {
  isEmpty: boolean;
  hasDiagnostics: boolean;
  summary: ParseSummary;
  diagnostics: TscDiagnostic[];
  codeGroups: AggregateRow[];
  fileGroups: AggregateRow[];
  unrecognizedExamples: UnrecognizedLine[];
  warnings: ParseWarning[];
  limits: TscLimits;
}

export interface TscFilters {
  query: string;
  code: string;
  file: string;
  severity: SeverityFilter;
}

export interface WorkerRequest {
  id: number;
  input: string;
  limits?: Partial<TscLimits>;
}

export interface WorkerResponse {
  id: number;
  result?: ParseResult;
  error?: string;
}
