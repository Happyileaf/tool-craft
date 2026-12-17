import {
  ACCEPTED_IMAGE_TYPES,
  MAX_FILE_BYTES,
  MAX_IMAGE_PIXELS,
} from '../constants';

/** 上传文件校验所需的最小文件信息 */
interface ImageFileLike {
  type: string;
  size: number;
}

/** 正方形居中裁剪区域，坐标与尺寸均以原图像素为单位 */
export interface SquareCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 将字节数格式化为便于阅读的文件大小 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

/** 在读取文件前校验 MIME 类型与字节数 */
export function validateImageFile(file: ImageFileLike): void {
  if (!ACCEPTED_IMAGE_TYPES.some((type) => type === file.type)) {
    throw new Error('仅支持 PNG、JPEG、WebP、GIF、AVIF 图片');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(
      `图片文件不能超过 ${formatFileSize(MAX_FILE_BYTES)}`,
    );
  }
}

/** 校验解码后的尺寸，限制后续 Canvas 处理的总像素量 */
export function validateImageDimensions(width: number, height: number): void {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new Error('无法读取有效的图片尺寸，请尝试其他图片');
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new Error(
      `图片解码后不能超过 ${MAX_IMAGE_PIXELS.toLocaleString('zh-CN')} 像素`,
    );
  }
}

/** 计算非方形原图的最大居中正方形裁剪区域 */
export function getSquareCropRect(
  width: number,
  height: number,
): SquareCropRect {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new Error('图片尺寸无效，无法生成图标');
  }

  const side = Math.min(width, height);
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    width: side,
    height: side,
  };
}
