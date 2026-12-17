import { describe, expect, it } from "vitest";
import {
  analyzeRgba,
  luminanceToBin,
  medianFromHistogram,
  pixelToLuminance,
} from "./stats";

function rgba(
  pixels: Array<[number, number, number, number]>,
): Uint8ClampedArray {
  return Uint8ClampedArray.from(pixels.flat());
}

describe("analyzeRgba", () => {
  it("统计 2×2 RGBA 的 bin、均值、总体标准差、中位数、亮度与透明度", () => {
    // 第三个像素完全透明，其 RGB 必须被忽略；第二个像素半透明但仍参与颜色统计。
    const result = analyzeRgba(
      rgba([
        [10, 20, 30, 255],
        [40, 50, 60, 128],
        [70, 80, 90, 0],
        [200, 100, 50, 255],
      ]),
    );

    expect(result.totalPixels).toBe(4);
    expect(result.analyzedPixels).toBe(3);
    expect(result.opaquePixels).toBe(2);
    expect(result.translucentPixels).toBe(1);
    expect(result.transparentPixels).toBe(1);

    const red = result.channels.red;
    expect(red.histogram).toHaveLength(256);
    expect(red.histogram[10]).toBe(1);
    expect(red.histogram[40]).toBe(1);
    expect(red.histogram[200]).toBe(1);
    expect(red.histogram[70]).toBe(0);
    expect(red.histogram.reduce((sum, count) => sum + count, 0)).toBe(3);
    expect(red.mean).toBeCloseTo(250 / 3, 10);
    expect(red.standardDeviation).toBeCloseTo(Math.sqrt(62_600) / 3, 10);
    expect(red.median).toBe(40);
    expect(red.min).toBe(10);
    expect(red.max).toBe(200);

    expect(result.channels.green.mean).toBeCloseTo(170 / 3, 10);
    expect(result.channels.green.median).toBe(50);
    expect(result.channels.blue.mean).toBeCloseTo(140 / 3, 10);
    expect(result.channels.blue.standardDeviation).toBeCloseTo(
      Math.sqrt(1_400) / 3,
      10,
    );
    expect(result.channels.blue.median).toBe(50);

    // 0.2126R + 0.7152G + 0.0722B：三个有效值依次为 18.596、48.596、117.65。
    const luminance = result.channels.luminance;
    expect(pixelToLuminance(10, 20, 30)).toBeCloseTo(18.596, 10);
    expect(luminance.histogram[18]).toBe(1);
    expect(luminance.histogram[48]).toBe(1);
    expect(luminance.histogram[117]).toBe(1);
    expect(luminance.mean).toBeCloseTo(184.842 / 3, 10);
    expect(luminance.median).toBe(48);
    expect(luminance.min).toBeCloseTo(18.596, 10);
    expect(luminance.max).toBeCloseTo(117.65, 10);
  });

  it("偶数个像素的中位数取累计直方图中间两 bin 的均值", () => {
    const result = analyzeRgba(
      rgba([
        [0, 0, 0, 255],
        [10, 10, 10, 255],
        [20, 20, 20, 255],
        [255, 255, 255, 255],
      ]),
    );

    expect(result.channels.red.median).toBe(15);
    expect(result.channels.green.median).toBe(15);
    expect(result.channels.blue.median).toBe(15);
    expect(result.channels.luminance.median).toBe(15);
    expect(medianFromHistogram([1, 0, 0, 1])).toBe(1.5);
  });

  it("区分严格 0/255 与阈值 <=5/>=250 的黑白场，并统计曝光比例", () => {
    const result = analyzeRgba(
      rgba([
        [0, 0, 0, 255],
        [5, 5, 5, 255],
        [250, 250, 250, 255],
        [255, 255, 255, 255],
      ]),
    );
    const red = result.channels.red;

    expect(red.blackPixels).toBe(1);
    expect(red.whitePixels).toBe(1);
    expect(red.nearBlackPixels).toBe(2);
    expect(red.nearWhitePixels).toBe(2);
    expect(result.darkPixels).toBe(2);
    expect(result.brightPixels).toBe(2);
  });

  it("全透明图片不产生颜色统计，避免把隐藏像素误算成黑色", () => {
    const result = analyzeRgba(
      rgba([
        [0, 0, 0, 0],
        [255, 255, 255, 0],
      ]),
    );

    expect(result.analyzedPixels).toBe(0);
    expect(result.transparentPixels).toBe(2);
    for (const channel of Object.values(result.channels)) {
      expect(channel.count).toBe(0);
      expect(channel.mean).toBeNull();
      expect(channel.standardDeviation).toBeNull();
      expect(channel.median).toBeNull();
      expect(channel.min).toBeNull();
      expect(channel.max).toBeNull();
      expect(channel.histogram.every((count) => count === 0)).toBe(true);
    }
  });

  it("亮度使用 BT.709 指定权重并向下取整分箱", () => {
    expect(pixelToLuminance(255, 0, 0)).toBeCloseTo(54.213, 10);
    expect(pixelToLuminance(0, 255, 0)).toBeCloseTo(182.376, 10);
    expect(pixelToLuminance(0, 0, 255)).toBeCloseTo(18.411, 10);
    expect(luminanceToBin(18.999)).toBe(18);
    expect(luminanceToBin(255)).toBe(255);
  });

  it("拒绝不完整的 RGBA 序列", () => {
    expect(() => analyzeRgba(new Uint8ClampedArray([0, 0, 0]))).toThrow(
      "RGBA 数据长度必须是 4 的倍数",
    );
  });
});
