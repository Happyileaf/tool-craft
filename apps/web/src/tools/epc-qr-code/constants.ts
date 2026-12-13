import type { EpcVersion } from './utils/epc';

/** 版本选项 */
export const VERSION_OPTIONS: ReadonlyArray<{ label: string; value: EpcVersion }> = [
  { label: '002（BIC 可选，推荐）', value: '002' },
  { label: '001（BIC 必填，兼容旧 App）', value: '001' },
];

/** 常见 SEPA 用途代码（Purpose） */
export const PURPOSE_OPTIONS: ReadonlyArray<{ label: string; value: string }> = [
  { label: '不指定', value: '' },
  { label: 'SALA 工资', value: 'SALA' },
  { label: 'GDDS 采购货物', value: 'GDDS' },
  { label: 'CHAR 慈善捐款', value: 'CHAR' },
  { label: 'INTC 企业内部转账', value: 'INTC' },
  { label: 'TRPT 交通', value: 'TRPT' },
];
