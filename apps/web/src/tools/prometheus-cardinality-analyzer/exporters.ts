import type { AnalysisResult, MetricCardinality } from './types';

function escapeCsvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function metricsToCsv(metrics: MetricCardinality[]): string {
  const rows: Array<Array<string | number>> = [
    ['metric', 'series', 'label', 'distinctValues', 'values'],
  ];

  for (const metric of metrics) {
    if (metric.labels.length === 0) {
      rows.push([metric.name, metric.seriesCount, '', 0, '']);
      continue;
    }
    for (const label of metric.labels) {
      rows.push([
        metric.name,
        metric.seriesCount,
        label.name,
        label.distinctValues,
        JSON.stringify(label.values),
      ]);
    }
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function analysisToJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
}
