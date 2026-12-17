import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  DEFAULT_LIMITS,
  InputLimitError,
  aggregateNdjsonLines,
  analyzeNdjson,
  csvCell,
  fieldsToCsv,
  filterAndSortFields,
  parseNdjsonLines,
  reportToJson,
  type FieldStat,
  type NdjsonReport,
} from './ndjson';

function field(report: NdjsonReport, key: string): FieldStat {
  const found = report.fields.find((item) => item.key === key);
  if (!found) throw new Error(`缺少测试字段 ${key}`);
  return found;
}

const SAMPLE = `{"id":1,"event":"start","status":200,"user":{"id":7},"tags":["a"],"note":null}
{"id":2,"event":"progress","status":"ok","duration":12.5,"tags":["b"]}
{"id":3,"event":"finish","status":500,"duration":8.2,"trace_id":"abc","note":"done"}`;

describe('analyzeNdjson 精确统计', () => {
  it('三行样本的有效对象、字段数、错误数与首末对象行号正确', () => {
    const report = analyzeNdjson(SAMPLE);
    expect(report.summary).toMatchObject({
      physicalLines: 3,
      validObjects: 3,
      ignoredBlankLines: 0,
      errorLines: 0,
      fieldCount: 8,
      typeDriftFields: 1,
      newFields: 2,
      missingFromLastFields: 2,
      firstObjectLine: 1,
      lastObjectLine: 3,
    });
    expect(report.errors).toEqual([]);
  });

  it('出现次数、缺失次数与缺失率以全部有效对象为分母', () => {
    const report = analyzeNdjson(SAMPLE);
    expect(field(report, 'id')).toMatchObject({
      occurrences: 3,
      missing: 0,
      missingRate: 0,
    });
    expect(field(report, 'user')).toMatchObject({
      occurrences: 1,
      missing: 2,
      missingRate: 2 / 3,
    });
    expect(field(report, 'duration')).toMatchObject({
      occurrences: 2,
      missing: 1,
      missingRate: 1 / 3,
    });
  });

  it('分别统计 null 数、null 占出现次数和 null 占有效对象数', () => {
    const report = analyzeNdjson(SAMPLE);
    expect(field(report, 'note')).toMatchObject({
      occurrences: 2,
      nulls: 1,
      nullRate: 0.5,
      nullRateOfObjects: 1 / 3,
      types: ['string'],
    });
    expect(field(report, 'id').nulls).toBe(0);
  });

  it('同一字段可记录多个非 null 类型及各类型次数', () => {
    const report = analyzeNdjson(SAMPLE);
    expect(field(report, 'status').types).toEqual(['string', 'number']);
    expect(field(report, 'status').typeCounts).toMatchObject({ number: 2, string: 1 });
    expect(field(report, 'tags').types).toEqual(['array']);
    expect(field(report, 'user').types).toEqual(['object']);
  });

  it('类型变化只比较相邻非 null 值，缺失与 null 不重置基准', () => {
    const report = analyzeNdjson(
      [
        '{"a":"x"}',
        '{"a":null}',
        '{}',
        '{"a":1}',
        '{"a":2}',
        '{"a":true}',
      ].join('\n'),
    );
    expect(field(report, 'a')).toMatchObject({
      occurrences: 5,
      missing: 1,
      nulls: 1,
      typeChanges: 2,
      types: ['string', 'number', 'boolean'],
    });
  });

  it('记录字段首次与最后一次出现的原始行号', () => {
    const report = analyzeNdjson(SAMPLE);
    expect(field(report, 'duration')).toMatchObject({ firstLine: 2, lastLine: 3 });
    expect(field(report, 'trace_id')).toMatchObject({ firstLine: 3, lastLine: 3 });
    expect(field(report, 'user')).toMatchObject({ firstLine: 1, lastLine: 1 });
  });

  it('新增字段只要求首对象没有、后续出现，不要求末对象仍存在', () => {
    const report = analyzeNdjson(SAMPLE);
    expect(field(report, 'duration')).toMatchObject({
      inFirstObject: false,
      inLastObject: true,
      newAfterFirst: true,
      missingFromLast: false,
    });
    expect(field(report, 'trace_id')).toMatchObject({
      inFirstObject: false,
      inLastObject: true,
      newAfterFirst: true,
    });
    expect(report.newFields).toEqual(['duration', 'trace_id']);
  });

  it('首有末无只比较首末有效对象，不把中间缺失称为持续消失', () => {
    const report = analyzeNdjson('{"a":1,"b":1}\n{}\n{"a":2}');
    expect(field(report, 'a')).toMatchObject({
      occurrences: 2,
      missing: 1,
      inFirstObject: true,
      inLastObject: true,
      missingFromLast: false,
    });
    expect(field(report, 'b')).toMatchObject({
      inFirstObject: true,
      inLastObject: false,
      missingFromLast: true,
    });
    expect(report.missingFromLast).toEqual(['b']);
  });

  it('首对象后出现但末对象缺失的字段仍计入新增，不计入首有末无', () => {
    const report = analyzeNdjson('{"a":1}\n{"b":2}\n{"a":3}');
    expect(field(report, 'b')).toMatchObject({
      newAfterFirst: true,
      missingFromLast: false,
      inFirstObject: false,
      inLastObject: false,
    });
  });

  it('只统计顶层键，不递归展开嵌套对象或数组元素', () => {
    const report = analyzeNdjson('{"user":{"name":"alice"},"tags":[{"id":1}]}');
    expect(report.fields.map((item) => item.key)).toEqual(['tags', 'user']);
    expect(report.fields.some((item) => item.key.includes('.'))).toBe(false);
  });
});

describe('analyzeNdjson 行诊断与边界', () => {
  it('非法 JSON 给出原始行号且不影响其他有效行', () => {
    const report = analyzeNdjson('{"a":1}\n{"a":\n{"a":3}');
    expect(report.summary.validObjects).toBe(2);
    expect(report.summary.errorLines).toBe(1);
    expect(report.errors).toMatchObject([{ line: 2, kind: 'invalid_json' }]);
    expect(field(report, 'a').occurrences).toBe(2);
  });

  it('独立 parse 函数逐行产生 blank/error/object 事件且保留行号', () => {
    const events = [...parseNdjsonLines(['{"a":1}', '  ', 'null', '{bad'])];
    expect(events.map((event) => event.kind)).toEqual(['object', 'blank', 'error', 'error']);
    expect(
      events.map((event) => (event.kind === 'error' ? event.error.line : event.line)),
    ).toEqual([1, 2, 3, 4]);
    expect(events[0]).toMatchObject({ value: { a: 1 } });
  });

  it('独立 aggregate 函数可直接消费行数组与上限配置', () => {
    const report = aggregateNdjsonLines(['{"a":1}', '{"a":2}'], {
      ...DEFAULT_LIMITS,
      maxLines: 2,
    });
    expect(report.summary.validObjects).toBe(2);
    expect(field(report, 'a').occurrences).toBe(2);
    expect(report.limits.maxLines).toBe(2);
  });

  it('数组、null、字符串、数字和布尔行均按行号排除出对象分母', () => {
    const report = analyzeNdjson(
      '[]\nnull\n"text"\n42\ntrue\n{"a":1}',
    );
    expect(report.summary.validObjects).toBe(1);
    expect(report.summary.errorLines).toBe(5);
    expect(report.errors.map((error) => [error.line, error.kind])).toEqual([
      [1, 'non_object'],
      [2, 'non_object'],
      [3, 'non_object'],
      [4, 'non_object'],
      [5, 'non_object'],
    ]);
    expect(field(report, 'a').missingRate).toBe(0);
  });

  it('空白行忽略，兼容 CRLF、独立 CR、BOM 和末尾换行', () => {
    const report = analyzeNdjson('\uFEFF{"a":1}\n \t\r\n{"a":2}\r\n');
    expect(report.summary).toMatchObject({
      physicalLines: 3,
      validObjects: 2,
      ignoredBlankLines: 1,
      errorLines: 0,
      firstObjectLine: 1,
      lastObjectLine: 3,
    });
  });

  it('空输入和纯空白返回零对象报告，由界面阻止导出', () => {
    expect(analyzeNdjson('').summary.validObjects).toBe(0);
    const whitespace = analyzeNdjson(' \n\t\n');
    expect(whitespace.summary).toMatchObject({
      validObjects: 0,
      ignoredBlankLines: 2,
      fieldCount: 0,
    });
    expect(whitespace.fields).toEqual([]);
  });

  it('空对象是一个有效对象；至少一个对象后才可形成零字段报告', () => {
    const report = analyzeNdjson('{}\n');
    expect(report.summary.validObjects).toBe(1);
    expect(report.summary.fieldCount).toBe(0);
    expect(report.summary.firstObjectLine).toBe(1);
    expect(report.summary.lastObjectLine).toBe(1);
  });

  it('__proto__、constructor 等特殊键通过 Map 安全统计且不污染原型', () => {
    const report = analyzeNdjson(
      '{"__proto__":{"polluted":true},"constructor":1,"toString":"safe"}\n{"__proto__":null,"constructor":2}',
    );
    expect(Object.prototype).not.toHaveProperty('polluted');
    expect(report.fields.map((item) => item.key)).toEqual([
      '__proto__',
      'constructor',
      'toString',
    ]);
    expect(field(report, '__proto__')).toMatchObject({
      occurrences: 2,
      nulls: 1,
      types: ['object'],
    });
    expect(field(report, 'constructor').types).toEqual(['number']);
    expect(() => reportToJson(report)).not.toThrow();
  });

  it('超过字符或行数上限时明确抛错且不截断', () => {
    expect(() => analyzeNdjson('{"a":1}\n{"a":2}', { limits: { maxCharacters: 5 } })).toThrow(
      InputLimitError,
    );
    expect(() => analyzeNdjson('{"a":1}\n{"a":2}', { limits: { maxLines: 1 } })).toThrow(
      /超过上限 1 行/,
    );
  });
});

describe('筛选与排序', () => {
  it('字段名搜索不区分大小写并支持任意子串', () => {
    const report = analyzeNdjson('{"UserID":1,"user_name":2,"id":3}');
    const result = filterAndSortFields(report.fields, {
      query: 'USER',
      type: 'all',
      drift: 'all',
      sort: 'nameAsc',
    });
    expect(result.map((item) => item.key)).toEqual(['UserID', 'user_name']);
  });

  it('按包含的字段类型筛选，多类型字段可被任一类型命中', () => {
    const report = analyzeNdjson('{"a":1,"b":"x","c":true}\n{"a":"y","b":2}');
    const numbers = filterAndSortFields(report.fields, {
      query: '',
      type: 'number',
      drift: 'all',
      sort: 'nameAsc',
    });
    expect(numbers.map((item) => item.key)).toEqual(['a', 'b']);
    const booleans = filterAndSortFields(report.fields, {
      query: '',
      type: 'boolean',
      drift: 'all',
      sort: 'nameAsc',
    });
    expect(booleans.map((item) => item.key)).toEqual(['c']);
  });

  it('筛选类型漂移与稳定字段', () => {
    const report = analyzeNdjson('{"a":1,"b":"x"}\n{"a":"y","b":"z"}');
    const drifted = filterAndSortFields(report.fields, {
      query: '',
      type: 'all',
      drift: 'drifted',
      sort: 'nameAsc',
    });
    const stable = filterAndSortFields(report.fields, {
      query: '',
      type: 'all',
      drift: 'stable',
      sort: 'nameAsc',
    });
    expect(drifted.map((item) => item.key)).toEqual(['a']);
    expect(stable.map((item) => item.key)).toEqual(['b']);
  });

  it('按缺失率、出现次数和名称排序，同值以名称稳定打破平局', () => {
    const report = analyzeNdjson('{"a":1,"b":2,"c":3}\n{"a":4}\n{}');
    const base = { query: '', type: 'all', drift: 'all' } as const;
    expect(
      filterAndSortFields(report.fields, { ...base, sort: 'missingRateDesc' }).map((f) => f.key),
    ).toEqual(['b', 'c', 'a']);
    expect(
      filterAndSortFields(report.fields, { ...base, sort: 'occurrencesDesc' }).map((f) => f.key),
    ).toEqual(['a', 'b', 'c']);
    expect(
      filterAndSortFields(report.fields, { ...base, sort: 'occurrencesAsc' }).map((f) => f.key),
    ).toEqual(['b', 'c', 'a']);
    expect(
      filterAndSortFields(report.fields, { ...base, sort: 'nameDesc' }).map((f) => f.key),
    ).toEqual(['c', 'b', 'a']);
  });
});

describe('报告导出', () => {
  it('CSV 包含完整字段指标、类型集合与首末差异，默认带 BOM', () => {
    const report = analyzeNdjson(SAMPLE);
    const csv = fieldsToCsv(report.fields);
    expect(csv.startsWith('\uFEFFfield,occurrences')).toBe(true);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(9);
    expect(lines[0]).toContain('missing_rate');
    expect(lines[0]).toContain('new_after_first');
    expect(lines.join('\n')).toContain('status,3,0,0,0,0,0,string|number,2,1,3,true,true,false,false');
    expect(fieldsToCsv(report.fields, { includeBom: false }).startsWith('field,')).toBe(true);
  });

  it('CSV 对 = + - @ 开头的字段名做公式注入防护并正确转义引号', () => {
    const report = analyzeNdjson(
      '{"=SUM(A1)":1,"+cmd":2,"-safe":3,"@at":4,"a,b":5,"q\\"x":6}',
    );
    const csv = fieldsToCsv(report.fields, { includeBom: false });
    expect(csv).toContain("'=SUM(A1),1,");
    expect(csv).toContain("'+cmd,1,");
    expect(csv).toContain("'-safe,1,");
    expect(csv).toContain("'@at,1,");
    expect(csv).toContain('"a,b",1,');
    expect(csv).toContain('"q""x",1,');
    expect(csvCell(0)).toBe('0');
  });

  it('JSON 完整报告可往返解析，保留全部字段、错误行、首末差异与口径', () => {
    const report = analyzeNdjson('{"a":1}\n坏行\n{"b":null}');
    const parsed = JSON.parse(reportToJson(report));
    expect(parsed.format).toBe('ndjson-top-level-field-drift-report');
    expect(parsed.scope).toBe('top-level-only');
    expect(parsed.denominator).toBe('valid JSON objects');
    expect(parsed.summary.validObjects).toBe(2);
    expect(parsed.fields).toHaveLength(2);
    expect(parsed.errors).toMatchObject([{ line: 2, kind: 'invalid_json' }]);
    expect(parsed.newFields).toEqual(['b']);
    expect(parsed.missingFromLast).toEqual(['a']);
    expect(parsed.limits).toEqual(report.limits);
  });

  it('UI 示例与测试共用常量，且每行都能解析为对象', () => {
    const report = analyzeNdjson(DEFAULT_SAMPLE_INPUT);
    expect(report.summary.validObjects).toBe(3);
    expect(report.errors).toEqual([]);
    expect(DEFAULT_SAMPLE_INPUT.split('\n').every((line) => typeof JSON.parse(line) === 'object')).toBe(true);
  });
});
