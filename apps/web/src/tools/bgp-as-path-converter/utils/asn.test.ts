import { describe, expect, it } from 'vitest';
import {
  AS16_MAX,
  ASN_MAX,
  classifyAsn,
  describeAsn,
  parseAsdot,
  parseAsPath,
  parseAsplain,
  parseAsnToken,
  toAsdot,
  toAsdotPlus,
} from './asn';

describe('ASDOT ↔ ASPLAIN（RFC 5396 公式 asplain = high×65536 + low）', () => {
  it('RFC 5396 原生向量：65526→0.65526、65546→1.10（ASDOT+ 严格带点）', () => {
    expect(toAsdotPlus(65526)).toBe('0.65526');
    expect(toAsdotPlus(65546)).toBe('1.10');
    expect(toAsdot(65526)).toBe('65526'); // ASDOT：<65536 不带点
    expect(toAsdot(65546)).toBe('1.10');
    expect(parseAsdot('0.65526')).toBe(65526);
    expect(parseAsdot('1.10')).toBe(65546);
  });

  it('123.4567 ↔ 8065495（=123×65536+4567，严格按公式双向闭环）', () => {
    // 说明：RFC 5396 正文并无 123.4567 案例；8065495 才是 123.4567 的正确 asplain，
    // 而 8060927 = 122×65536+65535 = 122.65535（idea 文档中的 8060927 为算术笔误）。
    expect(parseAsdot('123.4567')).toBe(8065495);
    expect(toAsdot(8065495)).toBe('123.4567');
    expect(parseAsdot('122.65535')).toBe(8060927);
    expect(toAsdot(8060927)).toBe('122.65535');
  });

  it('边界向量：65536↔1.0、65535 保持 65535、4294967295↔65535.65535', () => {
    expect(toAsdot(65536)).toBe('1.0');
    expect(parseAsdot('1.0')).toBe(65536);
    expect(toAsdot(65535)).toBe('65535');
    expect(parseAsplain('65535')).toBe(65535);
    expect(toAsdot(ASN_MAX)).toBe('65535.65535');
    expect(parseAsdot('65535.65535')).toBe(ASN_MAX);
  });

  it('自动识别 token：带点走 ASDOT，不带点走 ASPLAIN', () => {
    expect(parseAsnToken('123.4567')).toBe(8065495);
    expect(parseAsnToken('65001')).toBe(65001);
  });

  it('随机双向闭环', () => {
    for (const asn of [0, 1, 23456, 65000, 65535, 65536, 100000, 4200000000, 4294967294, ASN_MAX]) {
      expect(parseAsnToken(toAsdot(asn))).toBe(asn);
    }
  });
});

describe('parseAsplain / parseAsdot 错误分支', () => {
  it('ASPLAIN 非法与越界', () => {
    expect(() => parseAsplain('abc')).toThrow('ASPLAIN');
    expect(() => parseAsplain('-1')).toThrow('ASPLAIN');
    expect(() => parseAsplain('4294967296')).toThrow('越界');
  });

  it('ASDOT 格式与高低字越界', () => {
    expect(() => parseAsdot('123')).toThrow('ASDOT');
    expect(() => parseAsdot('123.')).toThrow('ASDOT');
    expect(() => parseAsdot('65536.0')).toThrow('高低字越界');
    expect(() => parseAsdot('0.65536')).toThrow('高低字越界');
    expect(() => parseAsdot('a.b')).toThrow('十进制');
  });
});

describe('classifyAsn 区间标注', () => {
  it('23456 标注 AS_TRANS', () => {
    expect(classifyAsn(23456).key).toBe('as-trans');
  });

  it('64496、4200000000 标注文档/私用区间', () => {
    expect(classifyAsn(64496).key).toBe('doc-private');
    expect(classifyAsn(65535).key).toBe('doc-private');
    expect(classifyAsn(4200000000).key).toBe('doc-private');
    expect(classifyAsn(4294967294).key).toBe('doc-private');
  });

  it('0 与 4294967295 标注保留', () => {
    expect(classifyAsn(0).key).toBe('reserved');
    expect(classifyAsn(ASN_MAX).key).toBe('reserved');
  });

  it('普通公网 ASN 标注可分配', () => {
    expect(classifyAsn(15169).key).toBe('public');
    expect(classifyAsn(701).key).toBe('public');
  });
});

describe('describeAsn 字节宽度', () => {
  it('65001 为 2 字节、65536 为 4 字节', () => {
    expect(describeAsn(65001).is4Byte).toBe(false);
    expect(describeAsn(65001).asdot).toBe('65001');
    expect(describeAsn(65536).is4Byte).toBe(true);
    expect(describeAsn(65536).asdot).toBe('1.0');
  });
});

describe('parseAsPath', () => {
  it('解析 65001 65002 {65003 65004} 为 2 sequence + 1 set(2)，逐跳宽度正确', () => {
    const result = parseAsPath('65001 65002 {65003 65004}');
    expect(result.segments).toHaveLength(3);
    expect(result.segments[0]).toEqual({ type: 'sequence', asns: [65001], raw: '65001' });
    expect(result.segments[1]).toEqual({ type: 'sequence', asns: [65002], raw: '65002' });
    expect(result.segments[2]).toEqual({ type: 'set', asns: [65003, 65004], raw: '{ 65003 65004 }' });
    expect(result.hops).toHaveLength(4);
    expect(result.hops.map((hop) => hop.asn)).toEqual([65001, 65002, 65003, 65004]);
    expect(result.hops[0]!.is4Byte).toBe(false);
    expect(result.hops[0]!.segmentType).toBe('sequence');
    expect(result.hops[2]!.segmentType).toBe('set');
    expect(result.canonical).toBe('65001 65002 { 65003 65004 }');
  });

  it('4 字节 ASN 在路径中给出 ASDOT 双写法', () => {
    const result = parseAsPath('65001 123.4567 {70000}');
    expect(result.hops[1]!.asn).toBe(8065495);
    expect(result.hops[1]!.asdot).toBe('123.4567');
    expect(result.hops[1]!.is4Byte).toBe(true);
    expect(result.segments[2]!.type).toBe('set');
  });

  it('归一多余空白与换行', () => {
    const result = parseAsPath('  65001\n\n  65002   {  65003 } ');
    expect(result.canonical).toBe('65001 65002 { 65003 }');
  });

  it('纯 sequence 路径逐跳独立成段', () => {
    const result = parseAsPath('701 702 703');
    expect(result.segments).toHaveLength(3);
    expect(result.segments.every((segment) => segment.type === 'sequence')).toBe(true);
    expect(result.hops).toHaveLength(3);
  });

  it('错误：括号不匹配', () => {
    expect(() => parseAsPath('65001 {65002')).toThrow('未闭合');
    expect(() => parseAsPath('65001 65002}')).toThrow('不匹配');
  });

  it('错误：空集合', () => {
    expect(() => parseAsPath('65001 { }')).toThrow('不能为空');
  });

  it('错误：空输入与非数字 token', () => {
    expect(() => parseAsPath('   ')).toThrow('请输入');
    expect(() => parseAsPath('65001 abc')).toThrow();
    expect(() => parseAsPath('65001 9999999999')).toThrow('越界');
  });
});

describe('常量边界', () => {
  it('AS16_MAX 与 ASN_MAX 取值正确', () => {
    expect(AS16_MAX).toBe(65535);
    expect(ASN_MAX).toBe(4294967295);
  });
});
