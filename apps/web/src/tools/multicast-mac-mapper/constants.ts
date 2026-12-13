/** 知名 IPv4 组播地址预设（RFC 1112 / 5771 等常见保留组） */
export const MULTICAST_PRESETS: ReadonlyArray<{ name: string; ip: string }> = [
  { name: 'All Hosts（本网段所有主机）', ip: '224.0.0.1' },
  { name: 'All Routers', ip: '224.0.0.2' },
  { name: 'All OSPF Routers', ip: '224.0.0.5' },
  { name: 'All PIM Routers', ip: '224.0.0.13' },
  { name: 'mDNS', ip: '224.0.0.251' },
  { name: 'SSM 示例组', ip: '232.10.20.30' },
];
