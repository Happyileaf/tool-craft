export type NetrcIssueSeverity = 'error' | 'warning';

export type NetrcRecordKind = 'machine' | 'default' | 'unassigned';

export type NetrcFieldName = 'login' | 'password' | 'account';

export type NetrcIssueCode =
  | 'unclosed-quote'
  | 'invalid-escape'
  | 'machine-missing-name'
  | 'macdef-missing-name'
  | 'missing-value'
  | 'unknown-directive'
  | 'unexpected-token'
  | 'missing-machine-context'
  | 'duplicate-field'
  | 'duplicate-machine'
  | 'duplicate-default'
  | 'default-position'
  | 'default-automatic-match'
  | 'plaintext-password';

export interface NetrcIssue {
  id: string;
  recordId: string;
  severity: NetrcIssueSeverity;
  code: NetrcIssueCode;
  message: string;
  line: number;
  column: number;
  endColumn?: number;
}

export interface NetrcField {
  name: NetrcFieldName;
  value: string;
  line: number;
  column: number;
  valueColumn: number;
  endColumn: number;
}

export interface NetrcMacro {
  name: string;
  line: number;
  column: number;
  nameColumn: number;
  body: string[];
  bodyStartLine: number | null;
  bodyEndLine: number | null;
  terminatorLine: number | null;
}

export interface NetrcRecord {
  id: string;
  kind: NetrcRecordKind;
  name: string | null;
  line: number;
  column: number;
  nameLine: number | null;
  nameColumn: number | null;
  fields: NetrcField[];
  macros: NetrcMacro[];
  issues: NetrcIssue[];
}

export interface NetrcStats {
  lineCount: number;
  recordCount: number;
  machineCount: number;
  defaultCount: number;
  unassignedCount: number;
  macroCount: number;
  errorCount: number;
  warningCount: number;
  recordsWithIssues: number;
}

export interface NetrcAnalysis {
  records: NetrcRecord[];
  issues: NetrcIssue[];
  stats: NetrcStats;
  isEmpty: boolean;
  onlyComments: boolean;
}

export interface NetrcExportIssue {
  severity: NetrcIssueSeverity;
  code: NetrcIssueCode;
  message: string;
  line: number;
  column: number;
  endColumn?: number;
}

export interface NetrcExportField {
  name: NetrcFieldName;
  value: string;
  line: number;
  column: number;
  valueColumn: number;
  endColumn: number;
}

export interface NetrcExportMacro {
  name: string;
  line: number;
  nameColumn: number;
  bodyLineCount: number;
  bodyStartLine: number | null;
  bodyEndLine: number | null;
  terminatorLine: number | null;
}

export interface NetrcExportRecord {
  id: string;
  kind: NetrcRecordKind;
  name: string | null;
  line: number;
  column: number;
  nameLine: number | null;
  nameColumn: number | null;
  fields: NetrcExportField[];
  macros: NetrcExportMacro[];
  issues: NetrcExportIssue[];
}
