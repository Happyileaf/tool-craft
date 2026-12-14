import { describe, expect, it } from 'vitest'
import { DEFAULT_QINQ_FIELDS, VLAN_TPID } from '../constants'
import {
  buildQinQ,
  buildTag,
  bytesToHex,
  formatHex16,
  hexToBytes,
  locateTagsInFrame,
  parseQinQ,
  parseTag,
  validateFields,
} from './vlan'

describe('hexToBytes / bytesToHex', () => {
  it('归一化 0x 前缀、空格、冒号与换行', () => {
    const result = hexToBytes('0x81 00:a0\n64')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data).toEqual([0x81, 0x00, 0xa0, 0x64])
      expect(bytesToHex(result.data)).toBe('81 00 A0 64')
    }
  })

  it('奇数位与非法字符分别报错', () => {
    expect(hexToBytes('810')).toMatchObject({ ok: false })
    expect(hexToBytes('81 zz')).toMatchObject({ ok: false })
    expect(hexToBytes('   ')).toMatchObject({ ok: false })
  })
})

describe('validateFields', () => {
  it('接受合法字段，拒绝保留 VID 与越界 PCP/DEI', () => {
    expect(validateFields({ pcp: 5, dei: 0, vid: 100 })).toMatchObject({ ok: true })
    expect(validateFields({ pcp: 5, dei: 0, vid: 0 })).toMatchObject({ ok: false })
    expect(validateFields({ pcp: 5, dei: 0, vid: 4095 })).toMatchObject({ ok: false })
    expect(validateFields({ pcp: 8, dei: 0, vid: 100 })).toMatchObject({ ok: false })
    expect(validateFields({ pcp: 0, dei: 2, vid: 100 })).toMatchObject({ ok: false })
  })
})

describe('buildTag / parseTag 往返', () => {
  it('规格向量：TPID 0x8100、PCP=5、DEI=0、VID=100 → 81 00 A0 64', () => {
    const built = buildTag({ pcp: 5, dei: 0, vid: 100, tpid: VLAN_TPID.C_TAG })
    expect(built.ok).toBe(true)
    if (built.ok) {
      expect(bytesToHex(built.data)).toBe('81 00 A0 64')
      const parsed = parseTag(built.data)
      expect(parsed.ok).toBe(true)
      if (parsed.ok) {
        expect(parsed.data).toMatchObject({
          tpid: 0x8100,
          pcp: 5,
          dei: 0,
          vid: 100,
          tci: 0xa064,
        })
      }
    }
  })

  it('保留 VID 与越界 PCP 构建时报错而非抛异常', () => {
    expect(buildTag({ pcp: 0, dei: 0, vid: 0 })).toMatchObject({ ok: false })
    expect(buildTag({ pcp: 8, dei: 0, vid: 1 })).toMatchObject({ ok: false })
  })

  it('不足 4 字节解析报错', () => {
    expect(parseTag([0x81, 0x00])).toMatchObject({ ok: false })
  })

  it('DEI 与 PCP 位域互不干扰', () => {
    const built = buildTag({ pcp: 7, dei: 1, vid: 4094, tpid: VLAN_TPID.S_TAG })
    expect(built.ok).toBe(true)
    if (built.ok) {
      const parsed = parseTag(built.data)
      expect(parsed.ok).toBe(true)
      if (parsed.ok) {
        expect(parsed.data).toMatchObject({ tpid: 0x88a8, pcp: 7, dei: 1, vid: 4094 })
      }
    }
  })
})

describe('QinQ 双层', () => {
  it('规格向量：外层 VID=20 / 0x88A8、内层 PCP=3 DEI=1 VID=300，共 8 字节且可往返', () => {
    const result = buildQinQ(DEFAULT_QINQ_FIELDS.outer, DEFAULT_QINQ_FIELDS.inner)
    expect(result.ok).toBe(true)
    if (result.ok) {
      const { bytes, outer, inner } = result.data
      expect(bytes).toHaveLength(8)
      expect(bytesToHex(bytes.slice(0, 2))).toBe('88 A8')
      expect(outer).toMatchObject({ tpid: 0x88a8, pcp: 0, dei: 0, vid: 20 })
      expect(inner).toMatchObject({ tpid: 0x8100, pcp: 3, dei: 1, vid: 300 })

      const roundTrip = parseQinQ(bytes)
      expect(roundTrip.ok).toBe(true)
      if (roundTrip.ok) {
        expect(roundTrip.data.outer.vid).toBe(20)
        expect(roundTrip.data.inner.vid).toBe(300)
        expect(roundTrip.data.inner.dei).toBe(1)
      }
    }
  })

  it('不足 8 字节解析报错', () => {
    expect(parseQinQ([0x88, 0xa8, 0x00, 0x14])).toMatchObject({ ok: false })
  })
})

describe('locateTagsInFrame 帧内定位', () => {
  it('在偏移 12 识别单标签并给出标签后 EtherType', () => {
    const frame = hexToBytes('ffffffffffff' + '001122334455' + '8100a064' + '0800' + '4500003c')
    expect(frame.ok).toBe(true)
    if (!frame.ok) {
      return
    }
    const located = locateTagsInFrame(frame.data)
    expect(located.ok).toBe(true)
    if (located.ok) {
      expect(located.data.offset).toBe(12)
      expect(located.data.layers).toBe(1)
      expect(located.data.tags[0]?.vid).toBe(100)
      expect(located.data.followingEtherType).toBe(0x0800)
    }
  })

  it('识别 QinQ 双标签并定位到内层后的 EtherType', () => {
    const outer = buildTag({ pcp: 0, dei: 0, vid: 20, tpid: VLAN_TPID.S_TAG })
    const inner = buildTag({ pcp: 3, dei: 1, vid: 300, tpid: VLAN_TPID.C_TAG })
    expect(outer.ok && inner.ok).toBe(true)
    if (!outer.ok || !inner.ok) {
      return
    }
    const frame = [
      ...Array.from({ length: 12 }, (_, index) => index),
      ...outer.data,
      ...inner.data,
      0x08,
      0x06,
      0xaa,
      0xbb,
    ]
    const located = locateTagsInFrame(frame)
    expect(located.ok).toBe(true)
    if (located.ok) {
      expect(located.data.layers).toBe(2)
      expect(located.data.tags).toHaveLength(2)
      expect(located.data.followingEtherType).toBe(0x0806)
    }
  })

  it('无标签帧返回未检测到 VLAN 标签', () => {
    const frame = hexToBytes('ffffffffffff' + '001122334455' + '0800' + '4500003c')
    expect(frame.ok).toBe(true)
    if (!frame.ok) {
      return
    }
    const located = locateTagsInFrame(frame.data)
    expect(located.ok).toBe(false)
    if (!located.ok) {
      expect(located.error).toContain('未检测到 VLAN 标签')
    }
  })

  it('截断帧给出明确错误', () => {
    expect(locateTagsInFrame([0, 1, 2])).toMatchObject({ ok: false })
  })
})

describe('formatHex16', () => {
  it('补零为四位大写', () => {
    expect(formatHex16(0x8100)).toBe('0x8100')
    expect(formatHex16(0x64)).toBe('0x0064')
  })
})
