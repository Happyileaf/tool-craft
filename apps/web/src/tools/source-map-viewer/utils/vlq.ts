/**
 * Source Map Base64 VLQ 解码纯函数
 *
 * Source Map 的 mappings 使用 Base64 字符承载 VLQ（Variable-Length Quantity）：
 * 每个 Base64 字符 6 bit，最高位（bit5）为 continuation bit，
 * 低 5 bit 中 bit0 为符号位（1 表负），bit1..4 为数值位。
 * 多字符按小端顺序拼接 5 bit 分组，最终右移一位去掉符号位并按符号取反。
 */

/** Base64 字母表 → 6 bit 索引，非法字符为 -1 */
const BASE64_DECODE: number[] = (() => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const table = new Array<number>(128).fill(-1);
  for (let i = 0; i < alphabet.length; i += 1) {
    table[alphabet.charCodeAt(i)] = i;
  }
  return table;
})();

const VLQ_BASE_SHIFT = 5;
const VLQ_BASE = 1 << VLQ_BASE_SHIFT; // 32
const VLQ_BASE_MASK = VLQ_BASE - 1; // 0x1F
const VLQ_CONTINUATION_BIT = VLQ_BASE; // 0x20
const VLQ_SIGN_BIT = 1;

/**
 * 解码单个 VLQ 段（一个或多个连续 Base64 字符）
 *
 * @param chars - 完整 mappings 字符串
 * @param start - 段起始下标
 * @returns 解码后的有符号整数与段结束后的下一个下标
 * @throws 遇到非 Base64 字符或段不以终止字符结束时抛错
 */
export function decodeVlqSegment(chars: string, start: number): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let index = start;

  // 防御性上限，避免畸形 continuation 串导致死循环
  const maxDigits = 12;
  let digits = 0;

  while (index < chars.length) {
    const code = chars.charCodeAt(index);
    const digit = code < 128 ? BASE64_DECODE[code] : -1;
    if (digit === undefined || digit < 0) {
      throw new Error(`非法 Base64 VLQ 字符 "${chars[index]}"（位置 ${index}）`);
    }
    index += 1;
    digits += 1;
    if (digits > maxDigits) {
      throw new Error('VLQ 段过长（超过 12 个字符），疑似畸形 mappings');
    }

    const continuation = (digit & VLQ_CONTINUATION_BIT) !== 0;
    const chunk = digit & VLQ_BASE_MASK;
    result += chunk << shift;

    if (!continuation) {
      const sign = result & VLQ_SIGN_BIT;
      result >>= 1;
      if (sign) {
        result = -result;
      }
      return { value: result, next: index };
    }
    shift += VLQ_BASE_SHIFT;
  }

  throw new Error('VLQ 段未正常终止（缺少 continuation bit 为 0 的字符）');
}

/**
 * 解码一个逗号分隔的映射段（含 1、4 或 5 个 VLQ 值）
 *
 * 字段顺序：生成列、source 索引、原始行、原始列、可选 name 索引。
 *
 * @param segment - 单个映射段文本
 * @returns 数值数组
 */
export function decodeSegmentValues(segment: string): number[] {
  if (segment.length === 0) {
    throw new Error('映射段为空');
  }
  const values: number[] = [];
  let cursor = 0;
  while (cursor < segment.length) {
    const { value, next } = decodeVlqSegment(segment, cursor);
    values.push(value);
    cursor = next;
  }
  return values;
}
