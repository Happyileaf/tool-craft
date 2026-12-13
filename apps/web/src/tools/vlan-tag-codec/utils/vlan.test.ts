import { describe, expect, it } from 'vitest';
import {
  PCP_PRIORITIES,
  TPID_CTAG,
  TPID_STAG,
  buildQinq,
  buildVlanTag,
  decodeQinq,
  decodeVlanTag,
  formatHexSpaced,
  hexToBytes,
  locateTagsInFrame,
  normalizeHex,
} from './vlan';

describe('buildVlanTag 固定向量 81 00 a0 64', () => {
  it('TPID 0x8100、PCP=5、DEI=0、VID=100 → 81 00 a0 64', () => {
    const tag = buildVlanTag({ tpid: TPID_CTAG, pcp: 5, dei: 0, vid: 100 });
    expect(tag.hex).toBe('8100a064');
    expect(formatHexSpaced(hexToBytes(tag.hex))).toBe('81 00 a0 64');
    expect(tag.tci).toBe(0xa064);
    expect(tag.pcp).toBe(5);
    expect(tag.dei).toBe(0);
    expect(tag.vid).toBe(100);
  });

  it('PCP=5 的 802.1p 等级名称被标注', () => {
    const tag = buildVlanTag({ tpid: TPID_CTAG, pcp: 5, dei: 0, vid: 100 });
    expect(tag.pcpAcronym).toBe('VO');
    expect(tag.pcpName).toContain('语音');
    expect(PCP_PRIORITIES).toHaveLength(8);
  });
});

describe('decodeVlanTag 往返一致', () => {
  it('解析 81 00 a0 64 还原各字段', () => {
    const tag = decodeVlanTag('81 00 a0 64');
    expect(tag.tpid).toBe(0x8100);
    expect(tag.pcp).toBe(5);
    expect(tag.dei).toBe(0);
    expect(tag.vid).toBe(100);
  });

  it('build → decode 往返闭环（含 DEI=1）', () => {
    const fields = { tpid: TPID_CTAG, pcp: 2, dei: 1, vid: 2000 };
    const decoded = decodeVlanTag(hexToBytes(buildVlanTag(fields).hex));
    expect(decoded).toMatchObject(fields);
  });

  it('接受 0x 前缀与冒号写法并归一', () => {
    expect(normalizeHex('0x81:00:a0:64\n')).toBe('8100a064');
    expect(decodeVlanTag('0x8100a064').vid).toBe(100);
  });
});

describe('QinQ 双层', () => {
  const result = buildQinq(
    { tpid: TPID_STAG, pcp: 0, dei: 0, vid: 20 },
    { tpid: TPID_CTAG, pcp: 3, dei: 1, vid: 300 },
  );

  it('输出 8 字节且前两字节为 88 a8', () => {
    expect(hexToBytes(result.hex)).toHaveLength(8);
    expect(result.hex.slice(0, 4)).toBe('88a8');
    expect(result.outer.tpid).toBe(0x88a8);
    expect(result.outer.isSTag).toBe(true);
  });

  it('两层字段正确', () => {
    expect(result.outer.vid).toBe(20);
    expect(result.inner.tpid).toBe(0x8100);
    expect(result.inner.pcp).toBe(3);
    expect(result.inner.dei).toBe(1);
    expect(result.inner.vid).toBe(300);
  });

  it('decodeQinq 解析回两层且一致', () => {
    const back = decodeQinq(result.hex);
    expect(back.outer).toMatchObject({ tpid: TPID_STAG, pcp: 0, dei: 0, vid: 20 });
    expect(back.inner).toMatchObject({ tpid: TPID_CTAG, pcp: 3, dei: 1, vid: 300 });
    expect(back.hex).toBe(result.hex);
  });
});

describe('locateTagsInFrame 帧内定位', () => {
  // 目的 MAC 6 + 源 MAC 6 + 标签 4 + 标签后 EtherType 2 + 少量载荷
  const dst = 'ffffffffffff';
  const src = '001122334455';
  const taggedFrame = `${dst}${src}8100a064` + '0800' + '4500';

  it('单标签：起始偏移 12、给出标签后 EtherType 0x0800', () => {
    const location = locateTagsInFrame(taggedFrame);
    expect(location.startOffset).toBe(12);
    expect(location.layerCount).toBe(1);
    expect(location.tags).toHaveLength(1);
    expect(location.tags[0]!.vid).toBe(100);
    expect(location.innerEtherType).toBe(0x0800);
    expect(location.etherTypeOffset).toBe(16);
  });

  it('双标签 QinQ 帧识别为 2 层', () => {
    const qinqFrame =
      dst +
      src +
      buildQinq(
        { tpid: TPID_STAG, pcp: 0, dei: 0, vid: 20 },
        { tpid: TPID_CTAG, pcp: 3, dei: 1, vid: 300 },
      ).hex +
      '0800';
    const location = locateTagsInFrame(qinqFrame);
    expect(location.layerCount).toBe(2);
    expect(location.etherTypeOffset).toBe(20);
    expect(location.innerEtherType).toBe(0x0800);
    expect(location.tags[0]!.isSTag).toBe(true);
  });

  it('无标签帧返回“未检测到 VLAN 标签”', () => {
    const untagged = dst + src + '0800' + '4500';
    expect(() => locateTagsInFrame(untagged)).toThrow('未检测到 VLAN 标签');
  });
});

describe('错误分支', () => {
  it('VID=0 与 VID=4095 保留值报错', () => {
    expect(() => buildVlanTag({ tpid: TPID_CTAG, pcp: 0, dei: 0, vid: 0 })).toThrow('VID=0');
    expect(() => buildVlanTag({ tpid: TPID_CTAG, pcp: 0, dei: 0, vid: 4095 })).toThrow('VID=4095');
  });

  it('PCP=8 越界、DEI 非 0/1 报错', () => {
    expect(() => buildVlanTag({ tpid: TPID_CTAG, pcp: 8, dei: 0, vid: 100 })).toThrow('PCP');
    expect(() => buildVlanTag({ tpid: TPID_CTAG, pcp: 0, dei: 2, vid: 100 })).toThrow('DEI');
  });

  it('奇数位非法 hex 与非 hex 字符报错', () => {
    expect(() => normalizeHex('8100a06')).toThrow('偶数');
    expect(() => normalizeHex('zz00a064')).toThrow('十六进制字符');
  });

  it('长度不足 4 字节报错', () => {
    expect(() => decodeVlanTag('8100a0')).toThrow('4 字节');
  });

  it('截断帧给出明确错误', () => {
    expect(() => locateTagsInFrame('ffffffffffff00112233')).toThrow('以太网首部');
  });
});
