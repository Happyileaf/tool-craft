/**
 * 802.1Q VLAN 标签编解码纯函数集
 *
 * 标签为 4 字节大端结构：
 *   TPID（16 bit，默认 0x8100）
 *   TCI（16 bit）= PCP(3 bit) << 13 | DEI(1 bit) << 12 | VID(12 bit)
 * QinQ 双层标签为外层 S-TAG（0x88A8）+ 内层 C-TAG（0x8100）共 8 字节。
 * 全部运算不依赖浏览器 API，可在 Vitest 纯函数环境直接验收。
 */

/** 已知 TPID 取值 */
export const KNOWN_TPIDS = [0x8100, 0x88a8, 0x9100] as const;

/** 默认客户侧 C-TAG TPID */
export const TPID_C_TAG = 0x8100;
/** QinQ 外层服务侧 S-TAG TPID */
export const TPID_S_TAG = 0x88a8;

/** VLAN 标签字段（解码结果） */
export interface VlanFields {
  /** 标签协议标识符，16 bit */
  tpid: number;
  /** 优先级代码点，0–7 */
  pcp: number;
  /** 丢弃合格指示，0/1 */
  dei: number;
  /** VLAN 标识符，1–4094（0 与 4095 保留） */
  vid: number;
}

/** 帧内标签定位结果 */
export interface FrameTagHit {
  /** 标签在帧字节数组中的起始偏移 */
  offset: number;
  /** 标签层级：single / double（QinQ） */
  layers: 'single' | 'double';
  /** 解析出的标签列表（外层在前） */
  tags: VlanFields[];
  /** 标签之后的 EtherType（16 bit） */
  nextEtherType: number;
}

/** 802.1p PCP 服务等级语义（IEEE 802.1Q 表） */
const PCP_PRIORITY_NAMES: Record<number, string> = {
  0: 'BK（Background，背景，最低）',
  1: 'BE（Best Effort，尽力而为，默认）',
  2: 'EE（Excellent Effort，卓越努力）',
  3: 'CA（Critical Applications，关键应用，默认业务优先级）',
  4: 'VI（Video，视频，<100 ms 延迟）',
  5: 'VO（Voice，语音，<10 ms 延迟）',
  6: 'IC（Internetwork Control，网间控制）',
  7: 'NC（Network Control，网络控制，最高）',
};

/**
 * 返回 PCP 对应的 802.1p 服务等级描述
 *
 * @param pcp - 优先级代码点
 * @returns 等级名称，越界时返回空串
 */
export function getPcpPriorityName(pcp: number): string {
  return PCP_PRIORITY_NAMES[pcp] ?? '';
}

/**
 * 校验标签字段取值范围
 *
 * @param fields - 待校验字段
 * @returns 校验通过返回 true
 * @throws 任一字段越界或 VID 保留时抛出带定位信息的错误
 */
export function validateFields(fields: VlanFields): void {
  const { tpid, pcp, dei, vid } = fields;
  if (!Number.isInteger(tpid) || tpid < 0 || tpid > 0xffff) {
    throw new Error('TPID 必须是 0x0000–0xFFFF 的 16 位整数');
  }
  if (!Number.isInteger(pcp) || pcp < 0 || pcp > 7) {
    throw new Error('PCP 必须是 0–7 的 3 位整数');
  }
  if (dei !== 0 && dei !== 1) {
    throw new Error('DEI 必须是 0 或 1');
  }
  if (!Number.isInteger(vid) || vid < 0 || vid > 4095) {
    throw new Error('VID 必须是 0–4095 的 12 位整数');
  }
  if (vid === 0) {
    throw new Error('VID=0 为保留值（表示仅按优先级，不标识 VLAN），禁止用于普通标签');
  }
  if (vid === 4095) {
    throw new Error('VID=4095 为保留值，禁止使用');
  }
}

/**
 * 拼装单个 4 字节 802.1Q 标签
 *
 * @param fields - 标签字段
 * @returns 长度 4 的字节数组（大端）
 */
export function encodeTag(fields: VlanFields): number[] {
  validateFields(fields);
  const tci = ((fields.pcp & 0x7) << 13) | ((fields.dei & 0x1) << 12) | (fields.vid & 0xfff);
  return [
    (fields.tpid >>> 8) & 0xff,
    fields.tpid & 0xff,
    (tci >>> 8) & 0xff,
    tci & 0xff,
  ];
}

/**
 * 解析单个 4 字节 802.1Q 标签
 *
 * @param bytes - 至少 4 字节的数组
 * @param start - 起始偏移，默认 0
 * @returns 标签字段
 */
export function decodeTag(bytes: number[], start = 0): VlanFields {
  if (bytes.length - start < 4) {
    throw new Error('输入不足 4 字节，无法解析完整 VLAN 标签');
  }
  const b0 = bytes[start];
  const b1 = bytes[start + 1];
  const b2 = bytes[start + 2];
  const b3 = bytes[start + 3];
  if (b0 === undefined || b1 === undefined || b2 === undefined || b3 === undefined) {
    throw new Error('输入不足 4 字节，无法解析完整 VLAN 标签');
  }
  const tpid = ((b0 << 8) | b1) >>> 0;
  const tci = ((b2 << 8) | b3) >>> 0;
  return {
    tpid,
    pcp: (tci >>> 13) & 0x7,
    dei: (tci >>> 12) & 0x1,
    vid: tci & 0xfff,
  };
}

/**
 * 构建 QinQ 双层标签（外层 S-TAG + 内层 C-TAG），共 8 字节
 *
 * @param outer - 外层服务标签（TPID 通常为 0x88A8）
 * @param inner - 内层客户标签（TPID 通常为 0x8100）
 * @returns 长度 8 的字节数组
 */
export function encodeQinQ(outer: VlanFields, inner: VlanFields): number[] {
  return [...encodeTag(outer), ...encodeTag(inner)];
}

/**
 * 解析 QinQ 双层标签
 *
 * @param bytes - 至少 8 字节的数组
 * @returns 外层、内层标签字段
 */
export function decodeQinQ(bytes: number[]): { outer: VlanFields; inner: VlanFields } {
  if (bytes.length < 8) {
    throw new Error('输入不足 8 字节，无法解析 QinQ 双层标签');
  }
  return { outer: decodeTag(bytes, 0), inner: decodeTag(bytes, 4) };
}

/**
 * 将十六进制字符串归一为字节数组，兼容 0x 前缀、空格、换行与冒号分隔
 *
 * @param input - 十六进制文本
 * @returns 字节数组
 * @throws 含非十六进制字符或奇数个半字节时抛错
 */
export function parseHexBytes(input: string): number[] {
  const cleaned = input
    .replace(/0x/gi, '')
    .replace(/[\s:,]/g, '')
    .trim();
  if (cleaned.length === 0) {
    throw new Error('十六进制输入为空');
  }
  if (cleaned.length % 2 !== 0) {
    throw new Error('十六进制字符数为奇数，无法按字节对齐');
  }
  if (!/^[0-9a-fA-F]*$/.test(cleaned)) {
    throw new Error('输入包含非十六进制字符');
  }
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes.push(Number.parseInt(cleaned.slice(i, i + 2), 16));
  }
  return bytes;
}

/**
 * 字节数组转带空格分组的大写十六进制字符串
 *
 * @param bytes - 字节数组
 * @returns 如 "81 00 A0 64"
 */
export function toHex(bytes: number[]): string {
  return bytes
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

/**
 * 在以太网帧 hex 中定位 VLAN 标签。
 *
 * 标准以太网首部为 6 字节目的 MAC + 6 字节源 MAC，标签从偏移 12 开始；
 * 识别单标签（一个已知 TPID）或 QinQ 双标签（连续两个已知 TPID）。
 *
 * @param frameBytes - 完整帧字节数组
 * @returns 命中的标签信息；未检测到标签返回 null
 */
export function locateTagInFrame(frameBytes: number[]): FrameTagHit | null {
  if (frameBytes.length < 14) {
    throw new Error('帧长度不足以太网首部最小 14 字节');
  }
  const b12 = frameBytes[12];
  const b13 = frameBytes[13];
  if (b12 === undefined || b13 === undefined) {
    throw new Error('帧长度不足以太网首部最小 14 字节');
  }
  const firstTpid = ((b12 << 8) | b13) >>> 0;
  if (!KNOWN_TPIDS.includes(firstTpid as (typeof KNOWN_TPIDS)[number])) {
    return null;
  }
  let secondTpid = -1;
  if (frameBytes.length >= 18) {
    const b16 = frameBytes[16];
    const b17 = frameBytes[17];
    if (b16 !== undefined && b17 !== undefined) {
      secondTpid = ((b16 << 8) | b17) >>> 0;
    }
  }
  const isDouble = KNOWN_TPIDS.includes(secondTpid as (typeof KNOWN_TPIDS)[number]);

  if (isDouble) {
    if (frameBytes.length < 22) {
      throw new Error('检测到双层标签但帧被截断，缺少标签后 EtherType');
    }
    const b20 = frameBytes[20];
    const b21 = frameBytes[21];
    if (b20 === undefined || b21 === undefined) {
      throw new Error('检测到双层标签但帧被截断，缺少标签后 EtherType');
    }
    const outer = decodeTag(frameBytes, 12);
    const inner = decodeTag(frameBytes, 16);
    return {
      offset: 12,
      layers: 'double',
      tags: [outer, inner],
      nextEtherType: ((b20 << 8) | b21) >>> 0,
    };
  }

  if (frameBytes.length < 18) {
    throw new Error('检测到单标签但帧被截断，缺少标签后 EtherType');
  }
  const b16 = frameBytes[16];
  const b17 = frameBytes[17];
  if (b16 === undefined || b17 === undefined) {
    throw new Error('检测到单标签但帧被截断，缺少标签后 EtherType');
  }
  return {
    offset: 12,
    layers: 'single',
    tags: [decodeTag(frameBytes, 12)],
    nextEtherType: ((b16 << 8) | b17) >>> 0,
  };
}
