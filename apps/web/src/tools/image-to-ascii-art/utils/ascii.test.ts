import { describe, it, expect } from 'vitest';
import {
  DEFAULT_OPTIONS,
  DEFAULT_RAMP,
  adjustTone,
  computeRows,
  downsampleToGrayscale,
  mapGrayscaleToAscii,
  pixelToLuminance,
  renderColorHtml,
} from './ascii';

describe('adjustTone', () => {
  it('clamps to the 0-255 range', () => {
    expect(adjustTone(0, -1, 0)).toBe(0);
    expect(adjustTone(255, 1, 0)).toBe(255);
    expect(adjustTone(128, 0, 1)).toBe(128);
  });

  it('brightness shifts and contrast pivots around 128', () => {
    expect(adjustTone(100, 0.2, 0)).toBeCloseTo(151, 0);
    // 对比度 -1 时所有值塌缩到枢轴 128
    expect(adjustTone(40, 0, -1)).toBeCloseTo(128, 6);
  });
});

describe('computeRows', () => {
  it('applies the 0.5 character aspect compensation', () => {
    // 100×100 原图、80 列 → 80 × 1 × 0.5 = 40 行
    expect(computeRows(100, 100, 80, 0.5)).toBe(40);
  });

  it('scales with source aspect ratio and never returns zero', () => {
    expect(computeRows(200, 100, 80, 0.5)).toBe(20);
    expect(computeRows(100, 100, 1, 0.5)).toBe(1);
  });

  it('rejects non-positive dimensions', () => {
    expect(() => computeRows(0, 100, 80, 0.5)).toThrow();
    expect(() => computeRows(100, 100, 0, 0.5)).toThrow();
  });
});

describe('mapGrayscaleToAscii', () => {
  const ramp = DEFAULT_RAMP;

  it('maps darkest and brightest pixels to the ramp ends', () => {
    const grayscale = [0, 255];
    const out = mapGrayscaleToAscii(grayscale, 2, 1, DEFAULT_OPTIONS);
    const [dark, bright] = out.split('');
    expect(dark).toBe(ramp[0]);
    expect(bright).toBe(ramp[ramp.length - 1]);
  });

  it('produces one line per row and one char per column', () => {
    const grayscale = new Array(6).fill(128);
    const out = mapGrayscaleToAscii(grayscale, 3, 2, DEFAULT_OPTIONS);
    const lines = out.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveLength(3);
    expect(lines[1]).toHaveLength(3);
  });

  it('reverses the ramp when inverted', () => {
    const normal = mapGrayscaleToAscii([0, 255], 2, 1, DEFAULT_OPTIONS);
    const inverted = mapGrayscaleToAscii([0, 255], 2, 1, {
      ...DEFAULT_OPTIONS,
      invert: true,
    });
    expect(inverted).toBe(normal.split('').reverse().join(''));
  });

  it('rejects dimension and data-length mismatch', () => {
    expect(() => mapGrayscaleToAscii([1, 2, 3], 0, 1, DEFAULT_OPTIONS)).toThrow();
    expect(() => mapGrayscaleToAscii([1, 2, 3], 2, 2, DEFAULT_OPTIONS)).toThrow();
  });
});

describe('pixelToLuminance', () => {
  it('uses Rec.601 weights for opaque pixels', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255]);
    expect(pixelToLuminance(rgba, 0)).toBeCloseTo(255, 6);
    const black = new Uint8ClampedArray([0, 0, 0, 255]);
    expect(pixelToLuminance(black, 0)).toBeCloseTo(0, 6);
  });

  it('composites transparent pixels over white', () => {
    const transparent = new Uint8ClampedArray([0, 0, 0, 0]);
    expect(pixelToLuminance(transparent, 0)).toBeCloseTo(255, 6);
    const half = new Uint8ClampedArray([0, 0, 0, 128]);
    // alpha=128 → 系数 128/255 ≈ 0.502，黑色与白底合成后亮度约 127.0
    expect(pixelToLuminance(half, 0)).toBeCloseTo(255 * (1 - 128 / 255), 6);
  });
});

describe('downsampleToGrayscale', () => {
  function makeImageData(
    width: number,
    height: number,
    fill: (x: number, y: number) => [number, number, number, number],
  ): ImageData {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [r, g, b, a] = fill(x, y);
        const i = (y * width + x) * 4;
        data.set([r, g, b, a], i);
      }
    }
    return { width, height, data, colorSpace: 'srgb' };
  }

  it('averages source cells into the target grid', () => {
    // 4×2 全灰 100 → 2×1 输出两个格子均约 100
    const source = makeImageData(4, 2, () => [100, 100, 100, 255]);
    const gray = downsampleToGrayscale(source, 2, 1);
    expect(gray).toHaveLength(2);
    expect(gray[0]).toBe(100);
    expect(gray[1]).toBe(100);
  });

  it('keeps black and white regions distinct after downsampling', () => {
    const source = makeImageData(4, 4, (x) => (x < 2 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    const gray = downsampleToGrayscale(source, 2, 2);
    // 行优先：第 0、1 格为左半黑区，第 2、3 格为右半白区
    expect(gray[0]).toBe(0);
    expect(gray[1]).toBe(255);
    expect(gray[2]).toBe(0);
    expect(gray[3]).toBe(255);
  });
});

describe('renderColorHtml', () => {
  it('escapes HTML-significant characters and keeps newlines', () => {
    const html = renderColorHtml('<\n', [[255, 0, 0], [0, 255, 0]]);
    expect(html).toContain('&lt;');
    expect(html).toContain('<br>');
  });

  it('renders spaces as non-breaking entities without spans', () => {
    const html = renderColorHtml(' ', [[0, 0, 0]]);
    expect(html).toBe('&nbsp;');
  });
});
