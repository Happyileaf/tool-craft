export type DiagnosticSeverity = 'error' | 'warning';

export type DiagnosticCode =
  | 'empty-section'
  | 'missing-request'
  | 'invalid-request-line'
  | 'invalid-method'
  | 'invalid-url'
  | 'unsupported-url-scheme'
  | 'invalid-definition'
  | 'duplicate-definition'
  | 'undefined-variable';

export type ReferenceLocation = 'url' | 'header' | 'body';

export interface SourcePosition {
  line: number;
  column: number;
}

export interface VariableDefinition extends SourcePosition {
  name: string;
  value: string;
  scope: 'global' | 'request';
  requestId: string | null;
}

export interface VariableReference extends SourcePosition {
  name: string;
  location: ReferenceLocation;
  builtin: boolean;
  resolved: boolean;
}

export interface RequestSummary {
  id: string;
  index: number;
  name: string;
  separatorLine: number | null;
  line: number | null;
  endLine: number;
  method: string | null;
  urlMasked: string | null;
  validRequestLine: boolean;
  headerCount: number;
  references: VariableReference[];
}

export interface Diagnostic {
  id: string;
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  line: number;
  column?: number;
  requestId: string | null;
  requestName: string;
  params: Record<string, string | number>;
}

export interface VariableUsage {
  name: string;
  builtin: boolean;
  definitions: VariableDefinition[];
  references: Array<VariableReference & { requestId: string; requestName: string }>;
  referenceCount: number;
  unresolvedCount: number;
}

export interface AnalysisStats {
  requests: number;
  validRequests: number;
  emptySections: number;
  definitions: number;
  references: number;
  undefinedReferences: number;
  diagnostics: number;
  errors: number;
  warnings: number;
}

export interface HttpAnalysis {
  requests: RequestSummary[];
  globalDefinitions: VariableDefinition[];
  variables: VariableUsage[];
  diagnostics: Diagnostic[];
  stats: AnalysisStats;
}

export type DiagnosticFilter = 'all' | DiagnosticSeverity;
