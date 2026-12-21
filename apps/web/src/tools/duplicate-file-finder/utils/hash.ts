/** 将 WebCrypto 摘要转换为小写十六进制字符串。 */
export function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** 对字节计算 SHA-256；调用方负责在 Worker 中处理大文件。 */
export async function sha256Bytes(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest({ name: 'SHA-256' }, data as BufferSource);
  return bufferToHex(digest);
}
