/**
 * 射频功率单位换算器的静态选项与说明文案
 */
import type { PowerUnit } from './utils/rfPower';
import { ALL_UNITS, UNIT_LABELS } from './utils/rfPower';

/** 单位下拉选项，顺序与 ALL_UNITS 保持一致 */
export const UNIT_OPTIONS: ReadonlyArray<{ label: string; value: PowerUnit }> = ALL_UNITS.map(
  (unit) => ({ label: UNIT_LABELS[unit], value: unit }),
);

/** 常见射频功率预设，便于一键填充 */
export const POWER_PRESETS: ReadonlyArray<{ name: string; value: string; unit: PowerUnit }> = [
  { name: '蓝牙 Beacon 0 dBm', value: '0', unit: 'dBm' },
  { name: 'Wi-Fi 手机发射 15 dBm', value: '15', unit: 'dBm' },
  { name: '手持电台 5 W', value: '5', unit: 'W' },
  { name: '基站 43 dBm（20 W）', value: '43', unit: 'dBm' },
  { name: '微弱接收信号 −70 dBm', value: '-70', unit: 'dBm' },
];
