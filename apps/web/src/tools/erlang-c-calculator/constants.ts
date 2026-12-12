/**
 * Erlang C 呼叫中心计算器的静态选项与默认值
 */

/** 计算模式选项 */
export const MODE_OPTIONS: ReadonlyArray<{ label: string; value: 'forward' | 'agents' }> = [
  { label: '服务水平正算（已知坐席数）', value: 'forward' },
  { label: '坐席数反算（目标服务水平）', value: 'agents' },
];

/** 常用服务水平目标快捷值 */
export const SL_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '80/20', value: 0.8 },
  { label: '85/20', value: 0.85 },
  { label: '90/20', value: 0.9 },
  { label: '95/20', value: 0.95 },
];

/** 灵敏度对照表最大坐席数上限 */
export const MAX_TABLE_AGENTS = 60;

/** 默认输入：30 分钟 200 通、AHT 180 秒 */
export const DEFAULT_CALLS = 200;
export const DEFAULT_AHT = 180;
export const DEFAULT_AGENTS = 24;
export const DEFAULT_TARGET_SL = 0.8;
export const DEFAULT_SHRINKAGE_PERCENT = 30;
