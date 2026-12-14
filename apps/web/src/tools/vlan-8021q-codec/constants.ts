/**
 * 802.1Q VLAN 标签编解码常量：TPID、PCP 802.1p 服务等级与默认样例
 */

/** 已知 VLAN 标签协议标识符（Tag Protocol Identifier） */
export const VLAN_TPID = {
  /** Customer Tag，标准 802.1Q 单标签与 QinQ 内层标签 */
  C_TAG: 0x8100,
  /** Service Tag，QinQ 外层 S-TAG（IEEE 802.1ad） */
  S_TAG: 0x88a8,
  /** 旧设备常见的 QinQ 外层 TPID */
  QINQ_OLD: 0x9100,
} as const

/** 标签字段输入 */
export interface VlanTagFields {
  /** 优先级代码点 Priority Code Point，0–7 */
  pcp: number
  /** 丢弃合格指示 Drop Eligible Indicator，0 或 1 */
  dei: number
  /** VLAN 标识符 VLAN Identifier，1–4094（0 与 4095 保留） */
  vid: number
  /** 标签协议标识符，默认 0x8100 */
  tpid?: number
}

/** 解析后的单层标签结构 */
export interface ParsedVlanTag extends Required<VlanTagFields> {
  /** TCI 16 位原始值（PCP/DEI/VID 合成） */
  tci: number
}

/** PCP（802.1p 优先级）服务等级说明，索引即 PCP 值 */
export const PCP_PRIORITY_LABELS: string[] = [
  '0 — 尽力而为（Background / BK）',
  '1 — 后台（Best Effort / BE）',
  '2 — 优秀努力（Excellent Effort / EE）',
  '3 — 关键应用（Critical Applications / CA）',
  '4 — 视频（Video / VI）',
  '5 — 语音（Voice / VO）',
  '6 — 网络控制（Internetwork Control / IC）',
  '7 — 网络管理（Network Control / NC）',
]

/** 构建模式默认字段 */
export const DEFAULT_BUILD_FIELDS: VlanTagFields = {
  pcp: 5,
  dei: 0,
  vid: 100,
  tpid: VLAN_TPID.C_TAG,
}

/** QinQ 默认双层字段 */
export const DEFAULT_QINQ_FIELDS = {
  outer: { pcp: 0, dei: 0, vid: 20, tpid: VLAN_TPID.S_TAG },
  inner: { pcp: 3, dei: 1, vid: 300, tpid: VLAN_TPID.C_TAG },
} as const

/** 解析模式默认样例：单标签 81 00 a0 64 */
export const DEFAULT_PARSE_HEX = '81 00 a0 64'

/** 帧内定位默认样例：目的 MAC(6) + 源 MAC(6) + 单标签(4) + EtherType + 载荷 */
export const DEFAULT_FRAME_HEX =
  'ffffffffffff' + '001122334455' + '8100a064' + '0800' + '4500003c1a2b40004006a1b20a0000010a000002'

/** 已知 TPID 集合，用于帧内标签定位 */
export const KNOWN_TPIDS: readonly number[] = [VLAN_TPID.C_TAG, VLAN_TPID.S_TAG, VLAN_TPID.QINQ_OLD]
