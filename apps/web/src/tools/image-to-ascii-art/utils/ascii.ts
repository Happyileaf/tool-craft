/**
 * 图片转 ASCII 字符画的纯函数映射逻辑。
 *
 * Canvas 像素读取与图片解码留在组件层（浏览器 API），本模块只处理
 * 灰度矩阵 → 字符矩阵的确定性映射，保证可在 Vitest 中无 DOM 复现验收。
 */

/** 默认由暗到亮的字符梯度 */
export const DEFAULT_RAMP = ' .:-=+*#%@';

/** 备选字符梯度（更密） */
export const DETAILED_RAMP = ' .`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$';

export interface AsciiOptions {
  /** 输出字符列数（宽度） */
  columns: number;
  /** 字符长宽比补偿系数（行高/字宽，常见终端约 0.5） */
  charAspect: number;
  /** 亮度调节（-1 ~ 1，正值变亮） */
  brightness: number;
  /** 对比度调节（-1 ~ 1，正值增强） */
  contrast: number;
  /** 是否反相（明暗翻转） */
  invert: boolean;
  /** 字符梯度表（由暗到亮） */
  ramp: string;
}

export const DEFAULT_OPTIONS: AsciiOptions = {
  columns: 80,
  charAspect: 0.5,
  brightness: 0,
  contrast: 0,
  invert: false,
  ramp: DEFAULT_RAMP,
};

/**
 * 应用亮度与对比度调节（对比度采用标准 (contrast+1) 斜率、128 枢轴）
 *
 * @param value - 0–255 灰度值
 * @param brightness - -1 ~ 1
 * @param contrast - -1 ~ 1
 * @returns 钳位后的灰度值
 */
export function adjustTone(value: number, brightness: number, contrast: number): number {
  const withBrightness = value + brightness * 255;
  const factor = 1 + contrast;
  const withContrast = (withBrightness - 128) * factor + 128;
  return Math.min(255, Math.max(0, withContrast));
}

/**
 * 由输出列数与原图尺寸计算行数（含字符长宽比补偿）
 *
 * @param sourceWidth - 原图宽（px）
 * @param sourceHeight - 原图高（px）
 * @param columns - 目标列数
 * @param charAspect - 字符长宽比补偿
 * @returns 行数（至少 1）
 */
export function computeRows(
  sourceWidth: number,
  sourceHeight: number,
  columns: number,
  charAspect: number,
): number {
  if (!(sourceWidth > 0) || !(sourceHeight > 0) || !(columns > 0)) {
    throw new Error('图像尺寸与输出列数必须为正数');
  }
  const rows = (columns * (sourceHeight / sourceWidth)) * charAspect;
  return Math.max(1, Math.round(rows));
}

/**
 * 将灰度矩阵映射为 ASCII 字符串（纯函数）
 *
 * @param grayscale - 已按输出尺寸降采样的灰度矩阵，行优先一维数组，取值 0–255
 * @param width - 矩阵列数
 * @param height - 矩阵行数
 * @param options - 映射参数
 * @returns 以换行连接的 ASCII 字符串
 */
export function mapGrayscaleToAscii(
  grayscale: Uint8ClampedArray | number[],
  width: number,
  height: number,
  options: AsciiOptions = DEFAULT_OPTIONS,
): string {
  if (width <= 0 || height <= 0) {
    throw new Error('灰度矩阵宽高必须为正数');
  }
  if (grayscale.length !== width * height) {
    throw new Error(`灰度数据长度 ${grayscale.length} 与宽高 ${width}×${height} 不一致`);
  }
  const ramp = options.invert ? options.ramp.split('').reverse().join('') : options.ramp;
  const maxIndex = ramp.length - 1;
  const lines: string[] = [];

  for (let y = 0; y < height; y += 1) {
    let line = '';
    for (let x = 0; x < width; x += 1) {
      const raw = grayscale[y * width + x]!;
      const tone = adjustTone(raw, options.brightness, options.contrast);
      const index = Math.min(maxIndex, Math.floor((tone / 255) * ramp.length));
      line += ramp[index]!;
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/**
 * 从 RGBA 像素数据计算亮度（Rec. 601 加权），透明像素按白底合成
 *
 * @param rgba - Canvas ImageData 的 data 数组
 * @returns 0–255 灰度值
 */
export function pixelToLuminance(rgba: Uint8ClampedArray, offset: number): number {
  const r = rgba[offset]!;
  const g = rgba[offset + 1]!;
  const b = rgba[offset + 2]!;
  const a = rgba[offset + 3]! / 255;
  // 与白色背景合成，避免透明区域被当作纯黑
  const rr = r * a + 255 * (1 - a);
  const gg = g * a + 255 * (1 - a);
  const bb = b * a + 255 * (1 - a);
  return 0.299 * rr + 0.587 * gg + 0.114 * bb;
}

/**
 * 将源 ImageData 区域降采样到目标宽高并返回灰度矩阵
 *
 * 采用盒式平均（按目标格子聚合源像素），常规图片尺寸下主线程开销远低于
 * 100ms 阻塞阈值。
 *
 * @param source - 源 ImageData
 * @param targetWidth - 目标列数
 * @param targetHeight - 目标行数
 * @returns 长度 targetWidth × targetHeight 的灰度数组
 */
export function downsampleToGrayscale(
  source: ImageData,
  targetWidth: number,
  targetHeight: number,
): Uint8ClampedArray {
  const { width: sw, height: sh, data } = source;
  const out = new Uint8ClampedArray(targetWidth * targetHeight);
  const cellW = sw / targetWidth;
  const cellH = sh / targetHeight;

  for (let ty = 0; ty < targetHeight; ty += 1) {
    const y0 = Math.floor(ty * cellH);
    const y1 = Math.max(y0 + 1, Math.floor((ty + 1) * cellH));
    for (let tx = 0; tx < targetWidth; tx += 1) {
      const x0 = Math.floor(tx * cellW);
      const x1 = Math.max(x0 + 1, Math.floor((tx + 1) * cellW));
      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1 && y < sh; y += 1) {
        for (let x = x0; x < x1 && x < sw; x += 1) {
          sum += pixelToLuminance(data, (y * sw + x) * 4);
          count += 1;
        }
      }
      out[ty * targetWidth + tx] = Math.round(sum / Math.max(1, count));
    }
  }
  return out;
}

/**
 * 将 ASCII 文本渲染为按字符上色的 HTML（彩色模式）
 *
 * @param ascii - ASCII 字符串
 * @param colors - 与字符逐格对应的 RGB 三元组数组（不含空格行）
 * @returns 可注入 pre 的 HTML 字符串（已转义）
 */
export function renderColorHtml(ascii: string, colors: Array<[number, number, number]>): string {
  const escapeMap: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
  };
  let colorIndex = 0;
  let html = '';
  for (const ch of ascii) {
    if (ch === '\n') {
      html += '<br>';
      continue;
    }
    if (ch === ' ') {
      html += '&nbsp;';
      colorIndex += 1;
      continue;
    }
    const [r, g, b] = colors[colorIndex] ?? [0, 0, 0];
    const safe = escapeMap[ch] ?? ch;
    html += `<span style="color:rgb(${r},${g},${b})">${safe}</span>`;
    colorIndex += 1;
  }
  return html;
}
