import { describe, it, expect } from 'vitest';
import {
  intToIp,
  ipToInt,
  parseRequirements,
  planVlsm,
  prefixForHosts,
  prefixToMask,
} from './vlsm';

describe('address helpers', () => {
  it('round-trips IPv4 addresses', () => {
    expect(intToIp(ipToInt('192.168.1.0'))).toBe('192.168.1.0');
    expect(intToIp(ipToInt('0.0.0.0'))).toBe('0.0.0.0');
    expect(intToIp(ipToInt('255.255.255.255'))).toBe('255.255.255.255');
  });

  it('rejects malformed octets', () => {
    expect(() => ipToInt('192.168.1')).toThrow(/4 个八位组/);
    expect(() => ipToInt('192.168.1.256')).toThrow(/0–255/);
    expect(() => ipToInt('192.168.1.a')).toThrow(/不是数字/);
  });

  it('converts prefixes to masks', () => {
    expect(prefixToMask(24)).toBe('255.255.255.0');
    expect(prefixToMask(26)).toBe('255.255.255.192');
    expect(prefixToMask(28)).toBe('255.255.255.240');
    expect(prefixToMask(30)).toBe('255.255.255.252');
  });
});

describe('prefixForHosts', () => {
  it('picks the smallest fitting prefix', () => {
    expect(prefixForHosts(50)).toBe(26);
    expect(prefixForHosts(20)).toBe(27);
    expect(prefixForHosts(10)).toBe(28);
    expect(prefixForHosts(62)).toBe(26);
    expect(prefixForHosts(63)).toBe(25);
    expect(prefixForHosts(1)).toBe(30);
  });
});

describe('parseRequirements', () => {
  it('parses bare counts and named rows', () => {
    const requirements = parseRequirements('50\n办公区, 20\nDMZ,10');
    expect(requirements).toHaveLength(3);
    expect(requirements[0]).toMatchObject({ order: 0, name: '子网 1', hosts: 50 });
    expect(requirements[1]).toMatchObject({ order: 1, name: '办公区', hosts: 20 });
    expect(requirements[2]).toMatchObject({ order: 2, name: 'DMZ', hosts: 10 });
  });

  it('rejects non-positive or non-numeric hosts', () => {
    expect(() => parseRequirements('0')).toThrow(/正整数/);
    expect(() => parseRequirements('abc')).toThrow(/非负整数/);
  });
});

describe('planVlsm typical allocation', () => {
  const requirements = parseRequirements('50\n20\n10');
  const result = planVlsm('192.168.1.0/24', requirements);

  it('succeeds with three descending subnets', () => {
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.subnets).toHaveLength(3);
    expect(result.subnets.map((subnet) => subnet.prefix)).toEqual([26, 27, 28]);
    expect(result.subnets.map((subnet) => subnet.networkAddress)).toEqual([
      '192.168.1.0',
      '192.168.1.64',
      '192.168.1.96',
    ]);
  });

  it('excludes network and broadcast addresses from usable range', () => {
    if (!result.ok) {
      throw new Error(result.error);
    }
    const first = result.subnets[0];
    expect(first?.firstHost).toBe('192.168.1.1');
    expect(first?.lastHost).toBe('192.168.1.62');
    expect(first?.broadcastAddress).toBe('192.168.1.63');
    expect(first?.usableHosts).toBe(62);
    expect(first?.subnetMask).toBe('255.255.255.192');
  });

  it('tracks allocated and remaining addresses', () => {
    if (!result.ok) {
      throw new Error(result.error);
    }
    expect(result.totalAddresses).toBe(256);
    expect(result.allocatedAddresses).toBe(64 + 32 + 16);
    expect(result.remainingAddresses).toBe(256 - 112);
  });

  it('keeps input order for equal host counts', () => {
    const stable = planVlsm('10.0.0.0/24', parseRequirements('A, 10\nB, 10\nC, 10'));
    if (!stable.ok) {
      throw new Error(stable.error);
    }
    expect(stable.subnets.map((subnet) => subnet.name)).toEqual(['A', 'B', 'C']);
    expect(stable.subnets.map((subnet) => subnet.networkAddress)).toEqual([
      '10.0.0.0',
      '10.0.0.16',
      '10.0.0.32',
    ]);
  });
});

describe('planVlsm edge and error cases', () => {
  it('returns a structured error when capacity is exceeded', () => {
    const result = planVlsm('192.168.1.0/24', parseRequirements('200\n100'));
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('expected failure');
    }
    expect(result.error).toMatch(/地址不足/);
  });

  it('rejects a requirement larger than the root network', () => {
    const result = planVlsm('192.168.1.0/30', parseRequirements('50'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/超出根网段/);
    }
  });

  it('rejects invalid root CIDR forms without throwing', () => {
    expect(planVlsm('192.168.1.0', parseRequirements('10')).ok).toBe(false);
    expect(planVlsm('192.168.1.0/33', parseRequirements('10')).ok).toBe(false);
    expect(planVlsm('192.168.1.10/24', parseRequirements('10')).ok).toBe(false);
  });

  it('requires at least one requirement', () => {
    const result = planVlsm('192.168.1.0/24', []);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/至少填写一条/);
    }
  });

  it('allocates a /30 for a single host and notes no waste on exact fit', () => {
    const result = planVlsm('192.168.1.0/24', parseRequirements('1'));
    if (!result.ok) {
      throw new Error(result.error);
    }
    expect(result.subnets[0]?.prefix).toBe(30);
    expect(result.subnets[0]?.usableHosts).toBe(2);
    expect(result.subnets[0]?.firstHost).toBe('192.168.1.1');
    expect(result.subnets[0]?.broadcastAddress).toBe('192.168.1.3');
  });
});
