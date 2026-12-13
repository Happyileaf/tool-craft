import { describe, expect, it } from 'vitest';
import {
  ASN_16BIT_MAX,
  convertAsPath,
  describeAsn,
  flattenAsns,
  formatAsPath,
  is16Bit,
  parseAsPath,
  parseAsn,
  toAsdot,
  toAsplain,
} from './asPath';

describe('parseAsn 单记号双写法', () => {
  it('ASPLAIN 十进制解析', () => {
    expect(parseAsn('65001')?.value).toBe(65001);
    expect(parseAsn('65001')?.isDot).toBe(false);
  });

  it('ASDOT 点分解析为 32 位数值', () => {
    const parsed = parseAsn('1.0');
    expect(parsed?.value).toBe(65536);
    expect(parsed?.high).toBe(1);
    expect(parsed?.low).toBe(0);
    expect(parsed?.isDot).toBe(true);
  });

  it('两种写法对同一 ASN 等价', () => {
    expect(parseAsn('1.10')?.value).toBe(parseAsn('65546')?.value);
    expect(parseAsn('4294967295')?.value).toBe(0xffffffff);
    expect(parseAsn('65535.65535')?.value).toBe(0xffffffff);
  });

  it('非法记号返回 null', () => {
    expect(parseAsn('abc')).toBeNull();
    expect(parseAsn('1.2.3')).toBeNull();
    expect(parseAsn('65536.0')).toBeNull();
    expect(parseAsn('4294967296')).toBeNull();
    expect(parseAsn('-1')).toBeNull();
  });
});

describe('toAsplain / toAsdot 转换固定向量', () => {
  it('2 字节 ASN 在 ASDOT 中不加点', () => {
    expect(toAsplain(65001)).toBe('65001');
    expect(toAsdot(65001)).toBe('65001');
    expect(toAsdot(0)).toBe('0');
    expect(toAsdot(ASN_16BIT_MAX)).toBe('65535');
  });

  it('4 字节 ASN 点分拆分正确', () => {
    expect(toAsplain(65536)).toBe('65536');
    expect(toAsdot(65536)).toBe('1.0');
    expect(toAsdot(65546)).toBe('1.10');
    expect(toAsdot(0xffffffff)).toBe('65535.65535');
    expect(toAsdot(0x00010000 + 0xffff)).toBe('1.65535');
  });

  it('is16Bit 边界', () => {
    expect(is16Bit(65535)).toBe(true);
    expect(is16Bit(65536)).toBe(false);
  });
});

describe('describeAsn 编码信息', () => {
  it('标记 AS_TRANS 保留值与 4 字节需求', () => {
    const info = describeAsn(65535);
    expect(info.reservedAsTrans).toBe(true);
    expect(info.fits16Bit).toBe(true);
    const big = describeAsn(70000);
    expect(big.fits16Bit).toBe(false);
    expect(big.fits32Bit).toBe(true);
    expect(big.asdot).toBe('1.4464');
  });
});

describe('parseAsPath 路径段解析', () => {
  it('纯 AS_SEQUENCE 顺序保留', () => {
    const result = parseAsPath('65001 65002 65003');
    expect(result.error).toBeNull();
    expect(result.value).toHaveLength(1);
    expect(result.value?.[0]?.type).toBe('sequence');
    expect(result.value?.[0]?.asns).toEqual([65001, 65002, 65003]);
  });

  it('AS_SET 花括号解析为独立 set 段', () => {
    const result = parseAsPath('65001 { 1.0 65002 } 65003');
    expect(result.error).toBeNull();
    expect(result.value?.map((s) => s.type)).toEqual(['sequence', 'set', 'sequence']);
    expect(result.value?.[1]?.asns).toEqual([65536, 65002]);
  });

  it('混合写法输入后 ASPLAIN/ASDOT 双向序列化', () => {
    const result = parseAsPath('65001 { 1.0 65002 } 65003');
    const segments = result.value ?? [];
    expect(formatAsPath(segments, 'asplain')).toBe('65001 { 65536 65002 } 65003');
    expect(formatAsPath(segments, 'asdot')).toBe('65001 { 1.0 65002 } 65003');
  });

  it('括号错误被拒绝', () => {
    expect(parseAsPath('65001 { 65002').error).toContain('缺少闭合');
    expect(parseAsPath('65001 } 65002').error).toContain('多余的右花括号');
    expect(parseAsPath('{ { 65001 } }').error).toContain('不能嵌套');
    expect(parseAsPath('{ }').error).toContain('至少需要一个');
  });

  it('空输入与非法 ASN 被拒绝', () => {
    expect(parseAsPath('').error).toContain('至少一个');
    expect(parseAsPath('65001 abc').error).toContain('无法解析 ASN');
  });
});

describe('convertAsPath 聚合转换', () => {
  const result = convertAsPath('65001 1.0 { 65535 70000 }');
  it('输出两种写法与逐 ASN 详情', () => {
    expect(result.value?.asplain).toBe('65001 65536 { 65535 70000 }');
    expect(result.value?.asdot).toBe('65001 1.0 { 65535 1.4464 }');
    expect(result.value?.details).toHaveLength(4);
    expect(flattenAsns(result.value?.segments ?? [])).toEqual([65001, 65536, 65535, 70000]);
  });

  it('统计 4 字节需求、AS_TRANS 与去重数量', () => {
    expect(result.value?.stats.totalAsns).toBe(4);
    expect(result.value?.stats.require32BitCount).toBe(2);
    expect(result.value?.stats.asTransCount).toBe(1);
    expect(result.value?.stats.setCount).toBe(1);
    expect(result.value?.stats.sequenceCount).toBe(1);
    expect(result.value?.stats.uniqueCount).toBe(4);
  });
});
