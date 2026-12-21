import { describe, expect, it } from 'vitest';
import { analyzePrometheusText } from './parser';
import { analysisToJson, metricsToCsv } from './exporters';

function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\r' && input[index + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      index += 1;
    } else {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

describe('exporters', () => {
  it('CSV 包含指标、序列、标签、不同值数和完整标签值，并正确转义', () => {
    const result = analyzePrometheusText(`requests{method="GET",note="a,b"} 1
requests{method="POST",note="say \\"hi\\""} 2
up 1
`);
    const rows = parseCsv(metricsToCsv(result.metrics));

    expect(rows[0]).toEqual(['metric', 'series', 'label', 'distinctValues', 'values']);
    expect(rows).toHaveLength(4);
    expect(rows[1]).toEqual([
      'requests',
      '2',
      'method',
      '2',
      JSON.stringify(['GET', 'POST']),
    ]);
    const noteRow = rows[2]!;
    expect(noteRow[0]).toBe('requests');
    expect(noteRow[2]).toBe('note');
    expect(noteRow[3]).toBe('2');
    expect(JSON.parse(noteRow[4]!)).toEqual(['a,b', 'say "hi"']);
    expect(rows[3]).toEqual(['up', '1', '', '0', '']);
  });

  it('JSON 保留汇总、完整标签值、警告和错误', () => {
    const result = analyzePrometheusText(`m{a="1"} 1
m{a="1"} 2
broken
`);
    const exported = JSON.parse(analysisToJson(result));

    expect(exported.summary).toMatchObject({
      totalMetrics: 1,
      totalSeries: 1,
      totalLabels: 1,
      warningCount: 1,
      errorCount: 1,
    });
    expect(exported.metrics[0].labels[0].values).toEqual(['1']);
    expect(exported.warnings[0].line).toBe(2);
    expect(exported.errors[0].line).toBe(3);
  });
});
