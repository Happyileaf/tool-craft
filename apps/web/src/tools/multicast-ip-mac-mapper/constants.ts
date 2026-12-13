/** 组播 IP → MAC 映射工具的常量与默认值 */

export type MappingMode = 'ipv4-forward' | 'mac-reverse' | 'ipv6-solicited';

export const DEFAULT_IPV4_INPUT = '224.0.0.1';

export const DEFAULT_MAC_INPUT = '01:00:5E:00:00:01';

export const DEFAULT_IPV6_INPUT = 'ff02::1:ff00:1';
