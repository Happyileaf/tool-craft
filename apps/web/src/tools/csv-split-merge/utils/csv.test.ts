import { describe, expect, it } from 'vitest';
import {
  escapeCsvField,
  getCsvRowLine,
  mergeCsvFiles,
  mergeParsedCsvFiles,
  normalizeRowsPerChunk,
  parseCsv,
  serializeCsv,
  splitCsv,
  type CsvFileInput,
} from './csv';

const COMPLEX_CSV =
  '\uFEFF编号,姓名,备注\r\n' +
  '1,张三,"逗号, 和 ""双引号"""\r\n' +
  '2,Bob,"第一行\n第二行"\r\n' +
  '3,Carol,"CRLF 内换行\r\n下一行"\r\n' +
  '4,😀,普通值\r\n';

function roundTripRows(content: string) {
  return parseCsv(content, '导出 CSV').rows;
}

function mergeTexts(texts: string[]) {
  const files: CsvFileInput[] = texts.map((text, index) => ({
    name: `file-${index + 1}.csv`,
    text,
  }));
  return mergeCsvFiles(files);
}

describe('RFC 4180 解析', () => {
  it('处理可选 BOM、Unicode、引号逗号、转义双引号及 CRLF/LF 字段内换行', () => {
    const table = parseCsv(COMPLEX_CSV, '复杂.csv');
    expect(table.headers).toEqual(['编号', '姓名', '备注']);
    expect(table.rows).toEqual([
      ['1', '张三', '逗号, 和 "双引号"'],
      ['2', 'Bob', '第一行\n第二行'],
      ['3', 'Carol', 'CRLF 内换行\r\n下一行'],
      ['4', '😀', '普通值'],
    ]);
    expect(getCsvRowLine(table, 0)).toBe(2);
    expect(getCsvRowLine(table, 1)).toBe(3);
    expect(getCsvRowLine(table, 2)).toBe(5);
    expect(getCsvRowLine(table, 3)).toBe(7);
  });

  it('支持 LF、CRLF、无结尾换行、末尾单个空记录和空字段', () => {
    expect(parseCsv('a,b\n1,2\n').rows).toEqual([['1', '2']]);
    expect(parseCsv('a,b\r\n1,2').rows).toEqual([['1', '2']]);
    expect(parseCsv('a,b\r1,2\r').rows).toEqual([['1', '2']]);
    expect(parseCsv('a,b\n,\n3,""').rows).toEqual([
      ['', ''],
      ['3', ''],
    ]);
  });

  it('拒绝未闭合引号、未加引号字段中的引号和闭合引号后的多余字符', () => {
    expect(() => parseCsv('a,b\n1,"未闭合', 'broken.csv')).toThrow(
      /broken\.csv 第 2 行.*未闭合/,
    );
    expect(() => parseCsv('a,b\n1,abc"def', 'broken.csv')).toThrow(
      /broken\.csv 第 2 行.*不能出现双引号/,
    );
    expect(() => parseCsv('a,b\n1,"x"y', 'broken.csv')).toThrow(
      /broken\.csv 第 2 行.*多余字符/,
    );
  });

  it('未闭合的多行引号报告记录起始行，其他语法错误定位到具体记录', () => {
    expect(() => parseCsv('a,b\n1,"first\nsecond', 'multi.csv')).toThrow(
      /multi\.csv 第 2 行.*未闭合/,
    );
    expect(() => parseCsv('a,b\n1,"first\nsecond"x', 'multi.csv')).toThrow(
      /multi\.csv 第 2 行.*多余字符/,
    );
  });

  it('拒绝空表头、空白表头、重复表头及异常列数，并给出文件和物理行号', () => {
    expect(() => parseCsv('id,,name\n1,2,3', 'headers.csv')).toThrow(
      /headers\.csv 第 1 行第 2 列.*不能为空/,
    );
    expect(() => parseCsv('id, id ,name\n1,2,3', 'headers.csv')).toThrow(
      /headers\.csv 第 1 行.*「id」重复/,
    );
    expect(() => parseCsv('id,name,note\n1,A,"multi\nline"\n2,B', 'rows.csv')).toThrow(
      /rows\.csv 第 4 行.*期望.*3.*实际.*2/,
    );
    expect(() => parseCsv('id,name\n1,2\n\n3,4', 'rows.csv')).toThrow(
      /rows\.csv 第 3 行.*列数异常/,
    );
  });

  it('空文本与只有 BOM 的文本均明确报错', () => {
    expect(() => parseCsv('', 'empty.csv')).toThrow(/empty\.csv 第 1 行.*为空/);
    expect(() => parseCsv('\uFEFF', 'empty.csv')).toThrow(/empty\.csv 第 1 行.*为空/);
  });
});

describe('CSV 序列化', () => {
  it('仅在字段包含逗号、双引号或换行时加引号，并双写内部引号', () => {
    expect(escapeCsvField('plain')).toBe('plain');
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('a"b')).toBe('"a""b"');
    expect(escapeCsvField('a\nb')).toBe('"a\nb"');
    expect(serializeCsv([['id', 'note'], ['1', 'a,b']])).toBe(
      'id,note\r\n1,"a,b"\r\n',
    );
    expect(serializeCsv([['id'], ['1']], { lineEnding: 'lf', includeBom: true })).toBe(
      '\uFEFFid\n1\n',
    );
  });
});

describe('拆分', () => {
  it('按 N 拆分并保留每片唯一一份表头，复杂字段内容与顺序无损', () => {
    const result = splitCsv(COMPLEX_CSV, 3, { source: '复杂.csv' });
    expect(result.totalRows).toBe(4);
    expect(result.chunks).toHaveLength(2);
    expect(result.chunks.map((chunk) => [chunk.startRecord, chunk.endRecord, chunk.rowCount])).toEqual([
      [1, 3, 3],
      [4, 4, 1],
    ]);

    const allRows = result.chunks.flatMap((chunk) => roundTripRows(chunk.content));
    expect(allRows).toEqual(parseCsv(COMPLEX_CSV).rows);
    for (const chunk of result.chunks) {
      const reparsed = parseCsv(chunk.content, chunk.fileName);
      expect(reparsed.headers).toEqual(['编号', '姓名', '备注']);
      expect(reparsed.rows).toEqual(chunk.rows);
    }
  });

  it('N=1、N 大于总行数和恰好整除时的分片数量及余数正确', () => {
    const text = 'id\n1\n2\n3';
    expect(splitCsv(text, 1).chunks.map((chunk) => chunk.rows)).toEqual([
      [['1']],
      [['2']],
      [['3']],
    ]);
    const larger = splitCsv(text, 20);
    expect(larger.chunks).toHaveLength(1);
    expect(larger.chunks[0]).toMatchObject({ startRecord: 1, endRecord: 3, rowCount: 3 });
    const exact = splitCsv(text, 3);
    expect(exact.chunks).toHaveLength(1);
    expect(splitCsv(text, 2).chunks.map((chunk) => chunk.rowCount)).toEqual([2, 1]);
  });

  it('零数据行返回零个下载分片，但保留表头和总数信息', () => {
    const result = splitCsv('\uFEFFid,name\n', 10);
    expect(result.totalRows).toBe(0);
    expect(result.headers).toEqual(['id', 'name']);
    expect(result.chunks).toEqual([]);
  });

  it('非法 N 在解析和生成结果前明确拒绝', () => {
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => splitCsv('id\n1', invalid)).toThrow(/N.*正整数/);
    }
    for (const invalid of ['', '   ', '0', '2.5', 'abc']) {
      expect(() => splitCsv('id\n1', invalid)).toThrow(/N/);
    }
    expect(normalizeRowsPerChunk('002')).toBe(2);
  });

  it('拆分错误沿用来源文件名与行号，不返回任何部分分片', () => {
    expect(() => splitCsv('id,name\n1,A\n2', 10, { source: 'bad.csv' })).toThrow(
      /bad\.csv 第 3 行.*列数异常/,
    );
    expect(() => splitCsv('id,name\n1,"bad', 2, { source: 'bad.csv' })).toThrow(
      /bad\.csv 第 2 行.*未闭合/,
    );
  });

  it('输出可选择 LF/CRLF 和 BOM，文件名使用安全的原文件主体', () => {
    const result = splitCsv('id\n1', 1, {
      source: '/tmp/示例:数据.csv',
      lineEnding: 'lf',
      includeBom: true,
    });
    expect(result.chunks[0]?.fileName).toBe('示例_数据_part_1.csv');
    expect(result.chunks[0]?.content).toBe('\uFEFFid\n1\n');
  });
});

describe('合并', () => {
  it('仅保留第一份表头，并严格按文件及记录顺序合并', () => {
    const result = mergeTexts([
      'id,name\n1,甲\n2,乙\n',
      'id,name\n3,丙\n4,丁\n',
      'id,name\n5,戊\n',
    ]);
    expect(result.headers).toEqual(['id', 'name']);
    expect(result.rows).toEqual([
      ['1', '甲'],
      ['2', '乙'],
      ['3', '丙'],
      ['4', '丁'],
      ['5', '戊'],
    ]);
    expect(result.files).toEqual([
      { name: 'file-1.csv', rowCount: 2 },
      { name: 'file-2.csv', rowCount: 2 },
      { name: 'file-3.csv', rowCount: 1 },
    ]);
    expect(parseCsv(result.content).rows).toEqual(result.rows);
    expect(result.content.split('\r\n')[0]).toBe('id,name');
  });

  it('后续文件数据区中与表头相同的普通记录不会被误删', () => {
    const result = mergeTexts(['id\n1', 'id\nid\n2']);
    expect(result.rows).toEqual([['1'], ['id'], ['2']]);
  });

  it('任一份文件为空数据时仍保留其位置，结果只含第一份表头', () => {
    const result = mergeTexts(['id,name\n1,A', 'id,name\n', 'id,name\n2,B']);
    expect(result.rows).toEqual([
      ['1', 'A'],
      ['2', 'B'],
    ]);
    expect(result.files[1]).toEqual({ name: 'file-2.csv', rowCount: 0 });
  });

  it('表头列数、文本或顺序不一致时指出文件、列位置和第一份表头', () => {
    expect(() =>
      mergeTexts(['id,name\n1,A', 'id,email\n2,b@example.com']),
    ).toThrow(/file-2\.csv 第 1 行.*file-1\.csv.*第 2 列.*期望「name」.*实际「email」/);
    expect(() => mergeTexts(['id,name\n1,A', 'name,id\nA,2'])).toThrow(
      /file-2\.csv 第 1 行.*第 1 列.*期望「id」.*实际「name」/,
    );
    expect(() => mergeTexts(['id,name\n1,A', 'id\n2'])).toThrow(
      /file-2\.csv 第 1 行.*期望 2 列.*实际 1 列/,
    );
    expect(() => mergeTexts(['id,name\n1,A', 'id, name\n2,B'])).toThrow(
      /表头必须逐列完全一致/,
    );
  });

  it('BOM 在字段值中剥离，但其是否存在属于精确表头一致性的一部分', () => {
    const result = mergeTexts(['\uFEFFid,name\n1,A', '\uFEFFid,name\n2,B']);
    expect(result.headers).toEqual(['id', 'name']);
    expect(result.rows).toHaveLength(2);
    expect(result.content.startsWith('\uFEFF')).toBe(false);
    expect(() => mergeTexts(['\uFEFFid,name\n1,A', 'id,name\n2,B'])).toThrow(
      /file-2\.csv 第 1 行.*BOM 状态.*file-1\.csv/,
    );
    expect(() => mergeTexts(['id,name\n1,A', '\uFEFFid,name\n2,B'])).toThrow(
      /BOM 状态.*不一致/,
    );
    expect(() => mergeTexts(['id,name\n1,A', 'id,email\n2,B'])).toThrow(
      /第 2 列.*name.*email/,
    );
  });

  it('列数异常或语法错误时指出具体文件与物理行号，不返回部分合并结果', () => {
    expect(() =>
      mergeCsvFiles([
        { name: 'a.csv', text: 'id,name\n1,A' },
        { name: 'b.csv', text: 'id,name\n2,B\n3' },
      ]),
    ).toThrow(/b\.csv 第 3 行.*列数异常/);
    expect(() =>
      mergeCsvFiles([
        { name: 'a.csv', text: 'id,name\n1,A' },
        { name: 'c.csv', text: 'id,name\n2,"未闭合' },
      ]),
    ).toThrow(/c\.csv 第 2 行.*未闭合/);
  });

  it('mergeParsedCsvFiles 同样校验表头，且输出支持 LF 与 BOM', () => {
    const first = parseCsv('id\n1', 'a.csv');
    const second = parseCsv('id\n2', 'b.csv');
    const result = mergeParsedCsvFiles(
      [
        { name: 'a.csv', table: first },
        { name: 'b.csv', table: second },
      ],
      { lineEnding: 'lf', includeBom: true },
    );
    expect(result.content).toBe('\uFEFFid\n1\n2\n');
    expect(result.totalRows).toBe(2);
  });

  it('逐段追加大量记录，不把整个文件的行数组展开为 push 参数', () => {
    // 用远小于 V8 实际溢出阈值的参数上限模拟调用栈限制：
    // 1500 行一次性展开会失败，而有界批次或逐行追加均可通过。
    const maxPushArguments = 1024;
    const rowCount = 1500;
    const makeTable = (offset: number) => ({
      headers: ['id'],
      rows: Array.from({ length: rowCount }, (_, index) => [String(offset + index)]),
    });
    const files = [
      { name: 'a.csv', table: makeTable(1) },
      { name: 'b.csv', table: makeTable(rowCount + 1) },
    ];
    const originalPush = Array.prototype.push;
    Array.prototype.push = function (this: unknown[], ...items: unknown[]) {
      if (items.length > maxPushArguments) {
        throw new RangeError('Maximum call stack size exceeded');
      }
      return originalPush.apply(this, items);
    } as typeof originalPush;

    let result: ReturnType<typeof mergeParsedCsvFiles>;
    try {
      result = mergeParsedCsvFiles(files);
    } finally {
      Array.prototype.push = originalPush;
    }

    expect(result.totalRows).toBe(rowCount * 2);
    expect(result.rows).toHaveLength(rowCount * 2);
    expect(result.rows[0]).toEqual(['1']);
    expect(result.rows[rowCount - 1]).toEqual([String(rowCount)]);
    expect(result.rows[rowCount]).toEqual([String(rowCount + 1)]);
    expect(result.rows.at(-1)).toEqual([String(rowCount * 2)]);
  });

  it('没有文件时明确拒绝', () => {
    expect(() => mergeCsvFiles([])).toThrow(/至少添加 1 个 CSV/);
  });
});
