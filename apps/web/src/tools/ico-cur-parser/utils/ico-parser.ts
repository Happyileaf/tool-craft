export type IcoCurImageKind = 'png' | 'dib';

export interface IcoCurHeader {
  reserved: number;
  type: number;
  count: number;
  /** 头部十六进制，固定 6 字节 */
  hex: string;
}

export interface IcoCurEntry {
  index: number;
  /** 原始字节为 0 时，width / height 均为 256 */
  width: number;
  height: number;
  widthRaw: number;
  heightRaw: number;
  colorCount: number;
  reserved: number;
  /** 仅 ICO 有意义 */
  planes?: number;
  bitCount?: number;
  /** 仅 CUR 有意义 */
  hotspotX?: number;
  hotspotY?: number;
  bytesInRes: number;
  imageOffset: number;
  /** ENTRY 在文件中的偏移 */
  directoryOffset: number;
  /** ENTRY 十六进制，固定 16 字节 */
  directoryHex: string;
  imageKind: IcoCurImageKind;
  /** 载荷前 16 字节；空载荷为空字符串 */
  payloadHex: string;
}

export interface IcoCurParseResult {
  ok: boolean;
  fileName?: string;
  fileSize: number;
  header?: IcoCurHeader;
  entries: IcoCurEntry[];
  warnings: string[];
  error?: string;
}

const HEADER_LENGTH = 6;
const ENTRY_LENGTH = 16;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function toHex(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  for (let index = 0; index < length; index += 1) {
    const byte = bytes[start + index]!;
    text += byte.toString(16).padStart(2, '0').toUpperCase();
    if (index < length - 1) text += ' ';
  }
  return text;
}

function isPng(bytes: Uint8Array, offset: number, size: number): boolean {
  return PNG_SIGNATURE.every((value, index) =>
    index < size && bytes[offset + index] === value
  );
}

/** 解析 ICO/CUR 目录与条目边界，不展开 DIB 内部结构。 */
export function parseIcoCur(
  input: ArrayBuffer | Uint8Array,
  fileName?: string
): IcoCurParseResult {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const fileSize = bytes.byteLength;
  const warnings: string[] = [];
  const base = {
    fileName,
    fileSize,
    warnings,
    entries: [] as IcoCurEntry[],
  };

  if (fileSize < HEADER_LENGTH) {
    return {
      ...base,
      ok: false,
      error: `文件头被截断：ICONDIR 至少需要 ${HEADER_LENGTH} 字节，当前只有 ${fileSize} 字节`,
    };
  }

  // 所有 DataView 读取前均已完成对应长度检查。
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reserved = view.getUint16(0, true);
  const type = view.getUint16(2, true);
  const count = view.getUint16(4, true);
  const header: IcoCurHeader = {
    reserved,
    type,
    count,
    hex: toHex(bytes, 0, HEADER_LENGTH),
  };
  const withHeader = { ...base, header };

  if (reserved !== 0) {
    return {
      ...withHeader,
      ok: false,
      error: `ICONDIR.reserved 必须为 0，实际为 ${reserved}（0x${reserved.toString(16).toUpperCase()}）`,
    };
  }
  if (type !== 1 && type !== 2) {
    return {
      ...withHeader,
      ok: false,
      error: `ICONDIR.type 必须为 1（ICO）或 2（CUR），实际为 ${type}`,
    };
  }
  if (count === 0) {
    return { ...withHeader, ok: false, error: 'ICONDIR.count 必须大于 0，文件中没有图像条目' };
  }

  const directorySize = count * ENTRY_LENGTH;
  const directoryEnd = HEADER_LENGTH + directorySize;
  if (fileSize < directoryEnd) {
    return {
      ...withHeader,
      ok: false,
      error: `图像目录被截断：${count} 个 ENTRY 需要目录区至偏移 ${directoryEnd}，文件总大小仅 ${fileSize} 字节，缺少 ${directoryEnd - fileSize} 字节`,
    };
  }

  const entries: IcoCurEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    const offset = HEADER_LENGTH + index * ENTRY_LENGTH;
    const entryReserved = bytes[offset + 3]!;
    if (entryReserved !== 0) {
      return {
        ...withHeader,
        entries,
        ok: false,
        error: `第 ${index + 1} 个 ENTRY.reserved 必须为 0，实际为 ${entryReserved}（目录偏移 ${offset + 3}）`,
      };
    }

    const widthRaw = bytes[offset]!;
    const heightRaw = bytes[offset + 1]!;
    const bytesInRes = view.getUint32(offset + 8, true);
    const imageOffset = view.getUint32(offset + 12, true);

    if (imageOffset > fileSize || bytesInRes > fileSize - imageOffset) {
      const end = imageOffset + bytesInRes;
      return {
        ...withHeader,
        entries,
        ok: false,
        error: `第 ${index + 1} 个条目载荷越界：偏移 ${imageOffset}、大小 ${bytesInRes} 字节，结束偏移为 ${end}，但文件总大小为 ${fileSize} 字节`,
      };
    }

    const isCur = type === 2;
    entries.push({
      index,
      width: widthRaw === 0 ? 256 : widthRaw,
      height: heightRaw === 0 ? 256 : heightRaw,
      widthRaw,
      heightRaw,
      colorCount: bytes[offset + 2]!,
      reserved: entryReserved,
      planes: isCur ? undefined : view.getUint16(offset + 4, true),
      bitCount: isCur ? undefined : view.getUint16(offset + 6, true),
      hotspotX: isCur ? view.getUint16(offset + 4, true) : undefined,
      hotspotY: isCur ? view.getUint16(offset + 6, true) : undefined,
      bytesInRes,
      imageOffset,
      directoryOffset: offset,
      directoryHex: toHex(bytes, offset, ENTRY_LENGTH),
      imageKind: isPng(bytes, imageOffset, bytesInRes) ? 'png' : 'dib',
      payloadHex: toHex(bytes, imageOffset, Math.min(16, bytesInRes)),
    });
  }

  for (let left = 0; left < entries.length; left += 1) {
    const a = entries[left]!;
    if (a.bytesInRes === 0) continue;
    const aEnd = a.imageOffset + a.bytesInRes;
    for (let right = left + 1; right < entries.length; right += 1) {
      const b = entries[right]!;
      if (b.bytesInRes === 0) continue;
      const bEnd = b.imageOffset + b.bytesInRes;
      if (a.imageOffset < bEnd && b.imageOffset < aEnd) {
        warnings.push(
          `第 ${left + 1} 与第 ${right + 1} 个条目的载荷区间重叠：[${a.imageOffset}, ${aEnd}) 与 [${b.imageOffset}, ${bEnd})`
        );
      }
    }
  }

  return { ...withHeader, entries, ok: true };
}
