import { describe, expect, it } from 'vitest';
import { lookupRoutes, parseIpv4, parseRouteTable } from './routes';

const table = `
0.0.0.0/0 192.168.1.1 eth0 1
10.0.0.0/8 10.0.0.1 eth1 10
10.20.0.0/16 10.20.0.1 eth2 20
10.20.30.0/24 10.20.30.1 eth3 1
10.20.30.0/24 10.20.30.254 eth4 50
`;

describe('IPv4 route lookup', () => {
  const parsed = parseRouteTable(table);

  it('selects the longest prefix regardless of administrative distance', () => {
    const matches = lookupRoutes(parsed.routes, '10.20.30.40');
    expect(matches.map((item) => item.route.prefixLength)).toEqual([24, 24, 16, 8, 0]);
    expect(matches[0]!.route.nextHop).toBe('10.20.30.1');
    expect(matches[0]!.rank).toBe(1);
  });

  it('uses administrative distance only to break same-prefix ties', () => {
    const matches = lookupRoutes(parsed.routes, '10.20.30.40');
    expect(matches[1]!.route.nextHop).toBe('10.20.30.254');
  });

  it('falls back through shorter prefixes', () => {
    expect(lookupRoutes(parsed.routes, '10.20.40.1')[0]!.route.prefix).toBe('10.20.0.0/16');
    expect(lookupRoutes(parsed.routes, '10.30.0.1')[0]!.route.prefix).toBe('10.0.0.0/8');
    expect(lookupRoutes(parsed.routes, '192.0.2.1')[0]!.route.prefix).toBe('0.0.0.0/0');
  });

  it('returns no match when the default route is absent', () => {
    const routes = parseRouteTable('10.0.0.0/8 direct').routes;
    expect(lookupRoutes(routes, '192.0.2.1')).toEqual([]);
  });

  it('supports /32 and /0 boundaries', () => {
    const routes = parseRouteTable('192.0.2.1/32 direct\n0.0.0.0/0 direct').routes;
    expect(lookupRoutes(routes, '192.0.2.1')[0]!.route.prefixLength).toBe(32);
    expect(lookupRoutes(routes, '192.0.2.2')[0]!.route.prefixLength).toBe(0);
  });

  it('keeps first occurrence when prefix and administrative distance are equal', () => {
    const routes = parseRouteTable('10.0.0.0/8 10.0.0.1\n10.0.0.0/8 10.0.0.2').routes;
    expect(lookupRoutes(routes, '10.1.2.3')[0]!.route.nextHop).toBe('10.0.0.1');
  });
});

describe('route parsing', () => {
  it('masks host bits and emits a warning', () => {
    const result = parseRouteTable('10.1.2.3/8 10.0.0.1');
    expect(result.routes[0]!.prefix).toBe('10.0.0.0/8');
    expect(result.warnings[0]).toContain('含主机位');
  });

  it('reports line-specific invalid rows while retaining valid routes', () => {
    const result = parseRouteTable('10.0.0.0/33 direct\n10.0.0.0/8 999.1.1.1\n192.168.0.0/16 direct lan 10');
    expect(result.routes).toHaveLength(1);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toContain('第 1 行');
    expect(result.routes[0]!.interfaceName).toBe('lan');
  });

  it('validates IPv4 octets and leading-zero ambiguity', () => {
    expect(parseIpv4('255.255.255.255')).toBe(0xffffffff);
    expect(() => parseIpv4('256.1.1.1')).toThrow();
    expect(() => parseIpv4('01.1.1.1')).toThrow();
    expect(() => lookupRoutes([], '10.0.0')).toThrow(/无效 IPv4/);
  });
});
