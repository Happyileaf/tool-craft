/** 图片转 ASCII 工具的静态常量 */

/** 输出列数可选范围 */
export const COLUMN_LIMITS = { min: 20, max: 240, default: 100 } as const;

/** 接受的图片 MIME 类型 */
export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/** 单张图片解码尺寸上限（px，超过按列数降采样即可，此处限制原图以控制内存） */
export const MAX_SOURCE_DIMENSION = 8000;

/** 字符长宽比补偿选项 */
export const ASPECT_PRESETS = [
  { label: '0.45 紧凑', value: 0.45 },
  { label: '0.5 标准终端', value: 0.5 },
  { label: '0.55 宽松', value: 0.55 },
] as const;
