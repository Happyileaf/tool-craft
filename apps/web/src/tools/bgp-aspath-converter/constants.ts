/** 表示法切换选项 */
export const NOTATION_OPTIONS: ReadonlyArray<{ label: string; value: 'asplain' | 'asdot' }> = [
  { label: 'ASPLAIN（纯十进制，如 65546）', value: 'asplain' },
  { label: 'ASDOT（high16.low16，如 1.10）', value: 'asdot' },
];

/** 一键填充的常见 AS_PATH 样例 */
export const PATH_PRESETS: ReadonlyArray<{ name: string; value: string }> = [
  { name: '含 4 字节 ASN 与 AS_SET', value: '65001 65002 {65003 65004} 1.10' },
  { name: '纯 2 字节序列', value: '65001 65002 65010' },
  { name: '仅 4 字节 ASN', value: '1.10 1.11 2.5' },
  { name: 'AS_SET 聚合路径', value: '65001 {65010 65020 65030}' },
];
