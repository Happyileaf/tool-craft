/**
 * 定积分数值计算器常量
 */
import type { IntegrationMethod } from './utils/integration';

/** 求积方法选项（值与 utils/integration 的方法标识一致） */
export interface MethodOption {
  value: IntegrationMethod;
  label: string;
  hint: string;
}

export const METHOD_OPTIONS: readonly MethodOption[] = [
  { value: 'trapezoidal', label: '复合梯形法', hint: 'O(h²)，分段线性近似，稳健通用' },
  { value: 'simpson', label: '复合 Simpson 1/3', hint: 'O(h⁴)，需偶数段，抛物线近似' },
  { value: 'simpson38', label: '复合 Simpson 3/8', hint: 'O(h⁴)，需 3 的倍数段' },
  { value: 'adaptive', label: '自适应 Simpson', hint: '按容差自动细分，效率与精度兼顾' },
  { value: 'gauss5', label: '5 点 Gauss–Legendre', hint: '9 次多项式精确，光滑函数高精度' },
];

/** 默认子区间数 */
export const DEFAULT_INTERVALS = 24;

/** 自适应法默认容差 */
export const DEFAULT_TOLERANCE = 1e-9;

/** 子区间数允许范围 */
export const MIN_INTERVALS = 2;
export const MAX_INTERVALS = 1000;

/** 一键示例 */
export interface IntegralExample {
  key: string;
  label: string;
  expression: string;
  lower: number;
  upper: number;
  /** 解析解或高精度参考值，用于结果对照 */
  analytical: string;
}

export const EXAMPLES: readonly IntegralExample[] = [
  { key: 'x2', label: '∫₀¹ x² dx', expression: 'x^2', lower: 0, upper: 1, analytical: '1/3 ≈ 0.3333333' },
  { key: 'sin', label: '∫₀^π sin(x) dx', expression: 'sin(x)', lower: 0, upper: Math.PI, analytical: '2' },
  { key: 'exp', label: '∫₀² eˣ dx', expression: 'exp(x)', lower: 0, upper: 2, analytical: 'e² − 1 ≈ 6.389056' },
  {
    key: 'rational',
    label: '∫₀¹ 4/(1+x²) dx',
    expression: '4 / (1 + x^2)',
    lower: 0,
    upper: 1,
    analytical: 'π ≈ 3.1415927',
  },
];
