/** 上传图片文件大小上限：10 MB */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** 解码后允许处理的最大像素数：1600 万 */
export const MAX_IMAGE_PIXELS = 16_000_000;

/** 接受的栅格图片 MIME 类型，实际解码能力取决于浏览器 */
export const ACCEPTED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
] as const;

/** 可导出的图标尺寸及用途说明 */
export const FAVICON_SIZE_OPTIONS = [
  { size: 16, label: '16 × 16', hint: '浏览器标签页', ico: true },
  { size: 32, label: '32 × 32', hint: '标准 favicon', ico: true },
  { size: 48, label: '48 × 48', hint: '站点与快捷方式', ico: true },
  { size: 64, label: '64 × 64', hint: '高清 favicon', ico: true },
  { size: 180, label: '180 × 180', hint: 'Apple 触控图标', ico: false },
  { size: 192, label: '192 × 192', hint: 'Android / PWA', ico: false },
  { size: 512, label: '512 × 512', hint: '启动画面 / PWA', ico: false },
] as const;

/** 支持单独导出的图标尺寸 */
export type FaviconSize = (typeof FAVICON_SIZE_OPTIONS)[number]['size'];

/** 默认生成的尺寸组合 */
export const DEFAULT_SELECTED_SIZES: FaviconSize[] = [16, 32, 48, 180, 192];

/** 可放入 ICO 容器的尺寸；ICO 宽高字段使用单字节，0 表示 256 */
export const ICO_COMPATIBLE_SIZES = [16, 32, 48, 64] as const;

/** ICO 内最多容纳的图片数量 */
export const MAX_ICO_IMAGES = 256;

/** 下载的 ICO 文件名 */
export const ICO_FILE_NAME = 'favicon.ico';

/** link 片段下载文件名 */
export const LINK_SNIPPET_FILE_NAME = 'favicon-links.html';

/** 各尺寸对应的推荐 PNG 文件名，同时用于生成 link href */
export const PNG_FILE_NAME_MAP: Record<FaviconSize, string> = {
  16: 'favicon-16x16.png',
  32: 'favicon-32x32.png',
  48: 'favicon-48x48.png',
  64: 'favicon-64x64.png',
  180: 'apple-touch-icon.png',
  192: 'android-chrome-192x192.png',
  512: 'android-chrome-512x512.png',
};

/** Apple 触控图标尺寸 */
export const APPLE_TOUCH_ICON_SIZE = 180;
