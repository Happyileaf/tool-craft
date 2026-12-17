import { MAX_ICO_IMAGES } from '../constants';

/** 单个待写入 ICO 的 PNG 图像 */
export interface IcoImage {
  /** 图像边长，取值 1–256；256 在目录中编码为 0 */
  size: number;
  /** 完整 PNG 文件字节 */
  png: Uint8Array;
}

const ICO_HEADER_BYTES = 6;
const ICO_DIRECTORY_ENTRY_BYTES = 16;
const ICO_TYPE_ICON = 1;
const ICO_COLOR_COUNT = 0;
const ICO_PLANES = 1;
const ICO_BIT_COUNT = 32;
const MAX_UINT32 = 0xff_ff_ff_ff;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(png: Uint8Array): boolean {
  return (
    png.length >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((byte, index) => png[index] === byte)
  );
}

/**
 * 将多幅 PNG 打包为单文件 ICO。
 * ICO 头部与目录均使用小端序，目录后的图像数据按输入顺序连续排列。
 */
export function buildIco(images: readonly IcoImage[]): Uint8Array {
  if (images.length === 0) {
    throw new Error('ICO 至少需要一张图片');
  }
  if (images.length > MAX_ICO_IMAGES) {
    throw new Error(`ICO 最多包含 ${MAX_ICO_IMAGES} 张图片`);
  }

  const directoryBytes = images.length * ICO_DIRECTORY_ENTRY_BYTES;
  let dataOffset = ICO_HEADER_BYTES + directoryBytes;

  for (const image of images) {
    if (
      !Number.isInteger(image.size) ||
      image.size < 1 ||
      image.size > 256
    ) {
      throw new Error('ICO 图像尺寸必须为 1–256 像素');
    }
    if (!isPng(image.png)) {
      throw new Error('ICO 仅能打包完整的 PNG 图像数据');
    }
    if (image.png.length > MAX_UINT32 || dataOffset > MAX_UINT32) {
      throw new Error('ICO 文件过大');
    }
    dataOffset += image.png.length;
    if (dataOffset > MAX_UINT32) throw new Error('ICO 文件过大');
  }

  const totalBytes = dataOffset;
  const ico = new Uint8Array(totalBytes);
  const view = new DataView(ico.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, ICO_TYPE_ICON, true);
  view.setUint16(4, images.length, true);

  let imageOffset = ICO_HEADER_BYTES + directoryBytes;
  images.forEach((image, index) => {
    const entryOffset = ICO_HEADER_BYTES + index * ICO_DIRECTORY_ENTRY_BYTES;
    const encodedSize = image.size === 256 ? 0 : image.size;

    ico[entryOffset] = encodedSize;
    ico[entryOffset + 1] = encodedSize;
    ico[entryOffset + 2] = ICO_COLOR_COUNT;
    ico[entryOffset + 3] = 0;
    view.setUint16(entryOffset + 4, ICO_PLANES, true);
    view.setUint16(entryOffset + 6, ICO_BIT_COUNT, true);
    view.setUint32(entryOffset + 8, image.png.length, true);
    view.setUint32(entryOffset + 12, imageOffset, true);
    ico.set(image.png, imageOffset);
    imageOffset += image.png.length;
  });

  return ico;
}
