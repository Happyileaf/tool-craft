import { describe, expect, it } from 'vitest';
import { analyzePrometheusText, filterAndSortMetrics, MAX_LINES } from './parser';
import { DEFAULT_SAMPLE_INPUT } from './constants';

describe('analyzePrometheusText', () => {
  it('忽略 HELP、TYPE、注释、空行和 EOF，并接受无标签样本', () => {
    const result = analyzePrometheusText(`# HELP up target status
# TYPE up gauge
# another comment

up 1 1700000000000
# EOF
`);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.summary.totalMetrics).toBe(1);
    expect(result.summary.totalSeries).toBe(1);
    expect(result.summary.totalLabels).toBe(0);
    expect(result.metrics[0]!).toMatchObject({
      name: 'up',
      seriesCount: 1,
      labelCount: 0,
      maxLabelCardinality: 0,
      labels: [],
    });
  });

  it('支持常见冒号、下划线和数字指标名以及时间戳', () => {
    const result = analyzePrometheusText(
      'http_requests:rate5m{job="api"} 0.25 1700000000.125\nmetric_2 2 1700000000000\n',
    );

    expect(result.errors).toHaveLength(0);
    expect(result.metrics.map((metric) => metric.name)).toEqual([
      'http_requests:rate5m',
      'metric_2',
    ]);
    expect(result.summary.totalSeries).toBe(2);
  });

  it('解码标签中的反斜杠、换行、引号，并保留逗号、空格和空值', () => {
    const input = String.raw`escaped_metric{path="C:\\tmp\\file",quote="a\"b",newline="line1\nline2",comma="a,b",spaces=" a b ",empty=""} 1`;
    const result = analyzePrometheusText(input);

    expect(result.errors).toHaveLength(0);
    expect(result.metrics[0]!.labels).toEqual([
      { name: 'comma', distinctValues: 1, values: ['a,b'] },
      { name: 'empty', distinctValues: 1, values: [''] },
      { name: 'newline', distinctValues: 1, values: ['line1\nline2'] },
      { name: 'path', distinctValues: 1, values: ['C:\\tmp\\file'] },
      { name: 'quote', distinctValues: 1, values: ['a"b'] },
      { name: 'spaces', distinctValues: 1, values: [' a b '] },
    ]);
  });

  it('同指标同完整标签集的重复样本只计一次并产生警告', () => {
    const result = analyzePrometheusText(`requests{method="GET",status="200"} 1
requests{status="200",method="GET"} 2 1700000000000
requests{method="GET",status="500"} 3
`);

    expect(result.summary.sampleCount).toBe(3);
    expect(result.summary.duplicateSampleCount).toBe(1);
    expect(result.summary.warningCount).toBe(1);
    expect(result.summary.totalSeries).toBe(2);
    expect(result.metrics[0]!.seriesCount).toBe(2);
    expect(result.metrics[0]!.labels.find((label) => label.name === 'status')?.values).toEqual([
      '200',
      '500',
    ]);
    expect(result.warnings[0]!.line).toBe(2);
  });

  it('不同指标分别计数，不跨指标合并序列或标签值', () => {
    const result = analyzePrometheusText(`first_total{job="api",code="200"} 1
second_total{job="api",code="200"} 1
second_total{job="worker",code="200"} 1
`);

    expect(result.summary.totalMetrics).toBe(2);
    expect(result.summary.totalSeries).toBe(3);
    expect(result.summary.totalLabels).toBe(4);
    expect(result.metrics.map((metric) => metric.seriesCount)).toEqual([1, 2]);
  });

  it('保留 le 标签并统计其不同取值数', () => {
    const result = analyzePrometheusText(`latency_bucket{le="0.1",route="/a"} 2
latency_bucket{route="/a",le="0.5"} 3
latency_bucket{le="+Inf",route="/a"} 4
`);

    const le = result.metrics[0]!.labels.find((label) => label.name === 'le');
    expect(le).toMatchObject({ name: 'le', distinctValues: 3 });
    expect(le?.values).toEqual(['+Inf', '0.1', '0.5']);
    expect(result.metrics[0]!.seriesCount).toBe(3);
  });

  it('乱序标签归一化后仍能识别重复序列', () => {
    const result = analyzePrometheusText(`m{a="1",b="2"} 1
m{b="2",a="1"} 2
m{a="1",b="3"} 3
`);

    expect(result.metrics[0]!.seriesCount).toBe(2);
    expect(result.warnings).toHaveLength(1);
  });

  it('无效行带行号和原因，跳过该行后继续解析', () => {
    const result = analyzePrometheusText(`valid_before 1
broken{job="api" no_value
valid_after{ok="yes"} 2
bad_value nope
bad_timestamp 1 NaN
`);

    expect(result.summary.totalMetrics).toBe(2);
    expect(result.summary.totalSeries).toBe(2);
    expect(result.summary.errorCount).toBe(3);
    expect(result.errors.map((error) => error.line)).toEqual([2, 4, 5]);
    expect(result.errors[0]!.message).toContain('逗号');
    expect(result.errors[1]!.message).toContain('无效样本值');
    expect(result.errors[2]!.message).toContain('无效时间戳');
    expect(result.errors[0]!.raw).toContain('broken');
  });

  it('拒绝指标名与标签块之间的非法空白', () => {
    const result = analyzePrometheusText('m {a="1"} 1\n');

    expect(result.summary.errorCount).toBe(1);
    expect(result.summary.totalMetrics).toBe(0);
  });

  it('拒绝非法转义和重复标签名', () => {
    const result = analyzePrometheusText('m{a="bad\\q"} 1\nm{a="1",a="2"} 2\n');

    expect(result.summary.errorCount).toBe(2);
    expect(result.errors[0]!.line).toBe(1);
    expect(result.errors[1]!.line).toBe(2);
    expect(result.summary.totalMetrics).toBe(0);
  });

  it('NaN、+Inf、-Inf 样本值不影响序列和标签基数', () => {
    const result = analyzePrometheusText(`special{instance="a"} NaN
special{instance="b"} +Inf
special{instance="c"} -Inf
`);

    expect(result.errors).toHaveLength(0);
    expect(result.metrics[0]!.seriesCount).toBe(3);
    expect(result.metrics[0]!.labels[0]).toMatchObject({
      name: 'instance',
      distinctValues: 3,
      values: ['a', 'b', 'c'],
    });
  });

  it('支持科学计数法、负时间戳和 CRLF', () => {
    const result = analyzePrometheusText(
      'm{a="1"} 1.2e3 -1700000000.5\r\nm{a="2"} .5 1E+3\r\n',
    );

    expect(result.errors).toHaveLength(0);
    expect(result.summary.totalSeries).toBe(2);
    expect(result.summary.scannedLineCount).toBe(2);
  });

  it('按搜索词和排序模式处理指标', () => {
    const result = analyzePrometheusText(`z_series{a="1"} 1
z_series{a="2"} 2
z_series{a="2"} 3
high_labels{a="1",b="x"} 1
high_labels{a="2",b="y"} 2
high_labels{a="3",b="z"} 3
other 1
`);

    const bySeries = filterAndSortMetrics(result.metrics, '', 'series-desc');
    expect(bySeries.map((metric) => metric.name)).toEqual([
      'high_labels',
      'z_series',
      'other',
    ]);
    const byMaxLabel = filterAndSortMetrics(result.metrics, '', 'max-label-desc');
    expect(byMaxLabel[0]!.name).toBe('high_labels');
    const filtered = filterAndSortMetrics(result.metrics, ' Z_ ', 'name-asc');
    expect(filtered.map((metric) => metric.name)).toEqual(['z_series']);
  });

  it('内置示例可分析，并通过一个无效样本演示错误定位', () => {
    const result = analyzePrometheusText(DEFAULT_SAMPLE_INPUT);

    expect(result.summary.totalMetrics).toBe(5);
    expect(result.summary.totalSeries).toBe(12);
    expect(result.summary.duplicateSampleCount).toBe(1);
    expect(result.summary.errorCount).toBe(1);
    const brokenLine = DEFAULT_SAMPLE_INPUT.split('\n').findIndex((line) =>
      line.startsWith('broken_sample'),
    );
    expect(result.errors[0]!.line).toBe(brokenLine + 1);
    expect(result.metrics.some((metric) => metric.labels.some((label) => label.name === 'le'))).toBe(true);
    expect(result.metrics.find((metric) => metric.name === 'service_info')?.labels).toContainEqual({
      name: 'owner',
      distinctValues: 1,
      values: [''],
    });
  });

  it('超过行数上限时标记截断，不把未扫描内容计入统计', () => {
    const input = `${Array.from({ length: MAX_LINES + 2 }, (_, index) => `m_${index} 1`).join('\n')}\n`;
    const result = analyzePrometheusText(input);

    expect(result.summary.scannedLineCount).toBe(MAX_LINES);
    expect(result.summary.totalMetrics).toBe(MAX_LINES);
    expect(result.summary.lineLimitHit).toBe(true);
    expect(result.summary.truncated).toBe(true);
  });
});
