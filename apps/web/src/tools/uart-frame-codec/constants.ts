import { PRESET_BAUD_RATES } from './utils/uart';

/** 默认帧参数 */
export const DEFAULT_CONFIG = {
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  baudRate: 9600,
} as const;

/** 数据位可选项 */
export const DATA_BITS_OPTIONS = [5, 6, 7, 8, 9];

/** 校验位选项 */
export const PARITY_OPTIONS: { value: 'none' | 'even' | 'odd' | 'mark' | 'space'; label: string }[] = [
  { value: 'none', label: '无校验 None' },
  { value: 'even', label: '偶校验 Even' },
  { value: 'odd', label: '奇校验 Odd' },
  { value: 'mark', label: 'Mark（恒 1）' },
  { value: 'space', label: 'Space（恒 0）' },
];

/** 停止位选项 */
export const STOP_BITS_OPTIONS = [1, 1.5, 2];

/** 波特率预设 */
export const BAUD_RATE_PRESETS = PRESET_BAUD_RATES;

/** 默认输入文本（构造方向） */
export const DEFAULT_TEXT = 'A';

/** 默认十六进制输入 */
export const DEFAULT_HEX = '55 A5';

/** SVG 波形几何参数 */
export const WAVEFORM = {
  /** 单位位宽（px） */
  bitWidth: 34,
  /** 波形高度（px） */
  height: 120,
  /** 高电平平移 */
  highY: 28,
  /** 低电平平移 */
  lowY: 88,
  /** 左侧留白 */
  paddingLeft: 8,
  /** 采样点半径 */
  sampleRadius: 3,
} as const;

/** 输入模式 */
export type InputMode = 'text' | 'hex';
