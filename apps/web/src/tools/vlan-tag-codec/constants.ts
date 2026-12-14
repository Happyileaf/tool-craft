/** 默认单层标签样例：PCP=5(VO)、DEI=0、VID=100 */
export const DEFAULT_PCP = 5;
export const DEFAULT_DEI = 0;
export const DEFAULT_VID = 100;

/** 默认解析输入：标签 + 标签后 IPv4 EtherType */
export const DEFAULT_HEX = '81 00 A0 64 08 00';

/** 默认以太网帧定位样例（目的/源 MAC 占位 + 单标签 + EtherType） */
export const DEFAULT_FRAME_HEX =
  'FF FF FF FF FF FF 00 11 22 33 44 55 81 00 A0 64 08 00 45 00';

/** QinQ 默认内层样例 */
export const DEFAULT_QINQ_INNER_VID = 300;
export const DEFAULT_QINQ_OUTER_VID = 20;
