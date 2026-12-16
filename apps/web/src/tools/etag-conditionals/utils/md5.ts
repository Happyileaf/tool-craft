/**
 * MD5 的原始字节输入实现，改编自 hash-generator/utils/md5.ts。
 * 原实现的 md5Hex 只接收字符串并在内部编码为 UTF-8，不能用于文件二进制内容。
 */

function rotateLeft(value: number, shiftBits: number): number {
  return (value << shiftBits) | (value >>> (32 - shiftBits));
}

function toLittleEndianHex(word: number): string {
  let hex = '';
  for (let byteIndex = 0; byteIndex < 4; byteIndex += 1) {
    const byte = (word >>> (byteIndex * 8)) & 0xff;
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

const SHIFT_AMOUNTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const ROUND_CONSTANTS = Uint32Array.from(
  { length: 64 },
  (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 0x100000000),
);

/**
 * 计算任意字节的 RFC 1321 MD5 摘要。
 *
 * @param data 原始字节
 * @returns 小写 32 位十六进制摘要
 */
export function md5BytesHex(data: Uint8Array): string {
  const originalByteLength = data.length;
  const paddedLength = Math.ceil((originalByteLength + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(data);
  padded[originalByteLength] = 0x80;

  // 按 64 位小端写入位长度；低 32 位先取低 29 位字节数，避免先乘 8 丢失精度。
  const lengthLow = (originalByteLength % 0x20000000) * 8;
  const lengthHigh = Math.floor(originalByteLength / 0x20000000) >>> 0;
  const lengthView = new DataView(padded.buffer);
  lengthView.setUint32(paddedLength - 8, lengthLow, true);
  lengthView.setUint32(paddedLength - 4, lengthHigh, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let chunkStart = 0; chunkStart < paddedLength; chunkStart += 64) {
    const chunkView = new DataView(padded.buffer, chunkStart, 64);
    const words = new Uint32Array(16);
    for (let wordIndex = 0; wordIndex < 16; wordIndex += 1) {
      words[wordIndex] = chunkView.getUint32(wordIndex * 4, true);
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let step = 0; step < 64; step += 1) {
      let fValue: number;
      let wordIndex: number;

      if (step < 16) {
        fValue = (b & c) | (~b & d);
        wordIndex = step;
      } else if (step < 32) {
        fValue = (d & b) | (~d & c);
        wordIndex = (5 * step + 1) % 16;
      } else if (step < 48) {
        fValue = b ^ c ^ d;
        wordIndex = (3 * step + 5) % 16;
      } else {
        fValue = c ^ (b | ~d);
        wordIndex = (7 * step) % 16;
      }

      fValue = (fValue + a + ROUND_CONSTANTS[step]! + words[wordIndex]!) | 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotateLeft(fValue, SHIFT_AMOUNTS[step]!)) | 0;
    }

    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  return (
    toLittleEndianHex(a0) +
    toLittleEndianHex(b0) +
    toLittleEndianHex(c0) +
    toLittleEndianHex(d0)
  );
}
