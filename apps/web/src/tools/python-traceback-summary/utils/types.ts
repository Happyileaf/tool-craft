export const CHAIN_RELATIONS = ['root', 'context', 'cause', 'group'] as const;

export type ChainRelation = (typeof CHAIN_RELATIONS)[number];

export type WarningCode =
  | 'input-limit'
  | 'line-limit'
  | 'exception-limit'
  | 'frame-limit'
  | 'text-truncated'
  | 'group-best-effort';

export interface SourceFrame {
  id: string;
  filePath: string;
  lineNumber: number | null;
  functionName: string | null;
  columnNumber: number | null;
  sourceLine: string;
  caret: string;
  startLine: number;
  endLine: number;
  truncated: boolean;
}

export interface TracebackException {
  id: string;
  index: number;
  type: string;
  message: string;
  relation: ChainRelation;
  groupLabel: string | null;
  groupDepth: number;
  frames: SourceFrame[];
  startLine: number;
  endLine: number;
  truncated: boolean;
}

export interface UnrecognizedLine {
  line: number;
  text: string;
}

export interface ParseWarning {
  code: WarningCode;
  limit?: number;
  count?: number;
}

export interface ParseResult {
  exceptions: TracebackException[];
  unrecognized: UnrecognizedLine[];
  unrecognizedCount: number;
  warnings: ParseWarning[];
  totalLines: number;
  processedLines: number;
  truncated: boolean;
  groupDetected: boolean;
}

export type ParseErrorCode = 'empty-input' | 'no-traceback';

export type ParsePythonTracebackResult =
  | { ok: true; result: ParseResult }
  | { ok: false; code: ParseErrorCode; error: string };

export interface ExceptionFilters {
  query: string;
  onlyWithFrames: boolean;
}
