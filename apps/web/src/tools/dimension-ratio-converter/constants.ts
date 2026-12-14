/**
 * 无量纲浓度与比率单位换算工具内常量
 */

/**
 * 比率单位定义；factor 为「1 个该单位」对应的无量纲小数值（10 的幂次）
 */
export interface RatioUnit {
  /** 单位标识 */
  key: string;
  /** 中文名称 */
  label: string;
  /** 英文符号 */
  symbol: string;
  /** 1 个该单位对应的比率小数，如 ppm = 10^-6 */
  factor: number;
}

/** 支持的全部无量纲比率单位，按量级从大到小排列 */
export const RATIO_UNITS: RatioUnit[] = [
  { key: 'percent', label: '百分比 %', symbol: '%', factor: 1e-2 },
  { key: 'permille', label: '千分比 ‰', symbol: '‰', factor: 1e-3 },
  { key: 'bp', label: '基点 bp', symbol: 'bp', factor: 1e-4 },
  { key: 'ppm', label: '百万分率 ppm', symbol: 'ppm', factor: 1e-6 },
  { key: 'ppb', label: '十亿分率 ppb', symbol: 'ppb', factor: 1e-9 },
  { key: 'ppt', label: '万亿分率 ppt', symbol: 'ppt', factor: 1e-12 },
];

/** 默认输入数值 */
export const DEFAULT_VALUE = '1';

/** 默认输入单位 key */
export const DEFAULT_UNIT = 'percent';

/** 默认推导用总量（单位由总量单位选择器决定） */
export const DEFAULT_TOTAL = '1';

/** 总量单位定义；factor 为与该模式基准单位（质量→克、体积→升）的换算因子 */
export interface TotalUnit {
  key: string;
  label: string;
  factor: number;
}

/** 质量单位：factor 为与克的换算因子 */
export const MASS_UNITS: TotalUnit[] = [
  { key: 'kg', label: '千克 kg', factor: 1000 },
  { key: 'g', label: '克 g', factor: 1 },
  { key: 'mg', label: '毫克 mg', factor: 1e-3 },
  { key: 't', label: '吨 t', factor: 1e6 },
];

/** 体积单位：factor 为与升的换算因子 */
export const VOLUME_UNITS: TotalUnit[] = [
  { key: 'L', label: '升 L', factor: 1 },
  { key: 'mL', label: '毫升 mL', factor: 1e-3 },
  { key: 'm3', label: '立方米 m³', factor: 1000 },
];

/** 展示时保留的最大有效小数位数 */
export const MAX_DISPLAY_DECIMALS = 12;
