import {
  BLACK_THRESHOLD,
  BRIGHT_LUMINANCE_THRESHOLD,
  DARK_LUMINANCE_THRESHOLD,
  HISTOGRAM_BIN_COUNT,
  WHITE_THRESHOLD,
} from "../constants";

/** 可统计的颜色通道；luminance 为加权亮度 */
export type ChannelKey = "red" | "green" | "blue" | "luminance";

/** 单个通道的直方图与统计结果 */
export interface ChannelStatistics {
  /** 长度为 256 的直方图，索引即 bin 值 */
  histogram: number[];
  /** 参与统计的像素数，不含 alpha=0 像素 */
  count: number;
  /** 算术平均值；无有效像素时为 null */
  mean: number | null;
  /** 总体标准差（除以 N）；无有效像素时为 null */
  standardDeviation: number | null;
  /** 从直方图累计频数求得的中位数；偶数个像素取中间两值平均 */
  median: number | null;
  /** 原始通道值或未取整亮度的最小值 */
  min: number | null;
  /** 原始通道值或未取整亮度的最大值 */
  max: number | null;
  /** 严格黑场：值为 0 的像素数 */
  blackPixels: number;
  /** 严格白场：值为 255 的像素数 */
  whitePixels: number;
  /** 阈值黑场：值不超过 5 的像素数 */
  nearBlackPixels: number;
  /** 阈值白场：值不小于 250 的像素数 */
  nearWhitePixels: number;
}

/** RGBA 像素的完整直方图分析结果 */
export interface HistogramAnalysis {
  /** 输入中的总像素数 */
  totalPixels: number;
  /** alpha=255 的像素数 */
  opaquePixels: number;
  /** 0<alpha<255 的像素数 */
  translucentPixels: number;
  /** alpha=0、不参与 RGB 与亮度统计的像素数 */
  transparentPixels: number;
  /** alpha>0、参与颜色统计的像素数 */
  analyzedPixels: number;
  /** 加权亮度严格小于 16 的有效像素数 */
  darkPixels: number;
  /** 加权亮度严格大于 240 的有效像素数 */
  brightPixels: number;
  /** 红、绿、蓝与亮度通道统计 */
  channels: Record<ChannelKey, ChannelStatistics>;
}

interface MutableChannel extends ChannelStatistics {
  meanAccumulator: number;
  m2: number;
}

/**
 * 按 ITU-R BT.709 权重计算亮度。
 * 注意：需求指定使用 0.2126R + 0.7152G + 0.0722B，而非 BT.601 权重。
 */
export function pixelToLuminance(
  red: number,
  green: number,
  blue: number,
): number {
  // 先计算整数加权分子，避免灰度值因浮点求和误差落入相邻 bin。
  return (2126 * red + 7152 * green + 722 * blue) / 10_000;
}

/** 亮度直方图按向下取整分箱，并钳制到 0–255 */
export function luminanceToBin(luminance: number): number {
  return Math.min(255, Math.max(0, Math.floor(luminance)));
}

function createChannel(): MutableChannel {
  return {
    histogram: new Array<number>(HISTOGRAM_BIN_COUNT).fill(0),
    count: 0,
    mean: null,
    standardDeviation: null,
    median: null,
    min: null,
    max: null,
    blackPixels: 0,
    whitePixels: 0,
    nearBlackPixels: 0,
    nearWhitePixels: 0,
    meanAccumulator: 0,
    m2: 0,
  };
}

/**
 * 从直方图累计频数求中位数。
 * 奇数个像素取中间 bin；偶数个像素取排序后第 N/2-1 与第 N/2 个 bin 的均值。
 */
export function medianFromHistogram(
  histogram: readonly number[],
): number | null {
  const count = histogram.reduce((sum, value) => sum + value, 0);
  if (count === 0) return null;

  const lowerRank = Math.floor((count - 1) / 2);
  const upperRank = Math.ceil((count - 1) / 2);
  let cumulative = 0;
  let lowerValue: number | null = null;
  let upperValue: number | null = null;

  for (let bin = 0; bin < histogram.length; bin += 1) {
    const nextCumulative = cumulative + (histogram[bin] ?? 0);
    if (lowerValue === null && nextCumulative > lowerRank) lowerValue = bin;
    if (nextCumulative > upperRank) {
      upperValue = bin;
      break;
    }
    cumulative = nextCumulative;
  }

  if (lowerValue === null || upperValue === null) return null;
  return (lowerValue + upperValue) / 2;
}

function updateChannel(
  channel: MutableChannel,
  value: number,
  bin: number,
): void {
  channel.histogram[bin] = (channel.histogram[bin] ?? 0) + 1;
  channel.count += 1;

  // Welford 在线算法，避免对大图直接计算平方和造成精度损失。
  const delta = value - channel.meanAccumulator;
  channel.meanAccumulator += delta / channel.count;
  const deltaAfterMean = value - channel.meanAccumulator;
  channel.m2 += delta * deltaAfterMean;

  channel.min = channel.min === null ? value : Math.min(channel.min, value);
  channel.max = channel.max === null ? value : Math.max(channel.max, value);
  if (value === 0) channel.blackPixels += 1;
  if (value === 255) channel.whitePixels += 1;
  if (value <= BLACK_THRESHOLD) channel.nearBlackPixels += 1;
  if (value >= WHITE_THRESHOLD) channel.nearWhitePixels += 1;
}

function finalizeChannel(channel: MutableChannel): ChannelStatistics {
  if (channel.count === 0) {
    const { meanAccumulator: _meanAccumulator, m2: _m2, ...empty } = channel;
    return empty;
  }

  const { meanAccumulator: _meanAccumulator, m2, ...statistics } = channel;
  return {
    ...statistics,
    mean: channel.meanAccumulator,
    standardDeviation: Math.sqrt(Math.max(0, m2 / channel.count)),
    median: medianFromHistogram(channel.histogram),
  };
}

/**
 * 分析连续 RGBA 字节。alpha=0 的像素完全忽略；0<alpha<255 的像素保留原始
 * RGB（不与背景合成），其 alpha 仅计入透明度分类。
 *
 * @param data - 长度为 4N 的 RGBA 字节序列
 * @throws 数据长度不是 4 的倍数时抛出错误
 */
export function analyzeRgba(
  data: Uint8Array | Uint8ClampedArray,
): HistogramAnalysis {
  if (data.length % 4 !== 0) {
    throw new Error("RGBA 数据长度必须是 4 的倍数");
  }

  const channels: Record<ChannelKey, MutableChannel> = {
    red: createChannel(),
    green: createChannel(),
    blue: createChannel(),
    luminance: createChannel(),
  };
  let opaquePixels = 0;
  let translucentPixels = 0;
  let transparentPixels = 0;
  let darkPixels = 0;
  let brightPixels = 0;

  for (let offset = 0; offset < data.length; offset += 4) {
    const red = data[offset] ?? 0;
    const green = data[offset + 1] ?? 0;
    const blue = data[offset + 2] ?? 0;
    const alpha = data[offset + 3] ?? 0;

    if (alpha === 0) {
      transparentPixels += 1;
      continue;
    }
    if (alpha === 255) opaquePixels += 1;
    else translucentPixels += 1;

    const luminance = pixelToLuminance(red, green, blue);
    updateChannel(channels.red, red, red);
    updateChannel(channels.green, green, green);
    updateChannel(channels.blue, blue, blue);
    updateChannel(channels.luminance, luminance, luminanceToBin(luminance));

    if (luminance < DARK_LUMINANCE_THRESHOLD) darkPixels += 1;
    if (luminance > BRIGHT_LUMINANCE_THRESHOLD) brightPixels += 1;
  }

  return {
    totalPixels: data.length / 4,
    opaquePixels,
    translucentPixels,
    transparentPixels,
    analyzedPixels: opaquePixels + translucentPixels,
    darkPixels,
    brightPixels,
    channels: {
      red: finalizeChannel(channels.red),
      green: finalizeChannel(channels.green),
      blue: finalizeChannel(channels.blue),
      luminance: finalizeChannel(channels.luminance),
    },
  };
}
