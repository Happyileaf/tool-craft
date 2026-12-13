import type { PowerUnit } from './utils/rfPower';

/** 单位选择器选项（value 与纯函数 PowerUnit 对齐） */
export const UNIT_OPTIONS: ReadonlyArray<{ label: string; value: PowerUnit }> = [
  { label: 'dBm', value: 'dBm' },
  { label: 'dBW', value: 'dBW' },
  { label: 'mW（毫瓦）', value: 'mW' },
  { label: 'W（瓦）', value: 'W' },
];

/** 一键填充的常见发射功率预设 */
export const POWER_PRESETS: ReadonlyArray<{ name: string; value: string; unit: PowerUnit }> = [
  { name: 'Wi-Fi 典型 20 dBm', value: '20', unit: 'dBm' },
  { name: '蓝牙典型 0 dBm', value: '0', unit: 'dBm' },
  { name: '1 W 发射', value: '1', unit: 'W' },
  { name: '微功率 −10 dBm', value: '-10', unit: 'dBm' },
];

/** 级联场景快捷预设（起始 dBm + 各级增益/衰减 dB） */
export const CASCADE_PRESETS: ReadonlyArray<{ name: string; initial: string; steps: string }> = [
  { name: '放大后线缆衰减', initial: '20', steps: '10, -3' },
  { name: '两级低噪放', initial: '-30', steps: '15, 12' },
  { name: '馈线 + 功放 + 滤波器', initial: '0', steps: '-2, 20, -1.5' },
];
