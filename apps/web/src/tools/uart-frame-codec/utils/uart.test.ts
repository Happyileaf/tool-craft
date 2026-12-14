import { describe, expect, it } from 'vitest'
import {
  bytesToHex,
  computeParityBit,
  computeTiming,
  decodeBitstream,
  encodeBytes,
  encodeFrame,
  frameLengthBits,
  parseBitstream,
  parseHexInput,
  textToBytes,
  validateConfig,
} from './uart'

const CFG_8N1 = { dataBits: 8, parity: 'none' as const, stopBits: 1 }
const CFG_7E1 = { dataBits: 7, parity: 'even' as const, stopBits: 1 }
const CFG_7O1 = { dataBits: 7, parity: 'odd' as const, stopBits: 1 }

describe('encodeFrame 8N1 固定向量', () => {
  it('0x55（ASCII U）输出起始位 + LSB-first 数据 + 停止位', () => {
    const result = encodeFrame(0x55, CFG_8N1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    // 起始 0，D0..D7 = 10101010，停止 1
    expect(result.data.bitstream).toBe('0101010101')
    expect(result.data.bits).toHaveLength(10)
    expect(result.data.bits[0]!.kind).toBe('start')
    expect(result.data.bits[9]!).toMatchObject({ kind: 'stop', level: 1 })
    expect(result.data.parityBit).toBeNull()
  })

  it('0xA9（二进制 10101001，LSB-first 为 10010101）位序正确', () => {
    const result = encodeFrame(0xa9, CFG_8N1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.bitstream).toBe('0100101011')
  })

  it('0x41（ASCII A）与默认示例位流一致', () => {
    const result = encodeFrame(0x41, CFG_8N1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.bitstream).toBe('0100000101')
  })

  it('帧长公式：8N1 = 10 位、7E1 = 10 位、8E2 = 12 位', () => {
    expect(frameLengthBits(CFG_8N1)).toBe(10)
    expect(frameLengthBits(CFG_7E1)).toBe(10)
    expect(frameLengthBits({ dataBits: 8, parity: 'even', stopBits: 2 })).toBe(12)
  })
})

describe('校验位计算', () => {
  it('even：0x55 低 7 位（1010101）有 4 个 1，校验位为 0', () => {
    expect(computeParityBit(0x55, 7, 'even')).toBe(0)
  })

  it('odd：同数据奇校验位为 1', () => {
    expect(computeParityBit(0x55, 7, 'odd')).toBe(1)
  })

  it('even：0x41 低 7 位有 2 个 1，校验位为 0', () => {
    expect(computeParityBit(0x41, 7, 'even')).toBe(0)
  })

  it('mark 恒 1、space 恒 0、none 为 null', () => {
    expect(computeParityBit(0x00, 8, 'mark')).toBe(1)
    expect(computeParityBit(0xff, 8, 'mark')).toBe(1)
    expect(computeParityBit(0xff, 8, 'space')).toBe(0)
    expect(computeParityBit(0x00, 8, 'none')).toBeNull()
  })

  it('7E1 成帧：0x55 → 起始 + 7 数据位 + 偶校验 0 + 停止', () => {
    const result = encodeFrame(0x55, CFG_7E1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.bitstream).toBe('0101010101')
    const parityBit = result.data.bits.find((bit) => bit.kind === 'parity')
    expect(parityBit?.level).toBe(0)
  })

  it('7O1 成帧：0x55 奇校验位为 1', () => {
    const result = encodeFrame(0x55, CFG_7O1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.bitstream).toBe('0101010111')
  })
})

describe('decodeBitstream 解析与错误检测', () => {
  it('8N1 往返：多字节编码后解析还原', () => {
    const bytes = [0x55, 0x0a, 0xff, 0x00]
    const encoded = encodeBytes(bytes, CFG_8N1)
    expect(encoded.ok).toBe(true)
    if (!encoded.ok) return
    const levels = encoded.data.bitstream
      .replace(/\s/g, '')
      .split('')
      .map((char) => (char === '1' ? 1 : 0)) as Array<0 | 1>
    const decoded = decodeBitstream(levels, CFG_8N1)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.bytes).toEqual(bytes)
    expect(decoded.data.hex).toBe('55 0A FF 00')
    expect(decoded.data.hasError).toBe(false)
    expect(decoded.data.trailingBits).toBe(0)
  })

  it('解析默认示例位流 0 10000010 1 得到 0x41', () => {
    const parsed = parseBitstream('0 10000010 1')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const decoded = decodeBitstream(parsed.data, CFG_8N1)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.bytes).toEqual([0x41])
    expect(decoded.data.text).toBe('A')
  })

  it('前置空闲位与帧间空闲被正确跳过', () => {
    const parsed = parseBitstream('111 0101010101 11 0100000101')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const decoded = decodeBitstream(parsed.data, CFG_8N1)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.bytes).toEqual([0x55, 0x41])
  })

  it('停止位为 0 触发 framingError', () => {
    // 0x55 的帧但把停止位改成 0
    const broken = parseBitstream('0101010100')
    expect(broken.ok).toBe(true)
    if (!broken.ok) return
    const decoded = decodeBitstream(broken.data, CFG_8N1)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.frames).toHaveLength(1)
    expect(decoded.data.frames[0]!.framingError).toBe(true)
    expect(decoded.data.hasError).toBe(true)
  })

  it('校验位被翻转触发 parityError', () => {
    // 7E1 下 0x55 合法帧校验位应为 0（01010101 0 1），将校验位翻转为 1
    const broken = parseBitstream('0101010111')
    expect(broken.ok).toBe(true)
    if (!broken.ok) return
    const decoded = decodeBitstream(broken.data, CFG_7E1)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.frames[0]!.parityError).toBe(true)
    expect(decoded.data.frames[0]!.expectedParity).toBe(0)
    expect(decoded.data.frames[0]!.parityBit).toBe(1)
  })

  it('末尾截断的不完整帧计入 trailingBits', () => {
    const partial = parseBitstream('0101010')
    expect(partial.ok).toBe(true)
    if (!partial.ok) return
    const decoded = decodeBitstream(partial.data, CFG_8N1)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.frames).toHaveLength(0)
    expect(decoded.data.trailingBits).toBe(7)
  })

  it('2 停止位往返解析', () => {
    const cfg = { dataBits: 8, parity: 'none' as const, stopBits: 2 }
    const encoded = encodeFrame(0x55, cfg)
    expect(encoded.ok).toBe(true)
    if (!encoded.ok) return
    // 2 停止位在线上为两个高电平，但显式位单元仅一个（durationBits=2）
    expect(encoded.data.bitstream).toBe('0101010101')
    expect(encoded.data.bits.at(-1)!.durationBits).toBe(2)
    const parsed = parseBitstream('01010101011')
    if (!parsed.ok) {
      expect.fail(parsed.error)
      return
    }
    const decoded = decodeBitstream(parsed.data, cfg)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.data.bytes).toEqual([0x55])
    expect(decoded.data.hasError).toBe(false)
  })

  it('5 数据位仅保留低 5 位', () => {
    const cfg = { dataBits: 5, parity: 'none' as const, stopBits: 1 }
    const encoded = encodeFrame(0b1010101, cfg)
    expect(encoded.ok).toBe(true)
    if (!encoded.ok) return
    // 起始 0 + D0..D4 = 10101 + 停止 1
    expect(encoded.data.bitstream).toBe('0101011')
  })
})

describe('时序与吞吐', () => {
  it('9600 波特 8N1：位时长 104.167µs，帧时长 1041.667µs，960 帧/秒', () => {
    const result = computeTiming(9600, CFG_8N1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.bitTimeUs).toBeCloseTo(104.1667, 2)
    expect(result.data.frameBits).toBe(10)
    expect(result.data.frameTimeUs).toBeCloseTo(1041.6667, 2)
    expect(result.data.framesPerSecond).toBeCloseTo(960, 6)
    expect(result.data.payloadBytesPerSecond).toBeCloseTo(960, 6)
  })

  it('115200 波特 8N1 有效吞吐为 11520 B/s', () => {
    const result = computeTiming(115200, CFG_8N1)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.payloadBytesPerSecond).toBeCloseTo(11520, 3)
    expect(result.data.bitTimeUs).toBeCloseTo(8.6806, 3)
  })

  it('非法波特率返回错误', () => {
    const result = computeTiming(0, CFG_8N1)
    expect(result.ok).toBe(false)
  })
})

describe('输入解析', () => {
  it('parseHexInput 容忍空格、0x 与冒号', () => {
    const result = parseHexInput('0x55 0A:ff')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toEqual([0x55, 0x0a, 0xff])
  })

  it('parseHexInput 奇数位报错', () => {
    const result = parseHexInput('555')
    expect(result.ok).toBe(false)
  })

  it('parseBitstream 支持 H/L 记号与连续串', () => {
    const result = parseBitstream('HL HL 10')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toEqual([1, 0, 1, 0, 1, 0])
  })

  it('textToBytes 按 UTF-8 编码，ASCII 与字节输入一致', () => {
    expect(textToBytes('U\n')).toEqual([0x55, 0x0a])
    expect(bytesToHex(textToBytes('U\n'))).toBe('55 0A')
    // 中文「中」= E4 B8 AD
    expect(textToBytes('中')).toEqual([0xe4, 0xb8, 0xad])
  })

  it('validateConfig 拒绝越界数据位与停止位', () => {
    expect(validateConfig({ dataBits: 4, parity: 'none', stopBits: 1 }).ok).toBe(false)
    expect(validateConfig({ dataBits: 8, parity: 'none', stopBits: 3 }).ok).toBe(false)
  })
})
