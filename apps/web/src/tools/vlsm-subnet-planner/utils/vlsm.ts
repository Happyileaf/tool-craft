/**
 * VLSM（可变长子网掩码）规划（零依赖纯函数）
 *
 * 给定根 CIDR 与一组主机需求，按主机数降序贪心分配最小可容纳子网：
 * 可用主机数 = 2^(32-prefix) − 2（前缀 ≤30），自上而下顺序切分。
 * 全程使用无符号 32 位整数（>>> 0）处理地址，与现有 CIDR 工具一致，避免符号位问题；
 * 不触碰 DOM/React，错误以结果对象返回而非抛出。
 */

export interface HostRequirement {
  /** 原始输入序号（从 0 开始），用于同主机数时保持稳定顺序 */
  order: number;
  name: string;
  hosts: number;
}

export interface SubnetPlan {
  index: number;
  name: string;
  requiredHosts: number;
  cidr: string;
  prefix: number;
  networkAddress: string;
  subnetMask: string;
  broadcastAddress: string;
  firstHost: string;
  lastHost: string;
  usableHosts: number;
}

export interface VlsmSuccess {
  ok: true;
  rootCidr: string;
  rootNetwork: string;
  rootPrefix: number;
  totalAddresses: number;
  allocatedAddresses: number;
  remainingAddresses: number;
  subnets: SubnetPlan[];
}

export interface VlsmFailure {
  ok: false;
  error: string;
}

export type VlsmResult = VlsmSuccess | VlsmFailure;

const IPV4_FULL_MASK = 0xffffffff;

/** 把点分十进制 IPv4 转为 32 位无符号整数；非法时抛出可识别错误 */
export function ipToInt(ip: string): number {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) {
    throw new Error('IP 地址必须由 4 个八位组组成');
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      throw new Error(`八位组「${part}」不是数字`);
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      throw new Error(`八位组「${part}」超出 0–255 范围`);
    }
    value = ((value << 8) | octet) >>> 0;
  }
  return value >>> 0;
}

/** 把 32 位无符号整数转回点分十进制 IPv4 */
export function intToIp(value: number): string {
  const unsigned = value >>> 0;
  return [
    (unsigned >>> 24) & 255,
    (unsigned >>> 16) & 255,
    (unsigned >>> 8) & 255,
    unsigned & 255,
  ].join('.');
}

/** 由前缀长度得到子网掩码的点分十进制表示 */
export function prefixToMask(prefix: number): string {
  const mask = prefix === 0 ? 0 : ((IPV4_FULL_MASK << (32 - prefix)) >>> 0);
  return intToIp(mask);
}

/** 解析根 CIDR，返回网络地址（已掩码对齐）与前缀；非法时抛错 */
function parseRootCidr(cidr: string): { network: number; prefix: number } {
  const [ipPart, prefixPart] = cidr.trim().split('/');
  if (!ipPart || prefixPart === undefined) {
    throw new Error('根网段需为 CIDR 形式，如 192.168.1.0/24');
  }
  if (!/^\d+$/.test(prefixPart)) {
    throw new Error('前缀长度必须是数字');
  }
  const prefix = Number(prefixPart);
  if (prefix < 0 || prefix > 32) {
    throw new Error('前缀长度必须在 0–32 之间');
  }
  const raw = ipToInt(ipPart);
  const mask = prefix === 0 ? 0 : ((IPV4_FULL_MASK << (32 - prefix)) >>> 0);
  const network = (raw & mask) >>> 0;
  if (network !== raw) {
    throw new Error(
      `主机位不为零：${cidr} 的网络地址应为 ${intToIp(network)}/${prefix}`,
    );
  }
  return { network, prefix };
}

/** 解析需求文本，每行形如「名称, 主机数」或仅主机数；非法时抛错 */
export function parseRequirements(text: string): HostRequirement[] {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

  return lines.map((line, index) => {
    const segments = line.split(',').map((segment) => segment.trim());
    const hasName = segments.length >= 2;
    const hostsPart = hasName ? segments[segments.length - 1] : segments[0];
    const name = hasName ? segments.slice(0, -1).join(',') : `子网 ${index + 1}`;

    if (!hostsPart || !/^\d+$/.test(hostsPart)) {
      throw new Error(`第 ${index + 1} 行「${line}」的主机数不是非负整数`);
    }
    const hosts = Number(hostsPart);
    if (!Number.isSafeInteger(hosts) || hosts <= 0) {
      throw new Error(`第 ${index + 1} 行主机数必须为正整数`);
    }
    return { order: index, name, hosts };
  });
}

/** 计算容纳指定可用主机数所需的最小前缀（/30 为最小常规子网） */
export function prefixForHosts(hosts: number): number {
  let hostBits = 1;
  while (2 ** hostBits - 2 < hosts) {
    hostBits += 1;
    if (hostBits > 32) {
      throw new Error('主机需求超出 IPv4 可寻址范围');
    }
  }
  return 32 - hostBits;
}

/** 主入口：执行 VLSM 规划，容量不足或输入非法时返回结构化失败结果 */
export function planVlsm(rootCidr: string, requirements: HostRequirement[]): VlsmResult {
  let root: { network: number; prefix: number };
  try {
    root = parseRootCidr(rootCidr);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '根网段解析失败' };
  }

  if (requirements.length === 0) {
    return { ok: false, error: '请至少填写一条主机需求' };
  }

  // 降序分配；主机数相同时保持输入顺序，保证结果稳定可复现
  const sorted = [...requirements].sort((a, b) => {
    if (b.hosts !== a.hosts) {
      return b.hosts - a.hosts;
    }
    return a.order - b.order;
  });

  const totalAddresses = root.prefix === 0 ? 2 ** 32 : 2 ** (32 - root.prefix);
  let cursor = root.network;
  const subnets: SubnetPlan[] = [];
  let allocated = 0;

  for (let i = 0; i < sorted.length; i += 1) {
    const requirement = sorted[i];
    if (!requirement) {
      continue;
    }
    let prefix: number;
    try {
      prefix = prefixForHosts(requirement.hosts);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : '前缀计算失败' };
    }

    if (prefix < root.prefix) {
      return {
        ok: false,
        error: `需求「${requirement.name}」需要 ${requirement.hosts} 台主机，超出根网段 ${rootCidr} 的总容量`,
      };
    }

    const blockSize = 2 ** (32 - prefix);
    const end = (cursor + blockSize) >>> 0;
    const rootEnd = (root.network + totalAddresses) >>> 0;
    if (end > rootEnd) {
      return {
        ok: false,
        error: `分配到「${requirement.name}」（需 ${requirement.hosts} 台）时根网段地址不足，无法容纳该需求`,
      };
    }

    const network = cursor >>> 0;
    const broadcast = (end - 1) >>> 0;
    subnets.push({
      index: i + 1,
      name: requirement.name,
      requiredHosts: requirement.hosts,
      cidr: `${intToIp(network)}/${prefix}`,
      prefix,
      networkAddress: intToIp(network),
      subnetMask: prefixToMask(prefix),
      broadcastAddress: intToIp(broadcast),
      firstHost: intToIp((network + 1) >>> 0),
      lastHost: intToIp((broadcast - 1) >>> 0),
      usableHosts: blockSize - 2,
    });

    allocated += blockSize;
    cursor = end;
  }

  return {
    ok: true,
    rootCidr,
    rootNetwork: intToIp(root.network),
    rootPrefix: root.prefix,
    totalAddresses,
    allocatedAddresses: allocated,
    remainingAddresses: totalAddresses - allocated,
    subnets,
  };
}
