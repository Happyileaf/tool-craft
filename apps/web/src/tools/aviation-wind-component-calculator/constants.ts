/**
 * 航空起降风分量计算器常量
 */

/** 风速单位：kt 节 / kmh 千米每小时 / ms 米每秒 */
export type WindSpeedUnit = 'kt' | 'kmh' | 'ms';

export interface SpeedUnitOption {
  unit: WindSpeedUnit;
  label: string;
  /** 1 个该单位对应的节（kt）数，即 kt = value × factor */
  factor: number;
}

/** 1 节 = 1.852 km/h */
export const KMH_PER_KT = 1.852;

/** 1 节 = 1852/3600 m/s ≈ 0.514444 m/s */
export const MS_PER_KT = 1852 / 3600;

/** 风速允许的输入单位，基准单位为节（kt） */
export const WIND_SPEED_UNITS: SpeedUnitOption[] = [
  { unit: 'kt', label: 'kt（节）', factor: 1 },
  { unit: 'kmh', label: 'km/h', factor: 1 / KMH_PER_KT },
  { unit: 'ms', label: 'm/s', factor: 1 / MS_PER_KT },
];

/** 航向 / 风向合法范围（度） */
export const HEADING_RANGE = { min: 0, max: 359 } as const;

/** 常用演示级侧风限制默认值（干燥跑道，kt），仅作参考，不代表具体机型手册值 */
export const DEFAULT_CROSSWIND_LIMIT_KT = 38;

/** 示例预设 */
export interface WindPreset {
  name: string;
  runwayHeading: number;
  windDirection: number;
  windSpeed: number;
  unit: WindSpeedUnit;
  limitEnabled: boolean;
  crosswindLimit: number | null;
}

export const WIND_PRESETS: WindPreset[] = [
  {
    name: '09 跑道 · 090° 顶风 20 kt',
    runwayHeading: 90,
    windDirection: 90,
    windSpeed: 20,
    unit: 'kt',
    limitEnabled: false,
    crosswindLimit: null,
  },
  {
    name: '09 跑道 · 000° 正侧风 20 kt',
    runwayHeading: 90,
    windDirection: 0,
    windSpeed: 20,
    unit: 'kt',
    limitEnabled: false,
    crosswindLimit: null,
  },
  {
    name: '09 跑道 · 270° 顺风（反向 27 变顶风）',
    runwayHeading: 90,
    windDirection: 270,
    windSpeed: 20,
    unit: 'kt',
    limitEnabled: false,
    crosswindLimit: null,
  },
  {
    name: '18 跑道 · 270° 侧风 40 km/h（限制 30）',
    runwayHeading: 180,
    windDirection: 270,
    windSpeed: 40,
    unit: 'kmh',
    limitEnabled: true,
    crosswindLimit: 30,
  },
];
