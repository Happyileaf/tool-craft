/** 工具首次载入时填入的样例经纬度（伦敦附近，对应网格 IO91wm） */
export const DEFAULT_SAMPLE_LONGITUDE = '-0.1';
export const DEFAULT_SAMPLE_LATITUDE = '51.5';

/** 工具首次载入时填入的样例网格串 */
export const DEFAULT_SAMPLE_LOCATOR = 'IO91wm';

/** 可选编码精度（输出字符长度）选项 */
export const PRECISION_OPTIONS: { label: string; value: 4 | 6 | 8 }[] = [
  { label: '4 位（字段 + 方格，约 2° × 1°）', value: 4 },
  { label: '6 位（含子方格，约 5′ × 2.5′，业余无线电常用）', value: 6 },
  { label: '8 位（含扩展方格，约 30″ × 15″）', value: 8 },
];
