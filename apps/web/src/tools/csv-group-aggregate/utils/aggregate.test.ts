import { describe, expect, it } from 'vitest';
import { serializeCsv } from '../../csv-split-merge/utils/csv';
import {
  aggregateCsv,
  buildCsvExport,
  buildJsonExport,
  classifyNumericValue,
  type AggregateConfig,
  type SortSpec,
} from './aggregate';

function aggregate(
  text: string,
  config: Partial<AggregateConfig> = {},
  sort?: SortSpec | null,
) {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const defaultGroup = firstLine.split(',')[0] || '城市';
  return aggregateCsv(text, {
    groupColumns: config.groupColumns ?? [defaultGroup],
    metrics: config.metrics ?? [
      { column: '金额', fn: 'sum' },
      { column: '金额', fn: 'avg' },
      { column: '金额', fn: 'min' },
      { column: '金额', fn: 'max' },
      { column: '城市', fn: 'count' },
      { column: '备注', fn: 'countNotEmpty' },
    ],
  }, { sort });
}

const numericCsv = [
  '城市,金额,备注',
  '北京,10,a',
  '上海,20,b',
  '北京,30,',
  '上海,,c',
  '北京,abc,d',
  '北京,40,e',
  '上海, 5 ,f',
].join('\n');

describe('CSV 分组聚合', () => {
  it('按单字段分组并计算全部聚合函数', () => {
    const result = aggregate(numericCsv);
    expect(result.summary.inputRows).toBe(7);
    expect(result.summary.groupCount).toBe(2);
    expect(result.summary.numericColumns).toBe(1);
    expect(result.summary.validNumericValues).toBe(5);
    expect(result.summary.emptyNumericValues).toBe(1);
    expect(result.summary.invalidNumericValues).toBe(1);
    // 同一金额列配置 sum/avg/min/max，全局跳过值不能按函数重复计算。
    expect(result.summary.skippedNumericValues).toBe(2);

    const beijing = result.rows.find((row) => row.groupValues[0] === '北京')!;
    expect(beijing.recordCount).toBe(4);
    expect(beijing.values.map((item) => item.value)).toEqual([
      80,
      80 / 3,
      10,
      40,
      4,
      3,
    ]);
    expect(beijing.values[0]).toMatchObject({
      validCount: 3,
      emptyCount: 0,
      invalidCount: 1,
      skippedCount: 1,
    });
    expect(beijing.values[5]).toMatchObject({
      validCount: 3,
      emptyCount: 1,
      invalidCount: 0,
      skippedCount: 1,
    });

    const shanghai = result.rows.find((row) => row.groupValues[0] === '上海')!;
    expect(shanghai.recordCount).toBe(3);
    expect(shanghai.values.slice(0, 4).map((item) => item.value)).toEqual([
      25, 12.5, 5, 20,
    ]);
    expect(shanghai.values[0]).toMatchObject({
      validCount: 2,
      emptyCount: 1,
      invalidCount: 0,
      skippedCount: 1,
    });
  });

  it('支持多字段分组，分组值保留原始文本', () => {
    const csv = [
      '大区,城市,金额',
      '华东,上海,1',
      '华北,北京,2',
      '华东,上海,3',
      '华东,杭州,4',
      ' 华东,上海,5',
    ].join('\n');
    const result = aggregate(csv, {
      groupColumns: ['大区', '城市'],
      metrics: [{ column: '金额', fn: 'sum' }],
    });

    expect(result.rows.map((row) => row.groupValues)).toEqual([
      ['华东', '上海'],
      ['华北', '北京'],
      ['华东', '杭州'],
      [' 华东', '上海'],
    ]);
    expect(result.rows.map((row) => row.recordCount)).toEqual([2, 1, 1, 1]);
    expect(result.rows[0]!.values[0]!.value).toBe(4);
    expect(result.rows[3]!.values[0]!.value).toBe(5);
  });

  it('固定“地区 + 月份”夹具的全部指标与手工计算一致', () => {
    const csv = [
      '地区,月份,金额,订单数,备注',
      '华东,1月,10,2,a',
      '华北,1月,20,1,b',
      '华东,1月,30,4,',
      '华东,2月,,1,c',
      '华北,1月,abc,2,d',
      '华东,1月,40,3,e',
    ].join('\n');
    const result = aggregate(csv, {
      groupColumns: ['地区', '月份'],
      metrics: [
        { column: '金额', fn: 'sum' },
        { column: '金额', fn: 'avg' },
        { column: '金额', fn: 'min' },
        { column: '金额', fn: 'max' },
        { column: '订单数', fn: 'count' },
        { column: '备注', fn: 'countNotEmpty' },
      ],
    });

    expect(result.rows.map((row) => row.groupValues)).toEqual([
      ['华东', '1月'],
      ['华北', '1月'],
      ['华东', '2月'],
    ]);
    const eastJanuary = result.rows[0]!;
    expect(eastJanuary.recordCount).toBe(3);
    expect(eastJanuary.values.map((item) => item.value)).toEqual([
      80, 80 / 3, 10, 40, 3, 2,
    ]);
    const northJanuary = result.rows[1]!;
    expect(northJanuary.recordCount).toBe(2);
    expect(northJanuary.values.map((item) => item.value)).toEqual([
      20, 20, 20, 20, 2, 2,
    ]);
    expect(northJanuary.values[0]).toMatchObject({ invalidCount: 1, skippedCount: 1 });
    expect(result.rows[2]!.values[0]).toMatchObject({
      value: null,
      emptyCount: 1,
      invalidCount: 0,
    });
  });

  it('空字符串分组键单独成组且不会与其他组混合', () => {
    const result = aggregate('组,值\na,1\n,2\n,3\n', {
      groupColumns: ['组'],
      metrics: [{ column: '值', fn: 'sum' }],
    });
    expect(result.rows).toHaveLength(2);
    expect(result.rows[1]!.groupValues).toEqual(['']);
    expect(result.rows[1]!.recordCount).toBe(2);
    expect(result.rows[1]!.values[0]!.value).toBe(5);
  });

  it('count 计算组内全部行，countNotEmpty 只排除空字符串', () => {
    const csv = ['组,文本', 'a,', 'a,   ', 'a,x', 'b,'].join('\n');
    const result = aggregate(csv, {
      groupColumns: ['组'],
      metrics: [
        { column: '文本', fn: 'count' },
        { column: '文本', fn: 'countNotEmpty' },
      ],
    });
    const a = result.rows[0]!;
    expect(a.values[0]!.value).toBe(3);
    // 详情规定 countNotEmpty 仅以空字符串为空，纯空白算非空。
    expect(a.values[1]!.value).toBe(2);
    expect(a.values[1]!.emptyCount).toBe(1);
    const b = result.rows[1]!;
    expect(b.values[0]!.value).toBe(1);
    expect(b.values[1]!.value).toBe(0);
  });

  it('数值空值与非数值分别计数；整列无数值时明确报错而不是输出 0', () => {
    expect(classifyNumericValue(' ')).toEqual({ kind: 'empty' });
    expect(classifyNumericValue('1e3').kind).toBe('valid');
    expect(classifyNumericValue('NaN').kind).toBe('invalid');
    expect(classifyNumericValue('Infinity').kind).toBe('invalid');
    expect(classifyNumericValue('1,000').kind).toBe('invalid');

    const csv = ['组,金额', 'a,1', 'a,', 'a,n/a', 'b,', 'b,bad'].join('\n');
    const result = aggregate(csv, {
      metrics: [{ column: '金额', fn: 'sum' }],
    });
    expect(result.rows[0]!.values[0]).toMatchObject({
      value: 1,
      validCount: 1,
      emptyCount: 1,
      invalidCount: 1,
      skippedCount: 2,
    });
    expect(result.rows[1]!.values[0]).toMatchObject({
      value: null,
      validCount: 0,
      emptyCount: 1,
      invalidCount: 1,
      skippedCount: 2,
    });

    expect(() =>
      aggregate(csv, {
        metrics: [{ column: '金额', fn: 'sum' }],
      }),
    ).not.toThrow();
    expect(() =>
      aggregate('组,金额\na,\nb,bad\n', {
        metrics: [{ column: '金额', fn: 'avg' }],
      }),
    ).toThrow(/没有任何可解析的有限数值/);
  });

  it('重复表头、缺失分组列/聚合列和非法行宽给出明确错误', () => {
    expect(() => aggregateCsv('组,组,金额\na,b,1', {
      groupColumns: ['组'],
      metrics: [{ column: '金额', fn: 'sum' }],
    })).toThrow(/表头「组」重复/);

    expect(() => aggregateCsv('组,金额\na,1', {
      groupColumns: ['城市'],
      metrics: [{ column: '金额', fn: 'sum' }],
    })).toThrow(/分组字段「城市」不存在/);

    expect(() => aggregateCsv('组,金额\na,1', {
      groupColumns: ['组'],
      metrics: [{ column: '缺失', fn: 'max' }],
    })).toThrow(/目标列「缺失」不存在/);

    expect(() => aggregateCsv('组,金额\na,1,额外', {
      groupColumns: ['组'],
      metrics: [{ column: '金额', fn: 'sum' }],
    })).toThrow(/第 2 行/);

    expect(() => aggregateCsv('组,金额', {
      groupColumns: ['组'],
      metrics: [{ column: '金额', fn: 'sum' }],
    })).toThrow(/没有数据行/);

    expect(() => aggregateCsv('', {
      groupColumns: ['组'],
      metrics: [{ column: '金额', fn: 'sum' }],
    })).toThrow();

    expect(() => aggregateCsv('组,备注\na,"未闭合\n', {
      groupColumns: ['组'],
      metrics: [{ column: '备注', fn: 'count' }],
    })).toThrow(/引号|解析|第 2 行/);

    expect(() => aggregateCsv('组,金额\na,1', {
      groupColumns: [],
      metrics: [{ column: '金额', fn: 'sum' }],
    })).toThrow(/至少选择 1 个分组字段/);

    expect(() => aggregateCsv('组,金额\na,1', {
      groupColumns: ['组'],
      metrics: [],
    })).toThrow(/至少添加 1 个聚合项/);
  });

  it('支持 BOM、CRLF、转义引号和字段内换行，并可往返导出', () => {
    const groupA = '华"东';
    const note = '第一行\n第二行,含逗号';
    const csv = `\uFEFF${serializeCsv([
      ['大区', '备注', '金额'],
      [groupA, note, '1.5'],
      [groupA, '普通', '2.5'],
    ], { lineEnding: 'crlf' })}`;

    const result = aggregate(csv, {
      groupColumns: ['大区'],
      metrics: [
        { column: '金额', fn: 'sum' },
        { column: '备注', fn: 'countNotEmpty' },
      ],
    });
    expect(result.rows[0]!.groupValues[0]).toBe(groupA);
    expect(result.rows[0]!.values[0]!.value).toBe(4);
    expect(result.rows[0]!.values[1]!.value).toBe(2);

    const exported = buildCsvExport(result).content;
    expect(exported).toContain('\r\n');
    const reparsed = aggregateCsv(exported, {
      groupColumns: ['大区'],
      metrics: [{ column: '金额_求和', fn: 'sum' }],
    });
    // 导出的是结果表，不是原始明细；这里只验证标准 CSV 可重新解析且字段保留。
    expect(reparsed.rows[0]!.groupValues[0]).toBe(groupA);
  });

  it('排序稳定：同值保持首次分组顺序，空指标始终最后，方向不破坏稳定性', () => {
    const csv = [
      '组,金额',
      'a,2',
      'b,1',
      'c,2',
      'd,',
      'e,2',
    ].join('\n');
    const asc = aggregate(csv, {
      metrics: [{ column: '金额', fn: 'sum' }],
    }, { key: 'metric:0', direction: 'asc' });
    expect(asc.rows.map((row) => row.groupValues[0])).toEqual([
      'b', 'a', 'c', 'e', 'd',
    ]);

    const desc = aggregate(csv, {
      metrics: [{ column: '金额', fn: 'sum' }],
    }, { key: 'metric:0', direction: 'desc' });
    expect(desc.rows.map((row) => row.groupValues[0])).toEqual([
      'a', 'c', 'e', 'b', 'd',
    ]);

    const groupDesc = aggregate(csv, {
      metrics: [{ column: '金额', fn: 'sum' }],
    }, { key: 'group:0', direction: 'desc' });
    expect(groupDesc.rows.map((row) => row.groupValues[0])).toEqual([
      'e', 'd', 'c', 'b', 'a',
    ]);
  });

  it('按记录数排序且同记录数稳定', () => {
    const csv = ['组,值', 'a,1', 'b,2', 'b,3', 'c,4', 'a,5'].join('\n');
    const result = aggregate(csv, {
      metrics: [{ column: '值', fn: 'count' }],
    }, { key: 'recordCount', direction: 'desc' });
    expect(result.rows.map((row) => [row.groupValues[0], row.recordCount])).toEqual([
      ['a', 2], ['b', 2], ['c', 1],
    ]);
  });

  it('完整 CSV 导出包含全部组、指标及跳过统计，空结果不伪造成 0', () => {
    const result = aggregate(numericCsv);
    const exported = buildCsvExport(result);
    expect(exported.columns.map((column) => column.title)).toEqual([
      '城市',
      '记录数',
      '金额_求和',
      '金额_求和_空值跳过',
      '金额_求和_非数值跳过',
      '金额_均值',
      '金额_均值_空值跳过',
      '金额_均值_非数值跳过',
      '金额_最小值',
      '金额_最小值_空值跳过',
      '金额_最小值_非数值跳过',
      '金额_最大值',
      '金额_最大值_空值跳过',
      '金额_最大值_非数值跳过',
      '城市_计数',
      '备注_非空计数',
      '备注_非空计数_空值跳过',
    ]);
    expect(exported.rows).toHaveLength(2);
    const shanghai = exported.rows.find((row) => row[0] === '上海')!;
    expect(shanghai[2]).toBe('25');
    expect(shanghai[3]).toBe('1');
    expect(shanghai[4]).toBe('0');

    const invalidGroup = aggregate('组,金额\na,1\nb,bad\n', {
      metrics: [{ column: '金额', fn: 'sum' }],
    });
    const invalidExport = buildCsvExport(invalidGroup);
    expect(invalidExport.rows.find((row) => row[0] === 'b')![2]).toBe('');
    expect(invalidExport.rows.find((row) => row[0] === 'b')![4]).toBe('1');
  });

  it('JSON 导出含 metadata、排序和全部行对象，数值不做显示性格式化', () => {
    const sort: SortSpec = { key: 'metric:0', direction: 'asc' };
    const result = aggregate(numericCsv, {
      metrics: [{ column: '金额', fn: 'avg' }],
    }, sort);
    const json = JSON.parse(buildJsonExport(result)) as {
      metadata: Record<string, unknown>;
      rows: Array<Record<string, unknown>>;
    };
    expect(json.metadata).toMatchObject({
      inputRows: 7,
      validRows: 7,
      groupCount: 2,
      sort,
    });
    expect(json.rows).toHaveLength(2);
    expect(json.rows[0]!['城市']).toBe('上海');
    expect(json.rows[0]!['金额_均值']).toBe(12.5);
    expect(json.metadata.metrics).toEqual([
      expect.objectContaining({
        column: '金额',
        fn: 'avg',
        validCount: 5,
        emptyCount: 1,
        invalidCount: 1,
      }),
    ]);
  });

  it('遵守输入上限并拒绝超长文本', () => {
    expect(() =>
      aggregateCsv('组,值\na,1\n', {
        groupColumns: ['组'],
        metrics: [{ column: '值', fn: 'sum' }],
      }, {
        limits: { maxCharacters: 5 },
      }),
    ).toThrow(/输入过大/);
  });
});
