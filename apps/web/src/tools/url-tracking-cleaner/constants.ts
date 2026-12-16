/** 默认按前缀清理的跟踪参数（匹配时不区分大小写） */
export const DEFAULT_TRACKING_PREFIXES = ['utm_'] as const;

/** 默认清理的明确跟踪参数（匹配时不区分大小写） */
export const DEFAULT_TRACKING_KEYS = [
  'gclid',
  'fbclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'yclid',
  'mc_cid',
  'mc_eid',
] as const;

/** 可能带有业务语义、需要用户显式勾选的来源参数 */
export const OPTIONAL_REF_KEYS = ['ref', 'ref_src'] as const;

/** CSV 表头，顺序与导出字段一致 */
export const CSV_HEADERS = ['原URL', '清理后URL', '移除参数', '错误'] as const;

/** 示例输入，仅在用户点击“载入示例”时填入 */
export const SAMPLE_URLS = [
  'https://example.com/product?utm_source=newsletter&utm_medium=email&id=42',
  'https://example.com/article?id=42&gclid=abc&fbclid=xyz#section',
  'https://example.com/campaign?UTM_CAMPAIGN=launch&keep=1#/docs?utm_content=toc&page=2',
] as const;
