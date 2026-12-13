import { describe, expect, it } from 'vitest';
import { md5BytesHex } from './md5Bytes';
import {
  ChecksumAlgorithm,
  ALGORITHM_BITS,
  compareChecksum,
  computeFileChecksums,
  digestBytes,
  formatFileSize,
  normalizeHash,
} from './checksum';

const encoder = new TextEncoder();

describe('md5BytesHex', () => {
  it('空字节的 MD5 与 RFC 1321 向量一致', () => {
    expect(md5BytesHex(new Uint8Array(0))).toBe(
      'd41d8cd98f00b204e9800998ecf8427e',
    );
  });

  it('abc 的 MD5 与标准向量一致', () => {
    expect(md5BytesHex(encoder.encode('abc'))).toBe(
      '900150983cd24fb0d6963f7d28e17f72',
    );
  });

  it('超过单块（>64 字节）输入走多块填充正确', () => {
    const longText = 'The quick brown fox jumps over the lazy dog';
    expect(md5BytesHex(encoder.encode(longText))).toBe(
      '9e107d9d372bb6826bd81d3542a419d6',
    );
  });

  it('对任意二进制字节（含 0x00/0xff）输出确定的 32 位小写十六进制', () => {
    const binary = new Uint8Array([0, 255, 128, 1, 2, 3, 127, 128]);
    const first = md5BytesHex(binary);
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(md5BytesHex(binary)).toBe(first);
  });
});

describe('digestBytes / computeFileChecksums', () => {
  it('SHA-1/256/512 对 abc 的摘要与标准向量一致', async () => {
    const data = encoder.encode('abc');
    const sha1 = await digestBytes(ChecksumAlgorithm.SHA1, data);
    const sha256 = await digestBytes(ChecksumAlgorithm.SHA256, data);
    const sha512 = await digestBytes(ChecksumAlgorithm.SHA512, data);
    expect(sha1.value).toBe(
      'a9993e364706816aba3e25717850c26c9cd0d89d',
    );
    expect(sha256.value).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha512.value).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
  });

  it('computeFileChecksums 一次返回四种算法且携带正确位长', async () => {
    const results = await computeFileChecksums(encoder.encode('abc'));
    expect(results).toHaveLength(4);
    expect(results.map((item) => item.algorithm)).toEqual(
      Object.values(ChecksumAlgorithm),
    );
    expect(results.map((item) => item.bits)).toEqual([128, 160, 256, 512]);
    expect(results.every((item) => /^[0-9a-f]+$/.test(item.value))).toBe(
      true,
    );
  });

  it('位长映射与各算法标准输出长度匹配', () => {
    expect(ALGORITHM_BITS[ChecksumAlgorithm.MD5]).toBe(128);
    expect(ALGORITHM_BITS[ChecksumAlgorithm.SHA512]).toBe(512);
  });
});

describe('compareChecksum / normalizeHash', () => {
  const actual =
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

  it('归一化去除空白并转小写', () => {
    expect(
      normalizeHash(' BA7816BF 8F01CFEA\n414140DE '),
    ).toBe('ba7816bf8f01cfea414140de');
  });

  it('期望值大小写/空白不同但内容一致时判定匹配', () => {
    const result = compareChecksum(
      'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD',
      actual,
    );
    expect(result.hasExpected).toBe(true);
    expect(result.matched).toBe(true);
  });

  it('内容不一致时判定不匹配', () => {
    const result = compareChecksum('deadbeef', actual);
    expect(result.matched).toBe(false);
  });

  it('空期望值不参与比对，matched 为 null', () => {
    const result = compareChecksum('   \n ', actual);
    expect(result.hasExpected).toBe(false);
    expect(result.matched).toBeNull();
  });
});

describe('formatFileSize', () => {
  it('按 1024 进制格式化常见大小', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1024)).toBe('1.00 KB');
    expect(formatFileSize(1536)).toBe('1.50 KB');
    expect(formatFileSize(1048576)).toBe('1.00 MB');
  });
});
