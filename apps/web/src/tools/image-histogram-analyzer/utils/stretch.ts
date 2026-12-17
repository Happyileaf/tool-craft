export interface StretchOptions {
  /** 输入黑场，0–254 的整数 */
  blackPoint: number;
  /** 输入白场，1–255 的整数且必须大于黑场 */
  whitePoint: number;
}

/**
 * 对 R/G/B 三个通道应用同一组输入黑白点的线性映射。
 * 区间外的值钳制到 0 或 255，alpha 保持不变；不修改输入数组。
 */
export function stretchRgba(
  data: Uint8Array | Uint8ClampedArray,
  { blackPoint, whitePoint }: StretchOptions,
): Uint8ClampedArray {
  if (data.length % 4 !== 0) {
    throw new Error("RGBA 数据长度必须是 4 的倍数");
  }
  if (
    !Number.isInteger(blackPoint) ||
    !Number.isInteger(whitePoint) ||
    blackPoint < 0 ||
    whitePoint > 255 ||
    blackPoint >= whitePoint
  ) {
    throw new Error("黑场必须为 0–254，白场必须为 1–255，且白场需大于黑场");
  }

  const scale = 255 / (whitePoint - blackPoint);
  const lookup = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) {
    lookup[value] = Math.round(
      Math.min(255, Math.max(0, (value - blackPoint) * scale)),
    );
  }

  const output = new Uint8ClampedArray(data);
  for (let offset = 0; offset < output.length; offset += 4) {
    output[offset] = lookup[data[offset] ?? 0] ?? 0;
    output[offset + 1] = lookup[data[offset + 1] ?? 0] ?? 0;
    output[offset + 2] = lookup[data[offset + 2] ?? 0] ?? 0;
  }
  return output;
}
