/**
 * 802.1Q VLAN 标签（含 QinQ 双层）编解码纯函数。
 * 标签为 4 字节大端结构：高 2 字节 TPID，低 2 字节 TCI，
 * TCI = PCP(3b) << 13 | DEI(1b) << 12 | VID(12b)。全部为确定性位运算，零依赖。
 */

import { KNOWN_TPIDS, type ParsedVlanTag, type VlanTagFields } from '../constants'

/** 带错误信息的结果对象，UI 层据此渲染而不抛异常 */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

/**
 * 将任意书写形式的十六进制字符串归一化为字节数组。
 * 自动剥离 0x 前缀、空格、换行与冒号；要求字符总数为偶数且均为合法 hex。
 *
 * @param input - 原始十六进制文本
 * @returns 字节数组或明确的错误信息
 */
export function hexToBytes(input: string): Result<number[]> {
  const cleaned = input.trim().replace(/^0x/i, '').replace(/[\s:]/g, '').toLowerCase()

  if (cleaned === '') {
    return { ok: false, error: '十六进制输入为空' }
  }
  if (!/^[0-9a-f]*$/.test(cleaned)) {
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
 * 将字节数组格式化为按字节空格分组的大写 hex，如 `81 00 A0 64`。
 *
 * @param bytes - 字节数组
 * @returns 分组 hex 文本
 */
export function bytesToHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
}

/**
 * 校验标签字段取值范围。VID 0 与 4095 按标准保留，PCP 限 0–7，DEI 限 0/1。
 *
 * @param fields - 待校验字段
 * @returns 校验通过或带字段名的错误
 */
export function validateFields(fields: VlanTagFields): Result<true> {
  if (!Number.isInteger(fields.pcp) || fields.pcp < 0 || fields.pcp > 7) {
    return { ok: false, error: `PCP 必须是 0–7 的整数，当前为 ${fields.pcp}` }
  }
  if (fields.dei !== 0 && fields.dei !== 1) {
    return { ok: false, error: `DEI 只能为 0 或 1，当前为 ${fields.dei}` }
  }
  if (!Number.isInteger(fields.vid) || fields.vid < 1 || fields.vid > 4094) {
    return {
      ok: false,
      error: `VID 必须是 1–4094 的整数（0 与 4095 为保留值），当前为 ${fields.vid}`,
    }
  }
  const tpid = fields.tpid ?? 0x8100
  if (!Number.isInteger(tpid) || tpid < 0 || tpid > 0xffff) {
    return { ok: false, error: `TPID 必须是 0–0xFFFF 的 16 位整数，当前为 ${tpid}` }
  }
  return { ok: true, data: true }
}

/**
 * 构建单层 4 字节 802.1Q 标签（大端）。
 *
 * @param fields - PCP / DEI / VID / TPID
 * @returns 4 字节数组或字段错误
 */
export function buildTag(fields: VlanTagFields): Result<number[]> {
  const validation = validateFields(fields)
  if (!validation.ok) {
    return validation
  }
  const tpid = fields.tpid ?? 0x8100
  const tci = ((fields.pcp & 0x7) << 13) | ((fields.dei & 0x1) << 12) | (fields.vid & 0xfff)
  return {
    ok: true,
    data: [(tpid >> 8) & 0xff, tpid & 0xff, (tci >> 8) & 0xff, tci & 0xff],
  }
}

/**
 * 解析单层 4 字节标签为 TPID / PCP / DEI / VID 字段。
 *
 * @param bytes - 至少 4 字节，取前 4 字节
 * @returns 解析后的标签结构或长度错误
 */
export function parseTag(bytes: number[]): Result<ParsedVlanTag> {
  if (bytes.length < 4) {
    return { ok: false, error: `单标签至少需要 4 字节，当前仅 ${bytes.length} 字节` }
  }
  const [b0, b1, b2, b3] = bytes
  if (b0 === undefined || b1 === undefined || b2 === undefined || b3 === undefined) {
    return { ok: false, error: '标签字节缺失' }
  }
  const tpid = (b0 << 8) | b1
  const tci = (b2 << 8) | b3
  return {
    ok: true,
    data: {
      tpid,
      pcp: (tci >> 13) & 0x7,
      dei: (tci >> 12) & 0x1,
      vid: tci & 0xfff,
      tci,
    },
  }
}

/** QinQ 双层标签解析结果 */
export interface QinQResult {
  /** 外层 S-TAG */
  outer: ParsedVlanTag
  /** 内层 C-TAG */
  inner: ParsedVlanTag
  /** 拼合后的 8 字节 */
  bytes: number[]
}

/**
 * 构建 QinQ 双层标签：外层 S-TAG（默认 TPID 0x88A8）+ 内层 C-TAG（0x8100），共 8 字节。
 *
 * @param outer - 外层标签字段
 * @param inner - 内层标签字段
 * @returns 8 字节与两层解析结构，或字段错误
 */
export function buildQinQ(outer: VlanTagFields, inner: VlanTagFields): Result<QinQResult> {
  const outerBytes = buildTag(outer)
  if (!outerBytes.ok) {
    return { ok: false, error: `外层标签：${outerBytes.error}` }
  }
  const innerBytes = buildTag(inner)
  if (!innerBytes.ok) {
    return { ok: false, error: `内层标签：${innerBytes.error}` }
  }
  const bytes = [...outerBytes.data, ...innerBytes.data]
  const outerParsed = parseTag(outerBytes.data)
  const innerParsed = parseTag(innerBytes.data)
  if (!outerParsed.ok || !innerParsed.ok) {
    return { ok: false, error: 'QinQ 内部解析失败' }
  }
  return { ok: true, data: { outer: outerParsed.data, inner: innerParsed.data, bytes } }
}

/**
 * 从 8 字节解析回 QinQ 双层结构。
 *
 * @param bytes - 至少 8 字节
 * @returns 双层结构或长度错误
 */
export function parseQinQ(bytes: number[]): Result<QinQResult> {
  if (bytes.length < 8) {
    return { ok: false, error: `QinQ 双标签至少需要 8 字节，当前仅 ${bytes.length} 字节` }
  }
  const outer = parseTag(bytes.slice(0, 4))
  const inner = parseTag(bytes.slice(4, 8))
  if (!outer.ok) {
    return outer
  }
  if (!inner.ok) {
    return inner
  }
  return { ok: true, data: { outer: outer.data, inner: inner.data, bytes: bytes.slice(0, 8) } }
}

/** 帧内标签定位结果 */
export interface FrameTagLocation {
  /** 标签在帧中的起始字节偏移（标准无 VLAN 时为 12） */
  offset: number
  /** 检测到的标签层数：1 单标签，2 双标签 */
  layers: 1 | 2
  /** 按帧顺序排列的标签结构 */
  tags: ParsedVlanTag[]
  /** 标签之后的 EtherType（16 位） */
  followingEtherType: number
}

/**
 * 在以太网帧 hex 中定位 802.1Q / QinQ 标签。
 * 标准以太网首部为目的 MAC(6) + 源 MAC(6)，标签（若有）紧跟在偏移 12 处，
 * 其后是真正的 EtherType。支持连续两层已知 TPID（QinQ）。
 *
 * @param frameBytes - 完整帧字节
 * @returns 标签定位结果，或“未检测到 VLAN 标签 / 帧截断”错误
 */
export function locateTagsInFrame(frameBytes: number[]): Result<FrameTagLocation> {
  // 目的 MAC 6 + 源 MAC 6 = 12，其后至少需要 2 字节 TPID
  if (frameBytes.length < 14) {
    return {
      ok: false,
      error: `帧长度 ${frameBytes.length} 字节，不足以太网首部最小长度 14 字节`,
    }
  }

  const firstTpid = (frameBytes[12]! << 8) | frameBytes[13]!
  if (!KNOWN_TPIDS.includes(firstTpid)) {
    return {
      ok: false,
      error: `偏移 12 处的 EtherType 为 0x${firstTpid
        .toString(16)
        .padStart(4, '0')
        .toUpperCase()}，不属于已知 VLAN TPID（0x8100 / 0x88A8 / 0x9100），未检测到 VLAN 标签`,
    }
  }

  const firstTag = parseTag(frameBytes.slice(12, 16))
  if (!firstTag.ok) {
    return { ok: false, error: `帧在首个标签处截断：${firstTag.error}` }
  }

  // 检测是否紧跟第二层 TPID（QinQ）
  const nextOffset = 16
  const tags: ParsedVlanTag[] = [firstTag.data]
  let layers: 1 | 2 = 1
  let etherTypeOffset = 16

  if (frameBytes.length >= nextOffset + 2) {
    const secondTpid = (frameBytes[nextOffset]! << 8) | frameBytes[nextOffset + 1]!
    if (KNOWN_TPIDS.includes(secondTpid)) {
      const secondTag = parseTag(frameBytes.slice(nextOffset, nextOffset + 4))
      if (!secondTag.ok) {
        return { ok: false, error: `帧在第二层标签处截断：${secondTag.error}` }
      }
      tags.push(secondTag.data)
      layers = 2
      etherTypeOffset = 20
    }
  }

  if (frameBytes.length < etherTypeOffset + 2) {
    return { ok: false, error: '帧在标签后 EtherType 处截断，无法读取' }
  }
  const followingEtherType = (frameBytes[etherTypeOffset]! << 8) | frameBytes[etherTypeOffset + 1]!

  return {
    ok: true,
    data: { offset: 12, layers, tags, followingEtherType },
  }
}

/**
 * 把 16 位整数格式化为 0x 前缀四位大写 hex。
 *
 * @param value - 16 位整数
 * @returns 如 `0x8100`
 */
export function formatHex16(value: number): string {
  return `0x${value.toString(16).padStart(4, '0').toUpperCase()}`
}
