/**
 * LEI 校验工具的静态文案与示例
 */

/** 默认填充的示例（自洽合法 LEI，校验位由算法生成） */
export const DEFAULT_LEI = '5493001KJTIIGC8Y1R0B';

/** 一键载入的示例向量 */
export const LEI_EXAMPLES: ReadonlyArray<{ label: string; value: string; invalid: boolean }> = [
  { label: '合法示例（5493…1R0B）', value: '5493001KJTIIGC8Y1R0B', invalid: false },
  { label: '含空格小写输入', value: '5299 00dt j5a7 s5uc bb0h', invalid: false },
  { label: '错误校验位', value: '5493001KJTIIGC8Y1R00', invalid: true },
  { label: '长度不足', value: '5493001KJTIIGC8Y', invalid: true },
];
