/**
 * 贝叶斯定理概率更新计算器常量
 */

/** 计算模式 */
export type BayesMode = 'single' | 'multi';

/** 单假设模式一键示例（经典医学检测，体现基础概率忽略） */
export interface SingleExample {
  key: string;
  label: string;
  prior: number;
  truePositive: number;
  falsePositive: number;
}

export const SINGLE_EXAMPLES: readonly SingleExample[] = [
  {
    key: 'medical',
    label: '罕见病检测（1% 患病 / 99% 灵敏 / 5% 假阳）',
    prior: 0.01,
    truePositive: 0.99,
    falsePositive: 0.05,
  },
  {
    key: 'spam',
    label: '垃圾邮件过滤（30% 垃圾 / 95% 命中 / 10% 误判）',
    prior: 0.3,
    truePositive: 0.95,
    falsePositive: 0.1,
  },
];

/** 多假设模式初始假设 */
export const DEFAULT_MULTI_HYPOTHESES = [
  { label: 'H1', prior: 0.5, likelihood: 0.2 },
  { label: 'H2', prior: 0.3, likelihood: 0.7 },
  { label: 'H3', prior: 0.2, likelihood: 0.4 },
];

/** 多假设模式允许的最大假设条数 */
export const MAX_HYPOTHESES = 8;

/** 概率以百分比展示时的小数位 */
export const PERCENT_DIGITS = 2;
