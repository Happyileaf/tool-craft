import { describe, it, expect } from 'vitest';
import {
  extractLow23,
  formatIpv4,
  isMulticast,
  mapIpToMac,
  mapMacToIp,
  parseIpv4,
  parseMac,
} from './multicastMac';

describe('parseIpv4 / formatIpv4', () => {
  it('解析合法地址', () => {
    expect(parseIpv4('224.0.0.1')).toBe(0xe0000001);
    expect(parseIpv4(' 239.255.255.255 ')).toBe(0xefffffff);
  });

  it('段数错误或越界返回 null', () => {
    expect(parseIpv4('224.0.0')).toBeNull();
    expect(parseIpv4('224.0.0.256')).toBeNull();
    expect(parseIpv4('a.b.c.d')).toBeNull();
    expect(parseIpv4('224.0.0.1.5')).toBeNull();
  });

  it('格式化往返一致', () => {
    expect(formatIpv4(parseIpv4('232.10.20.30')!)).toBe('232.10.20.30');
  });
});

describe('isMulticast Class D 范围', () => {
  it('边界判定正确', () => {
    expect(isMulticast(parseIpv4('223.255.255.255')!)).toBe(false);
    expect(isMulticast(parseIpv4('224.0.0.0')!)).toBe(true);
    expect(isMulticast(parseIpv4('239.255.255.255')!)).toBe(true);
    expect(isMulticast(parseIpv4('240.0.0.0')!)).toBe(false);
  });

  it('低 23 位提取', () => {
    expect(extractLow23(parseIpv4('224.0.0.1')!)).toBe(1);
    expect(extractLow23(parseIpv4('232.10.20.30')!)).toBe((10 << 16) | (20 << 8) | 30);
  });
});

describe('mapIpToMac 正向映射 RFC 1112', () => {
  it('All Hosts 224.0.0.1 → 01:00:5e:00:00:01', () => {
    const result = mapIpToMac('224.0.0.1');
    expect(result.errors).toEqual([]);
    expect(result.mac).toBe('01:00:5e:00:00:01');
    expect(result.isLocalNetworkControl).toBe(true);
  });

  it('All OSPF Routers 224.0.0.5 → 01:00:5e:00:00:05', () => {
    expect(mapIpToMac('224.0.0.5').mac).toBe('01:00:5e:00:00:05');
  });

  it('232.10.20.30 → 01:00:5e:0a:14:1e', () => {
    const result = mapIpToMac('232.10.20.30');
    expect(result.mac).toBe('01:00:5e:0a:14:1e');
    expect(result.isLocalNetworkControl).toBe(false);
  });

  it('第 4 字节最高位被丢弃：224.128.0.1 与 224.0.0.1 同 MAC', () => {
    expect(mapIpToMac('224.128.0.1').mac).toBe('01:00:5e:00:00:01');
  });

  it('非组播与非法地址报错', () => {
    expect(mapIpToMac('192.168.0.1').errors.length).toBeGreaterThan(0);
    expect(mapIpToMac('not-an-ip').errors.length).toBeGreaterThan(0);
  });
});

describe('parseMac 多格式解析', () => {
  it('冒号、连字符、Cisco 点分与裸十六进制等价', () => {
    expect(parseMac('01:00:5e:00:00:01')).toEqual([1, 0, 94, 0, 0, 1]);
    expect(parseMac('01-00-5e-00-00-01')).toEqual([1, 0, 94, 0, 0, 1]);
    expect(parseMac('0100.5e00.0001')).toEqual([1, 0, 94, 0, 0, 1]);
    expect(parseMac('01005e000001')).toEqual([1, 0, 94, 0, 0, 1]);
  });

  it('非法 MAC 返回 null', () => {
    expect(parseMac('01:00:5e:00:00')).toBeNull();
    expect(parseMac('zz:00:5e:00:00:01')).toBeNull();
    expect(parseMac('0100.5e00.01')).toBeNull();
  });
});

describe('mapMacToIp 反向映射与歧义', () => {
  it('01:00:5e:00:00:01 反解出 32 个 IP', () => {
    const result = mapMacToIp('01:00:5e:00:00:01');
    expect(result.valid).toBe(true);
    expect(result.ips).toHaveLength(32);
    expect(result.ips[0]).toBe('224.0.0.1');
    expect(result.ips[31]).toBe('239.128.0.1');
  });

  it('01:00:5e:0a:14:1e 块起点为 224.10.20.30 且含 232.10.20.30', () => {
    const result = mapMacToIp('01:00:5e:0a:14:1e');
    expect(result.blockBase).toBe('224.10.20.30');
    expect(result.ips[0]).toBe('224.10.20.30');
    expect(result.ips).toContain('232.10.20.30');
    expect(result.ips[31]).toBe('239.138.20.30');
  });

  it('正反往返一致（取反向首块 IP 再正向映射回同一 MAC）', () => {
    const reverse = mapMacToIp('01:00:5e:0a:14:1e');
    const forward = mapIpToMac(reverse.ips[7]!);
    expect(forward.mac).toBe('01:00:5e:0a:14:1e');
  });

  it('非组播 OUI 与第 4 字节高位为 1 均拒绝', () => {
    expect(mapMacToIp('02:00:5e:00:00:01').valid).toBe(false);
    expect(mapMacToIp('01:00:5e:80:00:01').valid).toBe(false);
    expect(mapMacToIp('garbage').errors.length).toBeGreaterThan(0);
  });
});
