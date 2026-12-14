/**
 * Ethereum ABI 规范签名（canonical signature）处理与 selector / Topic0 计算纯函数。
 * 规范：剔除参数名与所有空格、storage/memory/calldata 关键字，tuple 递归展开为 (t1,t2,...)，
 * 对 `name(types)` 做 keccak-256：函数与自定义 error 取前 4 字节为 selector，
 * 事件取完整 32 字节为 Topic0。keccak 复用 evm-create2-address 的零依赖实现。
 */

import { keccak256 } from '../../evm-create2-address/utils/keccak256'
import { KIND_LABELS, type AbiEntry, type AbiItemKind } from '../constants'

/** 带错误信息的结果对象 */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

/** ABI JSON 中单条 input 的最小结构 */
interface AbiInput {
  name?: string
  type: string
  components?: AbiInput[]
  internalType?: string
}

/** ABI JSON 中单条条目的最小结构 */
interface AbiItem {
  type?: string
  name?: string
  inputs?: AbiInput[]
}

/** 合法 ABI 类型基名（含 tuple 与常用 Solidit y 类型），数组后缀另行处理 */
const BASE_TYPE_PATTERN =
  /^(address|bool|string|bytes|u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?|bytes([1-9]|1[0-9]|2[0-9]|3[0-2])?|tuple)$/

/**
 * 将字节数组转为 0x 前缀小写 hex。
 *
 * @param bytes - 字节序列
 * @returns 如 `0xa9059cbb`
 */
export function toHex(bytes: Uint8Array): string {
  let hex = ''
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return `0x${hex}`
}

/**
 * 校验单个 ABI 类型名是否合法（含定长/变长数组后缀与 tuple）。
 *
 * @param type - 类型字符串
 * @returns 合法返回 true
 */
export function isValidType(type: string): boolean {
  let current = type
  // 剥离任意层数组后缀 []、[N]
  while (current.endsWith(']')) {
    const open = current.lastIndexOf('[')
    if (open === -1) {
      return false
    }
    const inside = current.slice(open + 1, -1)
    if (inside !== '' && !/^\d+$/.test(inside)) {
      return false
    }
    current = current.slice(0, open)
  }
  return BASE_TYPE_PATTERN.test(current)
}

/**
 * 递归把 ABI input 展开为规范类型串；tuple 展开为 `(t1,t2,...)`，保留数组后缀。
 *
 * @param input - 单个参数描述
 * @returns 规范类型
 */
function canonicalInputType(input: AbiInput): string {
  let base = input.type
  if (input.type === 'tuple' || input.type.startsWith('tuple[')) {
    if (!input.components) {
      throw new Error('tuple 类型缺少 components 定义')
    }
    const inner = input.components.map((component) => canonicalInputType(component)).join(',')
    base = input.type.replace(/^tuple/, `(${inner})`)
  }
  return base
}

/**
 * 从自由文本签名中切出括号内的参数部分并递归规范化。
 * 处理 `transfer(address from, uint256 amount)`、`f((uint256,address),bytes)` 等写法，
 * 剔除参数名、空白与 calldata / memory / storage / calldata 位置关键字。
 *
 * @param rawParams - 最外层括号内的原始文本
 * @returns 规范化后的参数类型串（不含外层括号）
 */
function normalizeParams(rawParams: string): string {
  const params: string[] = []
  let depth = 0
  let buffer = ''

  for (const char of rawParams) {
    if (char === '(') {
      depth += 1
      buffer += char
    } else if (char === ')') {
      depth -= 1
      buffer += char
    } else if (char === ',' && depth === 0) {
      params.push(buffer)
      buffer = ''
    } else {
      buffer += char
    }
  }
  if (buffer.trim() !== '') {
    params.push(buffer)
  }

  return params
    .map((param) => {
      let normalized = param.replace(/\s+/g, ' ').trim()
      // 剔除位置/数据位置关键字
      normalized = normalized
        .replace(/\b(calldata|memory|storage)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim()

      if (normalized.startsWith('(')) {
        // tuple 参数：递归规范化括号内部，保留其后的数组后缀
        const close = normalized.lastIndexOf(')')
        const head = normalized.slice(1, close)
        const tail = normalized.slice(close + 1).replace(/\s/g, '')
        return `(${normalizeParams(head)})${tail}`
      }

      // 普通参数：去掉参数名（首个空格前为类型；含数组时类型整体无空格）
      const typeToken = normalized.split(' ')[0]!
      if (!isValidType(typeToken)) {
        throw new Error(`不支持的 ABI 类型：${typeToken}`)
      }
      return typeToken
    })
    .join(',')
}

/**
 * 把自由文本函数 / 事件签名规范化为 canonical signature。
 * 例如 `transfer(address from, uint256 amount)` → `transfer(address,uint256)`。
 *
 * @param raw - 原始签名文本
 * @returns 规范签名或明确错误
 */
export function normalizeSignature(raw: string): Result<string> {
  const text = raw.trim()
  if (text === '') {
    return { ok: false, error: '签名为空' }
  }
  const open = text.indexOf('(')
  const close = text.lastIndexOf(')')
  if (open === -1 || close === -1 || close < open) {
    return { ok: false, error: '签名必须包含成对的参数括号，如 transfer(address,uint256)' }
  }
  const name = text.slice(0, open).replace(/\s+/g, '')
  if (name === '' || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) {
    return { ok: false, error: `函数 / 事件名称非法：${name || '(空)'}` }
  }
  try {
    const params = normalizeParams(text.slice(open + 1, close))
    return { ok: true, data: `${name}(${params})` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '签名规范化失败' }
  }
}

/**
 * 计算 keccak-256 摘要并返回 0x 小写 hex。
 *
 * @param signature - 规范签名
 * @returns 32 字节摘要 hex
 */
export function hashSignature(signature: string): string {
  const bytes = new TextEncoder().encode(signature)
  return toHex(keccak256(bytes))
}

/** 单条签名计算结果 */
export interface SignatureResult {
  /** 规范签名 */
  canonicalSignature: string
  /** keccak-256 全摘要 */
  hash32: string
  /** 函数 / error 的 4 字节 selector */
  selector: string | null
  /** 事件的 32 字节 Topic0 */
  topic0: string | null
}

/**
 * 对单条规范签名按条目类型计算 selector 或 Topic0。
 *
 * @param rawSignature - 原始（可能带参数名/空格）签名
 * @param kind - function / event / error
 * @returns 计算结果或规范化错误
 */
export function computeFromSignature(
  rawSignature: string,
  kind: 'function' | 'event' | 'error',
): Result<SignatureResult> {
  const normalized = normalizeSignature(rawSignature)
  if (!normalized.ok) {
    return normalized
  }
  const canonicalSignature = normalized.data
  const hash32 = hashSignature(canonicalSignature)
  return {
    ok: true,
    data: {
      canonicalSignature,
      hash32,
      selector: kind === 'event' ? null : hash32.slice(0, 10),
      topic0: kind === 'event' ? hash32 : null,
    },
  }
}

/**
 * 由 ABI JSON 条目构建规范签名。
 *
 * @param item - 单条 ABI 条目
 * @returns 规范签名
 */
function canonicalFromAbiItem(item: AbiItem): string {
  const name = item.name ?? ''
  const inputs = item.inputs ?? []
  const types = inputs.map((input) => canonicalInputType(input)).join(',')
  return `${name}(${types})`
}

/**
 * 解析 ABI JSON 数组并批量计算 selector / Topic0。
 * constructor 不产生 selector；receive / fallback 无签名与 selector，仅给出说明行；
 * 自定义 error 按函数同规则取前 4 字节。
 *
 * @param jsonText - ABI JSON 文本
 * @returns 逐条结果（保持 ABI 顺序）或 JSON / 结构错误
 */
export function computeFromAbiJson(jsonText: string): Result<AbiEntry[]> {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (error) {
    return {
      ok: false,
      error: `ABI JSON 解析失败：${error instanceof Error ? error.message : '未知错误'}`,
    }
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, error: 'ABI 必须是条目数组（顶层为 [ ... ]）' }
  }

  const entries: AbiEntry[] = []
  for (const [index, rawItem] of parsed.entries()) {
    if (typeof rawItem !== 'object' || rawItem === null) {
      return { ok: false, error: `第 ${index + 1} 个条目不是对象` }
    }
    const item = rawItem as AbiItem
    const kind = (item.type ?? 'function') as AbiItemKind

    if (kind === 'receive' || kind === 'fallback') {
      entries.push({
        kind,
        canonicalSignature: '',
        hash32: null,
        selector: null,
        topic0: null,
        kindLabel: KIND_LABELS[kind],
      })
      continue
    }
    if (kind === 'constructor') {
      // constructor 无 selector，按规格排除在结果外
      continue
    }
    if (kind !== 'function' && kind !== 'event' && kind !== 'error') {
      return { ok: false, error: `第 ${index + 1} 个条目类型不支持：${kind}` }
    }
    if (!item.name) {
      return { ok: false, error: `第 ${index + 1} 个 ${kind} 条目缺少 name` }
    }

    let canonicalSignature: string
    try {
      canonicalSignature = canonicalFromAbiItem(item)
    } catch (error) {
      return {
        ok: false,
        error: `第 ${index + 1} 个条目 ${item.name} 规范化失败：${
          error instanceof Error ? error.message : '未知错误'
        }`,
      }
    }

    const hash32 = hashSignature(canonicalSignature)
    entries.push({
      kind,
      canonicalSignature,
      hash32,
      selector: kind === 'event' ? null : hash32.slice(0, 10),
      topic0: kind === 'event' ? hash32 : null,
      kindLabel: KIND_LABELS[kind],
    })
  }

  return { ok: true, data: entries }
}

/**
 * 在本批 ABI 结果中按 4 字节 selector 反向匹配规范签名。
 *
 * @param selectorInput - 用户粘贴的 selector（自动补 0x、统一小写）
 * @param entries - 本批 ABI 计算结果
 * @returns 命中的条目；未命中返回 null
 */
export function matchSelector(selectorInput: string, entries: AbiEntry[]): AbiEntry | null {
  const normalized = selectorInput.trim().toLowerCase()
  const withPrefix = normalized.startsWith('0x') ? normalized : `0x${normalized}`
  return entries.find((entry) => entry.selector === withPrefix) ?? null
}
