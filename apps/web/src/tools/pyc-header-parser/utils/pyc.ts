export const PYC_HEADER_SIZE = 16;

export class PycHeaderError extends Error {}

export type PycHeader = {
  totalBytes: number;
  payloadBytes: number;
  magicHex: string;
  magicNumber: number;
  magicLineEndingValid: boolean;
  flags: number;
  hashBased: boolean;
  checkedHash: boolean;
  timestamp?: {
    mtimeSeconds: number;
    mtimeIso: string;
    sourceSize: number;
  };
  sourceHash?: string;
  warnings: string[];
};

export function parsePycHeader(bytes: Uint8Array): PycHeader {
  if (bytes.length < PYC_HEADER_SIZE) {
    throw new PycHeaderError(`文件头至少需要 ${PYC_HEADER_SIZE} 字节，当前只有 ${bytes.length} 字节。`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = view.getUint32(4, true);
  const hashBased = (flags & 0b1) !== 0;
  const checkedHash = (flags & 0b10) !== 0;
  const reservedFlags = flags & ~0b11;
  if (reservedFlags !== 0) {
    throw new PycHeaderError(`无法识别的 flags 位：0x${reservedFlags.toString(16).toUpperCase()}；仅 bit 0 和 bit 1 已定义。`);
  }
  if (!hashBased && checkedHash) {
    throw new PycHeaderError('flags bit 1（checked-hash）只能在 bit 0（hash-based）为 1 时设置。');
  }

  const magicBytes = Array.from(bytes.slice(0, 4));
  const magicHex = magicBytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  const warnings: string[] = [];
  const magicLineEndingValid = bytes[2] === 0x0d && bytes[3] === 0x0a;
  if (!magicLineEndingValid) {
    warnings.push('magic 的第 3、4 字节不是 CPython 常见的 0D 0A，请确认文件类型或字节序。');
  }

  const header: PycHeader = {
    totalBytes: bytes.length,
    payloadBytes: bytes.length - PYC_HEADER_SIZE,
    magicHex,
    magicNumber: view.getUint16(0, true),
    magicLineEndingValid,
    flags,
    hashBased,
    checkedHash,
    warnings,
  };

  if (hashBased) {
    header.sourceHash = Array.from(bytes.slice(8, 16), (byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  } else {
    const mtimeSeconds = view.getUint32(8, true);
    header.timestamp = {
      mtimeSeconds,
      mtimeIso: new Date(mtimeSeconds * 1000).toISOString(),
      sourceSize: view.getUint32(12, true),
    };
  }
  return header;
}

export function parseHexBytes(input: string): Uint8Array {
  const compact = input.replace(/\s+/g, '').replace(/^0x/i, '');
  if (!compact) return new Uint8Array();
  if (compact.length % 2 !== 0) {
    throw new PycHeaderError('十六进制字符数量必须为偶数。');
  }
  if (!/^[0-9a-fA-F]+$/.test(compact)) {
    throw new PycHeaderError('输入包含非十六进制字符。');
  }
  return Uint8Array.from({ length: compact.length / 2 }, (_, index) =>
    Number.parseInt(compact.slice(index * 2, index * 2 + 2), 16),
  );
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}
