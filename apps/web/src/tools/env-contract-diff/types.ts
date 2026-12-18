export type ContractStatus =
  | 'missing'
  | 'extra'
  | 'empty'
  | 'template-empty'
  | 'matched';

export type StatusFilter = 'all' | ContractStatus | 'duplicate' | 'invalid';

export type EnvSide = 'template' | 'current';

export type InvalidReason = 'invalid_syntax' | 'invalid_key';

export interface KeyLocation {
  line: number;
  empty: boolean;
}

export interface ParsedKey {
  line: number;
  empty: boolean;
  occurrences: number[];
}

export interface ParseIssue {
  side: EnvSide;
  line: number;
  reason: InvalidReason;
}

export interface ParseSummary {
  physicalLines: number;
  validEntries: number;
  uniqueKeys: number;
  duplicateKeys: number;
  duplicateOccurrences: number;
  invalidLines: number;
}

export interface ParseResult {
  keys: Map<string, ParsedKey>;
  issues: ParseIssue[];
  summary: ParseSummary;
}

export interface ContractEntry {
  key: string;
  status: ContractStatus;
  templateLine: number | null;
  currentLine: number | null;
  templateEmpty: boolean;
  currentEmpty: boolean;
  templateOccurrences: number[];
  currentOccurrences: number[];
  templateDuplicate: boolean;
  currentDuplicate: boolean;
}

export interface ContractSummary {
  templateKeys: number;
  currentKeys: number;
  missing: number;
  extra: number;
  empty: number;
  templateEmpty: number;
  matched: number;
  bothEmpty: number;
  duplicateKeys: number;
  duplicateOccurrences: number;
  invalidLines: number;
  templateInvalidLines: number;
  currentInvalidLines: number;
}

export interface ContractReport {
  format: 'env-contract-diff-report';
  scope: 'keys-only-no-values';
  limits: {
    maxInputChars: number;
    maxInputLines: number;
  };
  summary: ContractSummary;
  entries: ContractEntry[];
  issues: ParseIssue[];
  parsing: {
    template: ParseSummary;
    current: ParseSummary;
  };
}

export type ReportErrorCode = 'too_many_chars' | 'too_many_lines';

export class EnvContractInputError extends Error {
  readonly code: ReportErrorCode;
  readonly side: EnvSide;
  readonly limit: number;

  constructor(code: ReportErrorCode, side: EnvSide, limit: number) {
    super(code);
    this.name = 'EnvContractInputError';
    this.code = code;
    this.side = side;
    this.limit = limit;
  }
}
