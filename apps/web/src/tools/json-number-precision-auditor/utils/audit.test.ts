import { describe, expect, it } from 'vitest';
import { auditJsonNumbers } from './audit';

describe('auditJsonNumbers', () => {
  it('定位嵌套对象和数组中的风险数字，并转义 JSON Pointer', () => {
    const input = `{
      "user/id": 9007199254740993,
      "a~b": [{ "count": 42 }, 18446744073709551615],
      "text": "9007199254740993"
    }`;
    const result = auditJsonNumbers(input);

    expect(result.valid).toBe(true);
    expect(result.totalNumbers).toBe(3);
    expect(result.integerCount).toBe(3);
    expect(result.unsafeCount).toBe(2);
    expect(result.issues.map((issue) => issue.pointer)).toEqual([
      '/user~1id',
      '/a~0b/1',
    ]);
    expect(result.issues[0]?.raw).toBe('9007199254740993');
    expect(result.issues[0]?.line).toBe(2);
    expect(result.issues[0]?.column).toBe(
      input.indexOf('9007199254740993') - input.lastIndexOf('\n', input.indexOf('9007199254740993')),
    );
  });

  it('根数字使用空 Pointer，并报告换行后的行列', () => {
    const result = auditJsonNumbers('[\n  1,\n  9007199254740993\n]');

    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({
      pointer: '/1',
      raw: '9007199254740993',
      line: 3,
      column: 3,
    });

    expect(auditJsonNumbers('9007199254740993').issues[0]?.pointer).toBe('');
  });

  it('不误报安全边界、普通小数、字符串数字和非整数指数值', () => {
    const input = [
      '9007199254740991',
      '-9007199254740991',
      '1',
      '0',
      '-0',
      '0.1',
      '1.5e3',
      '"9007199254740993"',
      'true',
      'null',
    ].join(',');
    const result = auditJsonNumbers(`[${input}]`);

    expect(result.valid).toBe(true);
    expect(result.totalNumbers).toBe(7);
    expect(result.unsafeCount).toBe(0);
  });

  it('识别指数与小数形式表示的超大整数值', () => {
    const result = auditJsonNumbers(`[
      9.007199254740993e15,
      9007199254740993e0,
      90071992547409930e-1,
      1.0e2,
      100e-2,
      1.2e1,
      1.23e1
    ]`);

    expect(result.valid).toBe(true);
    expect(result.issues.map((issue) => issue.raw)).toEqual([
      '9.007199254740993e15',
      '9007199254740993e0',
      '90071992547409930e-1',
    ]);
  });

  it('正确处理正负数的安全边界和零指数', () => {
    expect(auditJsonNumbers('[9007199254740992]').unsafeCount).toBe(1);
    expect(auditJsonNumbers('[-9007199254740992]').unsafeCount).toBe(1);
    expect(auditJsonNumbers('[-9007199254740991]').unsafeCount).toBe(0);
    expect(auditJsonNumbers('[0e999999999]').unsafeCount).toBe(0);
    expect(auditJsonNumbers('[-0.000e-999999999]').unsafeCount).toBe(0);
    expect(auditJsonNumbers('[1e999999999]').unsafeCount).toBe(1);
    expect(auditJsonNumbers('[1e-999999999]').unsafeCount).toBe(0);
  });

  it('JSON 语法错误返回行列，不产生部分审计结果', () => {
    const trailing = auditJsonNumbers('{"id": 1,}');
    expect(trailing.valid).toBe(false);
    expect(trailing.issues).toEqual([]);
    expect(trailing.error?.line).toBe(1);
    expect(trailing.error?.column).toBe(10);

    const number = auditJsonNumbers('{\n  "id": 1.\n}');
    expect(number.valid).toBe(false);
    expect(number.error).toMatchObject({ line: 2, column: 11 });

    const unicode = auditJsonNumbers('{"a":"\\u12xz"}');
    expect(unicode.valid).toBe(false);
    expect(unicode.error?.message).toContain('Unicode');
  });

  it('拒绝非法前导零、未转义控制字符和根值后的额外内容', () => {
    expect(auditJsonNumbers('01').valid).toBe(false);
    expect(auditJsonNumbers('{"a":"line\nbreak"}').valid).toBe(false);
    expect(auditJsonNumbers('true false').valid).toBe(false);
    expect(auditJsonNumbers('[1,]').valid).toBe(false);
  });

  it('空输入与纯空白返回空状态', () => {
    expect(auditJsonNumbers('')).toMatchObject({ valid: true, empty: true, totalNumbers: 0 });
    expect(auditJsonNumbers(' \n\t')).toMatchObject({ valid: true, empty: true, issues: [] });
  });

  it('覆盖对象键中的转义字符和数组路径', () => {
    const result = auditJsonNumbers(String.raw`{"a\"b": {"~x": [9007199254740993]}}`);

    expect(result.valid).toBe(true);
    expect(result.issues[0]?.pointer).toBe('/a"b/~0x/0');
  });
});
