/**
 * 射频功率单位换算与级联链路计算的纯函数实现。
 *
 * 内部统一以毫瓦（mW）为基准单位：
 * - dBm = 10·log10(P_mW)
 * - dBW = dBm − 30
 * 全部为确定性对数 / 指数运算，浏览器本地完成、零依赖。
 */

/** 支持的绝对功率单位 */
export type PowerUnit = 'dBm' | 'dBW' | 'W' | 'mW' | 'uW';

/** 单位元数据：展示名与换算到 mW / 从 mW 派生的函数 */
export interface UnitMeta {
  unit: PowerUnit;
  label: string;
  description: string;
}

export const POWER_UNITS: UnitMeta[] = [
  { unit: 'dBm', label: 'dBm', description: '相对 1 mW 的分贝值（10·log₁₀）' },
  { unit: 'dBW', label: 'dBW', description: '相对 1 W 的分贝值，dBW = dBm − 30' },
  { unit: 'W', label: 'W（瓦）', description: '线性功率，1 W = 1000 mW' },
  { unit: 'mW', label: 'mW（毫瓦）', description: '基准线性单位，0 dBm = 1 mW' },
  { unit: 'uW', label: 'μW（微瓦）', description: '线性功率，1 mW = 1000 μW' },
];

/**
 * 把给定单位的功率值归一化为毫瓦。
 *
 * @param value - 功率数值（线性单位必须为正）
 * @param unit - 输入单位
 * @returns 毫瓦值
 */
export function toMilliwatts(value: number, unit: PowerUnit): number {
  if (!Number.isFinite(value)) {
    throw new Error('请输入有效的数字');
  }
  switch (unit) {
    case 'dBm':
      return 10 ** (value / 10);
    case 'dBW':
      return 10 ** ((value + 30) / 10);
    case 'W':
      if (value <= 0) {
        throw new Error('线性功率必须为正数（W > 0）');
      }
      return value * 1000;
    case 'mW':
      if (value <= 0) {
        throw new Error('线性功率必须为正数（mW > 0）');
      }
      return value;
    case 'uW':
      if (value <= 0) {
        throw new Error('线性功率必须为正数（μW > 0）');
      }
      return value / 1000;
    default: {
      const exhaustive: never = unit;
      throw new Error(`不支持的单位：${String(exhaustive)}`);
    }
  }
}

/**
 * 由毫瓦值派生指定单位的功率。
 */
export function fromMilliwatts(milliwatts: number, unit: PowerUnit): number {
  switch (unit) {
    case 'dBm':
      return 10 * Math.log10(milliwatts);
    case 'dBW':
      return 10 * Math.log10(milliwatts) - 30;
    case 'W':
      return milliwatts / 1000;
    case 'mW':
      return milliwatts;
    case 'uW':
      return milliwatts * 1000;
    default: {
      const exhaustive: never = unit;
      throw new Error(`不支持的单位：${String(exhaustive)}`);
    }
  }
}

/** 单个单位的换算结果 */
export interface PowerResult {
  unit: PowerUnit;
  label: string;
  value: number;
  /** 供界面展示的定宽字符串 */
  display: string;
}

/**
 * 一次性算出全部五种单位的换算结果。
 */
export function convertPower(value: number, unit: PowerUnit): PowerResult[] {
  const milliwatts = toMilliwatts(value, unit);
  return POWER_UNITS.map((meta) => {
    const converted = fromMilliwatts(milliwatts, meta.unit);
    return {
      unit: meta.unit,
      label: meta.label,
      value: converted,
      display: formatPower(converted, meta.unit),
    };
  });
}

/**
 * 展示格式化：对数单位保留 4 位小数、线性单位保留 6 位有效数字，去掉多余尾零。
 */
export function formatPower(value: number, unit: PowerUnit): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  if (unit === 'dBm' || unit === 'dBW') {
    const rounded = Number(value.toFixed(4));
    return String(rounded);
  }
  // 线性单位：极大 / 极小数用科学计数法，中间区段用紧凑定点
  if (Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-4)) {
    return value.toExponential(4);
  }
  const rounded = Number(value.toPrecision(6));
  return String(rounded);
}

/** 级联链路中一级的输入 / 输出 */
export interface CascadeStage {
  /** 该级增益（dB），损耗填负数 */
  gainDb: number;
  /** 输入功率（dBm） */
  inputDbm: number;
  /** 输出功率（dBm） */
  outputDbm: number;
  /** 输出功率（mW） */
  outputMw: number;
  /** 截至该级的累计增益（dB） */
  cumulativeDb: number;
}

/**
 * 计算级联增益 / 损耗链：起始功率（dBm）依次叠加各级 dB 值。
 *
 * @param startDbm - 起始输入功率（dBm）
 * @param gainsDb - 各级增益 / 损耗（dB，损耗为负）
 */
export function computeCascade(startDbm: number, gainsDb: number[]): CascadeStage[] {
  if (!Number.isFinite(startDbm)) {
    throw new Error('起始功率必须为有效数字');
  }
  let currentDbm = startDbm;
  let cumulative = 0;
  return gainsDb.map((gain, index) => {
    if (!Number.isFinite(gain)) {
      throw new Error(`第 ${index + 1} 级增益必须为有效数字`);
    }
    const inputDbm = currentDbm;
    const outputDbm = inputDbm + gain;
    cumulative += gain;
    currentDbm = outputDbm;
    return {
      gainDb: gain,
      inputDbm,
      outputDbm,
      outputMw: fromMilliwatts(toMilliwatts(outputDbm, 'dBm'), 'mW'),
      cumulativeDb: cumulative,
    };
  });
}

/** 反射 / 驻波换算结果 */
export interface ReflectionResult {
  /** 回波损耗（dB） */
  returnLossDb: number;
  /** 电压反射系数 Γ（幅值，0–1） */
  reflectionCoefficient: number;
  /** 电压驻波比 VSWR（≥1） */
  vswr: number;
  /** 反射功率比例 Γ²（0–1） */
  reflectedPowerRatio: number;
  /** 反射功率百分比展示 */
  reflectedPercent: string;
}

/**
 * 由回波损耗 RL（dB）计算反射系数、VSWR 与反射功率比例。
 *
 * Γ = 10^(−RL/20)，VSWR = (1+Γ)/(1−Γ)，反射比例 = Γ²。
 */
export function computeReflection(returnLossDb: number): ReflectionResult {
  if (!Number.isFinite(returnLossDb)) {
    throw new Error('回波损耗必须为有效数字');
  }
  if (returnLossDb < 0) {
    throw new Error('回波损耗 RL 必须 ≥ 0 dB');
  }
  const gamma = 10 ** (-returnLossDb / 20);
  const ratio = gamma ** 2;
  return {
    returnLossDb,
    reflectionCoefficient: gamma,
    vswr: (1 + gamma) / (1 - gamma),
    reflectedPowerRatio: ratio,
    reflectedPercent: `${(ratio * 100).toPrecision(3)}%`,
  };
}
