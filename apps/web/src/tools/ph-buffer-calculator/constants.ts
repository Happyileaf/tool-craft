/**
 * 水溶液 pH 与缓冲溶液计算器常量
 */

/** 计算模式 */
export type PhMode =
  | 'strong-acid'
  | 'strong-base'
  | 'weak-acid'
  | 'weak-base'
  | 'buffer'
  | 'titration';

export interface ModeOption {
  value: PhMode;
  label: string;
}

export const MODE_OPTIONS: readonly ModeOption[] = [
  { value: 'strong-acid', label: '强酸' },
  { value: 'strong-base', label: '强碱' },
  { value: 'weak-acid', label: '弱酸' },
  { value: 'weak-base', label: '弱碱' },
  { value: 'buffer', label: '缓冲溶液 (H-H)' },
  { value: 'titration', label: '滴定当量点' },
];

/** 常见弱酸 pKa 快速填充（25 ℃ 近似值） */
export const COMMON_PKA: readonly { name: string; pKa: number }[] = [
  { name: '醋酸 CH₃COOH', pKa: 4.76 },
  { name: '甲酸 HCOOH', pKa: 3.75 },
  { name: '次氯酸 HClO', pKa: 7.54 },
  { name: '铵根 NH₄⁺', pKa: 9.25 },
];

/** pH 酸碱性分档 */
export function classifyPh(ph: number): { label: string; color: string } {
  if (ph < 6.5) {
    return { label: '酸性', color: '#f5222d' };
  }
  if (ph <= 7.5) {
    return { label: '近中性', color: '#52c41a' };
  }
  return { label: '碱性', color: '#1677ff' };
}
