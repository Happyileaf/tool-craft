/** 检验类型标识 */
export type TestKind = 'oneSampleT' | 'twoSampleT' | 'goodnessOfFit' | 'independence2x2';

/** 双样本 t 检验方差假设 */
export type VarianceMode = 'welch' | 'pooled';

/** 单样本 t 检验默认数据（均值 5.5、与 μ0=5 比较） */
export const DEFAULT_ONE_SAMPLE = '4, 5, 6, 7';

/** 单样本检验默认假设均值 */
export const DEFAULT_MU0 = 5;

/** 双样本检验默认数据（经典睡眠增量教材数据） */
export const DEFAULT_GROUP_A = '0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0';
export const DEFAULT_GROUP_B = '1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4';

/** 拟合优度默认观测计数（均匀骰子 60 次） */
export const DEFAULT_OBSERVED = '8, 12, 9, 11, 10, 10';

/** 拟合优度默认期望计数（留空表示按均匀分布自动生成） */
export const DEFAULT_EXPECTED = '';

/** 2×2 列联表默认单元格 */
export const DEFAULT_TABLE = { a: 10, b: 20, c: 30, d: 40 } as const;

/** 显著性水平展示阈值 */
export const ALPHA_LEVELS = [0.05, 0.01] as const;

/** 检验类型选项（顺序即 Tab 顺序） */
export const TEST_KIND_OPTIONS: { value: TestKind; label: string }[] = [
  { value: 'oneSampleT', label: '单样本 t 检验' },
  { value: 'twoSampleT', label: '双样本 t 检验' },
  { value: 'goodnessOfFit', label: '卡方拟合优度' },
  { value: 'independence2x2', label: '2×2 卡方独立性' },
];
