/**
 * htaccess-generator 工具内常量
 */

/** www 规范化方向选项 */
export const WWW_MODE_OPTIONS: { label: string; value: 'none' | 'add' | 'remove' }[] = [
  { label: '不处理', value: 'none' },
  { label: '统一到 www', value: 'add' },
  { label: '移除 www', value: 'remove' },
];

/** 缓存时长快捷选项（mod_expires 语法） */
export const DURATION_PRESETS: string[] = [
  'access plus 1 hour',
  'access plus 1 day',
  'access plus 1 week',
  'access plus 1 month',
  'access plus 6 months',
  'access plus 1 year',
];

/** 常见静态资源 MIME 类型 */
export const MIME_PRESETS: string[] = [
  'text/css',
  'application/javascript',
  'image/jpeg',
  'image/png',
  'image/svg+xml',
  'image/webp',
  'font/woff2',
  'text/html',
];

/** X-Frame-Options 选项 */
export const FRAME_OPTIONS = ['DENY', 'SAMEORIGIN'] as const;

/** Referrer-Policy 选项 */
export const REFERRER_PRESETS: string[] = [
  'no-referrer',
  'same-origin',
  'strict-origin-when-cross-origin',
  'origin-when-cross-origin',
];
