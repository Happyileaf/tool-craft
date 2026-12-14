/**
 * UART 异步串行字符帧编解码与波特率时序纯函数。
 *
 * 帧结构（空闲为高电平 1，LSB-first 低位在先）：
 *   起始位 0 → 数据位 D0..Dn-1 → 校验位（可选）→ 停止位 1 → 回到空闲 1。
 * 全部为确定性位运算与算术计算，零依赖、不抛异常（错误经 Result 返回）。
 */

/** 校验模式 */
export type ParityMode = 'none' | 'even' | 'odd' | 'mark' | 'space'

/** UART 帧参数 */
export interface UartConfig {
  /** 数据位宽度 5–9 */
  dataBits: number
  /** 校验模式 */
  parity: ParityMode
  /** 停止位：1 / 1.5 / 2 */
  stopBits: number
}

/** 单个位单元的语义类别 */
export type BitKind = 'idle' | 'start' | 'data' | 'parity' | 'stop'

/** 带语义标注的帧内位单元（1.5 停止位仍只占一个显式位单元，时长在时序中体现） */
export interface FrameBit {
  /** 线上电平：1 高 / 0 低 */
  level: 0 | 1
  /** 位类别 */
  kind: BitKind
  /** 类别内序号：数据位为 D0..Dn，其余为 0 */
  index: number
  /** 该位单元持续的比特时钟数（1 或 1.5） */
  durationBits: number
  /** 人类可读标签，如 起始 / D0 / P / 停止 */
  label: string
}

/** 单字节成帧结果 */
export interface EncodedFrame {
  /** 原始字节值 0–255 */
  byte: number
  /** 带语义标注的位单元序列（不含前置空闲） */
  bits: FrameBit[]
  /** 仅含 0/1 的线上位流字符串 */
  bitstream: string
  /** 实际写入的校验位，无校验时为 null */
  parityBit: 0 | 1 | null
}

/** 多字节编码结果 */
export interface EncodeResult {
  /** 每字节一帧 */
  frames: EncodedFrame[]
  /** 帧间以单个空格连接的完整位流文本 */
  bitstream: string
  /** 全部帧位单元扁平化后的序列（含帧间一个空闲位） */
  allBits: FrameBit[]
  /** 参与编码的字节 */
  bytes: number[]
}

/** 单帧解析结果 */
export interface DecodedFrame {
  /** 起始位在原始位流中的下标 */
  startIndex: number
  /** 还原的数据字节（按数据位宽度截断，5–7 位时高位补 0） */
  byte: number
  /** 数据位原始电平（D0 在先） */
  dataBits: number[]
  /** 线上校验位，无校验时为 null */
  parityBit: 0 | 1 | null
  /** 期望校验位，无校验时为 null */
  expectedParity: 0 | 1 | null
  /** 校验错误 */
  parityError: boolean
  /** 帧错误：停止位采样到 0（break 条件/波特率不匹配） */
  framingError: boolean
  /** 该帧使用的位单元（含起始、数据、校验、停止） */
  bits: FrameBit[]
}

/** 多帧解析结果 */
export interface DecodeResult {
  /** 逐帧解析结果 */
  frames: DecodedFrame[]
  /** 还原字节数组 */
  bytes: number[]
  /** 还原字节的十六进制文本（大写空格分组） */
  hex: string
  /** 还原字节按 UTF-8 解码的文本，非法序列以替换符兜底 */
  text: string
  /** 是否存在任意一帧校验或帧错误 */
  hasError: boolean
  /** 末尾被截断、不足以组成完整帧的剩余位数 */
  trailingBits: number
}

/** 时序计算结果 */
export interface TimingInfo {
  /** 单比特时长（秒） */
  bitTimeSeconds: number
  /** 单比特时长（微秒） */
  bitTimeUs: number
  /** 单帧比特数（含起始、数据、校验、停止，1.5 停止位按 1.5 计） */
  frameBits: number
  /** 单帧传输时长（微秒） */
  frameTimeUs: number
  /** 每秒最大帧数（按帧时长倒数） */
  framesPerSecond: number
  /** 有效数据吞吐（字节/秒，按每帧承载的 dataBits/8 字节） */
  payloadBytesPerSecond: number
  /** 有效数据吞吐（bit/s） */
  payloadBitsPerSecond: number
}

/** 带错误信息的结果对象，UI 层据此渲染而不抛异常 */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

const VALID_DATA_BITS = [5, 6, 7, 8, 9]
const VALID_STOP_BITS = [1, 1.5, 2]

/**
 * 校验 UART 参数合法性。
 *
 * @param config - 帧参数
 * @returns 通过或带字段名的错误
 */
export function validateConfig(config: UartConfig): Result<true> {
  if (!VALID_DATA_BITS.includes(config.dataBits)) {
    return { ok: false, error: `数据位仅支持 5–9 位，当前为 ${config.dataBits}` }
  }
  if (!VALID_STOP_BITS.includes(config.stopBits)) {
    return { ok: false, error: `停止位仅支持 1 / 1.5 / 2，当前为 ${config.stopBits}` }
  }
  const parityValues: ParityMode[] = ['none', 'even', 'odd', 'mark', 'space']
  if (!parityValues.includes(config.parity)) {
    return { ok: false, error: `未知校验模式：${config.parity}` }
  }
  return { ok: true, data: true }
}

/**
 * 计算给定数据与校验模式下应在线上出现的校验位。
 * even：数据位中 1 的个数为偶；odd：为奇；mark 恒 1；space 恒 0；none 返回 null。
 *
 * @param byte - 原始字节
 * @param dataBits - 实际参与的低位宽度
 * @param parity - 校验模式
 * @returns 校验位 0/1，无校验为 null
 */
export function computeParityBit(byte: number, dataBits: number, parity: ParityMode): 0 | 1 | null {
  if (parity === 'none') {
    return null
  }
  if (parity === 'mark') {
    return 1
  }
  if (parity === 'space') {
    return 0
  }
  let ones = 0
  for (let index = 0; index < dataBits; index += 1) {
    ones += (byte >> index) & 1
  }
  if (parity === 'even') {
    return ones % 2 === 0 ? 0 : 1
  }
  // odd：数据位 + 校验位中 1 的总数为奇数
  return ones % 2 === 0 ? 1 : 0
}

/**
 * 将单字节按 UART 帧结构编码为带语义标注的位单元。
 *
 * @param byte - 0–255 的字节值
 * @param config - 帧参数
 * @returns 单帧编码或参数/字节错误
 */
export function encodeFrame(byte: number, config: UartConfig): Result<EncodedFrame> {
  const validation = validateConfig(config)
  if (!validation.ok) {
    return validation
  }
  if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
    return { ok: false, error: `字节值必须是 0–255 的整数，当前为 ${byte}` }
  }

  const bits: FrameBit[] = []
  bits.push({ level: 0, kind: 'start', index: 0, durationBits: 1, label: '起始' })

  for (let index = 0; index < config.dataBits; index += 1) {
    const level = ((byte >> index) & 1) as 0 | 1
    bits.push({
      level,
      kind: 'data',
      index,
      durationBits: 1,
      label: `D${index}`,
    })
  }

  const parityBit = computeParityBit(byte, config.dataBits, config.parity)
  if (parityBit !== null) {
    bits.push({ level: parityBit, kind: 'parity', index: 0, durationBits: 1, label: 'P' })
  }

  bits.push({
    level: 1,
    kind: 'stop',
    index: 0,
    durationBits: config.stopBits,
    label: config.stopBits === 1.5 ? '停止(1.5)' : '停止',
  })

  return {
    ok: true,
    data: {
      byte,
      bits,
      bitstream: bits.map((bit) => String(bit.level)).join(''),
      parityBit,
    },
  }
}

/**
 * 将十六进制文本解析为字节数组，容忍 0x 前缀、空格、换行与冒号。
 *
 * @param input - 原始十六进制文本
 * @returns 字节数组或错误
 */
export function parseHexInput(input: string): Result<number[]> {
  const cleaned = input
    .trim()
    .replace(/0x/gi, '')
    .replace(/[\s:]+/g, '')
  if (cleaned === '') {
    return { ok: false, error: '十六进制输入为空' }
  }
  if (!/^[0-9a-fA-F]*$/.test(cleaned)) {
    return { ok: false, error: '包含非十六进制字符（仅允许 0–9、a–f）' }
  }
  if (cleaned.length % 2 !== 0) {
    return { ok: false, error: `十六进制位数为奇数（${cleaned.length} 位），无法按字节对齐` }
  }
  const bytes: number[] = []
  for (let index = 0; index < cleaned.length; index += 2) {
    bytes.push(Number.parseInt(cleaned.slice(index, index + 2), 16))
  }
  return { ok: true, data: bytes }
}

/**
 * 将文本按 UTF-8 编码为字节数组。
 *
 * @param text - 输入文本
 * @returns UTF-8 字节
 */
export function textToBytes(text: string): number[] {
  return Array.from(new TextEncoder().encode(text))
}

/**
 * 多字节成帧：逐字节编码并以帧间一个空闲位连接。
 *
 * @param bytes - 字节数组
 * @param config - 帧参数
 * @returns 多帧结果或首条错误
 */
export function encodeBytes(bytes: number[], config: UartConfig): Result<EncodeResult> {
  const frames: EncodedFrame[] = []
  const allBits: FrameBit[] = []
  for (let frameIndex = 0; frameIndex < bytes.length; frameIndex += 1) {
    const encoded = encodeFrame(bytes[frameIndex]!, config)
    if (!encoded.ok) {
      return { ok: false, error: `第 ${frameIndex + 1} 个字节：${encoded.error}` }
    }
    frames.push(encoded.data)
    if (frameIndex > 0) {
      allBits.push({
        level: 1,
        kind: 'idle',
        index: 0,
        durationBits: 1,
        label: '空闲',
      })
    }
    allBits.push(...encoded.data.bits)
  }
  return {
    ok: true,
    data: {
      frames,
      bitstream: frames.map((frame) => frame.bitstream).join(' '),
      allBits,
      bytes,
    },
  }
}

/**
 * 将任意书写形式的位流文本归一化为 0/1 数组。
 * 接受空格分隔的 0/1、连续 0/1 串，以及 H/L 记号（H→1、L→0）。
 *
 * @param input - 原始位流
 * @returns 电平数组或错误
 */
export function parseBitstream(input: string): Result<Array<0 | 1>> {
  const cleaned = input.toUpperCase().replace(/H/g, '1').replace(/L/g, '0').replace(/[^01]/g, '')
  if (cleaned === '') {
    return { ok: false, error: '位流为空（仅接受 0/1 或 H/L）' }
  }
  return { ok: true, data: cleaned.split('').map((char) => (char === '1' ? 1 : 0)) }
}

/**
 * 依据帧参数计算一帧占用的比特时钟数。
 *
 * @param config - 帧参数
 * @returns 起始 1 + 数据位 + 校验位（可选）+ 停止位
 */
export function frameLengthBits(config: UartConfig): number {
  const parityBit = config.parity === 'none' ? 0 : 1
  return 1 + config.dataBits + parityBit + config.stopBits
}

/**
 * 从线上位流解析 UART 帧：先跳过空闲 1，遇到起始位 0 后按配置逐位采样。
 * 停止位采样到 0 记 framingError，校验位不匹配记 parityError；
 * 出错后仍继续扫描后续下降沿，尽量还原全部帧。
 *
 * @param levels - 线上电平数组（1 空闲 / 0 起始）
 * @param config - 帧参数
 * @returns 多帧解析结果或参数错误
 */
export function decodeBitstream(levels: Array<0 | 1>, config: UartConfig): Result<DecodeResult> {
  const validation = validateConfig(config)
  if (!validation.ok) {
    return validation
  }

  const frames: DecodedFrame[] = []
  let cursor = 0

  while (cursor < levels.length) {
    // 跳过空闲高电平
    while (cursor < levels.length && levels[cursor] === 1) {
      cursor += 1
    }
    if (cursor >= levels.length) {
      break
    }

    // 当前为低电平：视作起始位
    const startIndex = cursor
    const parityOffset = config.parity === 'none' ? 0 : 1
    const stopIndex = 1 + config.dataBits + parityOffset
    const needed = stopIndex + 1

    if (levels.length - startIndex < needed) {
      // 末尾不足一帧：记录截断位数后结束
      const trailing = levels.length - startIndex
      return {
        ok: true,
        data: finalizeDecode(frames, trailing),
      }
    }

    const frameBits: FrameBit[] = []
    frameBits.push({ level: 0, kind: 'start', index: 0, durationBits: 1, label: '起始' })

    const dataBits: number[] = []
    let byte = 0
    for (let dataIndex = 0; dataIndex < config.dataBits; dataIndex += 1) {
      const level = levels[startIndex + 1 + dataIndex]!
      dataBits.push(level)
      if (level === 1) {
        byte |= 1 << dataIndex
      }
      frameBits.push({
        level,
        kind: 'data',
        index: dataIndex,
        durationBits: 1,
        label: `D${dataIndex}`,
      })
    }

    let parityBit: 0 | 1 | null = null
    let expectedParity: 0 | 1 | null = null
    let parityError = false
    if (config.parity !== 'none') {
      parityBit = levels[startIndex + 1 + config.dataBits]!
      expectedParity = computeParityBit(byte, config.dataBits, config.parity)
      parityError = parityBit !== expectedParity
      frameBits.push({
        level: parityBit,
        kind: 'parity',
        index: 0,
        durationBits: 1,
        label: 'P',
      })
    }

    const stopLevel = levels[startIndex + stopIndex]!
    const framingError = stopLevel !== 1
    frameBits.push({
      level: stopLevel,
      kind: 'stop',
      index: 0,
      durationBits: config.stopBits,
      label: config.stopBits === 1.5 ? '停止(1.5)' : '停止',
    })

    frames.push({
      startIndex,
      byte,
      dataBits,
      parityBit,
      expectedParity,
      parityError,
      framingError,
      bits: frameBits,
    })

    // 推进到停止位之后（1.5 停止位在线上仍至少占一个可采样位单元，按 2 个时钟跳过保持再同步）
    cursor = startIndex + needed
  }

  return { ok: true, data: finalizeDecode(frames, 0) }
}

/**
 * 汇总帧列表为最终解码结果，附十六进制与 UTF-8 文本。
 *
 * @param frames - 已解析帧
 * @param trailingBits - 末尾截断位数
 * @returns 完整解码结果
 */
function finalizeDecode(frames: DecodedFrame[], trailingBits: number): DecodeResult {
  const bytes = frames.map((frame) => frame.byte)
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
  let text = ''
  try {
    text = new TextDecoder('utf-8', { fatal: false }).decode(Uint8Array.from(bytes))
  } catch {
    text = ''
  }
  const hasError = frames.some((frame) => frame.parityError || frame.framingError)
  return { frames, bytes, hex, text, hasError, trailingBits }
}

/**
 * 计算波特率时序与吞吐参数。
 *
 * @param baudRate - 波特率（bit/s）
 * @param config - 帧参数
 * @returns 时序信息或波特率错误
 */
export function computeTiming(baudRate: number, config: UartConfig): Result<TimingInfo> {
  const validation = validateConfig(config)
  if (!validation.ok) {
    return validation
  }
  if (!Number.isFinite(baudRate) || baudRate <= 0) {
    return { ok: false, error: `波特率必须为正数，当前为 ${baudRate}` }
  }
  const bitTimeSeconds = 1 / baudRate
  const bitTimeUs = bitTimeSeconds * 1_000_000
  const frameBits = frameLengthBits(config)
  const frameTimeUs = bitTimeUs * frameBits
  const framesPerSecond = 1 / (frameTimeUs / 1_000_000)
  const payloadBytesPerSecond = framesPerSecond * (config.dataBits / 8)
  return {
    ok: true,
    data: {
      bitTimeSeconds,
      bitTimeUs,
      frameBits,
      frameTimeUs,
      framesPerSecond,
      payloadBytesPerSecond,
      payloadBitsPerSecond: framesPerSecond * config.dataBits,
    },
  }
}

/**
 * 把字节数组格式化为大写空格分组的十六进制文本。
 *
 * @param bytes - 字节数组
 * @returns 如 `55 0A`
 */
export function bytesToHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
}
