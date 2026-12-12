/** NTC 热敏电阻工具的默认参数与范围常量 */

/** 默认 B 模型参数：常见 10kΩ NTC，B25/100 = 3950K */
export const DEFAULT_B_PARAMS = {
  r0: 10000,
  b: 3950,
  t0Celsius: 25,
} as const;

/**
 * 默认 Steinhart-Hart 系数（典型 10kΩ NTC 量纲，K⁻¹）
 *
 * 由 -20/25/100℃ 三点经 fitSteinhartHart 反推的代表性数量级，
 * 实际使用应以数据手册三点标定值替换。
 */
export const DEFAULT_SH_PARAMS = {
  a: 1.125308852122e-3,
  b: 2.34711863267e-4,
  c: 8.5663516e-8,
} as const;

/** 分压电路默认值：10kΩ 上拉、3.3V 激励 */
export const DEFAULT_DIVIDER = {
  pullUp: 10000,
  vSource: 3.3,
  vMeasured: 1.65,
} as const;

/** 默认 R-T 对照表区间与步长（℃） */
export const DEFAULT_TABLE = {
  start: -20,
  end: 120,
  step: 10,
} as const;

/** 阻值格式化档位 */
export const RESISTANCE_UNITS = [
  { threshold: 1e6, suffix: 'MΩ', factor: 1e-6 },
  { threshold: 1e3, suffix: 'kΩ', factor: 1e-3 },
  { threshold: 1, suffix: 'Ω', factor: 1 },
] as const;

/**
 * 按量级格式化阻值
 *
 * @param ohms - 阻值（Ω）
 * @returns 带单位字符串
 */
export function formatResistance(ohms: number): string {
  for (const unit of RESISTANCE_UNITS) {
    if (ohms >= unit.threshold) {
      return `${(ohms * unit.factor).toPrecision(5)} ${unit.suffix}`;
    }
  }
  return `${ohms.toPrecision(5)} Ω`;
}
