import { describe, expect, it } from 'vitest';
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_FILE_BYTES,
  MAX_IMAGE_PIXELS,
} from '../constants';
import {
  formatFileSize,
  getSquareCropRect,
  validateImageDimensions,
  validateImageFile,
} from './image';

describe('formatFileSize', () => {
  it('按 B、KB、MB 格式化文件大小', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(1023)).toBe('1023 B');
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1.00 MB');
  });
});

describe('validateImageFile', () => {
  it.each(ACCEPTED_IMAGE_TYPES)('接受支持的图片类型 %s', (type) => {
    expect(() =>
      validateImageFile({ type, size: MAX_FILE_BYTES }),
    ).not.toThrow();
  });

  it('拒绝非栅格图片和未知 MIME 类型', () => {
    expect(() => validateImageFile({ type: 'image/svg+xml', size: 10 })).toThrow(
      '仅支持',
    );
    expect(() => validateImageFile({ type: '', size: 10 })).toThrow('仅支持');
    expect(() => validateImageFile({ type: 'text/plain', size: 10 })).toThrow(
      '仅支持',
    );
  });

  it('拒绝超过 10MB 的文件，恰好 10MB 可通过', () => {
    expect(() =>
      validateImageFile({ type: 'image/png', size: MAX_FILE_BYTES }),
    ).not.toThrow();
    expect(() =>
      validateImageFile({ type: 'image/png', size: MAX_FILE_BYTES + 1 }),
    ).toThrow('10.00 MB');
  });
});

describe('validateImageDimensions', () => {
  it('接受正数安全整数尺寸和恰好 1600 万像素', () => {
    expect(() => validateImageDimensions(1, 1)).not.toThrow();
    expect(() => validateImageDimensions(4000, 4000)).not.toThrow();
    expect(4000 * 4000).toBe(MAX_IMAGE_PIXELS);
  });

  it('拒绝超过像素上限的图片', () => {
    expect(() => validateImageDimensions(4001, 4000)).toThrow(
      '16,000,000 像素',
    );
  });

  it.each([
    [0, 100],
    [100, 0],
    [-1, 100],
    [100, -1],
    [1.5, 100],
    [100, Number.NaN],
    [Number.POSITIVE_INFINITY, 100],
    [Number.MAX_SAFE_INTEGER + 1, 1],
  ])('拒绝无效尺寸 %s × %s', (width, height) => {
    expect(() => validateImageDimensions(width, height)).toThrow('有效');
  });
});

describe('getSquareCropRect', () => {
  it('宽图按高度居中裁剪两侧', () => {
    expect(getSquareCropRect(1920, 1080)).toEqual({
      x: 420,
      y: 0,
      width: 1080,
      height: 1080,
    });
  });

  it('高图按宽度居中裁剪上下', () => {
    expect(getSquareCropRect(1600, 2000)).toEqual({
      x: 0,
      y: 200,
      width: 1600,
      height: 1600,
    });
  });

  it('方形图从原点完整保留', () => {
    expect(getSquareCropRect(512, 512)).toEqual({
      x: 0,
      y: 0,
      width: 512,
      height: 512,
    });
  });

  it('奇数边长差使用左上角偏移并保证裁剪区域仍在原图内', () => {
    expect(getSquareCropRect(103, 100)).toEqual({
      x: 1,
      y: 0,
      width: 100,
      height: 100,
    });
    expect(getSquareCropRect(100, 103)).toEqual({
      x: 0,
      y: 1,
      width: 100,
      height: 100,
    });
  });

  it.each([
    [0, 100],
    [100, 0],
    [-10, 100],
    [100, Number.NaN],
    [Number.POSITIVE_INFINITY, 100],
  ])('拒绝无效原图尺寸 %s × %s', (width, height) => {
    expect(() => getSquareCropRect(width, height)).toThrow('尺寸无效');
  });
});
