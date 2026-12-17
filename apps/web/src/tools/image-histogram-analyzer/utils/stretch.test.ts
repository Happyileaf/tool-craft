import { describe, expect, it } from "vitest";
import { analyzeRgba } from "./stats";
import { stretchRgba } from "./stretch";

function rgba(
  pixels: Array<[number, number, number, number]>,
): Uint8ClampedArray {
  return Uint8ClampedArray.from(pixels.flat());
}

describe("stretchRgba", () => {
  it("映射黑白点并钳制区间外颜色，同时保留 alpha 与原输入", () => {
    const input = rgba([
      [10, 128, 240, 0],
      [64, 128, 192, 128],
    ]);
    const original = input.slice();
    const output = stretchRgba(input, { blackPoint: 64, whitePoint: 192 });

    expect(Array.from(output)).toEqual([
      0, 128, 255, 0,
      0, 128, 255, 128,
    ]);
    expect(input).toEqual(original);
  });

  it("拉伸后的像素可直接重新统计", () => {
    const input = rgba([[64, 64, 64, 255], [192, 192, 192, 255]]);
    const analysis = analyzeRgba(
      stretchRgba(input, { blackPoint: 64, whitePoint: 192 }),
    );

    expect(analysis.channels.red.histogram[0]).toBe(1);
    expect(analysis.channels.red.histogram[255]).toBe(1);
    expect(analysis.darkPixels).toBe(1);
    expect(analysis.brightPixels).toBe(1);
  });

  it("拒绝非法黑白点和不完整 RGBA 数据", () => {
    expect(() =>
      stretchRgba(new Uint8ClampedArray(4), {
        blackPoint: 100,
        whitePoint: 100,
      }),
    ).toThrow("白场需大于黑场");
    expect(() =>
      stretchRgba(new Uint8ClampedArray(3), {
        blackPoint: 0,
        whitePoint: 255,
      }),
    ).toThrow("RGBA 数据长度必须是 4 的倍数");
  });
});
