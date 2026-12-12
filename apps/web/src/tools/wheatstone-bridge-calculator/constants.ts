/** 惠斯通电桥工具的默认样例与展示常量 */

/** 默认等臂电桥参数（Ω） */
export const DEFAULT_BRIDGE = {
  r1: 1000,
  r2: 1000,
  r3: 1000,
  r4: 1000,
} as const;

/** 默认激励电压（V） */
export const DEFAULT_VSOURCE = 5;

/** 单臂微变分析的默认变化序列（分数） */
export const DEFAULT_DELTA_FRACTIONS = [0.001, 0.005, 0.01, 0.05, 0.1] as const;
