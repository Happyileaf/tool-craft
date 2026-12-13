/**
 * IPv4 组播地址 ↔ 以太网组播 MAC 映射纯函数模块（RFC 1112 §6.4）。
 *
 * 规则：IPv4 Class D 组播地址（224.0.0.0 – 239.255.255.255）的低 23 位
 * 映射到固定 OUI 01-00-5E 之后、以太网组播 MAC 的低 23 位，
 * 即 MAC = 01:00:5E:(ip[1] & 0x7F):ip[2]:ip[3]。
 * 由于只取 23 位而 IP 组播有 28 位可变部分，每 32 个 IP 共享一个 MAC（存在歧义）。
 *
 * 全部为确定性纯函数，不依赖浏览器 API。
 */

/** 以太网组播 OUI 前 3 字节（RFC 1112 / IANA 01-00-5E） */
export const MULTICAST_OUI = [0x01, 0x00, 0x5e] as const;
/** Class D 组播地址下界（含） */
export const MULTICAST_IP_MIN = 0xe0000000; // 224.0.0.0
/** Class D 组播地址上界（含） */
export const MULTICAST_IP_MAX = 0xefffffff; // 239.255.255.255
/** 反向映射时的块大小：低 23 位 → 2^5 = 32 个 IP 共享一个 MAC */
export const AMBIGUITY_FACTOR = 32;

/** 映射结果 */
export interface MulticastMapping {
  /** 32 位 IP 数值；非法时为 null */
  ipValue: number | null;
  /** 规范化点分十进制 */
  ip: string;
  /** 6 字节 MAC（冒号小写十六进制）；非法时为 null */
  mac: string | null;
  /** 参与映射的低 23 位数值 */
  low23: number | null;
  /** 该 IP 是否落在 224.0.0.0/24 本地网络控制块（TTL 通常为 1） */
  isLocalNetworkControl: boolean;
  /** 阻断性错误描述 */
  errors: string[];
}

/**
 * 解析点分十进制 IPv4 为 32 位无符号整数，严格校验每段 0–255 且恰好 4 段。
 *
 * @param raw - 用户输入
 * @returns 32 位数值；非法返回 null
 */
export function parseIpv4(raw: string): number | null {
  const trimmed = raw.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    value = value * 256 + octet;
  }
  return value >>> 0;
}

/**
 * 把 32 位整数格式化为点分十进制 IPv4。
 *
 * @param value - 32 位无符号整数
 * @returns 点分字符串
 */
export function formatIpv4(value: number): string {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.');
}

/**
 * 判断 32 位数值是否为 Class D 组播地址。
 *
 * @param ipValue - 32 位 IP
 * @returns 是否组播
 */
export function isMulticast(ipValue: number): boolean {
  return ipValue >= MULTICAST_IP_MIN && ipValue <= MULTICAST_IP_MAX;
}

/**
 * 由组播 IP 计算低 23 位映射值。
 *
 * @param ipValue - 32 位组播 IP
 * @returns 低 23 位
 */
export function extractLow23(ipValue: number): number {
  return ipValue & 0x7fffff;
}

/**
 * 执行正向映射：IPv4 组播 → 以太网组播 MAC。
 *
 * @param raw - 点分十进制输入
 * @returns 映射结果与错误信息
 */
export function mapIpToMac(raw: string): MulticastMapping {
  const base: MulticastMapping = {
    ipValue: null,
    ip: raw.trim(),
    mac: null,
    low23: null,
    isLocalNetworkControl: false,
    errors: [],
  };
  const ipValue = parseIpv4(raw);
  if (ipValue === null) {
    return { ...base, errors: ['无法识别的 IPv4 地址，请输入形如 224.0.0.1 的点分十进制地址'] };
  }
  if (!isMulticast(ipValue)) {
    return {
      ...base,
      ipValue,
      ip: formatIpv4(ipValue),
      errors: [
        `${formatIpv4(ipValue)} 不是 Class D 组播地址，组播范围为 224.0.0.0 – 239.255.255.255`,
      ],
    };
  }
  const low23 = extractLow23(ipValue);
  const octet1 = (low23 >>> 16) & 0x7f;
  const octet2 = (low23 >>> 8) & 0xff;
  const octet3 = low23 & 0xff;
  const macBytes = [...MULTICAST_OUI, octet1, octet2, octet3];
  const mac = macBytes.map((byte) => byte.toString(16).padStart(2, '0')).join(':');
  return {
    ipValue,
    ip: formatIpv4(ipValue),
    mac,
    low23,
    isLocalNetworkControl: (ipValue >>> 24) === 224 && ((ipValue >>> 16) & 0xff) === 0 && ((ipValue >>> 8) & 0xff) === 0,
    errors: [],
  };
}

/** 反向映射结果 */
export interface ReverseMapping {
  /** 输入 MAC 是否为合法组播 MAC（OUI 为 01:00:5E 且第 4 字节高位为 0） */
  valid: boolean;
  /** 规范化 MAC；非法为 null */
  mac: string | null;
  /** 该 MAC 对应的 32 个组播 IP（升序） */
  ips: string[];
  /** 块内最小 IP（232. x.x.x 视角的块起点） */
  blockBase: string | null;
  /** 阻断性错误描述 */
  errors: string[];
}

/**
 * 解析冒号 / 连字符 / Cisco 点分 / 裸十六进制写法的 MAC 为 6 字节数组。
 *
 * @param raw - 用户输入
 * @returns 6 字节；非法返回 null
 */
export function parseMac(raw: string): number[] | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '') {
    return null;
  }
  let hex = '';
  if (trimmed.includes(':')) {
    hex = trimmed.split(':').join('');
  } else if (trimmed.includes('-')) {
    hex = trimmed.split('-').join('');
  } else if (trimmed.includes('.')) {
    const groups = trimmed.split('.');
    if (groups.length !== 3 || groups.some((group) => !/^[0-9a-f]{4}$/.test(group))) {
      return null;
    }
    hex = groups.join('');
  } else {
    hex = trimmed;
  }
  if (!/^[0-9a-f]{12}$/.test(hex)) {
    return null;
  }
  const bytes: number[] = [];
  for (let i = 0; i < 12; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16));
  }
  return bytes;
}

/**
 * 执行反向映射：以太网组播 MAC → 共享它的 32 个 IPv4 组播地址。
 *
 * @param raw - MAC 输入
 * @returns 反向映射结果
 */
export function mapMacToIp(raw: string): ReverseMapping {
  const bytes = parseMac(raw);
  if (bytes === null) {
    return { valid: false, mac: null, ips: [], blockBase: null, errors: ['无法识别的 MAC 地址，请输入 6 字节十六进制（如 01:00:5e:00:00:01）'] };
  }
  const mac = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(':');
  const [b0, b1, b2, b3] = bytes;
  const ouiOk = b0 === MULTICAST_OUI[0] && b1 === MULTICAST_OUI[1] && b2 === MULTICAST_OUI[2];
  const lowBitClear = (b3! & 0x80) === 0;
  if (!ouiOk || !lowBitClear) {
    return {
      valid: false,
      mac,
      ips: [],
      blockBase: null,
      errors: [
        ouiOk
          ? `${mac} 的第 4 字节最高位为 1，不符合 RFC 1112 映射（该位恒为 0）`
          : `${mac} 不是 RFC 1112 组播 MAC，OUI 必须为 01:00:5e 且第 4 字节高位为 0`,
      ],
    };
  }
  const low23 = ((b3! & 0x7f) << 16) | (bytes[4]! << 8) | bytes[5]!;
  // 32 个 IP：高 5 位（组播 28 位可变部分中的最高 5 位）从 0..31 变化
  const ips: string[] = [];
  const blockBase = (MULTICAST_IP_MIN | low23) >>> 0;
  for (let high = 0; high < AMBIGUITY_FACTOR; high += 1) {
    const ip = (MULTICAST_IP_MIN | (high << 23) | low23) >>> 0;
    ips.push(formatIpv4(ip));
  }
  return { valid: true, mac, ips, blockBase: formatIpv4(blockBase), errors: [] };
}

/** 默认正向样例：知名的 All Hosts 组播 */
export const DEFAULT_IP_INPUT = '224.0.0.1';
/** 默认反向样例 */
export const DEFAULT_MAC_INPUT = '01:00:5e:00:00:01';
