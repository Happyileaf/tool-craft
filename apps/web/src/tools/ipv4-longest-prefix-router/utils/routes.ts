export class RouteInputError extends Error {}

export type RouteEntry = {
  line: number;
  prefix: string;
  networkAddress: string;
  prefixLength: number;
  network: number;
  mask: number;
  nextHop: string;
  interfaceName: string;
  administrativeDistance: number;
  hostBitsSet: boolean;
};

export type RouteParseResult = {
  routes: RouteEntry[];
  errors: string[];
  warnings: string[];
};

export type RouteMatch = {
  route: RouteEntry;
  rank: number;
};

export function parseIpv4(value: string): number {
  const parts = value.split('.');
  if (parts.length !== 4) throw new RouteInputError(`无效 IPv4 地址：${value}`);
  return parts.reduce((result, part) => {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) {
      throw new RouteInputError(`无效 IPv4 地址：${value}`);
    }
    return result * 256 + Number(part);
  }, 0) >>> 0;
}

export function formatIpv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff).join('.');
}

export function parseRouteTable(input: string): RouteParseResult {
  const routes: RouteEntry[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  input.split(/\r?\n/).forEach((rawLine, index) => {
    const line = index + 1;
    const text = rawLine.trim();
    if (!text || text.startsWith('#')) return;
    const fields = text.split(/[\s,]+/);
    if (fields.length < 2 || fields.length > 4) {
      errors.push(`第 ${line} 行：需要“CIDR 下一跳 [接口] [管理距离]”2–4 个字段。`);
      return;
    }

    try {
      const [cidr, nextHop, interfaceName = '-', distanceText = '1'] = fields as [string, string, string?, string?];
      const match = /^([^/]+)\/(\d{1,2})$/.exec(cidr!);
      if (!match) throw new RouteInputError('目的前缀必须写成 IPv4/CIDR，例如 10.0.0.0/8。');
      const prefixLength = Number(match[2]);
      if (prefixLength > 32) throw new RouteInputError('前缀长度必须在 0–32 之间。');
      const address = parseIpv4(match[1]!);
      if (!/^(?:direct|on-link)$/i.test(nextHop!)) {
        parseIpv4(nextHop!);
      }
      if (!/^[A-Za-z0-9_.-]{1,32}$/.test(interfaceName)) throw new RouteInputError('接口名只能包含字母、数字、点、下划线和连字符，最长 32 位。');
      if (!/^\d{1,3}$/.test(distanceText) || Number(distanceText) > 255) {
        throw new RouteInputError('管理距离必须是 0–255 的整数。');
      }

      const mask = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
      const network = (address & mask) >>> 0;
      const hostBitsSet = network !== address;
      if (hostBitsSet) warnings.push(`第 ${line} 行：${cidr} 含主机位，查找时按网络地址 ${formatIpv4(network)}/${prefixLength} 处理。`);
      routes.push({
        line,
        prefix: `${formatIpv4(network)}/${prefixLength}`,
        networkAddress: formatIpv4(network),
        prefixLength,
        network,
        mask,
        nextHop: nextHop!,
        interfaceName,
        administrativeDistance: Number(distanceText),
        hostBitsSet,
      });
    } catch (error) {
      errors.push(`第 ${line} 行：${error instanceof Error ? error.message : '无法解析。'}`);
    }
  });

  return { routes, errors, warnings };
}

export function lookupRoutes(routes: RouteEntry[], destination: string): RouteMatch[] {
  const address = parseIpv4(destination);
  return routes
    .filter((route) => ((address & route.mask) >>> 0) === route.network)
    .sort((left, right) =>
      right.prefixLength - left.prefixLength
      || left.administrativeDistance - right.administrativeDistance
      || left.line - right.line,
    )
    .map((route, index) => ({ route, rank: index + 1 }));
}
