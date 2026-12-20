export const ICONDIR_SIZE = 6;
export const ICONDIRENTRY_SIZE = 16;

export class IcoParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IcoParseError';
  }
}

export type IcoIssueSeverity = 'error' | 'warning';
export type IcoImageFormat = 'png' | 'dib' | 'jpeg' | 'gif' | 'webp' | 'unknown';

export interface IcoIssue {
  severity: IcoIssueSeverity;
  code: string;
  message: string;
  entryIndex: number | null;
  offset: number | null;
}

export interface IcoImageInfo {
  format: IcoImageFormat;
  label: string;
  width: number | null;
  height: number | null;
  bitCount: number | null;
  colorType: number | null;
  compression: number | null;
  dibHeaderSize: number | null;
  /** DIB 原始 biHeight；负值表示自顶向下排列。 */
  dibHeight: number | null;
  /** ICO/CUR 的 DIB 高度通常包含 XOR 位图与 AND 掩码，约为 XOR 高度的两倍。 */
  xorHeight: number | null;
  magicHex: string;
  metadataComplete: boolean;
}

export interface IcoDirectoryEntry {
  index: number;
  directoryOffset: number;
  widthByte: number;
  heightByte: number;
  colorCount: number;
  reserved: number;
  planesOrHotspotX: number;
  bitCountOrHotspotY: number;
  bytesInRes: number;
  imageOffset: number;
  width: number;
  height: number;
  planes: number;
  bitCount: number;
  hotspotX: number | null;
  hotspotY: number | null;
  endOffset: number;
  inBounds: boolean;
  overlapsDirectory: boolean;
  overlaps: number[];
  image: IcoImageInfo;
}

export interface IcoHeader {
  reserved: number;
  type: number;
  typeLabel: string;
  count: number;
  directoryEnd: number;
  completeEntries: number;
}

export interface IcoParseResult {
  totalBytes: number;
  header: IcoHeader | null;
  entries: IcoDirectoryEntry[];
  issues: IcoIssue[];
  errorCount: number;
  warningCount: number;
}

const DIB_HEADER_SIZES = new Set([12, 40, 52, 56, 108, 124]);

function issue(
  issues: IcoIssue[],
  severity: IcoIssueSeverity,
  code: string,
  message: string,
  entryIndex: number | null = null,
  offset: number | null = null,
): void {
  issues.push({ severity, code, message, entryIndex, offset });
}

function readInt32(view: DataView, offset: number): number {
  return view.getInt32(offset, true);
}

function emptyImage(available: Uint8Array): IcoImageInfo {
  return {
    format: 'unknown',
    label: '未知载荷',
    width: null,
    height: null,
    bitCount: null,
    colorType: null,
    compression: null,
    dibHeaderSize: null,
    dibHeight: null,
    xorHeight: null,
    magicHex: bytesToHex(available.subarray(0, 8)),
    metadataComplete: false,
  };
}

/**
 * 只检查条目声明范围内实际存在的字节，不将缺失载荷误读为其他图像结构。
 */
export function inspectImagePayload(bytes: Uint8Array, imageOffset: number, size: number): IcoImageInfo {
  const availableLength = Math.max(0, Math.min(size, bytes.length - imageOffset));
  const available = imageOffset >= 0 && imageOffset < bytes.length
    ? bytes.subarray(imageOffset, imageOffset + availableLength)
    : new Uint8Array();
  const magicHex = bytesToHex(available.subarray(0, 8));

  if (
    available.length >= 8 &&
    available[0] === 0x89 &&
    available[1] === 0x50 &&
    available[2] === 0x4e &&
    available[3] === 0x47 &&
    available[4] === 0x0d &&
    available[5] === 0x0a &&
    available[6] === 0x1a &&
    available[7] === 0x0a
  ) {
    const view = new DataView(available.buffer, available.byteOffset, available.byteLength);
    const hasDimensions = available.length >= 24;
    const width = hasDimensions ? view.getUint32(16, false) : null;
    const height = hasDimensions ? view.getUint32(20, false) : null;
    return {
      ...emptyImage(available),
      format: 'png',
      label: 'PNG',
      width,
      height,
      bitCount: available.length >= 25 ? available[24]! : null,
      colorType: available.length >= 26 ? available[25]! : null,
      metadataComplete: available.length >= 33,
      magicHex,
    };
  }

  if (available.length >= 4) {
    const headerSize = new DataView(available.buffer, available.byteOffset, available.byteLength).getUint32(0, true);
    if (DIB_HEADER_SIZES.has(headerSize)) {
      const view = new DataView(available.buffer, available.byteOffset, available.byteLength);
      const core = headerSize === 12;
      const hasCoreDimensions = available.length >= 12;
      const hasInfoDimensions = available.length >= 16;
      const hasDimensions = core ? hasCoreDimensions : hasInfoDimensions;
      let width: number | null = null;
      let rawHeight: number | null = null;
      let bitCount: number | null = null;
      let compression: number | null = null;

      if (hasDimensions) {
        width = core ? view.getUint16(4, true) : readInt32(view, 4);
        rawHeight = core ? view.getUint16(6, true) : readInt32(view, 8);
      }
      if (core && available.length >= 12) {
        bitCount = view.getUint16(10, true);
      }
      if (!core && available.length >= 16) {
        bitCount = view.getUint16(14, true);
      }
      if (!core && available.length >= 20) {
        compression = view.getUint32(16, true);
      }
      const absoluteHeight = rawHeight === null ? null : Math.abs(rawHeight);
      return {
        ...emptyImage(available),
        format: 'dib',
        label: core ? 'DIB / BITMAPCOREHEADER' : 'DIB / BITMAPINFOHEADER',
        width,
        height: absoluteHeight,
        bitCount,
        compression,
        dibHeaderSize: headerSize,
        dibHeight: rawHeight,
        xorHeight: absoluteHeight === null ? null : absoluteHeight / 2,
        metadataComplete: hasDimensions && bitCount !== null,
        magicHex,
      };
    }
  }

  let format: IcoImageFormat = 'unknown';
  let label = '未知载荷';
  if (available.length >= 3 && available[0] === 0xff && available[1] === 0xd8 && available[2] === 0xff) {
    format = 'jpeg';
    label = 'JPEG';
  } else if (
    available.length >= 6 &&
    available[0] === 0x47 &&
    available[1] === 0x49 &&
    available[2] === 0x46 &&
    available[3] === 0x38 &&
    available[4] === 0x39 &&
    (available[5] === 0x61 || available[5] === 0x62)
  ) {
    format = 'gif';
    label = 'GIF';
  } else if (
    available.length >= 12 &&
    available[0] === 0x52 &&
    available[1] === 0x49 &&
    available[2] === 0x46 &&
    available[3] === 0x46 &&
    available[8] === 0x57 &&
    available[9] === 0x45 &&
    available[10] === 0x42 &&
    available[11] === 0x50
  ) {
    format = 'webp';
    label = 'WebP';
  }

  return { ...emptyImage(available), format, label, magicHex };
}

export function parseIcoBytes(bytes: Uint8Array): IcoParseResult {
  const issues: IcoIssue[] = [];
  if (bytes.length < ICONDIR_SIZE) {
    issue(
      issues,
      'error',
      'header_truncated',
      `ICONDIR 至少需要 ${ICONDIR_SIZE} 字节，当前只有 ${bytes.length} 字节。`,
      null,
      0,
    );
    return {
      totalBytes: bytes.length,
      header: null,
      entries: [],
      issues,
      errorCount: 1,
      warningCount: 0,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reserved = view.getUint16(0, true);
  const type = view.getUint16(2, true);
  const count = view.getUint16(4, true);
  const typeLabel = type === 1 ? 'ICO' : type === 2 ? 'CUR' : `未知类型（${type}）`;
  const directoryEnd = ICONDIR_SIZE + count * ICONDIRENTRY_SIZE;
  const completeEntries = Math.min(count, Math.max(0, Math.floor((bytes.length - ICONDIR_SIZE) / ICONDIRENTRY_SIZE)));
  const header: IcoHeader = { reserved, type, typeLabel, count, directoryEnd, completeEntries };

  if (reserved !== 0) {
    issue(issues, 'error', 'invalid_reserved', `ICONDIR reserved 应为 0，实际为 ${reserved}。`, null, 0);
  }
  if (type !== 1 && type !== 2) {
    issue(issues, 'error', 'unknown_type', `ICONDIR type 应为 1（ICO）或 2（CUR），实际为 ${type}。`, null, 2);
  }
  if (count === 0) {
    issue(issues, 'warning', 'empty_directory', '图像数量为 0；这是一个空图标容器，没有图像条目。', null, 4);
  }
  if (directoryEnd > bytes.length) {
    issue(
      issues,
      'error',
      'directory_truncated',
      `目录声明 ${count} 项，完整目录应到偏移 ${directoryEnd}，但文件只有 ${bytes.length} 字节；仅解析 ${completeEntries} 个完整条目。`,
      null,
      bytes.length,
    );
  }

  const entries: IcoDirectoryEntry[] = [];
  for (let index = 0; index < completeEntries; index += 1) {
    const offset = ICONDIR_SIZE + index * ICONDIRENTRY_SIZE;
    const widthByte = bytes[offset]!;
    const heightByte = bytes[offset + 1]!;
    const colorCount = bytes[offset + 2]!;
    const entryReserved = bytes[offset + 3]!;
    const planesOrHotspotX = view.getUint16(offset + 4, true);
    const bitCountOrHotspotY = view.getUint16(offset + 6, true);
    const bytesInRes = view.getUint32(offset + 8, true);
    const imageOffset = view.getUint32(offset + 12, true);
    const endOffset = imageOffset + bytesInRes;
    const inBounds = imageOffset <= bytes.length && endOffset <= bytes.length;
    const overlapsDirectory = bytesInRes > 0 && imageOffset < directoryEnd && imageOffset + bytesInRes > ICONDIR_SIZE;

    const entry: IcoDirectoryEntry = {
      index,
      directoryOffset: offset,
      widthByte,
      heightByte,
      colorCount,
      reserved: entryReserved,
      planesOrHotspotX,
      bitCountOrHotspotY,
      bytesInRes,
      imageOffset,
      width: widthByte === 0 ? 256 : widthByte,
      height: heightByte === 0 ? 256 : heightByte,
      planes: planesOrHotspotX,
      bitCount: bitCountOrHotspotY,
      hotspotX: type === 2 ? planesOrHotspotX : null,
      hotspotY: type === 2 ? bitCountOrHotspotY : null,
      endOffset,
      inBounds,
      overlapsDirectory,
      overlaps: [],
      image: inspectImagePayload(bytes, imageOffset, bytesInRes),
    };
    entries.push(entry);

    if (entryReserved !== 0) {
      issue(
        issues,
        'error',
        'entry_reserved_nonzero',
        `目录项 #${index + 1} 的 reserved 应为 0，实际为 ${entryReserved}。`,
        index,
        offset + 3,
      );
    }
    if (bytesInRes === 0) {
      issue(issues, 'error', 'empty_payload', `目录项 #${index + 1} 的 bytesInRes 为 0。`, index, offset + 8);
    } else if (!inBounds) {
      issue(
        issues,
        'error',
        'payload_out_of_bounds',
        `目录项 #${index + 1} 声明数据范围 ${imageOffset}..${endOffset}（不含结束位置），超出文件长度 ${bytes.length}。`,
        index,
        offset + 12,
      );
    } else if (entry.image.format === 'unknown') {
      issue(
        issues,
        'warning',
        'unknown_payload',
        `目录项 #${index + 1} 既不是已识别的 PNG，也不是受支持的 DIB 或常见浏览器图像签名。`,
        index,
        imageOffset,
      );
    }

    if (overlapsDirectory) {
      issue(
        issues,
        'warning',
        'payload_overlaps_directory',
        `目录项 #${index + 1} 的图像数据范围与 ICONDIR/目录表（0..${directoryEnd}，不含结束位置）重叠。`,
        index,
        imageOffset,
      );
    }
  }

  for (let index = 0; index < entries.length; index += 1) {
    const current = entries[index]!;
    if (!current.inBounds || current.bytesInRes === 0) continue;
    for (let previousIndex = 0; previousIndex < index; previousIndex += 1) {
      const previous = entries[previousIndex]!;
      if (!previous.inBounds || previous.bytesInRes === 0) continue;
      const overlaps = current.imageOffset < previous.endOffset && previous.imageOffset < current.endOffset;
      if (!overlaps) continue;
      current.overlaps.push(previous.index);
      previous.overlaps.push(current.index);
      issue(
        issues,
        'warning',
        'payload_overlap',
        `目录项 #${current.index + 1} 与 #${previous.index + 1} 的图像数据范围重叠（${current.imageOffset}..${current.endOffset} 与 ${previous.imageOffset}..${previous.endOffset}，均不含结束位置）。`,
        current.index,
        current.imageOffset,
      );
    }
  }

  return {
    totalBytes: bytes.length,
    header,
    entries,
    issues,
    errorCount: issues.filter((item) => item.severity === 'error').length,
    warningCount: issues.filter((item) => item.severity === 'warning').length,
  };
}

export function parseHexBytes(input: string): Uint8Array {
  const trimmed = input.trim();
  const withoutPrefix = /^0x/i.test(trimmed) ? trimmed.slice(2) : trimmed;
  const compact = withoutPrefix.replace(/\s+/g, '');
  if (!compact) return new Uint8Array();
  if (compact.length % 2 !== 0) {
    throw new IcoParseError('十六进制字符数量必须为偶数。');
  }
  if (!/^[0-9a-fA-F]+$/.test(compact)) {
    throw new IcoParseError('输入包含非十六进制字符；请仅输入十六进制字节，可使用空格或换行分隔。');
  }
  return Uint8Array.from({ length: compact.length / 2 }, (_, index) =>
    Number.parseInt(compact.slice(index * 2, index * 2 + 2), 16),
  );
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

export function serializeIcoResult(result: IcoParseResult): string {
  return JSON.stringify(result, null, 2);
}
