import { describe, expect, it } from 'vitest';
import {
  classifyMulticastScope,
  formatIpv4,
  formatMac,
  isMulticastIp,
  multicastIpToMac,
  multicastMacToIps,
  parseIpv4,
  parseMac,
} from './multicastMac';

describe('parseIpv4 / formatIpv4', () => {
  it('合法地址解析为 32 位整数并可还原', () => {
    expect(parseIpv4('224.0.0.1')).toBe(0xe0000001);
    expect(parseIpv4('239.255.255.255')).toBe(0xefffffff);
    expect(formatIpv4(0xe0000001)).toBe('224.0.0.1');
  });

  it('非法格式与越界八位组返回 null', () => {
    expect(parseIpv4('224.0.0')).toBeNull();
    expect(parseIpv4('224.0.0.256')).toBeNull();
    expect(parseIpv4('a.b.c.d')).toBeNull();
    expect(parseIpv4('224.0.0.1.')).toBeNull();
  });
});

describe('isMulticastIp', () => {
  it('224.0.0.0 – 239.255.255.255 为组播区间', () => {
    expect(isMulticastIp(0xe0000000)).toBe(true);
    expect(isMulticastIp(0xefffffff)).toBe(true);
    expect(isMulticastIp(0xdfffffff)).toBe(false);
    expect(isMulticastIp(0xf0000000)).toBe(false);
  });
});

describe('multicastIpToMac 正向映射固定向量（RFC 1112）', () => {
  it('224.0.0.1 → 01:00:5e:00:00:01（all hosts）', () => {
    const result = multicastIpToMac('224.0.0.1');
    expect(result.error).toBeNull();
    expect(result.value?.macColon).toBe('01:00:5e:00:00:01');
    expect(result.value?.macDash).toBe('01-00-5E-00-00-01');
    expect(result.value?.macCisco).toBe('0100.5e00.0001');
    expect(Array.from(result.value?.macBytes ?? [])).toEqual([0x01, 0x00, 0x5e, 0x00, 0x00, 0x01]);
  });

  it('224.0.0.251 → 01:00:5e:00:00:fb（mDNS）', () => {
    expect(multicastIpToMac('224.0.0.251').value?.macColon).toBe('01:00:5e:00:00:fb');
  });

  it('239.255.255.255 → 01:00:5e:7f:ff:ff（映射窗口上界）', () => {
    expect(multicastIpToMac('239.255.255.255').value?.macColon).toBe('01:00:5e:7f:ff:ff');
  });

  it('高 9 位被丢弃：224.128.0.1 与 232.128.0.1 映射到同一 MAC', () => {
    const a = multicastIpToMac('224.128.0.1').value?.macColon;
    const b = multicastIpToMac('232.128.0.1').value?.macColon;
    expect(a).toBe('01:00:5e:00:00:01');
    expect(a).toBe(b);
  });

  it('非组播单播地址被拒绝', () => {
    const result = multicastIpToMac('192.168.1.1');
    expect(result.value).toBeNull();
    expect(result.error).toContain('不是组播地址');
  });

  it('非法 IPv4 字符串被拒绝', () => {
    expect(multicastIpToMac('10.0.0.999').error).toContain('不是合法');
  });
});

describe('classifyMulticastScope 范围分类', () => {
  it('224.0.0.0/24 识别为本地网络控制', () => {
    expect(classifyMulticastScope(0xe0000001)).toBe('local-network-control');
  });
  it('224.0.1.0/24 识别为互联网络控制', () => {
    expect(classifyMulticastScope(0xe0000101)).toBe('internetwork-control');
  });
  it('232.0.0.0/8 识别为 SST', () => {
    expect(classifyMulticastScope(0xe8000001)).toBe('sst');
  });
  it('239.x 识别为管理限定范围', () => {
    expect(classifyMulticastScope(0xef000001)).toBe('admin-local');
  });
});

describe('parseMac 多写法解析', () => {
  const expected = [0x01, 0x00, 0x5e, 0x00, 0x00, 0xfb];
  it('冒号、连字符、Cisco 点分与裸 hex 等价', () => {
    expect(Array.from(parseMac('01:00:5e:00:00:fb') ?? [])).toEqual(expected);
    expect(Array.from(parseMac('01-00-5E-00-00-FB') ?? [])).toEqual(expected);
    expect(Array.from(parseMac('0100.5e00.00fb') ?? [])).toEqual(expected);
    expect(Array.from(parseMac('01005e0000fb') ?? [])).toEqual(expected);
  });
  it('长度与非法字符返回 null', () => {
    expect(parseMac('01:00:5e:00:00')).toBeNull();
    expect(parseMac('gg:00:5e:00:00:fb')).toBeNull();
    expect(parseMac('0100.5e00.00')).toBeNull();
  });
});

describe('multicastMacToIps 反向映射', () => {
  it('01:00:5e:00:00:01 还原 32 个候选 IP，首尾边界正确', () => {
    const result = multicastMacToIps('01:00:5e:00:00:01');
    expect(result.error).toBeNull();
    expect(result.value?.ambiguityRatio).toBe(32);
    expect(result.value?.candidates).toHaveLength(32);
    expect(result.value?.candidates[0]).toBe('224.0.0.1');
    expect(result.value?.candidates[31]).toBe('239.128.0.1');
    // 全部候选都必须是组播地址
    for (const ip of result.value?.candidates ?? []) {
      expect(isMulticastIp(parseIpv4(ip) ?? 0)).toBe(true);
    }
  });

  it('窗口上界 MAC 01:00:5e:7f:ff:ff 候选末位为 239.255.255.255', () => {
    const result = multicastMacToIps('01-00-5E-7F-FF-FF');
    expect(result.value?.candidates[0]).toBe('224.127.255.255');
    expect(result.value?.candidates[31]).toBe('239.255.255.255');
  });

  it('非组播 OUI 的 MAC 被拒绝', () => {
    const result = multicastMacToIps('00:11:22:33:44:55');
    expect(result.value).toBeNull();
    expect(result.error).toContain('不属于 IPv4 组播映射窗口');
  });

  it('第 4 字节超 0x7f 的 MAC 被拒绝（超出 23 位承载空间）', () => {
    const result = multicastMacToIps('01:00:5e:80:00:01');
    expect(result.value).toBeNull();
    expect(result.error).toContain('不属于 IPv4 组播映射窗口');
  });
});

describe('formatMac', () => {
  it('支持冒号与连字符分隔', () => {
    const bytes = new Uint8Array([0x01, 0x00, 0x5e, 0x7f, 0xff, 0xff]);
    expect(formatMac(bytes, ':')).toBe('01:00:5e:7f:ff:ff');
    expect(formatMac(bytes, '-')).toBe('01-00-5e-7f-ff-ff');
  });
});
