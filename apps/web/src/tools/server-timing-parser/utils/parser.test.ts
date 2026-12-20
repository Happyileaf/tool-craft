import { describe, expect, it } from 'vitest';
import { ERROR_SAMPLE_INPUT, SAMPLE_INPUT } from '../constants';
import {
  parseDurationValue,
  parseQuotedString,
  parseServerTiming,
  reportToCsv,
  reportToJson,
  splitMetricMembers,
  summarizeMetrics,
  type TimingMetric,
} from './parser';

function makeMetric(name: string, durationMs: number | null, id = name): TimingMetric {
  return {
    id,
    name,
    valid: true,
    durationRaw: durationMs === null ? null : String(durationMs),
    durationMs,
    description: null,
    parameters: [],
    parameterOrder: [],
    raw: name,
    source: {
      headerIndex: 1,
      headerName: null,
      lineNumber: 1,
      column: 1,
      offset: 0,
    },
  };
}

describe('Server-Timing 词法与字段解析', () => {
  it('解析 RFC 风格多指标、乱序参数和空白，并保留原始参数顺序', () => {
    const result = parseServerTiming(
      ' db ; desc = "primary" ; dur = 12.5 ; region = cn-east, cache;dur=2;desc=hit ',
    );

    expect(result.errors).toEqual([]);
    expect(result.metrics).toHaveLength(2);
    expect(result.metrics[0]).toMatchObject({
      name: 'db',
      valid: true,
      durationRaw: '12.5',
      durationMs: 12.5,
      description: 'primary',
      parameterOrder: ['desc', 'dur', 'region'],
    });
    expect(result.metrics[0]?.parameters.map((parameter) => parameter.name)).toEqual([
      'desc',
      'dur',
      'region',
    ]);
    expect(result.metrics[1]).toMatchObject({ name: 'cache', durationMs: 2, description: 'hit' });
  });

  it('支持重复 header、裸字段和空行，保留 header 序号及物理行号', () => {
    const input = 'Server-Timing: db;dur=1\n\nserver-timing: cache;dur=2\nedge;dur=3';
    const result = parseServerTiming(input);

    expect(result.metrics.map((metric) => metric.name)).toEqual(['db', 'cache', 'edge']);
    expect(result.metrics.map((metric) => metric.source.headerIndex)).toEqual([1, 2, 3]);
    expect(result.metrics.map((metric) => metric.source.headerName)).toEqual([
      'Server-Timing',
      'server-timing',
      null,
    ]);
    expect(result.metrics.map((metric) => metric.source.lineNumber)).toEqual([1, 3, 4]);
    expect(result.summary.headerCount).toBe(3);
  });

  it('正确处理引号内的逗号、分号与转义，不使用简单逗号切分', () => {
    const result = parseServerTiming(String.raw`db;dur=12.5;desc="query, primary; \"fast\" \\ ok", app;dur=2`);

    expect(result.errors).toEqual([]);
    expect(result.metrics).toHaveLength(2);
    expect(result.metrics[0]?.description).toBe('query, primary; "fast" \\ ok');
    expect(result.metrics[0]?.parameters[1]?.rawValue).toBe(
      String.raw`"query, primary; \"fast\" \\ ok"`,
    );
    expect(result.metrics[1]?.name).toBe('app');
  });

  it('参数名和 header 名大小写不敏感，metric 名保留原样', () => {
    const result = parseServerTiming('SERVER-TIMING: DB;DUR=4;DeSc=Hello;X-Custom=abc');

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.metrics[0]).toMatchObject({
      name: 'DB',
      durationMs: 4,
      description: 'Hello',
      parameterOrder: ['DUR', 'DeSc', 'X-Custom'],
    });
    expect(result.metrics[0]?.parameters[0]?.name).toBe('dur');
  });

  it('dur=0 保留为 0，无 dur 才是 null', () => {
    const result = parseServerTiming('zero;dur=0, missing;desc=no-duration');

    expect(result.metrics[0]?.durationMs).toBe(0);
    expect(result.metrics[1]?.durationMs).toBeNull();
  });

  it('接受通用 quoted-string 中的合法数字，同时保留原始引号', () => {
    const result = parseServerTiming('db;dur="12.5";desc="quoted"');

    expect(result.errors).toEqual([]);
    expect(result.metrics[0]?.durationMs).toBe(12.5);
    expect(result.metrics[0]?.durationRaw).toBe('"12.5"');
    expect(result.metrics[0]?.parameters[0]).toMatchObject({ quoted: true, value: '12.5' });
  });

  it('记录字段值中的行、列和从 0 开始的字符偏移', () => {
    const input = 'Server-Timing: db;dur=1, cache;dur=nope';
    const result = parseServerTiming(input);
    const cache = result.metrics[1];
    const error = result.errors[0];
    const expectedOffset = input.indexOf('nope');

    expect(cache?.source.lineNumber).toBe(1);
    expect(cache?.source.column).toBe(input.indexOf('cache') + 1);
    expect(cache?.source.offset).toBe(input.indexOf('cache'));
    expect(error?.source.column).toBe(expectedOffset + 1);
    expect(error?.source.offset).toBe(expectedOffset);
    expect(error?.source.headerIndex).toBe(1);
    expect(error?.message).toContain('dur');
  });

  it('CRLF 输入仍准确计算后续物理行和偏移', () => {
    const input = 'Server-Timing: ok;dur=1\r\nServer-Timing: bad;dur=NaN\r\n';
    const result = parseServerTiming(input);
    const expectedOffset = input.indexOf('NaN');

    expect(result.metrics[0]?.source.lineNumber).toBe(1);
    expect(result.metrics[1]?.source.lineNumber).toBe(2);
    expect(result.errors[0]?.source.lineNumber).toBe(2);
    expect(result.errors[0]?.source.offset).toBe(expectedOffset);
    expect(input.slice(expectedOffset, expectedOffset + 3)).toBe('NaN');
  });

  it('内置合法示例可完整解析，错误示例同时覆盖多类诊断', () => {
    const valid = parseServerTiming(SAMPLE_INPUT);
    expect(valid.errors).toEqual([]);
    expect(valid.metrics.map((metric) => metric.name)).toEqual(['db', 'Cache', 'app', 'edge', 'auth']);
    expect(valid.metrics[2]?.description).toBe('render "home"');
    expect(valid.metrics[3]?.parameters.some((parameter) => parameter.name === 'region')).toBe(true);

    const invalid = parseServerTiming(ERROR_SAMPLE_INPUT);
    const codes = new Set(invalid.errors.map((error) => error.code));
    for (const code of [
      'invalid-duration',
      'duplicate-parameter',
      'unclosed-quote',
      'invalid-after-quote',
      'empty-member',
      'unsupported-header',
    ]) {
      expect(codes.has(code)).toBe(true);
    }
    expect(invalid.metrics[0]?.valid).toBe(true);
  });
});

describe('错误恢复与诊断', () => {
  it.each([
    ['-1', '负数'],
    ['NaN', 'NaN'],
    ['Infinity', 'Infinity'],
    ['1e3', '指数'],
    ['0x10', '十六进制'],
    ['1.2.3', '多个小数点'],
    ['"abc"', '带引号的非数字'],
    ['', '空值'],
    ['1'.repeat(400), '数值溢出'],
  ])('拒绝非法 dur %s，且不修正为 0', (raw) => {
    const separator = raw === '' ? 'dur=' : `dur=${raw}`;
    const result = parseServerTiming(`ok;dur=2, bad;${separator}, after;dur=3`);
    const bad = result.metrics.find((metric) => metric.name === 'bad');

    expect(result.errors.some((error) => error.code.endsWith('duration') || error.code === 'quoted-duration' || error.code === 'missing-parameter-value')).toBe(true);
    expect(bad?.durationMs).toBeNull();
    expect(bad?.valid).toBe(false);
    expect(result.metrics.map((metric) => metric.name)).toEqual(['ok', 'bad', 'after']);
  });

  it('报告前导、连续和末尾空 metric，同时保留合法项', () => {
    const result = parseServerTiming(', ok;dur=1,, last;dur=2,');

    expect(result.metrics.map((metric) => metric.name)).toEqual(['ok', 'last']);
    expect(result.errors.filter((error) => error.code === 'empty-member')).toHaveLength(3);
    expect(result.errors.every((error) => error.source.lineNumber === 1)).toBe(true);
  });

  it('缺失或非法 metric 名称给出明确错误', () => {
    const result = parseServerTiming('=3, bad/name;dur=2, ok');

    expect(result.metrics.map((metric) => metric.name)).toEqual(['bad', 'ok']);
    expect(result.errors.some((error) => error.code === 'invalid-metric-name')).toBe(true);
    expect(result.errors.some((error) => error.code === 'invalid-name-suffix')).toBe(true);
  });

  it('未闭合引号报告行号和通用原因，不影响下一行有效 header', () => {
    const input = 'bad;desc="unterminated, ok;dur=9\nServer-Timing: good;dur=4';
    const result = parseServerTiming(input);

    expect(result.metrics.map((metric) => metric.name)).toEqual(['bad', 'good']);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({
      code: 'unclosed-quote',
      severity: 'error',
      metricId: result.metrics[0]?.id,
    });
    expect(result.errors[0]?.source.lineNumber).toBe(1);
    expect(result.errors[0]?.message).toContain('引号未闭合');
    expect(result.metrics[1]?.valid).toBe(true);
  });

  it('末尾转义反斜杠不会被当作合法闭合引号', () => {
    const result = parseServerTiming('bad;desc="abc\\');

    expect(result.errors.some((error) => error.code === 'unclosed-quote')).toBe(true);
    expect(result.metrics[0]?.description).toBeNull();
  });

  it('引号后垃圾内容报错，不把垃圾静默并入 desc', () => {
    const result = parseServerTiming('edge;dur=2;desc="ok"junk;dur=8, next;dur=1');
    const edge = result.metrics[0];

    expect(result.errors.some((error) => error.code === 'invalid-after-quote')).toBe(true);
    expect(edge?.valid).toBe(false);
    expect(edge?.description).toBeNull();
    expect(edge?.parameters.find((parameter) => parameter.name === 'desc')?.rawValue).toBe('"ok"');
    expect(result.metrics[1]?.valid).toBe(true);
  });

  it('重复 dur 和 desc 均报错、全部保留，不任选首个或末个值', () => {
    const result = parseServerTiming('db;dur=4;dur=5;desc=first;desc=second');
    const db = result.metrics[0];

    expect(result.errors.filter((error) => error.code === 'duplicate-parameter')).toHaveLength(2);
    expect(db?.parameters.filter((parameter) => parameter.name === 'dur').map((p) => p.rawValue)).toEqual([
      '4',
      '5',
    ]);
    expect(db?.parameters.filter((parameter) => parameter.name === 'desc').map((p) => p.value)).toEqual([
      'first',
      'second',
    ]);
    expect(db?.durationMs).toBeNull();
    expect(db?.durationRaw).toBeNull();
    expect(db?.description).toBeNull();
    expect(db?.valid).toBe(false);
  });

  it('重复 metric 不是重复参数：按稳定顺序保留并聚合', () => {
    const result = parseServerTiming('db;dur=1, cache;dur=2, db;dur=3');

    expect(result.errors).toEqual([]);
    expect(result.metrics.map((metric) => metric.id)).toEqual(['metric-1', 'metric-2', 'metric-3']);
    expect(result.summary.names[0]).toMatchObject({ name: 'db', count: 2, totalDurationMs: 4, maxDurationMs: 3 });
    expect(result.summary.names[1]).toMatchObject({ name: 'cache', count: 1 });
  });

  it('未知扩展参数保留原值并分别警告，重复未知参数仍报错', () => {
    const result = parseServerTiming('app;dur=1;region=cn;region=us;trace="a,b"');

    expect(result.errors.filter((error) => error.code === 'duplicate-parameter')).toHaveLength(1);
    expect(result.warnings).toHaveLength(3);
    expect(result.warnings.every((warning) => warning.code === 'unknown-parameter')).toBe(true);
    expect(result.metrics[0]?.parameters.map((parameter) => parameter.value)).toEqual([
      '1',
      'cn',
      'us',
      'a,b',
    ]);
  });

  it('缺少等号、参数值或参数名均有诊断且不中断后续成员', () => {
    const result = parseServerTiming('bad;dur;desc=;=x;ok=1, good;dur=2');

    expect(result.errors.some((error) => error.code === 'missing-equals')).toBe(true);
    expect(result.errors.some((error) => error.code === 'missing-parameter-value')).toBe(true);
    expect(result.errors.some((error) => error.code === 'invalid-parameter-name')).toBe(true);
    expect(result.metrics.some((metric) => metric.name === 'good' && metric.valid)).toBe(true);
  });

  it('识别其他 HTTP 头和整个响应状态行，同时继续解析有效 Server-Timing', () => {
    const result = parseServerTiming(
      'HTTP/1.1 200 OK\nContent-Type: application/json\nServer-Timing: db;dur=7\nX-Test: yes',
    );

    expect(result.metrics).toHaveLength(1);
    expect(result.errors.map((error) => error.code)).toEqual([
      'unsupported-response',
      'unsupported-header',
      'unsupported-header',
    ]);
    expect(result.errors[1]?.message).toContain('Content-Type');
    expect(result.errors[0]?.source.lineNumber).toBe(1);
  });

  it('空输入和纯空白没有伪造空 metric 错误；显式空头有错误', () => {
    expect(parseServerTiming('')).toMatchObject({ metrics: [], errors: [], warnings: [] });
    expect(parseServerTiming(' \n\t\r\n').errors).toEqual([]);

    const emptyHeader = parseServerTiming('Server-Timing:   ');
    expect(emptyHeader.errors).toHaveLength(1);
    expect(emptyHeader.errors[0]?.code).toBe('empty-member');
  });

  it('非 token 的裸 desc 给出错误而不丢弃原参数', () => {
    const result = parseServerTiming('db;desc=query primary;dur=2');

    expect(result.errors.some((error) => error.code === 'invalid-parameter-value')).toBe(true);
    expect(result.metrics[0]?.parameters[0]?.rawValue).toBe('query primary');
    expect(result.metrics[0]?.description).toBeNull();
  });
});

describe('聚合与导出', () => {
  it('同名指标计数、总和、最大值、平均值及来源计算准确', () => {
    const result = parseServerTiming('db;dur=10;desc=a, db;dur=2.5, db, cache;dur=4');
    const db = result.summary.names[0];

    expect(db).toMatchObject({
      name: 'db',
      count: 3,
      validCount: 3,
      durationSampleCount: 2,
      totalDurationMs: 12.5,
      maxDurationMs: 10,
      averageDurationMs: 6.25,
    });
    expect(db?.sources).toHaveLength(3);
    expect(result.summary).toMatchObject({
      metricCount: 4,
      durationSampleCount: 3,
      totalDurationMs: 16.5,
      maxDurationMs: 10,
      averageDurationMs: 5.5,
    });
  });

  it('没有 dur 时所有时长汇总为 null 而不是 0', () => {
    const aggregate = summarizeMetrics([makeMetric('db', null), makeMetric('db', null)]);
    expect(aggregate.names[0]).toMatchObject({
      count: 2,
      durationSampleCount: 0,
      totalDurationMs: null,
      maxDurationMs: null,
      averageDurationMs: null,
    });
    expect(aggregate.totalDurationMs).toBeNull();
    expect(aggregate.maxDurationMs).toBeNull();
    expect(aggregate.averageDurationMs).toBeNull();
  });

  it('单个有效样本保留准确总和与最大值，平均为空', () => {
    const aggregate = summarizeMetrics([makeMetric('db', 12.5)]);
    expect(aggregate.names[0]?.totalDurationMs).toBe(12.5);
    expect(aggregate.names[0]?.maxDurationMs).toBe(12.5);
    expect(aggregate.names[0]?.averageDurationMs).toBeNull();
    expect(aggregate.totalDurationMs).toBe(12.5);
    expect(aggregate.averageDurationMs).toBeNull();
  });

  it('时长总和溢出时返回 null，不产生 Infinity 或 NaN', () => {
    const aggregate = summarizeMetrics([
      makeMetric('huge', Number.MAX_VALUE),
      makeMetric('huge', Number.MAX_VALUE),
    ]);
    expect(aggregate.names[0]?.totalDurationMs).toBeNull();
    expect(aggregate.names[0]?.maxDurationMs).toBe(Number.MAX_VALUE);
    expect(aggregate.names[0]?.averageDurationMs).toBeNull();
    expect(aggregate.totalDurationMs).toBeNull();
    expect(JSON.stringify(aggregate)).not.toContain('Infinity');
    expect(JSON.stringify(aggregate)).not.toContain('NaN');
  });

  it('JSON 报告包含全部指标、错误、警告和聚合，可安全序列化', () => {
    const result = parseServerTiming('ok;dur=1;extra=x, bad;dur=-1');
    const json = reportToJson(result);
    const decoded = JSON.parse(json) as typeof result;

    expect(decoded.metrics).toHaveLength(2);
    expect(decoded.errors).toHaveLength(1);
    expect(decoded.warnings).toHaveLength(1);
    expect(decoded.summary.errorCount).toBe(1);
    expect(decoded.summary.warningCount).toBe(1);
    expect(json).not.toMatch(/:\s*(?:NaN|Infinity|-Infinity)/);
  });

  it('CSV 转义引号和逗号，并同时导出指标及诊断', () => {
    const result = parseServerTiming(String.raw`db;dur=1;desc="a, \"b\""`);
    const csv = reportToCsv(result);
    const lines = csv.split('\r\n');

    expect(lines[0]).toContain('record_type,id,metric_id');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"a, ""b"""');
    expect(lines[1]).toContain('"[{\""name\"":\""dur\""');

    const withError = reportToCsv(parseServerTiming('bad;dur=nope, ok;dur=1'));
    expect(withError).toContain('invalid-duration');
    expect(withError).toContain('metric');
    expect(withError).toContain('error');
  });
});

describe('独立词法函数', () => {
  it('splitMetricMembers 忽略引号内逗号并保留成员位置', () => {
    const value = 'a;desc="x,y", b;desc="c,d",c';
    const members = splitMetricMembers(value);

    expect(members.map((member) => member.raw)).toHaveLength(3);
    expect(members[0]?.raw).toBe('a;desc="x,y"');
    expect(members[1]?.start).toBe(value.indexOf(' b'));
    expect(members[2]?.raw).toBe('c');
  });

  it('parseQuotedString 解码合法 quoted-pair，并报告非法转义', () => {
    expect(parseQuotedString('"a\\"b\\\\c"')).toMatchObject({
      value: 'a"b\\c',
      closed: true,
      valid: true,
    });

    const invalid = parseQuotedString('"a\\\u0001b"');
    expect(invalid.valid).toBe(false);
    expect(invalid.errors[0]?.message).toContain('控制字符');
  });

  it('parseDurationValue 只接受有限非负十进制毫秒数', () => {
    expect(parseDurationValue('0')).toBe(0);
    expect(parseDurationValue('0.125')).toBe(0.125);
    expect(parseDurationValue('.5')).toBeNull();
    expect(parseDurationValue('1.')).toBeNull();
    expect(parseDurationValue('+1')).toBeNull();
    expect(parseDurationValue('-0')).toBeNull();
    expect(parseDurationValue(' 1')).toBeNull();
  });
});
