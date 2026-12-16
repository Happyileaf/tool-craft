import { describe, expect, it } from 'vitest';
import {
  calculateByteRange,
  parseAndValidateContentRange,
  parseResourceSize,
} from './range';

describe('calculateByteRange', () => {
  it('计算闭区间（端点均包含）', () => {
    expect(calculateByteRange(10000, 'bytes=0-499')).toMatchObject({
      status: 206,
      valid: true,
      kind: 'satisfiable',
      start: 0,
      end: 499,
      length: 500,
      contentRange: 'bytes 0-499/10000',
      contentLength: '500',
    });
  });

  it('计算 start- 并取到资源末尾', () => {
    expect(calculateByteRange('10000', 'bytes=9500-')).toMatchObject({
      status: 206,
      start: 9500,
      end: 9999,
      length: 500,
      contentRange: 'bytes 9500-9999/10000',
      contentLength: '500',
    });
  });

  it('计算 suffixLength 后缀范围', () => {
    expect(calculateByteRange(10000, 'bytes=-500')).toMatchObject({
      status: 206,
      start: 9500,
      end: 9999,
      length: 500,
      contentRange: 'bytes 9500-9999/10000',
    });
  });

  it('后缀长度超过资源大小时返回整个资源', () => {
    expect(calculateByteRange(10000, 'bytes=-20000')).toMatchObject({
      status: 206,
      start: 0,
      end: 9999,
      length: 10000,
      contentRange: 'bytes 0-9999/10000',
    });
  });

  it('将超过资源末尾的 end 截断到 size - 1', () => {
    expect(calculateByteRange(10000, 'bytes=9900-20000')).toMatchObject({
      status: 206,
      start: 9900,
      end: 9999,
      length: 100,
      contentRange: 'bytes 9900-9999/10000',
      contentLength: '100',
    });
  });

  it('起点等于 size 时返回 416 和 bytes */size', () => {
    expect(calculateByteRange(10000, 'bytes=10000-10500')).toMatchObject({
      status: 416,
      valid: false,
      kind: 'unsatisfiable',
      contentRange: 'bytes */10000',
    });
    const openEndedResult = calculateByteRange(10000, 'bytes=10000-');
    expect(openEndedResult.kind).toBe('unsatisfiable');
    if (openEndedResult.kind === 'unsatisfiable') {
      expect(openEndedResult.reason).toContain('大于等于');
    }
  });

  it('起点大于 size 时返回 416', () => {
    const result = calculateByteRange(100, 'bytes=101-200');
    expect(result.status).toBe(416);
    if (result.kind === 'unsatisfiable') {
      expect(result.contentRange).toBe('bytes */100');
      expect(result.reason).toContain('101');
    }
  });

  it('空资源 size=0 时任何非空范围均不可满足', () => {
    for (const header of ['bytes=0-0', 'bytes=0-', 'bytes=-1']) {
      expect(calculateByteRange(0, header)).toMatchObject({
        status: 416,
        kind: 'unsatisfiable',
        contentRange: 'bytes */0',
      });
    }
  });

  it('后缀范围 N=0 不可满足', () => {
    const result = calculateByteRange(10000, 'bytes=-0');
    expect(result.status).toBe(416);
    expect(result.kind).toBe('unsatisfiable');
    if (result.kind === 'unsatisfiable') {
      expect(result.reason).toContain('N=0');
      expect(result.contentRange).toBe('bytes */10000');
    }
  });

  it('start > end 为非法区间而不是 206', () => {
    const result = calculateByteRange(10000, 'bytes=500-499');
    expect(result.status).toBeNull();
    expect(result.kind).toBe('invalid');
    expect(result.valid).toBe(false);
    if (result.kind === 'invalid') {
      expect(result.reason).toContain('起止倒置');
    }
  });

  it('单个字节 start=end 的长度为 1', () => {
    expect(calculateByteRange(1, 'bytes=0-0')).toMatchObject({
      status: 206,
      start: 0,
      end: 0,
      length: 1,
      contentRange: 'bytes 0-0/1',
      contentLength: '1',
    });
  });

  it.each([
    ['bytes=abc-499', '起点'],
    ['bytes=0-xyz', '终点'],
    ['bytes=-abc', '后缀长度'],
    ['bytes=1.5-2', '起点'],
    ['bytes=1e3-', '起点'],
    ['bytes=-500-600', '一个“-”'],
    ['bytes=--500', '一个“-”'],
    ['items=0-1', '不支持范围单位'],
    ['0-499', '缺少“=”'],
    ['', '请输入'],
  ])('非法数字或格式 %s 返回明确原因', (header, expectedReason) => {
    const result = calculateByteRange(10000, header);
    expect(result.status).toBeNull();
    expect(result.kind).toBe('invalid');
    if (result.kind === 'invalid') {
      expect(result.reason).toContain(expectedReason);
    }
  });

  it('明确拒绝多区间，不生成 multipart 结果', () => {
    const result = calculateByteRange(10000, 'bytes=0-99,200-299');
    expect(result.status).toBeNull();
    expect(result.kind).toBe('invalid');
    if (result.kind === 'invalid') {
      expect(result.reason).toContain('多个区间');
      expect(result.reason).toContain('不支持');
    }
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    '拒绝非法 size 数值 %s',
    (size) => {
      expect(calculateByteRange(size, 'bytes=0-0').kind).toBe('invalid');
    },
  );
});

describe('parseResourceSize', () => {
  it('接受 0 和最大安全整数', () => {
    expect(parseResourceSize('0')).toEqual({ value: 0 });
    expect(parseResourceSize(' 9007199254740991 ')).toEqual({
      value: Number.MAX_SAFE_INTEGER,
    });
  });

  it.each(['', '-1', '+1', '1.0', '1e3', '9007199254740992'])('拒绝非法 size 文本 %s', (size) => {
    expect(parseResourceSize(size).value).toBeUndefined();
    expect(parseResourceSize(size).error).toBeTruthy();
  });
});

describe('parseAndValidateContentRange', () => {
  it('接受完整格式并返回起止、长度与总大小', () => {
    const result = parseAndValidateContentRange('bytes 0-499/10000', 10000);
    expect(result).toMatchObject({
      status: 200,
      valid: true,
      kind: 'valid',
      range: {
        start: 0,
        end: 499,
        size: 10000,
        length: 500,
        contentRange: 'bytes 0-499/10000',
      },
    });
  });

  it('接受完整 Content-Range 字段名和大小写不敏感的 bytes 单位', () => {
    expect(
      parseAndValidateContentRange('Content-Range: Bytes 9500-9999/10000', '10000'),
    ).toMatchObject({
      valid: true,
      kind: 'valid',
      range: { start: 9500, end: 9999, length: 500 },
    });
  });

  it('只提供响应头时使用响应自身的总大小', () => {
    expect(parseAndValidateContentRange('bytes 0-0/1').valid).toBe(true);
  });

  it.each([
    ['bytes 500-499/10000', 'start'],
    ['bytes 9900-10000/10000', 'end < size'],
    ['bytes 0-10000/10000', 'end < size'],
    ['bytes 0-499/0', '空资源'],
    ['bytes 0-499/20000', '不一致'],
    ['bytes 0-499/*', '总大小'],
    ['bytes */10000', '416'],
    ['bytes */*', '206'],
    ['items 0-499/10000', '格式'],
    ['bytes 0-499', '格式'],
    ['bytes  0-499/10000', '格式'],
    ['bytes 0-499/10000 extra', '格式'],
    ['bytes a-499/10000', '格式'],
    ['', '请输入'],
  ])('拒绝非法 Content-Range：%s', (header, expectedReason) => {
    const expectedSize = header.includes('/20000') ? 10000 : undefined;
    const result = parseAndValidateContentRange(header, expectedSize);
    expect(result.valid).toBe(false);
    expect(result.kind).toBe('invalid');
    if (result.kind === 'invalid') {
      expect(result.reason).toContain(expectedReason);
    }
  });

  it('独立校验期望 size 非法的情况', () => {
    const result = parseAndValidateContentRange('bytes 0-0/1', '-1');
    expect(result.valid).toBe(false);
    if (result.kind === 'invalid') {
      expect(result.reason).toContain('资源总大小');
    }
  });

  it('拒绝超出安全整数的端点和总大小', () => {
    const result = parseAndValidateContentRange(
      'bytes 0-9007199254740992/9007199254740992',
    );
    expect(result.valid).toBe(false);
    if (result.kind === 'invalid') {
      expect(result.reason).toContain('安全整数');
    }
  });
});
