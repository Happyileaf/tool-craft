/**
 * IPv4 组播 → 以太网 MAC 映射工具的静态预设与说明文案
 */

/** 正向映射示例预设 */
export const FORWARD_PRESETS: ReadonlyArray<{ name: string; ip: string }> = [
  { name: 'All Hosts 224.0.0.1', ip: '224.0.0.1' },
  { name: 'All Routers 224.0.0.2', ip: '224.0.0.2' },
  { name: 'OSPF 224.0.0.5', ip: '224.0.0.5' },
  { name: 'mDNS 224.0.0.251', ip: '224.0.0.251' },
  { name: 'SSDP 239.255.255.250', ip: '239.255.255.250' },
];

/** 反向映射示例预设 */
export const REVERSE_PRESETS: ReadonlyArray<{ name: string; mac: string }> = [
  { name: 'All Hosts MAC', mac: '01:00:5e:00:00:01' },
  { name: 'mDNS MAC', mac: '01:00:5e:00:00:fb' },
  { name: '窗口上界', mac: '01:00:5e:7f:ff:ff' },
];

/** 默认输入 */
export const DEFAULT_IP = '224.0.0.1';
export const DEFAULT_MAC = '01:00:5e:00:00:01';
