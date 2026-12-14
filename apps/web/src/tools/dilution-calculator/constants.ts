/**
 * 溶液稀释与浓度换算计算器工具内常量
 */

/** C₁V₁=C₂V₂ 中待求的量 */
export enum DilutionUnknownEnum {
  /** 初始浓度 C₁ */
  C1 = 'c1',
  /** 初始体积 V₁ */
  V1 = 'v1',
  /** 终浓度 C₂ */
  C2 = 'c2',
  /** 终体积 V₂ */
  V2 = 'v2',
}

/** 待求量中文标签 */
export const DILUTION_UNKNOWN_LABELS: Record<DilutionUnknownEnum, string> = {
  [DilutionUnknownEnum.C1]: '求初始浓度 C₁',
  [DilutionUnknownEnum.V1]: '求初始体积 V₁',
  [DilutionUnknownEnum.C2]: '求终浓度 C₂',
  [DilutionUnknownEnum.V2]: '求终体积 V₂',
};

/** 模块 A 默认输入（与测试锚点一致：C1=10, V1=25, C2=1, 求 V2=250） */
export const DEFAULT_C1 = '10';
export const DEFAULT_V1 = '25';
export const DEFAULT_C2 = '1';
export const DEFAULT_V2 = '250';

/** 模块 B 默认输入数值（1 mol/L NaOH，M=40，ρ=1.0 g/mL） */
export const DEFAULT_CONCENTRATION_VALUE = '1';
export const DEFAULT_MOLAR_MASS = '40';
export const DEFAULT_DENSITY = '1.0';

/** 模块 B 输入浓度单位 key */
export enum ConcentrationUnitEnum {
  /** 摩尔浓度 mol/L */
  MOL_PER_LITER = 'molL',
  /** 质量浓度 g/L */
  GRAM_PER_LITER = 'gL',
  /** 毫克每毫升 mg/mL（数值与 g/L 相等） */
  MG_PER_ML = 'mgmL',
  /** 微克每微升 μg/μL（数值与 g/L 相等） */
  UG_PER_UL = 'ugul',
  /** 质量百分比 %(w/w)，依赖密度 */
  WEIGHT_PERCENT = 'ww',
  /** ppm（稀水溶液近似，1 mg/L ≈ 1 ppm） */
  PPM = 'ppm',
}

/** 浓度单位展示信息 */
export interface ConcentrationUnitMeta {
  /** 单位标识 */
  key: ConcentrationUnitEnum;
  /** 中文名称与符号 */
  label: string;
  /** 计算该单位是否依赖摩尔质量 M */
  needsMolarMass: boolean;
  /** 计算该单位是否依赖密度 ρ */
  needsDensity: boolean;
}

/** 全部输出单位的定义与依赖声明，顺序即对照表展示顺序 */
export const CONCENTRATION_UNITS: ConcentrationUnitMeta[] = [
  { key: ConcentrationUnitEnum.MOL_PER_LITER, label: '摩尔浓度 mol/L', needsMolarMass: false, needsDensity: false },
  { key: ConcentrationUnitEnum.GRAM_PER_LITER, label: '质量浓度 g/L', needsMolarMass: true, needsDensity: false },
  { key: ConcentrationUnitEnum.MG_PER_ML, label: '毫克/毫升 mg/mL', needsMolarMass: true, needsDensity: false },
  { key: ConcentrationUnitEnum.UG_PER_UL, label: '微克/微升 μg/μL', needsMolarMass: true, needsDensity: false },
  { key: ConcentrationUnitEnum.WEIGHT_PERCENT, label: '质量百分比 %(w/w)', needsMolarMass: true, needsDensity: true },
  { key: ConcentrationUnitEnum.PPM, label: 'ppm（稀水溶液近似）', needsMolarMass: true, needsDensity: false },
];

/** 模块 C 系列稀释默认输入（C0=1000, factor=10, n=3） */
export const DEFAULT_C0 = '1000';
export const DEFAULT_FACTOR = '10';
export const DEFAULT_STEPS = '3';

/** 系列稀释允许的最大级数 */
export const MAX_SERIAL_STEPS = 20;

/** 展示时保留的最大小数位数 */
export const MAX_DISPLAY_DECIMALS = 10;
