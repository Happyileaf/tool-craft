import {
  calculateAwg,
  formatAwg,
  MAX_AWG,
  MIN_AWG,
} from '../awg-wire-calculator/utils/awg';
import type {
  CalculationMode,
  ConductorMaterial,
  PhaseSystem,
  StandardSize,
  WorkingTemperature,
} from './utils/voltage';

/** 相制选项；k 为回路长度系数 */
export const SYSTEM_OPTIONS: ReadonlyArray<{
  value: PhaseSystem;
  label: string;
  shortLabel: string;
  k: number;
}> = [
  { value: 'dc', label: 'DC 直流', shortLabel: 'DC', k: 2 },
  { value: 'single', label: '单相 AC', shortLabel: '单相', k: 2 },
  { value: 'three', label: '三相 AC', shortLabel: '三相', k: Math.sqrt(3) },
];

/** 导体材料参数，电阻率单位为 Ω·mm²/m */
export const MATERIAL_OPTIONS: ReadonlyArray<{
  value: ConductorMaterial;
  label: string;
  symbol: string;
  rho20: number;
  temperatureAlpha: number;
}> = [
  {
    value: 'copper',
    label: '铜 Cu',
    symbol: 'Cu',
    rho20: 0.017241,
    temperatureAlpha: 0.00393,
  },
  {
    value: 'aluminum',
    label: '铝 Al',
    symbol: 'Al',
    rho20: 0.028264,
    temperatureAlpha: 0.00403,
  },
];

/** 首版提供的工作温度；20°C 为基准温度 */
export const TEMPERATURE_OPTIONS: ReadonlyArray<{
  value: WorkingTemperature;
  label: string;
}> = [
  { value: 20, label: '20°C（基准）' },
  { value: 75, label: '75°C（高温）' },
  { value: 90, label: '90°C（高温）' },
];

/** 计算模式 */
export const MODE_OPTIONS: ReadonlyArray<{
  value: CalculationMode;
  label: string;
  description: string;
}> = [
  {
    value: 'voltage',
    label: '已知截面求压降',
    description: '按给定截面、单向长度和负载电流计算压降与末端电压。',
  },
  {
    value: 'area',
    label: '求最小截面积',
    description: '在给定允许压降百分比下求理论最小截面，并给出标准规格建议。',
  },
  {
    value: 'length',
    label: '求最大长度',
    description: '在给定截面和允许压降百分比下求最大单向敷设长度。',
  },
];

/** 常用公制截面，按面积升序排列；仅用于满足条件的最小规格建议 */
export const COMMON_METRIC_SIZES: StandardSize[] = [
  0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185,
  240, 300, 400, 500, 630,
].map((areaMm2) => ({
  kind: 'metric',
  areaMm2,
  label: `${areaMm2} mm²`,
}));

/**
 * 复用 AWG 工具的几何换算。这里只取其标准截面积，不使用仅适用于铜的电阻结果；
 * 最终电阻统一由本目录的材料电阻率和温度系数计算。
 */
export const STANDARD_AWG_SIZES: StandardSize[] = [];

for (let awg = MIN_AWG; awg <= MAX_AWG; awg += 1) {
  const gaugeInput = awg < 0 ? `${1 - awg}/0` : String(awg);
  const result = calculateAwg(gaugeInput);
  if (result.ok && result.areaMm2 !== null) {
    STANDARD_AWG_SIZES.push({
      kind: 'awg',
      awg,
      areaMm2: result.areaMm2,
      label: formatAwg(awg),
    });
  }
}

STANDARD_AWG_SIZES.sort((a, b) => a.areaMm2 - b.areaMm2);

/** 表单初始值：24 V、10 A、10 m、6 mm²，75°C 铜 */
export const DEFAULT_FORM_VALUES = {
  system: 'dc' as PhaseSystem,
  material: 'copper' as ConductorMaterial,
  temperature: 75 as WorkingTemperature,
  voltageV: '24',
  currentA: '10',
  lengthM: '10',
  areaMm2: '6',
  maxDropPercent: '3',
};

/** 常用允许压降快捷值，不代表所有地区的强制规范 */
export const DROP_PERCENT_PRESETS = [3, 5] as const;
