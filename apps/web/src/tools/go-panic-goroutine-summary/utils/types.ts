export type CrashKind = 'panic' | 'fatal error';

export type WarningCode =
  | 'input-limit'
  | 'line-limit'
  | 'goroutine-limit'
  | 'frame-limit'
  | 'missing-error-header'
  | 'missing-goroutine-header'
  | 'invalid-goroutine-header'
  | 'truncated-stack'
  | 'orphan-frame'
  | 'mixed-log'
  | 'unrecognized-line'
  | 'ambiguous-boundary'
  | 'duplicate-goroutine-id'
  | 'crash-uncertain';

export interface ParseWarning {
  code: WarningCode;
  message: string;
  line?: number;
  count?: number;
  limit?: number;
  goroutineId?: number | null;
}

export interface UnrecognizedLine {
  line: number;
  text: string;
}

export interface CrashError {
  kind: CrashKind;
  header: string;
  message: string;
  startLine: number;
  detail: string[];
}

export interface FunctionLocation {
  filePath: string | null;
  lineNumber: number | null;
  columnNumber: number | null;
  byteOffset: number | null;
  offsetHex: string | null;
  functionLine: number;
  locationLine: number | null;
  startLine: number;
  endLine: number;
}

export interface StackFrame extends FunctionLocation {
  id: string;
  functionName: string;
  functionBase: string;
  packagePath: string | null;
  rawFunction: string;
  arguments: string | null;
  isRuntime: boolean;
  isStandardLibrary: boolean;
}

export interface CreatedBy extends FunctionLocation {
  functionName: string;
  functionBase: string;
  packagePath: string | null;
  rawFunction: string;
  arguments: string | null;
  goroutineId: number | null;
}

export interface OriginatingFrom {
  raw: string;
  goroutineId: number | null;
  functionName: string | null;
  line: number;
}

export type GoroutineKind = 'goroutine' | 'runtime-stack';

export interface Goroutine {
  id: string;
  index: number;
  reportIndex: number;
  kind: GoroutineKind;
  goroutineId: number | null;
  headerLine: number;
  endLine: number;
  rawHeader: string;
  status: string;
  rawStatus: string;
  statusDetail: string | null;
  frames: StackFrame[];
  createdBy: CreatedBy | null;
  originatingFrom: OriginatingFrom | null;
  additionalFramesElided: number | null;
  elisionCountExact: boolean;
  elisionLines: number[];
  hasElisionMarker: boolean;
  truncated: boolean;
  truncationReasons: string[];
  isCrashing: boolean;
  isCurrent: boolean;
  errorKind: CrashKind | null;
  errorMessage: string | null;
}

export interface CrashReport {
  index: number;
  startLine: number;
  endLine: number;
  error: CrashError | null;
  goroutines: Goroutine[];
  crashGoroutineId: number | null;
  crashGoroutineKey: string | null;
  exitLine: number | null;
}

export interface ParseStats {
  totalReports: number;
  totalGoroutines: number;
  totalRuntimeStacks: number;
  totalFrames: number;
  totalCreatedBy: number;
  crashReports: number;
  truncatedGoroutines: number;
  elidedGoroutines: number;
  stateCounts: Record<string, number>;
}

export interface ParseResult {
  reports: CrashReport[];
  goroutines: Goroutine[];
  stateCounts: Record<string, number>;
  stats: ParseStats;
  warnings: ParseWarning[];
  unrecognized: UnrecognizedLine[];
  unrecognizedCount: number;
  totalLines: number;
  processedLines: number;
  truncated: boolean;
  inputTruncated: boolean;
}

export type ParseErrorCode = 'empty-input' | 'no-go-crash-stack';

export type ParseGoPanicResult =
  | { ok: true; result: ParseResult }
  | {
      ok: false;
      code: ParseErrorCode;
      error: string;
      result: ParseResult;
    };

export interface GoroutineFilters {
  query: string;
  status: string;
  crashOnly: boolean;
}

export interface SignatureOptions {
  normalizePaths: boolean;
  normalizeArguments: boolean;
  normalizeLineNumbers: boolean;
}

export interface StackGroup {
  id: string;
  signature: string;
  count: number;
  firstIndex: number;
  errorKind: CrashKind | null;
  errorMessage: string | null;
  status: string;
  topFunction: string | null;
  businessTopFunction: string | null;
  goroutineKeys: string[];
  representative: Goroutine;
}
