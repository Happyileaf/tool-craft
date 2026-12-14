/**
 * EVM ABI 选择器 / Topic0 计算器常量与类型
 */

/** ABI 条目类型 */
export type AbiItemKind = 'function' | 'event' | 'error' | 'constructor' | 'receive' | 'fallback'

/** 规范化后的 ABI 条目 */
export interface AbiEntry {
  /** 条目类型 */
  kind: AbiItemKind
  /** 规范签名（canonical signature），receive/fallback/constructor 可能为空 */
  canonicalSignature: string
  /** keccak-256 全摘要（0x 小写），无签名条目为 null */
  hash32: string | null
  /** 函数 / 自定义 error 的 4 字节 selector（0x 小写） */
  selector: string | null
  /** 事件的 32 字节 Topic0（0x 小写） */
  topic0: string | null
  /** 展示用类型标签（中文） */
  kindLabel: string
}

/** 单条签名模式的默认样例 */
export const DEFAULT_SIGNATURE = 'transfer(address from, uint256 amount)'

/** ABI JSON 模式的默认样例：1 event + 2 function + 1 constructor（应被排除） */
export const DEFAULT_ABI_JSON = `[
  {
    "type": "function",
    "name": "transfer",
    "inputs": [
      { "name": "to", "type": "address" },
      { "name": "amount", "type": "uint256" }
    ]
  },
  {
    "type": "function",
    "name": "balanceOf",
    "inputs": [{ "name": "owner", "type": "address" }]
  },
  {
    "type": "event",
    "name": "Transfer",
    "inputs": [
      { "name": "from", "type": "address", "indexed": true },
      { "name": "to", "type": "address", "indexed": true },
      { "name": "value", "type": "uint256", "indexed": false }
    ]
  },
  {
    "type": "constructor",
    "inputs": [{ "name": "initialSupply", "type": "uint256" }]
  }
]`

/** 类型标签中文映射 */
export const KIND_LABELS: Record<AbiItemKind, string> = {
  function: '函数 Function',
  event: '事件 Event',
  error: '自定义错误 Error',
  constructor: '构造函数 Constructor',
  receive: '收款 Receive',
  fallback: '兜底 Fallback',
}
