/**
 * http-etag-tool 工具内常量
 */
import type { ETagAlgorithm, ETagStrength } from './utils/etag';

/** 摘要算法选项 */
export const ALGORITHM_OPTIONS: { label: string; value: ETagAlgorithm }[] = [
  { label: 'MD5（最常用）', value: 'md5' },
  { label: 'SHA-1', value: 'sha1' },
  { label: 'SHA-256', value: 'sha256' },
];

/** 验证器强度选项 */
export const STRENGTH_OPTIONS: { label: string; value: ETagStrength }[] = [
  { label: '强验证器（"hex"）', value: 'strong' },
  { label: '弱验证器（W/"hex"）', value: 'weak' },
];

/** ETag 生成区默认正文 */
export const DEFAULT_BODY = 'Hello, ETag!';

/** 条件请求判定区默认当前 ETag */
export const DEFAULT_CURRENT_ETAG = '"5eb8a1f7b1f7d3b6a5e9c2d4f6a8b0c2"';

/** 条件请求判定区默认请求头 */
export const DEFAULT_CONDITIONAL_HEADER = '"5eb8a1f7b1f7d3b6a5e9c2d4f6a8b0c2"';

/** S3 分段区默认多行内容（每行一个分段） */
export const DEFAULT_S3_PARTS = 'first-part-content\nsecond-part-content';

/** S3 按大小切分的默认段大小（字节） */
export const DEFAULT_PART_SIZE = 5;

/** 条件头示例，供一键填充 */
export const CONDITIONAL_SAMPLES: { label: string; value: string }[] = [
  { label: '通配符 *', value: '*' },
  { label: '多 ETag 列表', value: '"one", "two", "three"' },
  { label: '弱验证器', value: 'W/"weak-tag"' },
];
