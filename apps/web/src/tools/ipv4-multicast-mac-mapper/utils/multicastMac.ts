/**
 * IPv4 组播地址 ↔ 以太网组播 MAC 地址映射（RFC 1112 §6.4）
 *
 * 映射规则：组播 IP 低 23 位拼接到固定前缀 01-00-5E-00-00-00 的低 23 位上，
 * 即 IP 的最高 9 位（含 1110 前缀）在映射时被丢弃，因此 32 个组播 IP 共享同一 MAC。
 */

/** IANA 规定的 IPv4 组播以太网 OUI 前缀 */
export const MULTICAST_MAC_OUI = [0x01, 0x00, 0x5e] as const;

/** IPv4 组播地址范围下限 224.0.0.0 */
export const IPV4_MULTICAST_MIN = 0xe0000000;
/** IPv4 组播地址范围上限 239.255.255.255 */
export const IPV4_MULTICAST_MAX = 0xefffffff;

/** 组播范围（scope）分类结果 */
export type MulticastScope =
  | 'local-network-control'
  | 'internetwork-control'
  | 'sst'
  | 'sst-adhoc'
  | 'no-top-level'
  | 'node-local'
  | 'link-local'
  | 'realm-local'
  | 'admin-local'
  | 'organization-local'
  | 'global'
  | 'reserved';

/** 正向映射结果 */
export interface ForwardMapping {
  /** 点分十进制 IP */
  ip: string;
  /** 32 位无符号整数形式 */
  ipInt: number;
  /** 冒号分隔 MAC，如 01:00:5e:00:00:01 */
  macColon: string;
  /** 连字符分隔 MAC，如 01-00-5E-00-00-01 */
  macDash: string;
  /** 点分隔 Cisco 风格，如 0100.5e00.0001 */
  macCisco: string;
  /** 6 字节数组 */
  macBytes: Uint8Array;
  /** 范围分类 */
  scope: MulticastScope;
  /** 范围中文说明 */
  scopeLabel: string;
}

/** 反向映射结果 */
export interface ReverseMapping {
  mac: string;
  macBytes: Uint8Array;
  /** 低 23 位承载的组播组标识 */
  low23: number;
  /** 全部 32 个可能的组播 IP（按高 9 位 0–31 升序） */
  candidates: string[];
  /** 与该 MAC 冲突的组播 IP 数量恒为 32 */
  ambiguityRatio: 32;
}

const SCOPE_LABELS: Record<MulticastScope, string> = {
  'local-network-control': '本地网络控制（224.0.0.0/24，TTL 通常为 1）',
  'internetwork-control': '互联网络控制（224.0.1.0/24）',
  sst: 'SST 源特定组播过渡（232.0.0.0/8）',
  'sst-adhoc': 'SST 临时组播（232.0.0.0/8 内）',
  'no-top-level': '无顶级范围（231.0.0.0/8 等保留段）',
  'node-local': '节点本地（scope 1，不可转发）',
  'link-local': '链路本地（scope 2，224.0.0.0/24）',
  'realm-local': '区域本地（scope 3）',
  'admin-local': '管理本地（scope 4，239.255.0.0/16 等）',
  'organization-local': '组织本地（scope 8，239.192.0.0/14 等）',
  global: '全局可路由（scope 14，如 232.x、233.x 部分地址）',
  reserved: '保留 / 未分配',
};

/** 严格解析点分十进制 IPv4，非法返回 null */
export function parseIpv4(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) {
    return null;
  }
  const octets = trimmed.split('.').map((part) => Number(part));
  let value = 0;
  for (const octet of octets) {
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return null;
    }
    value = value * 256 + octet;
  }
  return value >>> 0;
}

/** 32 位整数转点分十进制 */
export function formatIpv4(value: number): string {
  return [
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ].join('.');
}

/** 判断是否为 IPv4 组播地址（224.0.0.0 – 239.255.255.255） */
export function isMulticastIp(ipInt: number): boolean {
  return ipInt >= IPV4_MULTICAST_MIN && ipInt <= IPV4_MULTICAST_MAX;
}

/** 字节数组转十六进制对，sep 为分隔符 */
export function formatMac(bytes: Uint8Array, sep: ':' | '-'): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join(sep);
}

/** 字节数组转连续小写十六进制（无分隔符） */
export function toMacHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** 解析常见 MAC 写法（冒号/连字符/点分四元组），非法或非 6 字节返回 null */
export function parseMac(text: string): Uint8Array | null {
  const trimmed = text.trim().toLowerCase();
  let hex = '';
  if (trimmed.includes('.')) {
    // Cisco 风格 xxxx.xxxx.xxxx
    const groups = trimmed.split('.');
    if (groups.length !== 3 || groups.some((g) => !/^[0-9a-f]{4}$/.test(g))) {
      return null;
    }
    hex = groups.join('');
  } else if (trimmed.includes(':') || trimmed.includes('-')) {
    const sep = trimmed.includes(':') ? ':' : '-';
    const parts = trimmed.split(sep);
    if (parts.length !== 6 || parts.some((p) => !/^[0-9a-f]{1,2}$/.test(p))) {
      return null;
    }
    hex = parts.map((p) => p.padStart(2, '0')).join('');
  } else if (/^[0-9a-f]{12}$/.test(trimmed)) {
    hex = trimmed;
  } else {
    return null;
  }
  const bytes = new Uint8Array(6);
  for (let i = 0; i < 6; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** 按 RFC 5771 对组播地址做范围分类 */
export function classifyMulticastScope(ipInt: number): MulticastScope {
  const secondOctet = (ipInt >>> 16) & 0xff;
  if (ipInt >= 0xe0000000 && ipInt <= 0xe00000ff) {
    return 'local-network-control';
  }
  if (ipInt >= 0xe0000100 && ipInt <= 0xe00001ff) {
    return 'internetwork-control';
  }
  if (ipInt >= 0xe8000000 && ipInt <= 0xe8ffffff) {
    return 'sst';
  }
  if (ipInt >= 0xe9000000 && ipInt <= 0xe9ffffff) {
    return 'sst-adhoc';
  }
  if (ipInt >= 0xe7000000 && ipInt <= 0xe7ffffff) {
    return 'no-top-level';
  }
  // 239.x 为管理限定范围，按第二字节细分
  if (ipInt >= 0xef000000) {
    if (secondOctet >= 252) {
      return 'node-local';
    }
    if (secondOctet >= 251) {
      return 'link-local';
    }
    if (secondOctet >= 253) {
      return 'realm-local';
    }
    if (secondOctet >= 255) {
      return 'admin-local';
    }
    if (secondOctet >= 192) {
      return 'organization-local';
    }
    return 'admin-local';
  }
  // 其余 224–238 段按低 4 位 TTL/scope 字段粗分
  const scopeBits = ipInt & 0x0f;
  switch (scopeBits) {
    case 1:
      return 'node-local';
    case 2:
      return 'link-local';
    case 3:
      return 'realm-local';
    case 4:
      return 'admin-local';
    case 8:
      return 'organization-local';
    case 14:
      return 'global';
    default:
      return 'reserved';
  }
}

/**
 * 正向映射：IPv4 组播地址 → 以太网组播 MAC
 * 非法 IPv4 或非组播地址返回错误信息
 */
export function multicastIpToMac(input: string): { value: ForwardMapping | null; error: string | null } {
  const ipInt = parseIpv4(input);
  if (ipInt === null) {
    return { value: null, error: '不是合法的点分十进制 IPv4 地址' };
  }
  if (!isMulticastIp(ipInt)) {
    return {
      value: null,
      error: `${formatIpv4(ipInt)} 不是组播地址（组播范围为 224.0.0.0 – 239.255.255.255）`,
    };
  }
  const low23 = ipInt & 0x7fffff;
  const macBytes = new Uint8Array([
    MULTICAST_MAC_OUI[0],
    MULTICAST_MAC_OUI[1],
    MULTICAST_MAC_OUI[2],
    (low23 >>> 16) & 0x7f,
    (low23 >>> 8) & 0xff,
    low23 & 0xff,
  ]);
  const scope = classifyMulticastScope(ipInt);
  const macHex = toMacHex(macBytes);
  return {
    value: {
      ip: formatIpv4(ipInt),
      ipInt,
      macColon: formatMac(macBytes, ':'),
      macDash: formatMac(macBytes, '-').toUpperCase(),
      macCisco: `${macHex.slice(0, 4)}.${macHex.slice(4, 8)}.${macHex.slice(8, 12)}`,
      macBytes,
      scope,
      scopeLabel: SCOPE_LABELS[scope],
    },
    error: null,
  };
}

/**
 * 反向映射：组播 MAC → 32 个可能的 IPv4 组播地址
 * 校验 MAC 必须落在 01:00:5E:00:00:00 – 01:00:5E:7F:FF:FF 窗口内
 */
export function multicastMacToIps(input: string): { value: ReverseMapping | null; error: string | null } {
  const macBytes = parseMac(input);
  if (!macBytes) {
    return { value: null, error: '无法解析 MAC 地址，支持 xx:xx:xx:xx:xx:xx、xx-xx-.. 与 xxxx.xxxx.xxxx 写法' };
  }
  const [b0, b1, b2, b3] = Array.from(macBytes);
  if (b0 !== 0x01 || b1 !== 0x00 || b2 !== 0x5e || (b3 ?? 0) > 0x7f) {
    return {
      value: null,
      error: '该 MAC 不属于 IPv4 组播映射窗口（应为 01:00:5E:00:00:00 – 01:00:5E:7F:FF:FF）',
    };
  }
  const low23 =
    (((b3 ?? 0) & 0x7f) << 16) | ((macBytes[4] ?? 0) << 8) | (macBytes[5] ?? 0);
  const candidates: string[] = [];
  for (let high9 = 0; high9 < 32; high9 += 1) {
    const ipInt = (IPV4_MULTICAST_MIN | (high9 << 23) | low23) >>> 0;
    candidates.push(formatIpv4(ipInt));
  }
  return {
    value: {
      mac: formatMac(macBytes, ':'),
      macBytes,
      low23,
      candidates,
      ambiguityRatio: 32,
    },
    error: null,
  };
}
