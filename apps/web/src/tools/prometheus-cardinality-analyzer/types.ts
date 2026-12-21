export interface LabelCardinality {
  name: string;
  distinctValues: number;
  values: string[];
}

export interface MetricCardinality {
  name: string;
  seriesCount: number;
  labelCount: number;
  maxLabelCardinality: number;
  labels: LabelCardinality[];
}

export interface AnalysisDiagnostic {
  line: number;
  message: string;
  raw?: string;
}

export interface AnalysisSummary {
  totalMetrics: number;
  totalSeries: number;
  totalLabels: number;
  sampleCount: number;
  duplicateSampleCount: number;
  warningCount: number;
  errorCount: number;
  scannedLineCount: number;
  inputTruncated: boolean;
  lineLimitHit: boolean;
  truncated: boolean;
}

export interface AnalysisResult {
  summary: AnalysisSummary;
  metrics: MetricCardinality[];
  warnings: AnalysisDiagnostic[];
  errors: AnalysisDiagnostic[];
}

export type MetricSortMode = 'series-desc' | 'max-label-desc' | 'name-asc';
