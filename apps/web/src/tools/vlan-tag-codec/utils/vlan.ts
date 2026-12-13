/**
 * 802.1Q VLAN 标签（含 QinQ 双层）编解码的纯函数实现（IEEE 802.1Q）。
 *
 * 标签共 4 字节：前 2 字节为 TPID（C-TAG 0x8100 / S-TAG 0x88A8），
 * 后 2 字节 TCI = PCP(3bit) << 13 | DEI(1bit) << 12 | VID(12bit)，网络字节序（大端）。
 * 全部为定长位域拼装与大端字节解析，零依赖。
 */

/** C-TAG TPID（客户标签，802.1Q） */
export const TPID_CTAG = 0x8100;

/** S-TAG TPID（业务/运营商标签，QinQ 外层） */
export const TPID_STAG = 0x88a8;

/** 旧设备常见的 QinQ TPID（802.1ad 之前） */
export const TPID_QINQ_OLD = 0x9100;

/** 可识别的标签 TPID 集合 */
export const KNOWN_TPIDS = [TPID_CTAG, TPID_STAG, TPID_QINQ_OLD] as const;

/** VID 合法范围上界（0 与 4095 保留，可用 1–4094） */
export const VID_MAX = 4094;

export const VID_RESERVED_NULL = 0;
export const VID_RESERVED_ALL = 4095;

/** 802.1p PCP 服务等级名称（IEEE 802.1Q 表 I-2，单标签场景） */
export const PCP_PRIORITIES: { name: string; acronym: string }[] = [
  { name: '尽力而为（Background）', acronym: 'BK' },
  { name: '最低努力（Best Effort）', acronym: 'BE' },
  { name: '极佳努力（Excellent Effort）', acronym: 'EE' },
  { name: '关键应用（Critical Applications）', acronym: 'CA' },
  { name: '视频（Video）', acronym: 'VI' },
  { name: '语音（Voice）', acronym: 'VO' },
  { name: '网络控制（Internetwork Control）', acronym: 'IC' },
  { name: '网络管理（Network Control）', acronym: 'NC' },
];

/** 单个 VLAN 标签字段 */
export interface VlanTagFields {
  tpid: number;
  pcp: number;
  dei: number;
  vid: number;
}

/** 解析后的标签，附带字节与语义 */
export interface DecodedVlanTag extends VlanTagFields {
  /** 4 字节大端 hex（无分隔、小写） */
  hex: string;
  /** TCI 16 位整数 */
  tci: number;
  pcpName: string;
  pcpAcronym: string;
  isSTag: boolean;
}

/** QinQ 双层解析结果 */
export interface QinqResult {
  outer: DecodedVlanTag;
  inner: DecodedVlanTag;
  /** 8 字节大端 hex */
  hex: string;
}

/** 帧内标签定位结果 */
export interface FrameTagLocation {
  /** 标签起始字节偏移（标准无标签帧首部为 12 字节） */
  startOffset: number;
  /** 检测到的标签层数（1 或 2） */
  layerCount: 1 | 2;
  tags: DecodedVlanTag[];
  /** 标签之后的 EtherType（大端整数） */
  innerEtherType: number;
  /** 标签之后 EtherType 的字节偏移 */
  etherTypeOffset: number;
}

/** 归一化 hex 字符串：去 0x、空格、换行、冒号，转小写，返回纯 hex */
export function normalizeHex(input: string): string {
  const cleaned = input
    .trim()
    .replace(/^0x/i, '')
    .replace(/[\s:.-]/g, '')
    .toLowerCase();
  if (cleaned === '') {
    throw new Error('请输入十六进制内容');
  }
  if (!/^[0-9a-f]*$/.test(cleaned)) {
    throw new Error('含非十六进制字符，只允许 0–9、a–f');
  }
  if (cleaned.length % 2 !== 0) {
    throw new Error('十六进制位数必须为偶数（完整字节），当前为奇数位');
  }
  return cleaned;
}

/** hex 字符串转字节数组 */
export function hexToBytes(hex: string): number[] {
  const normalized = normalizeHex(hex);
  const bytes: number[] = [];
  for (let i = 0; i < normalized.length; i += 2) {
    bytes.push(Number.parseInt(normalized.slice(i, i + 2), 16));
  }
  return bytes;
}

/** 字节数组转无分隔小写 hex */
export function bytesToHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 按字节空格分组的可读 hex（如 81 00 a0 64） */
export function formatHexSpaced(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

function validateFields(fields: VlanTagFields): void {
  if (!Number.isInteger(fields.pcp) || fields.pcp < 0 || fields.pcp > 7) {
    throw new Error('PCP 必须为 0–7 的整数（3 bit）');
  }
  if (fields.dei !== 0 && fields.dei !== 1) {
    throw new Error('DEI 必须为 0 或 1（1 bit）');
  }
  if (!Number.isInteger(fields.vid) || fields.vid < 0 || fields.vid > 4095) {
    throw new Error('VID 必须为 0–4095 的整数（12 bit）');
  }
  if (fields.vid === VID_RESERVED_NULL) {
    throw new Error('VID=0 为保留值（null VID，不用于标识用户 VLAN）');
  }
  if (fields.vid === VID_RESERVED_ALL) {
    throw new Error('VID=4095 为保留值（通配/全 VLAN），不能用于普通标签');
  }
  if (!Number.isInteger(fields.tpid) || fields.tpid < 0 || fields.tpid > 0xffff) {
    throw new Error('TPID 必须为 0–65535 的 16 位整数');
  }
}

/** 由字段构建 4 字节标签（返回字节数组与 hex） */
export function buildVlanTag(fields: VlanTagFields): DecodedVlanTag {
  validateFields(fields);
  const tci = ((fields.pcp & 0x7) << 13) | ((fields.dei & 0x1) << 12) | (fields.vid & 0xfff);
  const bytes = [
    (fields.tpid >>> 8) & 0xff,
    fields.tpid & 0xff,
    (tci >>> 8) & 0xff,
    tci & 0xff,
  ];
  return decodeVlanTag(bytes);
}

/** 解析 4 字节标签（接受字节数组或 hex 字符串） */
export function decodeVlanTag(source: number[] | string): DecodedVlanTag {
  const bytes = typeof source === 'string' ? hexToBytes(source) : source;
  if (bytes.length !== 4) {
    throw new Error(`单个 VLAN 标签必须为 4 字节，当前为 ${bytes.length} 字节`);
  }
  const tpid = ((bytes[0]! << 8) | bytes[1]!) >>> 0;
  const tci = ((bytes[2]! << 8) | bytes[3]!) >>> 0;
  const pcp = (tci >>> 13) & 0x7;
  const dei = (tci >>> 12) & 0x1;
  const vid = tci & 0xfff;
  const priority = PCP_PRIORITIES[pcp]!;
  return {
    tpid,
    pcp,
    dei,
    vid,
    tci,
    hex: bytesToHex(bytes),
    pcpName: priority.name,
    pcpAcronym: priority.acronym,
    isSTag: tpid === TPID_STAG,
  };
}

/** 构建 QinQ 双层标签（外层 S-TAG + 内层 C-TAG），共 8 字节 */
export function buildQinq(outer: VlanTagFields, inner: VlanTagFields): QinqResult {
  const outerWithTpid: VlanTagFields = { ...outer, tpid: outer.tpid ?? TPID_STAG };
  const innerWithTpid: VlanTagFields = { ...inner, tpid: inner.tpid ?? TPID_CTAG };
  const outerDecoded = buildVlanTag(outerWithTpid);
  const innerDecoded = buildVlanTag(innerWithTpid);
  const bytes = [
    ...hexToBytes(outerDecoded.hex),
    ...hexToBytes(innerDecoded.hex),
  ];
  return { outer: outerDecoded, inner: innerDecoded, hex: bytesToHex(bytes) };
}

/** 解析 8 字节 QinQ 双层标签 */
export function decodeQinq(source: number[] | string): QinqResult {
  const bytes = typeof source === 'string' ? hexToBytes(source) : source;
  if (bytes.length !== 8) {
    throw new Error(`QinQ 双层标签必须为 8 字节，当前为 ${bytes.length} 字节`);
  }
  const outer = decodeVlanTag(bytes.slice(0, 4));
  const inner = decodeVlanTag(bytes.slice(4, 8));
  return { outer, inner, hex: bytesToHex(bytes) };
}

function isKnownTpid(value: number): boolean {
  return (KNOWN_TPIDS as readonly number[]).includes(value);
}

/**
 * 在以太网帧 hex 中定位 VLAN 标签。
 * 标准帧前 12 字节为目的/源 MAC，其后若为已知 TPID 即存在标签，连续识别单/双层。
 */
export function locateTagsInFrame(source: number[] | string): FrameTagLocation {
  const bytes = typeof source === 'string' ? hexToBytes(source) : source;
  // 6 字节目的 MAC + 6 字节源 MAC = 12 字节，TPID 起始偏移
  const TPID_OFFSET = 12;
  if (bytes.length < TPID_OFFSET + 2) {
    throw new Error('输入短于以太网首部最小长度（14 字节），无法定位 TPID');
  }

  const tags: DecodedVlanTag[] = [];
  let offset = TPID_OFFSET;

  const readTpidAt = (pos: number): number => ((bytes[pos]! << 8) | bytes[pos + 1]!) >>> 0;

  if (!isKnownTpid(readTpidAt(offset))) {
    throw new Error('未检测到 VLAN 标签：源 MAC 后未出现已知 TPID（0x8100/0x88A8/0x9100）');
  }

  // 连续识别最多两层标签
  while (offset + 4 <= bytes.length && isKnownTpid(readTpidAt(offset))) {
    tags.push(decodeVlanTag(bytes.slice(offset, offset + 4)));
    offset += 4;
    if (tags.length === 2) break;
  }

  if (offset + 2 > bytes.length) {
    throw new Error('帧在标签后被截断，缺少标签后的 EtherType');
  }
  const innerEtherType = readTpidAt(offset);
  return {
    startOffset: TPID_OFFSET,
    layerCount: tags.length as 1 | 2,
    tags,
    innerEtherType,
    etherTypeOffset: offset,
  };
}
