import type { InputEncoding } from '../constants';

/**
 * 把按指定编码书写的输入解析为原始字节序列。
 *
 * @param raw - 原始输入字符串
 * @param encoding - text（UTF-8）/ hex / base64
 * @returns 解析出的字节数组
 * @throws 当 hex/base64 格式非法时抛出带中文提示的错误
 */
export function decodeInput(raw: string, encoding: InputEncoding): Uint8Array {
  if (encoding === 'text') {
    return new TextEncoder().encode(raw);
  }

  if (encoding === 'hex') {
    const cleaned = raw.replace(/\s+/g, '').replace(/^0x/i, '');
    if (cleaned.length === 0) {
      return new Uint8Array(0);
    }
    if (!/^[0-9a-fA-F]*$/.test(cleaned) || cleaned.length % 2 !== 0) {
      throw new Error('Hex 输入必须为偶数个十六进制字符（0-9a-f），可含空白或 0x 前缀');
    }
    const bytes = new Uint8Array(cleaned.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  // base64：浏览器 atob 解码后逐字符取字节
  const compact = raw.replace(/\s+/g, '');
  if (compact.length === 0) {
    return new Uint8Array(0);
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 !== 0) {
    throw new Error('Base64 输入格式非法，请检查字符与填充（=）');
  }
  let binary: string;
  try {
    binary = atob(compact);
  } catch {
    throw new Error('Base64 输入无法解码');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
