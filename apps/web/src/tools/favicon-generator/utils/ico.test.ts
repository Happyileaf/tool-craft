import { describe, expect, it } from 'vitest';
import { MAX_ICO_IMAGES } from '../constants';
import { buildIco, type IcoImage } from './ico';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function createPng(...payload: number[]): Uint8Array {
  return Uint8Array.from([...PNG_SIGNATURE, ...payload]);
}

function createImage(size: number, ...payload: number[]): IcoImage {
  return { size, png: createPng(...payload) };
}

function readEntry(view: DataView, index: number) {
  const offset = 6 + index * 16;
  return {
    offset,
    width: view.getUint8(offset),
    height: view.getUint8(offset + 1),
    colorCount: view.getUint8(offset + 2),
    reserved: view.getUint8(offset + 3),
    planes: view.getUint16(offset + 4, true),
    bitCount: view.getUint16(offset + 6, true),
    byteLength: view.getUint32(offset + 8, true),
    dataOffset: view.getUint32(offset + 12, true),
  };
}

describe('buildIco 文件头与目录', () => {
  it('单张 32px 图像生成正确的 ICONDIR、ICONDIRENTRY 和 PNG 数据', () => {
    const png = createPng(1, 2, 3, 4);
    const ico = buildIco([{ size: 32, png }]);
    const view = new DataView(ico.buffer);

    expect(ico).toHaveLength(6 + 16 + png.length);
    expect(view.getUint16(0, true)).toBe(0);
    expect(view.getUint16(2, true)).toBe(1);
    expect(view.getUint16(4, true)).toBe(1);

    const entry = readEntry(view, 0);
    expect(entry.width).toBe(32);
    expect(entry.height).toBe(32);
    expect(entry.colorCount).toBe(0);
    expect(entry.reserved).toBe(0);
    expect(entry.planes).toBe(1);
    expect(entry.bitCount).toBe(32);
    expect(entry.byteLength).toBe(png.length);
    expect(entry.dataOffset).toBe(22);
    expect(Array.from(ico.slice(entry.dataOffset))).toEqual(Array.from(png));
  });

  it('多张图像按小端序写入连续且不重叠的偏移与载荷', () => {
    const images = [
      createImage(16, 0x11),
      createImage(32, 0x22, 0x33),
      createImage(48, 0x44, 0x55, 0x66),
      createImage(64, 0x77, 0x88, 0x99, 0xaa),
    ];
    const ico = buildIco(images);
    const view = new DataView(ico.buffer);
    const directoryBytes = images.length * 16;

    expect(view.getUint16(4, true)).toBe(images.length);
    expect(ico).toHaveLength(6 + directoryBytes + images.reduce((sum, image) => sum + image.png.length, 0));

    let expectedOffset = 6 + directoryBytes;
    images.forEach((image, index) => {
      const entry = readEntry(view, index);
      expect(entry.width).toBe(image.size);
      expect(entry.height).toBe(image.size);
      expect(entry.byteLength).toBe(image.png.length);
      expect(entry.dataOffset).toBe(expectedOffset);
      expect(
        Array.from(
          ico.slice(entry.dataOffset, entry.dataOffset + entry.byteLength),
        ),
      ).toEqual(Array.from(image.png));
      expectedOffset += image.png.length;
    });

    const lastEntry = readEntry(view, images.length - 1);
    expect(lastEntry.dataOffset + lastEntry.byteLength).toBe(ico.length);
  });

  it('256px 的宽高在目录中编码为 0，1px 保持为 1', () => {
    const ico = buildIco([createImage(1), createImage(256)]);
    const view = new DataView(ico.buffer);

    expect(readEntry(view, 0).width).toBe(1);
    expect(readEntry(view, 0).height).toBe(1);
    expect(readEntry(view, 1).width).toBe(0);
    expect(readEntry(view, 1).height).toBe(0);
  });
});

describe('buildIco 边界校验', () => {
  it('拒绝空图像列表', () => {
    expect(() => buildIco([])).toThrow('至少需要一张');
  });

  it(`拒绝超过 ${MAX_ICO_IMAGES} 张图像`, () => {
    const images = Array.from({ length: MAX_ICO_IMAGES + 1 }, () =>
      createImage(16),
    );
    expect(() => buildIco(images)).toThrow(`最多包含 ${MAX_ICO_IMAGES} 张`);
  });

  it('允许恰好 256 张图像并正确记录目录计数', () => {
    const images = Array.from({ length: MAX_ICO_IMAGES }, () =>
      createImage(16),
    );
    const ico = buildIco(images);
    const view = new DataView(ico.buffer);

    expect(view.getUint16(4, true)).toBe(MAX_ICO_IMAGES);
    const pngBytes = createImage(16).png.length;
    expect(pngBytes).toBe(PNG_SIGNATURE.length);
    expect(readEntry(view, 255).dataOffset).toBe(
      6 + 256 * 16 + 255 * pngBytes,
    );
  });

  it.each([0, -1, 257, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '拒绝非法尺寸 %s',
    (size) => {
      expect(() => buildIco([createImage(size)])).toThrow('1–256');
    },
  );

  it('拒绝非 PNG 或短于 PNG 签名的数据', () => {
    expect(() =>
      buildIco([{ size: 32, png: Uint8Array.from([1, 2, 3, 4]) }]),
    ).toThrow('PNG');
    expect(() =>
      buildIco([{ size: 32, png: Uint8Array.from(PNG_SIGNATURE.slice(0, 7)) }]),
    ).toThrow('PNG');
  });

  it('校验全部条目后再写入，不因后续非法条目返回部分 ICO', () => {
    expect(() =>
      buildIco([createImage(32, 1, 2, 3), createImage(0)]),
    ).toThrow('1–256');
  });
});
