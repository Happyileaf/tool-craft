import { describe, expect, it } from 'vitest';
import { decodeSegmentValues, decodeVlqSegment } from './vlq';

describe('decodeVlqSegment 单值固定向量', () => {
  it('A → 0', () => {
    expect(decodeVlqSegment('A', 0).value).toBe(0);
  });

  it('C → 1、D → -1（符号位）', () => {
    expect(decodeVlqSegment('C', 0).value).toBe(1);
    expect(decodeVlqSegment('D', 0).value).toBe(-1);
  });

  it('E → 2、F → -2', () => {
    expect(decodeVlqSegment('E', 0).value).toBe(2);
    expect(decodeVlqSegment('F', 0).value).toBe(-2);
  });

  it('K → 5、L → -5', () => {
    expect(decodeVlqSegment('K', 0).value).toBe(5);
    expect(decodeVlqSegment('L', 0).value).toBe(-5);
  });

  it('多字节 gB → 16（continuation bit 拼接）', () => {
    // g=32 带 continuation，B=1 终止；拼 5bit 分组后右移去符号位
    const { value, next } = decodeVlqSegment('gB', 0);
    expect(value).toBe(16);
    expect(next).toBe(2);
  });

  it('多字节负值 hB → -16', () => {
    expect(decodeVlqSegment('hB', 0).value).toBe(-16);
  });

  it('非 Base64 字符抛错并给定位', () => {
    expect(() => decodeVlqSegment('A*C', 1)).toThrow(/非法 Base64 VLQ/);
  });

  it('未终止的 continuation 串抛错', () => {
    // 6bit=111111 即字符 "9" 之后无终止字符
    expect(() => decodeVlqSegment('9', 0)).toThrow(/未正常终止/);
  });
});

describe('decodeSegmentValues 段内多值', () => {
  it('AAAA 解码为 4 个 0', () => {
    expect(decodeSegmentValues('AAAA')).toEqual([0, 0, 0, 0]);
  });

  it('AAgBC 解码为 [0,0,16,1]', () => {
    expect(decodeSegmentValues('AAgBC')).toEqual([0, 0, 16, 1]);
  });

  it('空段抛错', () => {
    expect(() => decodeSegmentValues('')).toThrow(/为空/);
  });
});
