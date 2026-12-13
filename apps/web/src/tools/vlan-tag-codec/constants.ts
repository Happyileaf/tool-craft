/** 802.1Q VLAN 编解码工具的常量与默认值 */

export type VlanMode = 'build' | 'decode' | 'qinq' | 'frame';

export const DEFAULT_DECODE_INPUT = '81 00 a0 64';

export const DEFAULT_FRAME_INPUT =
  'ff ff ff ff ff ff 00 11 22 33 44 55 81 00 a0 64 08 00 45 00';

/** TPID 下拉选项（value 为数字） */
export const TPID_OPTIONS: { label: string; value: number }[] = [
  { label: '0x8100 C-TAG（802.1Q 客户标签）', value: 0x8100 },
  { label: '0x88A8 S-TAG（802.1ad 运营商标签）', value: 0x88a8 },
  { label: '0x9100 旧 QinQ TPID', value: 0x9100 },
];
