import { describe, expect, it } from 'vitest';
import {
  detectDelimiter,
  inferValueType,
  profileCsv,
  type ColumnProfile,
} from './profile';

function columnMap(csv: string) {
  const result = profileCsv(csv);
  return {
    result,
    columns: Object.fromEntries(
      result.columns.map((column) => [column.name, column]),
    ) as {
      id: ColumnProfile;
      score: ColumnProfile;
      ratio: ColumnProfile;
      active: ColumnProfile;
      joined_at: ColumnProfile;
      city: ColumnProfile;
      note: ColumnProfile;
    },
  };
}

function column(csv: string, name: string): ColumnProfile {
  const result = profileCsv(csv);
  const found = result.columns.find((item) => item.name === name);
  if (!found) {
    throw new Error(`缺少测试列 ${name}`);
  }
  return found;
}

const FIXED_CSV =
  '\uFEFFid,score,ratio,active,joined_at,city,note\r\n' +
  '1,90,1.5,true,2024-01-02,上海,"优先,处理"\r\n' +
  '2,80,2.25,false,2024-02-03,北京,"第二行\n第三行"\r\n' +
  '3,,0.5,true,2024-03-04,,\r\n' +
  '4,70,,false,2024-04-05,深圳,   \r\n' +
  '5,90,3.75,true,2024-05-06,上海,"他说 ""你好"""\r\n' +
  '6,60,8,false,2024-02-03,杭州,普通\r\n' +
  '2,80,2.25,false,2024-02-03,北京,"第二行\n第三行"';

describe('固定样本的完整画像', () => {
  it('统计总行数、列数、有效行和完全重复副本', () => {
    const { result } = columnMap(FIXED_CSV);
    expect(result.summary).toEqual({
      columnCount: 7,
      totalRows: 7,
      validRows: 7,
      invalidRows: 0,
      duplicateRows: 1,
      duplicateGroups: 1,
      rowsInDuplicateGroups: 2,
    });
    expect(result.duplicateRows).toEqual([{ line: 9, firstLine: 3 }]);
    expect(result.columns.map((item) => item.name)).toEqual([
      'id',
      'score',
      'ratio',
      'active',
      'joined_at',
      'city',
      'note',
    ]);
  });

  it('逐列验证非空、空串、纯空白、缺失率、唯一值和类型', () => {
    const { columns } = columnMap(FIXED_CSV);
    expect(columns.id).toMatchObject({
      total: 7,
      missing: 0,
      empty: 0,
      whitespace: 0,
      nonEmpty: 7,
      missingRate: 0,
      unique: 6,
      type: 'integer',
    });
    expect(columns.score).toMatchObject({
      total: 7,
      missing: 1,
      empty: 1,
      whitespace: 0,
      nonEmpty: 6,
      missingRate: 1 / 7,
      emptyRate: 1 / 7,
      unique: 4,
      type: 'integer',
    });
    expect(columns.ratio).toMatchObject({
      missing: 1,
      unique: 5,
      type: 'number',
    });
    expect(columns.active).toMatchObject({ unique: 2, type: 'boolean' });
    expect(columns.joined_at).toMatchObject({ unique: 5, type: 'date' });
    expect(columns.city).toMatchObject({
      missing: 1,
      empty: 1,
      whitespace: 0,
      nonEmpty: 6,
      missingRate: 1 / 7,
      emptyRate: 1 / 7,
      unique: 4,
      type: 'string',
    });
    expect(columns.note).toMatchObject({
      missing: 2,
      empty: 1,
      whitespace: 1,
      nonEmpty: 5,
      unique: 4,
      type: 'string',
    });
  });

  it('仅数值列给出最小、最大和均值，日期列给出可解析范围', () => {
    const { columns } = columnMap(FIXED_CSV);
    expect(columns.id.min).toBe(1);
    expect(columns.id.max).toBe(6);
    expect(columns.id.mean).toBeCloseTo(23 / 7, 12);
    expect(columns.score.min).toBe(60);
    expect(columns.score.max).toBe(90);
    expect(columns.score.mean).toBeCloseTo(470 / 6, 12);
    expect(columns.ratio.min).toBe(0.5);
    expect(columns.ratio.max).toBe(8);
    expect(columns.ratio.mean).toBeCloseTo(18.25 / 6, 12);
    expect(columns.active.min).toBeNull();
    expect(columns.active.max).toBeNull();
    expect(columns.active.mean).toBeNull();
    expect(columns.joined_at.dateMin).toBe('2024-01-02');
    expect(columns.joined_at.dateMax).toBe('2024-05-06');
    expect(columns.city.dateMin).toBeNull();
  });

  it('高频值取 Top 5，按次数降序、同次数字典序，比例以非缺失值为分母', () => {
    const { columns } = columnMap(FIXED_CSV);
    expect(columns.score.topValues[0]).toEqual({ value: '80', count: 2, ratio: 2 / 6 });
    expect(columns.city.topValues.slice(0, 2)).toEqual([
      { value: '上海', count: 2, ratio: 2 / 6 },
      { value: '北京', count: 2, ratio: 2 / 6 },
    ]);
    expect(columns.note.samples).toEqual(['优先,处理', '第二行\n第三行', '他说 "你好"']);
    expect(columns.note.topValues[0]?.value).toBe('第二行\n第三行');
    expect(columns.note.topValues[0]?.count).toBe(2);
  });
});

describe('CSV 解析与分隔符', () => {
  it('处理 BOM、CRLF/LF、引号内逗号、双引号和换行，并保留物理行号', () => {
    const result = profileCsv(FIXED_CSV);
    expect(result.columns[0]?.name).toBe('id');
    expect(result.delimiter).toBe(',');
    expect(result.duplicateRows[0]).toMatchObject({ line: 9, firstLine: 3 });
    expect(profileCsv('a,b\r\n1,"x\r\ny"\r\n2,z').summary.totalRows).toBe(2);
  });

  it('自动识别逗号、分号和 Tab，并允许手动覆盖', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(profileCsv('name;age\nAlice;30')).toMatchObject({ delimiter: ';' });
    expect(profileCsv('name\tage\nAlice\t30')).toMatchObject({ delimiter: '\t' });
    const ambiguous = 'a;b,c\n1;2,3';
    expect(profileCsv(ambiguous).delimiter).toBe(',');
    const manual = profileCsv(ambiguous, { delimiter: ';' });
    expect(manual.delimiter).toBe(';');
    expect(manual.columns.map((item) => item.name)).toEqual(['a', 'b,c']);
  });

  it('字段内逗号不会压过分号文件中表头与数据行的结构一致性', () => {
    const csv = 'last,first,title;age\nDoe,John;30\nJane;40';
    expect(detectDelimiter(csv)).toBe(';');

    const result = profileCsv(csv);
    expect(result.delimiter).toBe(';');
    expect(result.columns.map((item) => item.name)).toEqual([
      'last,first,title',
      'age',
    ]);
    expect(result.summary).toMatchObject({ totalRows: 2, validRows: 2, invalidRows: 0 });
    expect(result.columns[0]?.samples).toEqual(['Doe,John', 'Jane']);
    expect(result.columns[1]?.samples).toEqual(['30', '40']);
  });

  it('手动指定分隔符优先于自动结构评分', () => {
    const csv = 'last,first,title;age\nDoe,John;30\nJane;40';
    const manual = profileCsv(csv, { delimiter: ',', strict: false });
    expect(manual.delimiter).toBe(',');
    expect(manual.columns.map((item) => item.name)).toEqual([
      'last',
      'first',
      'title;age',
    ]);
    expect(manual.summary.invalidRows).toBe(2);
  });
});

describe('表头、结构错误与严格模式', () => {
  it('空文件、空白文件和空表头给出可理解错误', () => {
    expect(() => profileCsv('')).toThrow(/第 1 行.*内容为空/);
    expect(() => profileCsv('\uFEFF \r\n')).toThrow(/第 1 行.*内容为空/);
    expect(() => profileCsv('id,,name\n1,2,3')).toThrow(/第 1 行第 2 列.*不能为空/);
  });

  it('重复表头按 trim 后的值检测，并指出两列位置', () => {
    expect(() => profileCsv('id, name,id\n1,A,2')).toThrow(
      /第 1 行.*表头「id」重复.*第 1 列与第 3 列/,
    );
  });

  it('未闭合引号报告数据物理行、列号和列名', () => {
    expect(() => profileCsv('id,name\n1,ok\n2,"broken')).toThrow(
      /第 3 行第 2 列（列名「name」）.*未闭合/,
    );
    expect(() => profileCsv('id,name\n1,"x"tail')).toThrow(
      /第 2 行第 2 列（列名「name」）.*多余字符/,
    );
  });

  it('缺列与多列均报告行号、期望/实际列数及相关表头', () => {
    expect(() => profileCsv('a,b,c\n1,2')).toThrow(
      /第 2 行.*期望 3 列.*实际 2 列.*缺少列：「c」/,
    );
    expect(() => profileCsv('a,b,c\n1,2,3,4')).toThrow(
      /第 2 行.*期望 3 列.*实际 4 列.*多出 1 个单元格/,
    );
    expect(() => profileCsv('a,b,c\n1,"x\ny"')).toThrow(/第 2 行.*缺少列：「c」/);
  });

  it('严格模式异常不返回统计；非严格模式明确排除异常行且不静默修复', () => {
    const csv = 'a,b,c\n1,x,3\n2,y\n3,z,9,extra\n4,q,4';
    expect(() => profileCsv(csv)).toThrow(/第 3 行/);
    const { result, columns } = columnMapWithOptions(csv);
    expect(result.summary).toMatchObject({ totalRows: 4, validRows: 2, invalidRows: 2 });
    expect(result.anomalies.map((item) => item.line)).toEqual([3, 4]);
    expect(result.anomalies[0]?.missingColumns).toEqual(['c']);
    expect(result.anomalies[1]?.extraCellCount).toBe(1);
    expect(columns.a).toMatchObject({ total: 2, nonEmpty: 2, mean: 2.5 });
    expect(columns.b.unique).toBe(2);
  });
});

function columnMapWithOptions(csv: string) {
  const result = profileCsv(csv, { strict: false });
  return {
    result,
    columns: Object.fromEntries(
      result.columns.map((item) => [item.name, item]),
    ) as { a: ColumnProfile; b: ColumnProfile; c: ColumnProfile },
  };
}

describe('类型推断与边界数据', () => {
  it('固定规则区分整数、数值、布尔、日期、字符串及非法日期', () => {
    expect(inferValueType('42')).toBe('integer');
    expect(inferValueType('-0')).toBe('integer');
    expect(inferValueType('001')).toBe('string');
    expect(inferValueType('1.0')).toBe('number');
    expect(inferValueType('1e3')).toBe('number');
    expect(inferValueType('NaN')).toBe('string');
    expect(inferValueType(' TRUE ')).toBe('boolean');
    expect(inferValueType('2024-02-29')).toBe('date');
    expect(inferValueType('2024-01-02T03:04:05Z')).toBe('date');
    expect(inferValueType('2023-02-29')).toBe('string');
    expect(inferValueType('2024-13-01')).toBe('string');
    expect(inferValueType('2024-01-01T25:00:00Z')).toBe('string');
  });

  it('整数与小数合并为 number，混合类型及全缺失列有明确结果', () => {
    expect(column('v\n1\n2.5\n', 'v').type).toBe('number');
    expect(column('v\n1\ntrue\n', 'v').type).toBe('mixed');
    const allMissing = column('v\n\n   \n', 'v');
    expect(allMissing).toMatchObject({
      total: 2,
      missing: 2,
      empty: 1,
      whitespace: 1,
      nonEmpty: 0,
      missingRate: 1,
      emptyRate: 0.5,
      unique: 0,
      type: 'empty',
      min: null,
      mean: null,
      topValues: [],
    });
  });

  it('只有表头时总行数为 0，不发生除零并生成空列画像', () => {
    const result = profileCsv('a,b');
    expect(result.summary.totalRows).toBe(0);
    expect(result.columns[0]).toMatchObject({
      total: 0,
      missingRate: 0,
      unique: 0,
      type: 'empty',
    });
  });

  it('单行数据、全唯一值和高频值 Top 5 截断符合固定期望', () => {
    const single = column('a,b,c\n1,true,2024-01-01', 'a');
    expect(single).toMatchObject({
      unique: 1,
      min: 1,
      max: 1,
      mean: 1,
      missingRate: 0,
    });
    expect(single.topValues).toEqual([{ value: '1', count: 1, ratio: 1 }]);

    const unique = column('v\na\nb\nc\nd\ne\nf\ng', 'v');
    expect(unique.unique).toBe(7);
    expect(unique.topValues).toHaveLength(5);
    expect(unique.topValues.map((item) => item.value)).toEqual(['a', 'b', 'c', 'd', 'e']);

    const frequencies = column('v\na\na\nb\nb\nc\nc\nd\nd\ne\ne\nf\nf\ng', 'v');
    expect(frequencies.topValues.map((item) => [item.value, item.count])).toEqual([
      ['a', 2],
      ['b', 2],
      ['c', 2],
      ['d', 2],
      ['e', 2],
    ]);
  });

  it('唯一值保留原始文本，trim 只用于缺失判断和类型推断', () => {
    const values = column('v\na\na\n a \n', 'v');
    expect(values.missing).toBe(0);
    expect(values.unique).toBe(2);
    expect(values.topValues.map((item) => item.value)).toEqual(['a', ' a ']);
    expect(column('v\n 1 \n2', 'v').type).toBe('integer');
  });
});

describe('重复行与大输入上限', () => {
  it('区分额外副本数、重复组数和重复组涉及的全部行数', () => {
    const result = profileCsv('a,b\n1,x\n1,x\n1,x\n2,y\n2,y');
    expect(result.summary).toMatchObject({
      totalRows: 5,
      duplicateRows: 3,
      duplicateGroups: 2,
      rowsInDuplicateGroups: 5,
    });
    expect(result.duplicateRows).toEqual([
      { line: 3, firstLine: 2 },
      { line: 4, firstLine: 2 },
      { line: 6, firstLine: 5 },
    ]);
  });

  it('行数、单元格数和字符数超限均明确报错，不静默截断', () => {
    expect(() => profileCsv('a,b\n1,2\n3,4', { limits: { maxRows: 1 } })).toThrow(
      /数据行数超过上限 1.*未静默截断/,
    );
    expect(() => profileCsv('a,b\n1,2', { limits: { maxCells: 3 } })).toThrow(
      /单元格数超过上限 3.*未生成部分统计/,
    );
    expect(() => profileCsv('abcdef', { limits: { maxCharacters: 3 } })).toThrow(
      /输入过大.*最多支持 3 个字符.*未生成部分统计/,
    );
  });

  it('自动探测同样遵守行数与单元格上限，超限不会被吞成分隔符不匹配', () => {
    expect(() =>
      detectDelimiter('a;b\n1;2\n3;4', { maxRows: 1 }),
    ).toThrow(/数据行数超过上限 1.*未静默截断/);
    expect(() =>
      profileCsv('a;b\n1;2\n3;4', { limits: { maxRows: 1 } }),
    ).toThrow(/CSV 数据行数超过上限 1.*未静默截断/);
    expect(() =>
      detectDelimiter('a,b\n1,2', { maxCells: 3 }),
    ).toThrow(/单元格数超过上限 3.*未生成部分统计/);
    expect(() =>
      profileCsv('a,b\n1,2', { limits: { maxCells: 3 } }),
    ).toThrow(/CSV 单元格数超过上限 3.*未生成部分统计/);

    // 样本按分号解析正好 6 个单元格；逗号候选会错误地切出更多单元格。
    const sample = 'last,first,title;age\nDoe,John;30\nJane;40';
    expect(detectDelimiter(sample, { maxCells: 6 })).toBe(';');
    expect(profileCsv(sample, { limits: { maxCells: 6 } }).delimiter).toBe(';');
  });
});
