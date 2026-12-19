export class CobsError extends Error {}

export function parseHex(input: string): Uint8Array {
  const compact = input.replace(/\s+/g, '').replace(/^0x/i, '');
  if (compact.length % 2 !== 0) {
    throw new CobsError('十六进制字符数量必须为偶数。');
  }
  if (!/^[0-9a-fA-F]*$/.test(compact)) {
    const invalidIndex = compact.search(/[^0-9a-fA-F]/);
    throw new CobsError(`包含无效十六进制字符（位置 ${invalidIndex + 1}）。`);
  }
  const bytes = new Uint8Array(compact.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(compact.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export function formatHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

export function encodeCobs(input: Uint8Array): Uint8Array {
  const output: number[] = [];
  let block: number[] = [];

  const flush = (code: number) => {
    output.push(code, ...block);
    block = [];
  };

  for (const byte of input) {
    if (byte === 0) {
      flush(block.length + 1);
    } else if (block.length === 254) {
      flush(0xff);
      block.push(byte);
    } else {
      block.push(byte);
    }
  }
  flush(block.length + 1);
  return Uint8Array.from(output);
}

export function decodeCobs(input: Uint8Array): Uint8Array {
  let end = input.length;
  if (end > 0 && input[end - 1] === 0) {
    end -= 1;
  }
  if (end === 0) {
    throw new CobsError('编码数据不能为空。');
  }

  const output: number[] = [];
  let position = 0;
  while (position < end) {
    const code = input[position]!;
    const dataStart = position + 1;
    const dataEnd = dataStart + code - 1;
    if (code === 0) {
      throw new CobsError(`第 ${position + 1} 字节出现帧内 0x00；仅允许一个末尾帧分隔符。`);
    }
    if (dataEnd > end) {
      throw new CobsError(`第 ${position + 1} 字节声明的码块长度超出输入范围。`);
    }
    for (let index = dataStart; index < dataEnd; index += 1) {
      output.push(input[index]!);
    }
    position = dataEnd;
    if (code < 0xff && position < end) {
      output.push(0);
    }
  }
  return Uint8Array.from(output);
}
