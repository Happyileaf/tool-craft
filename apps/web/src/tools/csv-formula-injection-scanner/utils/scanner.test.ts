import { describe, expect, it } from 'vitest';
import { CsvSyntaxError, parseCsv } from './csv';
import { detectFormulaInjection, isSafeNegativeValue } from './detect';
import { filterRows } from './filter';
import { buildRiskReportCsv } from './report';
import { scanCsv } from './scan';

function scanValues(values: string[], hasHeader = false) {
  return scanCsv(values.join('\n'), { hasHeader });
}

describe('RFC4180 parser and source locations', () => {
  it('parses escaped quotes, commas, CRLF and quoted newlines', () => {
    const input =
      'name,note\r\n1,"a,b"\r\n2,"say ""hi"""\r\n3,"line1\r\nline2",=cmd\r\n';
    const records = parseCsv(input);

    expect(records).toHaveLength(4);
    expect(records[1]!.values).toEqual(['1', 'a,b']);
    expect(records[2]!.values).toEqual(['2', 'say "hi"']);
    expect(records[3]).toMatchObject({
      recordNumber: 4,
      physicalStartLine: 4,
      values: ['3', 'line1\r\nline2', '=cmd'],
    });

    const result = scanCsv(input);
    expect(result.stats.dataRows).toBe(3);
    expect(result.findings[0]).toMatchObject({
      dataRowNumber: 3,
      recordNumber: 4,
      physicalStartLine: 4,
      columnIndex: 2,
      columnNumber: 3,
      columnLetter: 'C',
    });
  });

  it('supports LF, CR and no final newline', () => {
    expect(parseCsv('a,b\n1,2\r3,4')[2]!.values).toEqual(['3', '4']);
    expect(parseCsv('a,b\r\n1,2\r\n')[1]!.values).toEqual(['1', '2']);
  });

  it('reports an unclosed quote with its starting physical line', () => {
    expect(() => parseCsv('a,b\n1,"oops')).toThrowError(CsvSyntaxError);
    try {
      parseCsv('a,b\n1,"oops');
    } catch (error) {
      expect(error).toBeInstanceOf(CsvSyntaxError);
      expect((error as CsvSyntaxError).physicalLine).toBe(2);
      expect((error as CsvSyntaxError).message).toContain('第 2 行');
    }
  });

  it('rejects characters after a closing quote', () => {
    expect(() => parseCsv('a\n"x"junk')).toThrowError(/闭合双引号后存在多余字符/);
  });

  it('does not treat spaces or tabs as empty physical lines', () => {
    const result = scanCsv('   \n\t\n', false);
    expect(result.stats.dataRows).toBe(2);
    expect(result.stats.cells).toBe(2);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]!.triggerLabel).toBe('\\t');
  });
});

describe('formula detection', () => {
  it.each(['=cmd', '+cmd', '-cmd', '@cmd'])('reports %s', (value) => {
    expect(detectFormulaInjection(value)?.trigger).toBe(value[0]);
  });

  it('reports leading spaces and records the trigger offset', () => {
    const match = detectFormulaInjection('   =cmd');
    expect(match).toMatchObject({ trigger: '=', triggerIndex: 3, leadingSpaces: 3 });
  });

  it.each(['\t=cmd', '\r=cmd', '\n=cmd', '\u200b=cmd'])(
    'treats invisible/control prefix %j as high risk',
    (value) => {
      const match = detectFormulaInjection(value);
      expect(match).toMatchObject({ controlPrefix: true, level: 'high' });
    },
  );

  it.each([
    '-123',
    '-1.5',
    '-.5',
    '-10%',
    '-1e3',
    '-1,234.50',
    '-2026-12-18',
    '-2026/12/18',
    '-18/12/2026',
    '-2026-12-18 12:30:00',
    ' -123 ',
  ])('does not report ordinary negative value %s', (value) => {
    expect(isSafeNegativeValue(value)).toBe(true);
    expect(detectFormulaInjection(value)).toBeNull();
  });

  it.each(['2026-12-18', '12/18/2026', '', '   ', 'plain', '0', '12.5'])(
    'does not report benign value %s',
    (value) => {
      expect(detectFormulaInjection(value)).toBeNull();
    },
  );

  it.each(['+8613800138000', '+1.5', '-hello', '-1+1', '=CMD()', '@SUM(A1)'])(
    'reports suspicious text %s',
    (value) => {
      expect(detectFormulaInjection(value)).not.toBeNull();
    },
  );

  it('scans empty cells without findings and uses fallback column names', () => {
    const result = scanValues([',,=cmd']);
    expect(result.columns.map((column) => column.name)).toEqual(['A', 'B', 'C']);
    expect(result.stats.cells).toBe(3);
    expect(result.stats.nonEmptyCells).toBe(1);
    expect(result.findings[0]).toMatchObject({ rowNumber: 1, columnLetter: 'C' });
  });

  it('uses headers and disambiguates duplicate or empty names', () => {
    const result = scanCsv('Name,Name,,Note\nA,=cmd,x,y');
    expect(result.columns.map((column) => column.name)).toEqual([
      'Name',
      'Name (B)',
      'C',
      'Note',
    ]);
    expect(result.findings[0]!.columnName).toBe('Name (B)');
  });

  it('supports ragged rows and reports a warning', () => {
    const result = scanCsv('a,b\n=cmd');
    expect(result.rows[0]!.columnCount).toBe(1);
    expect(result.stats.mismatchedWidthRows).toBe(1);
    expect(result.warnings.join()).toContain('列数');
  });
});

describe('limits, pagination data and filtering', () => {
  it('counts all risks while retaining only the configured finding cap', () => {
    const csv = ['=a', '=b', '=c', '=d'].join('\n');
    const result = scanCsv(csv, { hasHeader: false, limits: { maxFindings: 2 } });
    expect(result.stats.dataRows).toBe(4);
    expect(result.stats.findings).toBe(4);
    expect(result.findings).toHaveLength(2);
    expect(result.findingsTruncated).toBe(true);
    expect(result.warnings.join()).toContain('仅保留前 2 条');
    expect(result.rows.map((row) => row.riskCount)).toEqual([1, 1, 1, 1]);
  });

  it('enforces row, column and cell limits', () => {
    expect(() => scanCsv('a\nb\nc', { hasHeader: false, limits: { maxRows: 2 } })).toThrow(
      /数据行超过/,
    );
    expect(() => scanCsv('a,b,c', { hasHeader: false, limits: { maxColumns: 2 } })).toThrow(
      /超过 2 列/,
    );
    expect(() =>
      scanCsv('a,b\nc,d', { hasHeader: true, limits: { maxCells: 1 } }),
    ).toThrow(/单元格超过/);
  });

  it('filters rows by risk, column and text without mutating source', () => {
    const result = scanCsv('name,value\nAlice,-1\nBob,=cmd\nCarol,@x');
    const riskRows = filterRows(result.rows, result.findings, '', 'all', true);
    expect(riskRows.map((row) => row.dataRowNumber)).toEqual([2, 3]);

    const secondColumn = filterRows(result.rows, result.findings, '', '1', true);
    expect(secondColumn.map((row) => row.dataRowNumber)).toEqual([2, 3]);

    const queried = filterRows(result.rows, result.findings, 'bob', 'all', true);
    expect(queried.map((row) => row.dataRowNumber)).toEqual([2]);
    expect(result.rows).toHaveLength(3);
  });
});

describe('safe CSV risk report', () => {
  it('prefixes every report text field and round-trips escaped user content', () => {
    const csv = [
      '=cmd,"+x"',
      '"\t=HYPERLINK(""http://x"")"',
      '-123,@SUM(A1)',
    ].join('\n');
    const result = scanCsv(csv, false);
    const report = buildRiskReportCsv(result.findings);
    const reparsed = parseCsv(report);

    expect(report.startsWith('finding_id')).toBe(false);
    expect(reparsed[0]!.values[0]!).toBe("'finding_id");
    expect(reparsed.length).toBe(result.findings.length + 1);
    for (const record of reparsed) {
      for (const value of record.values) {
        expect(detectFormulaInjection(value)).toBeNull();
      }
    }

    const columnNameIndex = 8;
    expect(reparsed[1]!.values[columnNameIndex]).toMatch(/^'/);
    const valuePreviewIndex = 17;
    expect(reparsed.some((row) => row.values[valuePreviewIndex]!.includes('HYPERLINK("http://x")'))).toBe(
      true,
    );
  });

  it('allows an empty report containing only safe headers', () => {
    const report = buildRiskReportCsv([]);
    const records = parseCsv(report);
    expect(records).toHaveLength(1);
    expect(records[0]!.values).toHaveLength(21);
    expect(records[0]!.values.every((value) => value.startsWith("'"))).toBe(true);
  });
});
