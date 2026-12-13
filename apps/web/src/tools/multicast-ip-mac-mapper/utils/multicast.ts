/**
 * IPv4/IPv6 组播地址到以太网组播 MAC 映射的纯函数实现（RFC 1112 §6.4、RFC 4291）。
 *
 * IPv4：D 类地址 224.0.0.0/4，低 23 位拼到固定 OUI 01:00:5E 之后，
 * 第 4 字节最高位恒为 0，IP 高 9 位被丢弃 → 32:1 地址重叠。
 * IPv6 solicited-node：MAC = 33:33 + 组播地址低 32 位。
 * 全部为位运算 / 掩码确定性逻辑，零依赖。
 */

/** IANA 为 IPv4 组播预留的 OUI 前 3 字节 */
export const IPV4_MULTICAST_OUI = [0x01, 0x00, 0x5e] as const;

/** IPv6 组播以太网帧目的 MAC 固定前 2 字节 */
export const IPV6_MULTICAST_PREFIX = [0x33, 0x33] as const;

/** 组播映射结果 */
export interface Ipv4Mapping {
  /** 输入的点分十进制地址 */
  ip: string;
  /** 32 位无符号整数形式 */
  ipInt: number;
  /** 组播 MAC 字节数组（6 字节） */
  macBytes: number[];
  /** 冒号分隔的 MAC 字符串 */
  mac: string;
  /** 被丢弃的高 9 位（0–31） */
  discardedHighBits: number;
  /** 参与映射的低 23 位 */
  low23Bits: number;
  /** 映射到同一 MAC 的全部 32 个组播 IP */
  overlappingIps: string[];
}

/**
 * 校验并解析 D 类 IPv4 组播地址，返回 32 位无符号整数。
 */
export function parseMulticastIpv4(ip: string): number {
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) {
    throw new Error('IPv4 必须为 4 段点分十进制，如 224.0.0.1');
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      throw new Error(`非法 IPv4 段：“${part}”，每段必须为 0–255 的整数`);
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      throw new Error(`IPv4 段越界：“${part}”，合法范围为 0–255`);
    }
    octets.push(octet);
  }
  const value =
    ((octets[0]! << 24) | (octets[1]! << 16) | (octets[2]! << 8) | octets[3]!) >>> 0;
  if (octets[0]! < 224 || octets[0]! > 239) {
    throw new Error('不是 D 类组播地址，合法范围为 224.0.0.0 – 239.255.255.255');
  }
  return value;
}

function intToIp(value: number): string {
  return [
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ].join('.');
}

/** 把 6 字节数组格式化为冒号分隔、大写两位 hex 的 MAC */
export function formatMac(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

/**
 * 归一化各类 MAC 写法（冒号 / 连字符 / 裸 hex / 0x 前缀）为 6 字节数组。
 */
export function parseMac(mac: string): number[] {
  const cleaned = mac.trim().replace(/^0x/i, '').replace(/[.:-]/g, '');
  if (!/^[0-9a-fA-F]{12}$/.test(cleaned)) {
    throw new Error('MAC 必须为 48 位十六进制（6 字节），支持冒号、连字符或裸 hex 写法');
  }
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes.push(Number.parseInt(cleaned.slice(i, i + 2), 16));
  }
  return bytes;
}

/**
 * IPv4 组播地址 → 以太网组播 MAC，并给出 32:1 重叠地址列表。
 */
export function mapIpv4Multicast(ip: string): Ipv4Mapping {
  const ipInt = parseMulticastIpv4(ip);
  const low23 = ipInt & 0x7fffff;
  const macBytes = [
    IPV4_MULTICAST_OUI[0],
    IPV4_MULTICAST_OUI[1],
    IPV4_MULTICAST_OUI[2],
    (low23 >>> 16) & 0xff,
    (low23 >>> 8) & 0xff,
    low23 & 0xff,
  ];
  // 高 9 位取 0..31，与相同低 23 位组合得到全部 32 个重叠组播 IP。
  // 注意 high 可达 31，high << 23 会触及有符号 32 位最高位，必须用乘法保持无符号。
  const overlappingIps: string[] = [];
  for (let high = 0; high < 32; high += 1) {
    overlappingIps.push(intToIp((0xe0000000 + high * 2 ** 23 + low23) >>> 0));
  }
  return {
    ip: intToIp(ipInt),
    ipInt,
    macBytes,
    mac: formatMac(macBytes),
    discardedHighBits: (ipInt >>> 23) & 0x1f,
    low23Bits: low23,
    overlappingIps,
  };
}

/** MAC 反向解析结果 */
export interface MacReverseResult {
  mac: string;
  /** 32 个候选组播 IP（按高 9 位 0–31 排列） */
  candidateIps: string[];
  /** 候选区间文字描述 */
  rangeText: string;
}

/**
 * 组播 MAC → 32 个候选 IPv4 组播地址。
 * 校验 OUI=01:00:5E 且第 4 字节最高位为 0。
 */
export function reverseMulticastMac(mac: string): MacReverseResult {
  const bytes = parseMac(mac);
  if (bytes[0] !== IPV4_MULTICAST_OUI[0] || bytes[1] !== IPV4_MULTICAST_OUI[1] || bytes[2] !== IPV4_MULTICAST_OUI[2]) {
    throw new Error('不是 IPv4 组播 MAC，前 3 字节必须为 01:00:5E');
  }
  if ((bytes[3]! & 0x80) !== 0) {
    throw new Error('第 4 字节最高位必须为 0（组播映射只使用 IP 低 23 位），该 MAC 不可能由 IPv4 组播映射产生');
  }
  const low23 = ((bytes[3]! << 16) | (bytes[4]! << 8) | bytes[5]!) & 0x7fffff;
  const candidateIps: string[] = [];
  for (let high = 0; high < 32; high += 1) {
    candidateIps.push(intToIp((0xe0000000 + high * 2 ** 23 + low23) >>> 0));
  }
  return {
    mac: formatMac(bytes),
    candidateIps,
    rangeText: `${candidateIps[0]} – ${candidateIps[31]}（间隔 2²³ 的 32 个地址）`,
  };
}

/** IPv6 solicited-node 映射结果 */
export interface Ipv6Mapping {
  address: string;
  macBytes: number[];
  mac: string;
}

/**
 * 解析 IPv6 地址为 16 字节数组（支持 :: 压缩，不支持 IPv4 嵌入形式）。
 */
export function parseIpv6(address: string): number[] {
  const trimmed = address.trim().toLowerCase();
  if (trimmed === '') {
    throw new Error('请输入 IPv6 地址');
  }
  if (!/^[0-9a-f:]+$/.test(trimmed) || (trimmed.match(/::/g)?.length ?? 0) > 1) {
    throw new Error('非法 IPv6 地址：字符不合法或包含多个 :: 压缩符');
  }
  // 规范展开：:: 左侧组保留在头部、右侧组保留在尾部，中间用全 0 组补足 8 组。
  const groups: number[] = [];
  if (trimmed.includes('::')) {
    const [left, right] = trimmed.split('::') as [string, string];
    const headGroups = left === '' ? [] : left.split(':');
    const tailGroups = right === '' ? [] : right.split(':');
    if (headGroups.length + tailGroups.length > 7) {
      throw new Error('非法 IPv6 地址：:: 两侧显式组数之和必须 ≤ 7');
    }
    const middleZeroCount = 8 - headGroups.length - tailGroups.length;
    const parts = [...headGroups, ...new Array(middleZeroCount).fill('0'), ...tailGroups];
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) {
        throw new Error(`非法 IPv6 组：“${part}”，每组为 1–4 位十六进制`);
      }
      groups.push(Number.parseInt(part, 16));
    }
  } else {
    const parts = trimmed.split(':');
    if (parts.length !== 8) {
      throw new Error('非法 IPv6 地址：未使用 :: 压缩时必须恰好 8 组');
    }
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) {
        throw new Error(`非法 IPv6 组：“${part}”，每组为 1–4 位十六进制`);
      }
      groups.push(Number.parseInt(part, 16));
    }
  }
  const bytes: number[] = [];
  for (const group of groups) {
    bytes.push((group >>> 8) & 0xff, group & 0xff);
  }
  return bytes;
}

/**
 * IPv6 solicited-node 组播地址 → 以太网 MAC（33:33 + 低 32 位）。
 * 仅接受 ff02::1:ff00:0/104 范围。
 */
export function mapIpv6SolicitedNode(address: string): Ipv6Mapping {
  const bytes = parseIpv6(address);
  // solicited-node 前缀 ff02::1:ff00:0/104，规范 16 字节为：
  // ff 02 + 9 个 00 + 01 ff（字节 11=01、字节 12=ff），末 3 字节为目标地址低 24 位
  const fixedPrefix = [0xff, 0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x01, 0xff];
  for (let i = 0; i < fixedPrefix.length; i += 1) {
    if (bytes[i] !== fixedPrefix[i]) {
      throw new Error('不是 solicited-node 组播地址，合法前缀为 ff02::1:ff00:0/104（形如 ff02::1:ffxx:xxxx）');
    }
  }
  // RFC 2464：IPv6 组播帧目的 MAC = 33:33 + IPv6 地址低 32 位（字节 12–15：ff xx xx xx）
  const macBytes = [IPV6_MULTICAST_PREFIX[0], IPV6_MULTICAST_PREFIX[1], ...bytes.slice(12)];
  return {
    address: address.trim(),
    macBytes,
    mac: formatMac(macBytes),
  };
}
