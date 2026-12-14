import { describe, expect, it } from 'vitest';
import {
  TPID_C_TAG,
  TPID_S_TAG,
  decodeQinQ,
  decodeTag,
  encodeQinQ,
  encodeTag,
  getPcpPriorityName,
  locateTagInFrame,
  parseHexBytes,
  toHex,
} from './vlan';

describe('encodeTag 单层标签构建', () => {
  it('TPID 0x8100 / PCP=5 / DEI=0 / VID=100 → 81 00 A0 64', () => {
    const bytes = encodeTag({ tpid: TPID_C_TAG, pcp: 5, dei: 0, vid: 100 });
    expect(toHex(bytes)).toBe('81 00 A0 64');
  });

  it('PCP/DEI/VID 合成 16 位 TCI 的位域正确', () => {
    const bytes = encodeTag({ tpid: TPID_C_TAG, pcp: 3, dei: 1, vid: 300 });
    // 3<<13 | 1<<12 | 300 = 0x712C
    expect(bytes[2]).toBe(0x71);
    expect(bytes[3]).toBe(0x2c);
  });

  it('VID=1 与 VID=4094 边界可用', () => {
    expect(() => encodeTag({ tpid: TPID_C_TAG, pcp: 0, dei: 0, vid: 1 })).not.toThrow();
    expect(() => encodeTag({ tpid: TPID_C_TAG, pcp: 0, dei: 0, vid: 4094 })).not.toThrow();
  });
});

describe('decodeTag 反向解析与往返', () => {
  it('解析 81 00 A0 64 还原各字段', () => {
    const fields = decodeTag(parseHexBytes('81 00 A0 64'));
    expect(fields).toEqual({ tpid: 0x8100, pcp: 5, dei: 0, vid: 100 });
  });

  it('encode → decode 往返一致', () => {
    const original = { tpid: 0x9100, pcp: 7, dei: 1, vid: 2048 };
    expect(decodeTag(encodeTag(original))).toEqual(original);
  });

  it('PCP=5 返回语音等级名称', () => {
    expect(getPcpPriorityName(5)).toContain('VO');
  });

  it('不足 4 字节抛错', () => {
    expect(() => decodeTag([0x81, 0x00])).toThrow(/不足 4 字节/);
  });
});

describe('字段校验', () => {
  it('VID=0 / 4095 保留值拒绝', () => {
    expect(() => encodeTag({ tpid: TPID_C_TAG, pcp: 0, dei: 0, vid: 0 })).toThrow(/VID=0/);
    expect(() => encodeTag({ tpid: TPID_C_TAG, pcp: 0, dei: 0, vid: 4095 })).toThrow(/4095/);
  });

  it('PCP 越界与 DEI 非法拒绝', () => {
    expect(() => encodeTag({ tpid: TPID_C_TAG, pcp: 8, dei: 0, vid: 10 })).toThrow(/PCP/);
    expect(() => encodeTag({ tpid: TPID_C_TAG, pcp: 0, dei: 2, vid: 10 })).toThrow(/DEI/);
  });

  it('TPID 超 16 位拒绝', () => {
    expect(() => encodeTag({ tpid: 0x10000, pcp: 0, dei: 0, vid: 10 })).toThrow(/TPID/);
  });
});

describe('QinQ 双层标签', () => {
  it('外层 S-TAG VID=20 + 内层 C-TAG PCP=3/DEI=1/VID=300 共 8 字节', () => {
    const bytes = encodeQinQ(
      { tpid: TPID_S_TAG, pcp: 0, dei: 0, vid: 20 },
      { tpid: TPID_C_TAG, pcp: 3, dei: 1, vid: 300 },
    );
    expect(bytes).toHaveLength(8);
    expect(bytes[0]).toBe(0x88);
    expect(bytes[1]).toBe(0xa8);
    const { outer, inner } = decodeQinQ(bytes);
    expect(outer).toEqual({ tpid: TPID_S_TAG, pcp: 0, dei: 0, vid: 20 });
    expect(inner).toEqual({ tpid: TPID_C_TAG, pcp: 3, dei: 1, vid: 300 });
  });

  it('不足 8 字节解析抛错', () => {
    expect(() => decodeQinQ([0x88, 0xa8, 0, 0])).toThrow(/8 字节/);
  });
});

describe('parseHexBytes 归一化', () => {
  it('兼容 0x、冒号、空格、换行', () => {
    expect(parseHexBytes('0x8100a064')).toEqual([0x81, 0x00, 0xa0, 0x64]);
    expect(parseHexBytes('81:00:A0:64')).toEqual([0x81, 0x00, 0xa0, 0x64]);
  });

  it('奇数位与非法字符抛错', () => {
    expect(() => parseHexBytes('810')).toThrow(/奇数/);
    expect(() => parseHexBytes('81 0G')).toThrow(/非十六进制/);
    expect(() => parseHexBytes('')).toThrow(/为空/);
  });
});

describe('locateTagInFrame 帧内定位', () => {
  // 6 字节目的 MAC + 6 字节源 MAC 后接标签
  const header = Array.from({ length: 12 }, (_, i) => i + 1);

  it('定位单标签并给出标签后 EtherType', () => {
    const frame = [...header, ...parseHexBytes('81 00 A0 64'), 0x08, 0x00, 0xaa];
    const hit = locateTagInFrame(frame);
    expect(hit).not.toBeNull();
    expect(hit?.offset).toBe(12);
    expect(hit?.layers).toBe('single');
    expect(hit?.tags[0]?.vid).toBe(100);
    expect(hit?.nextEtherType).toBe(0x0800);
  });

  it('定位 QinQ 双标签', () => {
    const frame = [
      ...header,
      ...encodeQinQ(
        { tpid: TPID_S_TAG, pcp: 0, dei: 0, vid: 20 },
        { tpid: TPID_C_TAG, pcp: 3, dei: 1, vid: 300 },
      ),
      0x08,
      0x00,
    ];
    const hit = locateTagInFrame(frame);
    expect(hit?.layers).toBe('double');
    expect(hit?.tags).toHaveLength(2);
    expect(hit?.nextEtherType).toBe(0x0800);
  });

  it('无标签帧返回 null', () => {
    const frame = [...header, 0x08, 0x00, 0, 0];
    expect(locateTagInFrame(frame)).toBeNull();
  });

  it('短帧抛错', () => {
    expect(() => locateTagInFrame([0, 1, 2])).toThrow(/14 字节/);
  });
});
