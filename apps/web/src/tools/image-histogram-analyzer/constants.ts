/** 直方图 bin 数量，覆盖 0–255 的完整8位通道范围 */
export const HISTOGRAM_BIN_COUNT = 256;

/** 上传文件体积上限：20 MB */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** 解码后允许读取的最大像素数：1600 万 */
export const MAX_IMAGE_PIXELS = 16_000_000;

/** 近黑阈值（含）：通道值或加权亮度不超过 5 */
export const BLACK_THRESHOLD = 5;

/** 近白阈值（含）：通道值或加权亮度不小于 250 */
export const WHITE_THRESHOLD = 250;

/** 欠曝亮度阈值：严格小于 16 */
export const DARK_LUMINANCE_THRESHOLD = 16;

/** 过曝亮度阈值：严格大于 240 */
export const BRIGHT_LUMINANCE_THRESHOLD = 240;

/** 接受的图片 MIME 类型，具体解码能力取决于浏览器 */
export const ACCEPTED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
];
