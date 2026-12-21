import { describe, expect, it } from 'vitest';
import { bufferToHex, sha256Bytes } from './hash';

const supportsWebCrypto = typeof globalThis.crypto?.subtle?.digest === 'function';

describe('SHA-256 工具', () => {
  it('摘要字节转小写十六进制', () => {
    expect(bufferToHex(new Uint8Array([0, 15, 16, 255]).buffer)).toBe('000f10ff');
  });

  describe.runIf(supportsWebCrypto)('当前 Vitest 支持 WebCrypto', () => {
    it('空字节与 abc 符合标准 SHA-256 向量', async () => {
      const encoder = new TextEncoder();
      await expect(sha256Bytes(new Uint8Array(0))).resolves.toBe(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      );
      await expect(sha256Bytes(encoder.encode('abc'))).resolves.toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
    });
  });
});
