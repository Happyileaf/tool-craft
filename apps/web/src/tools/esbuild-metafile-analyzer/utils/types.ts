export type OutputKind = 'js' | 'css' | 'map' | 'asset' | 'other';

export interface MetafileInput {
  path: string;
  bytes: number | null;
  imports: string[];
}

export interface OutputModule {
  path: string;
  bytesInOutput: number | null;
  inputBytes: number | null;
  inputImportCount: number;
  outputCount: number;
  percent: number | null;
}

export interface OutputReference {
  path: string;
  kind: string;
  external: boolean;
}

export interface OutputSummary {
  path: string;
  kind: OutputKind;
  bytes: number | null;
  entryPoint: string | null;
  cssBundle: string | null;
  modules: OutputModule[];
  moduleCount: number;
  mappedBytes: number;
  knownBytesInOutput: boolean;
  imports: OutputReference[];
  exports: string[];
}

export interface AnalysisWarning {
  code:
    | 'invalid-output'
    | 'invalid-output-bytes'
    | 'invalid-output-inputs'
    | 'invalid-output-module'
    | 'invalid-module-bytes'
    | 'invalid-input'
    | 'invalid-input-bytes'
    | 'invalid-output-imports';
  path?: string;
  count?: number;
}

export interface AnalysisTotals {
  outputs: number;
  validOutputs: number;
  inputs: number;
  validInputs: number;
  modules: number;
  sharedInputs: number;
  outputBytes: number;
  knownOutputBytes: boolean;
}

export interface MetafileAnalysis {
  outputs: OutputSummary[];
  inputMap: Record<string, MetafileInput>;
  totals: AnalysisTotals;
  warnings: AnalysisWarning[];
  warningCounts: Partial<Record<AnalysisWarning['code'], number>>;
  truncatedWarnings: number;
  isEmpty: boolean;
}

export type ParseErrorCode =
  | 'empty'
  | 'invalid-json'
  | 'invalid-root'
  | 'missing-outputs'
  | 'missing-inputs'
  | 'invalid-outputs'
  | 'invalid-inputs'
  | 'input-too-large';

export type ParseMetafileResult =
  | { ok: true; analysis: MetafileAnalysis }
  | { ok: false; code: ParseErrorCode; detail?: string };

export interface ModuleFilters {
  query?: string;
}

export interface AnalysisExport {
  format: 'esbuild-metafile-analyzer';
  version: 1;
  note: string;
  totals: AnalysisTotals;
  isEmpty: boolean;
  inputMap: Record<string, MetafileInput>;
  outputs: Array<{
    path: string;
    kind: OutputKind;
    bytes: number | null;
    entryPoint: string | null;
    cssBundle: string | null;
    moduleCount: number;
    mappedBytes: number;
    knownBytesInOutput: boolean;
    imports: OutputReference[];
    exports: string[];
    modules: OutputModule[];
  }>;
  warnings: AnalysisWarning[];
  warningCounts: Partial<Record<AnalysisWarning['code'], number>>;
  truncatedWarnings: number;
}
