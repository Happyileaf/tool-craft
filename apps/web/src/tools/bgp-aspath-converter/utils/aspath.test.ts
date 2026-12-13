import { describe, it, expect } from 'vitest';
import {
  AS_TRANS,
  describe16Bit,
  encode16Bit,
  formatAsPath,
  parseAsn,
  parseAsPath,
  toNotation,
} from './aspath';

describe('parseAsn 单 ASN 解析', () => {
  it('ASPLAIN 十进制解析', () => {
    expect(parseAsn('65546')).toBe(65546);
    expect(parseAsn('  100 ')).toBe(100);
    expect(parseAsn('4294967295')).toBe(4294967295);
  });

  it('ASDOT high16.low16 解析（RFC 5396 例 1.10 = 65546）', () => {
    expect(parseAsn('1.10')).toBe(65546);
    expect(parseAsn('1.0')).toBe(65536);
  });

  it('非法格式与越界返回 null', () => {
    expect(parseAsn('')).toBeNull();
    expect(parseAsn('abc')).toBeNull();
    expect(parseAsn('1.2.3')).toBeNull();
    expect(parseAsn('0.5')).toBeNull(); // high16 为 0 应直接用十进制
    expect(parseAsn('65536.1')).toBeNull(); // high16 超 16 位
    expect(parseAsn('4294967296')).toBeNull(); // 超 32 位
    expect(parseAsn('-1')).toBeNull();
  });
});

describe('toNotation 表示法生成', () => {
  it('2 字节 ASN：ASPLAIN 与 ASDOT 均为纯十进制', () => {
    const info = toNotation(65535)!;
    expect(info.asplain).toBe('65535');
    expect(info.asdot).toBe('65535');
    expect(info.is32Bit).toBe(false);
    expect(info.high16).toBe(0);
    expect(info.low16).toBe(65535);
  });

  it('4 字节 ASN 65546：ASDOT 为 1.10，高低字正确', () => {
    const info = toNotation(65546)!;
    expect(info.asplain).toBe('65546');
    expect(info.asdot).toBe('1.10');
    expect(info.high16).toBe(1);
    expect(info.low16).toBe(10);
    expect(info.is32Bit).toBe(true);
  });

  it('32 位上界 4294967295 → 65535.65535', () => {
    const info = toNotation(4294967295)!;
    expect(info.asdot).toBe('65535.65535');
    expect(info.high16).toBe(65535);
    expect(info.low16).toBe(65535);
  });

  it('越界返回 null', () => {
    expect(toNotation(-1)).toBeNull();
    expect(toNotation(4294967296)).toBeNull();
  });
});

describe('parseAsPath 整条路径解析', () => {
  it('解析有序序列与 AS_SET', () => {
    const result = parseAsPath('65001 65002 {65003 65004} 1.10');
    expect(result.errors).toEqual([]);
    expect(result.segments).toHaveLength(3);
    expect(result.segments[0]).toEqual({ kind: 'sequence', asns: [65001, 65002] });
    expect(result.segments[1]).toEqual({ kind: 'set', asns: [65003, 65004] });
    expect(result.segments[2]).toEqual({ kind: 'sequence', asns: [65546] });
  });

  it('纯有序路径归并为单个 sequence 段', () => {
    const result = parseAsPath('100 200 300');
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]?.kind).toBe('sequence');
    expect(result.segments[0]?.asns).toEqual([100, 200, 300]);
  });

  it('空输入报错', () => {
    expect(parseAsPath('').errors.length).toBeGreaterThan(0);
    expect(parseAsPath('   ').errors.length).toBeGreaterThan(0);
  });

  it('未闭合花括号报错', () => {
    const result = parseAsPath('100 {200 300');
    expect(result.errors.some((e) => e.includes('闭合'))).toBe(true);
  });

  it('多余右花括号与嵌套花括号报错', () => {
    expect(parseAsPath('100 } 200').errors.length).toBeGreaterThan(0);
    expect(parseAsPath('100 {{200}}').errors.length).toBeGreaterThan(0);
  });

  it('非法 ASN 报错且不产生该值', () => {
    const result = parseAsPath('100 abc 200');
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.segments[0]?.asns).toEqual([100, 200]);
  });
});

describe('formatAsPath 表示法互转', () => {
  const segments = parseAsPath('65001 1.10 {65003 65004}').segments;

  it('ASPLAIN 输出全部十进制并保留花括号', () => {
    expect(formatAsPath(segments, 'asplain')).toBe('65001 65546 {65003 65004}');
  });

  it('ASDOT 输出 4 字节 ASN 的点分写法', () => {
    expect(formatAsPath(segments, 'asdot')).toBe('65001 1.10 {65003 65004}');
  });

  it('解析-格式化可逆（ASPLAIN 往返）', () => {
    const original = '65001 65002 {65003 65004} 1.10';
    const reparsed = parseAsPath(formatAsPath(parseAsPath(original).segments, 'asplain'));
    expect(reparsed.errors).toEqual([]);
    expect(formatAsPath(reparsed.segments, 'asplain')).toBe('65001 65002 {65003 65004} 65546');
  });
});

describe('encode16Bit RFC 6793 过渡编码', () => {
  it('4 字节 ASN 展开为 AS_TRANS + low16', () => {
    const encoded = encode16Bit(parseAsPath('65546').segments);
    expect(encoded[0]?.values).toEqual([AS_TRANS, 10]);
    expect(AS_TRANS).toBe(23456);
  });

  it('混合路径：2 字节保留，4 字节展开，AS_SET 类型保留', () => {
    const encoded = encode16Bit(parseAsPath('65001 1.10 {100 65536}').segments);
    expect(encoded[0]?.kind).toBe('sequence');
    expect(encoded[0]?.values).toEqual([65001, AS_TRANS, 10]);
    expect(encoded[1]?.kind).toBe('set');
    expect(encoded[1]?.values).toEqual([100, AS_TRANS, 0]);
  });

  it('describe16Bit 输出类型、长度与十六进制', () => {
    const text = describe16Bit(encode16Bit(parseAsPath('65546').segments));
    expect(text).toContain('type=sequence(1)');
    expect(text).toContain('len=2');
    expect(text).toContain('5BA0'); // 23456 = 0x5BA0
    expect(text).toContain('000A'); // 10
  });
});
