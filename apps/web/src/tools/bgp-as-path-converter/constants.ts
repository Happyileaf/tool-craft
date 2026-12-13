/**
 * BGP AS 路径转换器的静态预设与说明文案
 */

/** 默认示例输入 */
export const DEFAULT_AS_PATH = '65001 65002 1.10 { 65003 70000 } 65535';

/** 常见场景预设 */
export const PATH_PRESETS: ReadonlyArray<{ name: string; value: string }> = [
  { name: '纯 2 字节序列', value: '65001 65002 65003' },
  { name: '含 4 字节 ASDOT', value: '65001 1.0 65002' },
  { name: '含 AS_SET 聚合', value: '65001 { 65002 1.10 } 65003' },
  { name: '含 AS_TRANS 23456', value: '65001 65535 65003' },
  { name: '32 位上限演示', value: '65535.65535 4294967295' },
];
