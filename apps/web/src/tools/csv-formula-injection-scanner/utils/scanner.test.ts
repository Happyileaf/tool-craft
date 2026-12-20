import { describe, expect, it } from 'vitest';
import {
  filterCells,
  groupRisksByColumn,
  groupRisksByRecord,
  matchFormulaPrefix,
  scanCsv,
  serializeReport,
} from './scanner';

describe('CSV formula scanner parsing and location', () => {
  it('parses quoted commas, escaped quotes and quoted newlines without breaking later records', () => {
    const result = scanCsv(
      'name,note\r\nAlice,"=1+1"\r\nBob,"他说 ""你好""\r\n第二行"\r\nCarol,normal\r\n',
    );

    expect(result.cells).toHaveLength(8);
    expect(result.warnings).toEqual([]);
    expect(result.records[1]?.cells[1]).toBe('=1+1');
    expect(result.records[2]?.cells[1]).toBe('他说 "你好"\r\n第二行');
    expect(result.records[3]?.physicalLine).toBe(5);
    expect(result.records[3]?.cells).toEqual(['Carol', 'normal']);
    expect(result.summary.riskCount).toBe(1);
  });

  it('removes only the leading BOM and supports CRLF physical line numbers', () => {
    const result = scanCsv('\uFEFFid,value\r\n1,ordinary\r\n2,@cmd\r\n');

    expect(result.columns.map((column) => column.rawName)).toEqual(['id', 'value']);
    expect(result.records.map((record) => record.physicalLine)).toEqual([1, 2, 3]);
    const risk = result.cells.find((cell) => cell.matchedPrefix === '@');
    expect(risk).toMatchObject({
      physicalLine: 3,
      recordNumber: 3,
      rowNumber: 2,
      column: 2,
      columnName: 'value',
      value: '@cmd',
    });
  });

  it('supports headerless mode and still scans the first record', () => {
    const withHeader = scanCsv('=name,value\n1,+2');
    expect(withHeader.columns[0]).toMatchObject({ name: '=name', rawName: '=name' });
    expect(withHeader.cells.find((cell) => cell.column === 1)?.rowNumber).toBe(0);
    expect(withHeader.summary.dataRowCount).toBe(1);

    const noHeader = scanCsv('=name,value\n1,+2', { hasHeader: false });
    expect(noHeader.columns[0]?.name).toBe('列 1');
    expect(noHeader.summary.dataRowCount).toBe(2);
    const first = noHeader.cells.find((cell) => cell.recordNumber === 1 && cell.column === 1);
    expect(first).toMatchObject({ rowNumber: 1, columnName: '列 1' });
    expect(noHeader.cells.find((cell) => cell.recordNumber === 2 && cell.column === 2)).toMatchObject({
      rowNumber: 2,
      matchedPrefix: '+',
    });
  });

  it('reports physical line, logical record, data row and column for multiline fields', () => {
    const result = scanCsv('a,b\n"x\ny",\t@cmd\nnext,+1');
    const atRisk = result.cells.find((cell) => cell.matchedPrefix === '@');
    const plusRisk = result.cells.find((cell) => cell.value === '+1');

    expect(atRisk).toMatchObject({
      physicalLine: 2,
      recordNumber: 2,
      rowNumber: 1,
      column: 2,
      columnName: 'b',
      value: '\t@cmd',
      leadingIgnoredCharacters: 1,
    });
    expect(plusRisk).toMatchObject({
      physicalLine: 4,
      recordNumber: 3,
      rowNumber: 2,
      column: 2,
    });
  });

  it('reports width mismatches as warnings and scans all existing cells', () => {
    const result = scanCsv('a,b\n=1\n2,+3,extra');

    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]?.message).toContain('第 2 行（逻辑记录 2）');
    expect(result.warnings[1]?.message).toContain('实际为 3 列');
    expect(result.cells.some((cell) => cell.value === '=1')).toBe(true);
    expect(result.cells.some((cell) => cell.value === '+3')).toBe(true);
    expect(result.cells.some((cell) => cell.value === 'extra')).toBe(true);
  });

  it('locates malformed unclosed quotes, stray quotes and trailing characters', () => {
    expect(() => scanCsv('a,b\n1,"oops')).toThrow(/第 2 行第 2 列.*未闭合的双引号/);
    expect(() => scanCsv('a,b\n1,x"y')).toThrow(/第 2 行第 2 列.*不能出现双引号/);
    expect(() => scanCsv('a,b\n1,"x"y')).toThrow(/第 2 行第 2 列.*闭合双引号后/);
  });

  it('treats empty, BOM-only and whitespace-only input as empty', () => {
    for (const input of ['', '\uFEFF', '  \n\t\r\n']) {
      const result = scanCsv(input);
      expect(result.isEmpty).toBe(true);
      expect(result.records).toEqual([]);
      expect(result.cells).toEqual([]);
      expect(result.summary.riskCount).toBe(0);
    }
  });
});

describe('formula prefix normalization and classification', () => {
  it('detects all four prefixes but labels every finding for manual review', () => {
    const result = scanCsv('value\n=1+1\n+8613800000000\n-42\n@SUM(A1)');
    const risks = result.cells.filter((cell) => cell.needsReview);

    expect(risks.map((cell) => cell.matchedPrefix)).toEqual(['=', '+', '-', '@']);
    expect(risks.every((cell) => cell.needsReview)).toBe(true);
    expect(risks.every((cell) => cell.normalizationReason?.includes('需人工确认'))).toBe(true);
    expect(result.summary.prefixCounts).toEqual({ '=': 1, '+': 1, '-': 1, '@': 1 });
  });

  it('covers leading spaces, tabs, CR, LF and Unicode whitespace before a prefix', () => {
    const values = [' =1', '\t+1', '\r@cmd', '\n-1', '\u00A0=2', '\u3000+2', '\x01@3', '\uFEFF@4'];
    const csv = `value\n${values.map((value) => `"${value.replaceAll('"', '""')}"`).join('\n')}`;
    const result = scanCsv(csv);
    const risks = result.cells.filter((cell) => cell.needsReview);

    expect(risks).toHaveLength(values.length);
    expect(risks.map((cell) => cell.matchedPrefix)).toEqual(['=', '+', '@', '-', '=', '+', '@', '@']);
    expect(risks.every((cell) => (cell.leadingIgnoredCharacters ?? 0) > 0)).toBe(true);
    expect(matchFormulaPrefix('\u2003-1')?.leadingIgnoredCharacters).toBe(1);
  });

  it('does not flag ordinary text, plain numbers, dates, URLs or an apostrophe escaper', () => {
    const result = scanCsv(
      'text,number,date,url,escaped\n' +
        'hello,42,2026-12-20,https://example.com,\'=1+1\n' +
        '订单备注,3.14,2026/12/20,mailto:user@example.com,普通@字符',
    );

    expect(result.summary.riskCount).toBe(0);
    expect(result.cells.every((cell) => cell.matchedPrefix === null)).toBe(true);
  });

  it('retains the original raw value and does not clean or execute it', () => {
    const original = ' \t=1+1\r\n';
    const result = scanCsv(`value\n"${original}"`);
    expect(result.cells[1]?.value).toBe(original);
    expect(result.cells[1]?.normalizationReason).toContain('跳过 2 个');
    expect(result.records[1]?.cells[0]).toBe(original);
  });
});

describe('filtering, ignoring columns, summaries and export', () => {
  it('ignores columns by one-based ordinal even when headers are toggled', () => {
    const result = scanCsv('name,phone,note\n=Alice,+8613800000000,@ok', {
      ignoredColumns: [2],
    });

    expect(result.columns[1]).toMatchObject({ ordinal: 2, ignored: true });
    expect(result.cells.some((cell) => cell.column === 2)).toBe(false);
    expect(result.summary.scannedCells).toBe(4);
    expect(result.summary.riskCount).toBe(2);

    const noHeader = scanCsv('name,phone\n=A,+B', { hasHeader: false, ignoredColumns: [1] });
    expect(noHeader.cells.every((cell) => cell.column !== 1)).toBe(true);
  });

  it('filters by search, prefix and risksOnly without mutating the source cells', () => {
    const result = scanCsv('name,note\nAlice,=1+1\nBob,hello\nCarol,@cmd');
    const onlyRisks = filterCells(result.cells, { risksOnly: true });
    const equals = filterCells(result.cells, { prefix: '=' });
    const searchByName = filterCells(result.cells, { search: 'carol' });
    const searchColumn = filterCells(result.cells, { search: 'note', risksOnly: true });

    expect(onlyRisks).toHaveLength(2);
    expect(equals).toHaveLength(1);
    expect(equals[0]?.value).toBe('=1+1');
    expect(searchByName.map((cell) => cell.value)).toEqual(['Carol']);
    expect(searchColumn.map((cell) => cell.value)).toEqual(['=1+1', '@cmd']);
    expect(result.cells).toHaveLength(8);
  });

  it('aggregates filtered risks by logical record and column', () => {
    const result = scanCsv('a,b,c\n=1,@2,ok\n+3,ordinary,-4');
    const risks = filterCells(result.cells, { risksOnly: true });
    const rows = groupRisksByRecord(risks);
    const columns = groupRisksByColumn(risks);

    expect(rows.map((row) => [row.recordNumber, row.count, row.prefixes])).toEqual([
      [2, 2, ['=', '@']],
      [3, 2, ['+', '-']],
    ]);
    expect(columns.map((column) => [column.column, column.count, column.recordCount])).toEqual([
      [1, 2, 2],
      [2, 1, 1],
      [3, 1, 1],
    ]);

    const onlyAt = filterCells(risks, { prefix: '@' });
    expect(groupRisksByRecord(onlyAt)).toHaveLength(1);
    expect(groupRisksByColumn(onlyAt)[0]?.columnName).toBe('b');
  });

  it('serializes only visible findings as parseable JSON with raw values and review wording', () => {
    const result = scanCsv('name,value\nAlice,"\t=1+1"\nBob,normal');
    const visible = filterCells(result.cells, { risksOnly: true });
    const report = JSON.parse(serializeReport(result, visible)) as {
      disclaimer: string;
      summary: { riskCount: number };
      findings: Array<{ value: string; physicalLine: number; column: number }>;
    };

    expect(report.summary.riskCount).toBe(1);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({ value: '\t=1+1', physicalLine: 2, column: 2 });
    expect(report.disclaimer).toContain('manual review');
  });
});
