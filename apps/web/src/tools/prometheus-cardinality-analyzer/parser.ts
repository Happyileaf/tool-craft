import type {
  AnalysisDiagnostic,
  AnalysisResult,
  LabelCardinality,
  MetricCardinality,
  MetricSortMode,
} from './types';

export const MAX_INPUT_CHARS = 5_000_000;
export const MAX_LINES = 100_000;
export const MAX_DIAGNOSTICS = 50;
export const MAX_RAW_DIAGNOSTIC_CHARS = 500;

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

interface LabelPair {
  name: string;
  value: string;
}

interface ParsedSample {
  name: string;
  labels: LabelPair[];
}

interface MutableMetric {
  series: Set<string>;
  labels: Map<string, Set<string>>;
}

interface ParsedLabelValue {
  value: string;
  cursor: number;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isMetricNameStart(char: string | undefined): boolean {
  return (
    char !== undefined &&
    ((char >= 'a' && char <= 'z') ||
      (char >= 'A' && char <= 'Z') ||
      char === '_' ||
      char === ':')
  );
}

function isMetricNameChar(char: string | undefined): boolean {
  return isMetricNameStart(char) || (char !== undefined && char >= '0' && char <= '9');
}

function isLabelNameStart(char: string | undefined): boolean {
  return (
    char !== undefined &&
    ((char >= 'a' && char <= 'z') ||
      (char >= 'A' && char <= 'Z') ||
      char === '_')
  );
}

function isLabelNameChar(char: string | undefined): boolean {
  return isLabelNameStart(char) || (char !== undefined && char >= '0' && char <= '9');
}

function skipWhitespace(line: string, cursor: number): number {
  while (cursor < line.length && (line[cursor] === ' ' || line[cursor] === '\t')) {
    cursor += 1;
  }
  return cursor;
}

function diagnosticRaw(line: string): string {
  return line.length > MAX_RAW_DIAGNOSTIC_CHARS
    ? `${line.slice(0, MAX_RAW_DIAGNOSTIC_CHARS)}…`
    : line;
}

function parseQuotedLabelValue(
  line: string,
  start: number,
): ParsedLabelValue | string {
  let cursor = start + 1;
  let segmentStart = cursor;
  let value = '';

  while (cursor < line.length) {
    const char = line[cursor];
    if (char === '"') {
      value += line.slice(segmentStart, cursor);
      return { value, cursor: cursor + 1 };
    }
    if (char === '\\') {
      value += line.slice(segmentStart, cursor);
      const escaped = line[cursor + 1];
      if (escaped === '\\') value += '\\';
      else if (escaped === '"') value += '"';
      else if (escaped === 'n') value += '\n';
      else return `标签值包含无效转义 \\${escaped ?? ''}`;
      cursor += 2;
      segmentStart = cursor;
      continue;
    }
    cursor += 1;
  }

  return '标签值缺少结束引号';
}

function parseLabels(
  line: string,
  start: number,
): { labels: LabelPair[]; cursor: number } | string {
  const labels: LabelPair[] = [];
  const seenNames = new Set<string>();
  let cursor = skipWhitespace(line, start + 1);

  if (line[cursor] === '}') {
    return { labels, cursor: cursor + 1 };
  }

  while (cursor < line.length) {
    const nameStart = cursor;
    if (!isLabelNameStart(line[cursor])) {
      return '标签名缺失或格式无效';
    }
    cursor += 1;
    while (isLabelNameChar(line[cursor])) cursor += 1;
    const name = line.slice(nameStart, cursor);
    if (seenNames.has(name)) return `标签 ${name} 在同一样本中重复`;
    seenNames.add(name);

    cursor = skipWhitespace(line, cursor);
    if (line[cursor] !== '=') return `标签 ${name} 后缺少 =`;
    cursor = skipWhitespace(line, cursor + 1);
    if (line[cursor] !== '"') return `标签 ${name} 的值必须使用双引号`;

    const parsedValue = parseQuotedLabelValue(line, cursor);
    if (typeof parsedValue === 'string') return parsedValue;
    labels.push({ name, value: parsedValue.value });
    cursor = skipWhitespace(line, parsedValue.cursor);

    if (line[cursor] === '}') {
      return { labels, cursor: cursor + 1 };
    }
    if (line[cursor] !== ',') {
      return '标签之间必须使用逗号分隔，并以 } 结束';
    }

    cursor = skipWhitespace(line, cursor + 1);
    if (line[cursor] === '}') {
      return { labels, cursor: cursor + 1 };
    }
  }

  return '标签集缺少结束 }';
}

function isValidSampleValue(token: string): boolean {
  return NUMBER_PATTERN.test(token) || token === 'NaN' || token === '+Inf' || token === '-Inf';
}

function parseSample(line: string): ParsedSample | string {
  let cursor = skipWhitespace(line, 0);
  const nameStart = cursor;
  while (isMetricNameChar(line[cursor])) cursor += 1;
  const name = line.slice(nameStart, cursor);

  if (!name || !isMetricNameStart(name[0])) {
    return '指标名缺失或包含非法字符';
  }
  if (cursor < line.length && line[cursor] !== ' ' && line[cursor] !== '\t' && line[cursor] !== '{') {
    return '指标名包含非法字符';
  }

  let labels: LabelPair[] = [];
  if (line[cursor] === '{') {
    const parsedLabels = parseLabels(line, cursor);
    if (typeof parsedLabels === 'string') return parsedLabels;
    labels = parsedLabels.labels;
    const afterLabels = parsedLabels.cursor;
    cursor = skipWhitespace(line, afterLabels);
    if (cursor === afterLabels && cursor < line.length) {
      return '标签集与样本值之间必须有空白字符';
    }
  } else {
    cursor = skipWhitespace(line, cursor);
  }

  if (cursor >= line.length) return '样本缺少值';
  const valueStart = cursor;
  while (cursor < line.length && line[cursor] !== ' ' && line[cursor] !== '\t') cursor += 1;
  const valueToken = line.slice(valueStart, cursor);
  if (!isValidSampleValue(valueToken)) return `无效样本值：${valueToken || '（空）'}`;

  cursor = skipWhitespace(line, cursor);
  if (cursor < line.length) {
    const timestampStart = cursor;
    while (cursor < line.length && line[cursor] !== ' ' && line[cursor] !== '\t') cursor += 1;
    const timestamp = line.slice(timestampStart, cursor);
    if (!NUMBER_PATTERN.test(timestamp) || !Number.isFinite(Number(timestamp))) {
      return `无效时间戳：${timestamp}`;
    }
    cursor = skipWhitespace(line, cursor);
    if (cursor < line.length) return '样本时间戳后存在多余内容';
  }

  labels.sort((a, b) => compareStrings(a.name, b.name));
  return { name, labels };
}

function addDiagnostic(
  collection: AnalysisDiagnostic[],
  line: number,
  message: string,
  raw: string,
): void {
  if (collection.length < MAX_DIAGNOSTICS) {
    collection.push({ line, message, raw: diagnosticRaw(raw) });
  }
}

export function analyzePrometheusText(input: string): AnalysisResult {
  const inputTruncated = input.length > MAX_INPUT_CHARS;
  const source = inputTruncated ? input.slice(0, MAX_INPUT_CHARS) : input;
  const metrics = new Map<string, MutableMetric>();
  const warnings: AnalysisDiagnostic[] = [];
  const errors: AnalysisDiagnostic[] = [];
  let warningCount = 0;
  let errorCount = 0;
  let sampleCount = 0;
  let duplicateSampleCount = 0;
  let scannedLineCount = 0;
  let lineLimitHit = false;
  let position = 0;
  let lineNumber = 1;

  while (position < source.length && scannedLineCount < MAX_LINES) {
    const newlineIndex = source.indexOf('\n', position);
    const lineEnd = newlineIndex === -1 ? source.length : newlineIndex;
    let line = source.slice(position, lineEnd);
    if (line.endsWith('\r')) line = line.slice(0, -1);
    scannedLineCount += 1;

    if (line.trim() && !line.trimStart().startsWith('#')) {
      const parsed = parseSample(line);
      if (typeof parsed === 'string') {
        errorCount += 1;
        addDiagnostic(errors, lineNumber, parsed, line);
      } else {
        sampleCount += 1;
        let metric = metrics.get(parsed.name);
        if (!metric) {
          metric = { series: new Set<string>(), labels: new Map<string, Set<string>>() };
          metrics.set(parsed.name, metric);
        }

        const seriesKey = JSON.stringify(
          parsed.labels.map((label) => [label.name, label.value]),
        );
        if (metric.series.has(seriesKey)) {
          duplicateSampleCount += 1;
          warningCount += 1;
          addDiagnostic(
            warnings,
            lineNumber,
            `指标 ${parsed.name} 存在相同完整标签集的重复样本，本次仅统计一个序列`,
            line,
          );
        } else {
          metric.series.add(seriesKey);
          for (const label of parsed.labels) {
            let values = metric.labels.get(label.name);
            if (!values) {
              values = new Set<string>();
              metric.labels.set(label.name, values);
            }
            values.add(label.value);
          }
        }
      }
    }

    lineNumber += 1;
    position = newlineIndex === -1 ? source.length : newlineIndex + 1;
  }

  if (position < source.length) lineLimitHit = true;

  const resultMetrics: MetricCardinality[] = Array.from(metrics.entries())
    .map(([name, metric]) => {
      const labels: LabelCardinality[] = Array.from(metric.labels.entries())
        .map(([labelName, values]) => ({
          name: labelName,
          distinctValues: values.size,
          values: Array.from(values).sort(compareStrings),
        }))
        .sort((a, b) => compareStrings(a.name, b.name));
      return {
        name,
        seriesCount: metric.series.size,
        labelCount: labels.length,
        maxLabelCardinality: labels.reduce(
          (maximum, label) => Math.max(maximum, label.distinctValues),
          0,
        ),
        labels,
      };
    })
    .sort((a, b) => compareStrings(a.name, b.name));

  const totalSeries = resultMetrics.reduce((total, metric) => total + metric.seriesCount, 0);
  const totalLabels = resultMetrics.reduce((total, metric) => total + metric.labelCount, 0);

  return {
    summary: {
      totalMetrics: resultMetrics.length,
      totalSeries,
      totalLabels,
      sampleCount,
      duplicateSampleCount,
      warningCount,
      errorCount,
      scannedLineCount,
      inputTruncated,
      lineLimitHit,
      truncated: inputTruncated || lineLimitHit,
    },
    metrics: resultMetrics,
    warnings,
    errors,
  };
}

export function filterAndSortMetrics(
  metrics: MetricCardinality[],
  query: string,
  sortMode: MetricSortMode,
): MetricCardinality[] {
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? metrics.filter((metric) => metric.name.toLowerCase().includes(normalizedQuery))
    : [...metrics];

  return filtered.sort((a, b) => {
    if (sortMode === 'series-desc') {
      return b.seriesCount - a.seriesCount || compareStrings(a.name, b.name);
    }
    if (sortMode === 'max-label-desc') {
      return (
        b.maxLabelCardinality - a.maxLabelCardinality ||
        b.seriesCount - a.seriesCount ||
        compareStrings(a.name, b.name)
      );
    }
    return compareStrings(a.name, b.name);
  });
}
