import { describe, expect, it } from 'vitest';
import {
  formatMac,
  mapIpv4Multicast,
  mapIpv6SolicitedNode,
  parseIpv6,
  parseMac,
  parseMulticastIpv4,
  reverseMulticastMac,
} from './multicast';

describe('parseMulticastIpv4', () => {
  it('接受 D 类组播地址并返回无符号整数', () => {
    expect(parseMulticastIpv4('224.0.0.1')).toBe(0xe0000001);
    expect(parseMulticastIpv4('239.255.255.255')).toBe(0xefffffff);
  });

  it('拒绝非组播地址与非法格式', () => {
    expect(() => parseMulticastIpv4('192.168.0.1')).toThrow('D 类');
    expect(() => parseMulticastIpv4('240.0.0.1')).toThrow('D 类');
    expect(() => parseMulticastIpv4('224.0.1')).toThrow('4 段');
    expect(() => parseMulticastIpv4('224.0.0.256')).toThrow('越界');
    expect(() => parseMulticastIpv4('224.0.0.a')).toThrow('非法');
  });
});

describe('mapIpv4Multicast RFC 1112 固定向量', () => {
  it('224.0.0.1 → 01:00:5E:00:00:01', () => {
    const result = mapIpv4Multicast('224.0.0.1');
    expect(result.mac).toBe('01:00:5E:00:00:01');
    expect(result.macBytes).toEqual([0x01, 0x00, 0x5e, 0x00, 0x00, 0x01]);
    expect(result.discardedHighBits).toBe(0);
    expect(result.low23Bits).toBe(1);
  });

  it('239.255.255.255 → 01:00:5E:7F:FF:FF（低 23 位全 1）', () => {
    const result = mapIpv4Multicast('239.255.255.255');
    expect(result.mac).toBe('01:00:5E:7F:FF:FF');
    expect(result.macBytes[3]).toBe(0x7f);
  });

  it('高 9 位不同、低 23 位相同的 32 个地址映射到同一 MAC（32:1 重叠）', () => {
    const first = mapIpv4Multicast('224.128.0.1');
    const second = mapIpv4Multicast('225.128.0.1');
    expect(first.mac).toBe(second.mac);
    // 224.128.0.1 低 23 位 = 0x000001，MAC 第 4 字节最高位恒 0
    expect(first.mac).toBe('01:00:5E:00:00:01');
    expect(first.overlappingIps).toHaveLength(32);
    expect(first.overlappingIps).toContain('224.128.0.1');
    expect(first.overlappingIps).toContain('225.128.0.1');
    // 列表覆盖高 9 位 0–31：首项为高 9 位=0、末项为高 9 位=31（224+31=239，第二 octet 恒为 128）
    expect(first.overlappingIps[0]).toBe('224.0.0.1');
    expect(first.overlappingIps[31]).toBe('239.128.0.1');
  });

  it('低 23 位=1 的经典地址重叠列表首末项为 224.0.0.1 / 239.128.0.1', () => {
    const result = mapIpv4Multicast('224.0.0.1');
    expect(result.overlappingIps[0]).toBe('224.0.0.1');
    expect(result.overlappingIps[31]).toBe('239.128.0.1');
  });

  it('第 4 字节最高位恒为 0', () => {
    for (const ip of ['224.0.0.1', '232.10.20.30', '239.255.255.255']) {
      expect(mapIpv4Multicast(ip).macBytes[3]! & 0x80).toBe(0);
    }
  });
});

describe('reverseMulticastMac', () => {
  it('01:00:5E:00:00:01 → 32 个候选，首 224.0.0.1、末 239.128.0.1', () => {
    const result = reverseMulticastMac('01:00:5E:00:00:01');
    expect(result.candidateIps).toHaveLength(32);
    expect(result.candidateIps[0]).toBe('224.0.0.1');
    expect(result.candidateIps[31]).toBe('239.128.0.1');
    expect(result.rangeText).toContain('224.0.0.1');
  });

  it('支持连字符与裸 hex 写法', () => {
    expect(reverseMulticastMac('01-00-5e-00-00-01').mac).toBe('01:00:5E:00:00:01');
    expect(reverseMulticastMac('01005e000001').candidateIps[0]).toBe('224.0.0.1');
  });

  it('拒绝错误前缀与第 4 字节 >0x7F', () => {
    expect(() => reverseMulticastMac('02:00:5E:00:00:01')).toThrow('01:00:5E');
    expect(() => reverseMulticastMac('01:00:5E:80:00:01')).toThrow('最高位');
    expect(() => parseMac('zz:00:5e:00:00:01')).toThrow('48 位');
  });
});

describe('parseIpv6', () => {
  it('正确展开 :: 压缩', () => {
    // 规范 8 组 [ff02, 0000, 0000, 0000, 0000, 0001, ff00, 0001]，01 位于字节 11
    expect(parseIpv6('ff02::1:ff00:1')).toEqual([
      0xff, 0x02,
      0x00, 0x00,
      0x00, 0x00,
      0x00, 0x00,
      0x00, 0x00,
      0x00, // 10
      0x01, // 11
      0xff, 0x00, // 12–13
      0x00, 0x01, // 14–15
    ]);
    expect(parseIpv6('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });

  it('拒绝非法 IPv6', () => {
    expect(() => parseIpv6('ff02:::1')).toThrow();
    expect(() => parseIpv6('gg02::1')).toThrow('字符');
  });
});

describe('mapIpv6SolicitedNode', () => {
  it('ff02::1:ff00:1 → 33:33:FF:00:00:01', () => {
    const result = mapIpv6SolicitedNode('ff02::1:ff00:1');
    expect(result.mac).toBe('33:33:FF:00:00:01');
    expect(result.macBytes).toEqual([0x33, 0x33, 0xff, 0x00, 0x00, 0x01]);
  });

  it('ff02::1:ffab:cdef → 33:33:FF:AB:CD:EF', () => {
    expect(mapIpv6SolicitedNode('ff02::1:ffab:cdef').mac).toBe('33:33:FF:AB:CD:EF');
  });

  it('拒绝非 solicited-node 范围', () => {
    expect(() => mapIpv6SolicitedNode('ff02::2')).toThrow('solicited-node');
    expect(() => mapIpv6SolicitedNode('2001:db8::1')).toThrow('solicited-node');
  });
});

describe('formatMac', () => {
  it('输出大写两位 hex 冒号格式', () => {
    expect(formatMac([0x1, 0x0, 0x5e, 0x7f, 0xff, 0xab])).toBe('01:00:5E:7F:FF:AB');
  });
});
