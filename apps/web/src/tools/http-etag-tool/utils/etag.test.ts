import { describe, it, expect } from 'vitest';
import {
  computeDigest,
  computeS3MultipartETag,
  evaluateIfMatch,
  evaluateIfNoneMatch,
  formatETag,
  generateETag,
  parseConditionalHeader,
  parseETag,
  parseMultilineParts,
  splitIntoParts,
  strongCompare,
  weakCompare,
} from './etag';
import { md5Bytes, md5Hex } from './md5';

/** RFC 1321 公开测试向量：MD5("abc") = 900150983cd24fb0d6963f7d28e17f72 */
const MD5_ABC = '900150983cd24fb0d6963f7d28e17f72';
/** MD5("") = d41d8cd98f00b204e9800998ecf8427e */
const MD5_EMPTY = 'd41d8cd98f00b204e9800998ecf8427e';

describe('MD5 纯函数（RFC 1321 向量）', () => {
  it('空串与 abc 向量', () => {
    expect(md5Hex('')).toBe(MD5_EMPTY);
    expect(md5Hex('abc')).toBe(MD5_ABC);
  });

  it('长于一个分组的输入', () => {
    expect(md5Hex('The quick brown fox jumps over the lazy dog')).toBe(
      '9e107d9d372bb6826bd81d3542a419d6',
    );
  });
});

describe('ETag 生成', () => {
  it('强 ETag 为带引号裸 MD5，弱 ETag 带 W/ 前缀', async () => {
    const strong = await generateETag('abc', 'md5', 'strong');
    expect(strong.digest).toBe(MD5_ABC);
    expect(strong.etag).toBe(`"${MD5_ABC}"`);

    const weak = await generateETag('abc', 'md5', 'weak');
    expect(weak.etag).toBe(`W/"${MD5_ABC}"`);
    expect(weak.digest).toBe(MD5_ABC);
  });

  it('formatETag 包装规则', () => {
    expect(formatETag('ab12', 'strong')).toBe('"ab12"');
    expect(formatETag('ab12', 'weak')).toBe('W/"ab12"');
  });

  it('SHA-1 与 SHA-256 走 Web Crypto 且输出小写 hex', async () => {
    const sha1 = await computeDigest('abc', 'sha1');
    expect(sha1).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    const sha256 = await computeDigest('abc', 'sha256');
    expect(sha256).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('ETag 解析与比较', () => {
  it('解析强弱验证器', () => {
    expect(parseETag('"abc"')).toEqual({ weak: false, opaque: 'abc' });
    expect(parseETag('W/"abc"')).toEqual({ weak: true, opaque: 'abc' });
    expect(parseETag('  "abc"  ')).toEqual({ weak: false, opaque: 'abc' });
  });

  it('非法 ETag 抛错', () => {
    expect(() => parseETag('abc')).toThrow();
    expect(() => parseETag('"')).toThrow();
    expect(() => parseETag('""')).toThrow();
    expect(() => parseETag('W/abc')).toThrow();
  });

  it('弱比较：W/"a" 与 "a" 相等；强比较不相等', () => {
    expect(weakCompare('W/"a"', '"a"')).toBe(true);
    expect(weakCompare('"a"', '"a"')).toBe(true);
    expect(strongCompare('W/"a"', '"a"')).toBe(false);
    expect(strongCompare('"a"', '"a"')).toBe(true);
    expect(strongCompare('"a"', '"b"')).toBe(false);
  });
});

describe('条件请求判定', () => {
  const current = `"${MD5_ABC}"`;

  it('If-None-Match 相等判定未通过（304），不同值通过', () => {
    const hit = evaluateIfNoneMatch(current, `"${MD5_ABC}"`);
    expect(hit.passed).toBe(false);
    expect(hit.message).toContain('304');

    const miss = evaluateIfNoneMatch(current, '"deadbeef"');
    expect(miss.passed).toBe(true);
  });

  it('If-None-Match 弱验证器按弱比较命中', () => {
    const result = evaluateIfNoneMatch(current, `W/"${MD5_ABC}"`);
    expect(result.passed).toBe(false);
  });

  it('If-Match 通配符星号在资源存在时通过，不存在时失败', () => {
    expect(evaluateIfMatch(current, '*').passed).toBe(true);
    expect(evaluateIfMatch(current, '*', false).passed).toBe(false);
  });

  it('If-None-Match 通配符在资源存在时失败', () => {
    expect(evaluateIfNoneMatch(current, '*').passed).toBe(false);
    expect(evaluateIfNoneMatch(current, '*', false).passed).toBe(true);
  });

  it('多 ETag 列表任一命中即匹配', () => {
    const header = `"one", "two", "${MD5_ABC}"`;
    expect(evaluateIfMatch(current, header).passed).toBe(true);
    expect(evaluateIfNoneMatch(current, header).passed).toBe(false);
    expect(evaluateIfMatch(current, '"one", "two"').passed).toBe(false);
  });

  it('畸形条件头被识别并提示', () => {
    const result = evaluateIfMatch(current, 'no-quotes');
    expect(result.passed).toBe(false);
    expect(result.message).toContain('格式非法');
    const noneResult = evaluateIfNoneMatch(current, '');
    expect(noneResult.passed).toBe(false);
    expect(noneResult.message).toContain('为空');
  });

  it('当前 ETag 非法时返回错误而非误导判定', () => {
    const result = evaluateIfMatch('broken', '*');
    expect(result.passed).toBe(false);
    expect(result.message).toContain('格式非法');
  });

  it('parseConditionalHeader 解析通配与多值', () => {
    expect(parseConditionalHeader('*').wildcard).toBe(true);
    const parsed = parseConditionalHeader('"a", W/"b"');
    expect(parsed.error).toBeNull();
    expect(parsed.etags).toHaveLength(2);
    expect(parsed.etags[1]?.weak).toBe(true);
  });
});

describe('S3 分段 ETag', () => {
  it('单段退化为普通 MD5，无 -1 后缀', () => {
    const encoder = new TextEncoder();
    const result = computeS3MultipartETag([encoder.encode('abc')]);
    expect(result.etag).toBe(MD5_ABC);
    expect(result.singlePart).toBe(true);
    expect(result.partCount).toBe(1);
  });

  it('两段相同内容 = MD5(MD5(seg1)||MD5(seg2)) 并以 -2 结尾', () => {
    const encoder = new TextEncoder();
    const seg1 = encoder.encode('hello');
    const seg2 = encoder.encode('hello');
    const result = computeS3MultipartETag([seg1, seg2]);

    // 手工拼接两个分段摘要的二进制再 MD5，独立复算期望值
    const partDigest = md5Bytes(encoder.encode('hello'));
    const concatenated = new Uint8Array(32);
    concatenated.set(partDigest, 0);
    concatenated.set(partDigest, 16);
    const expectedHex = Array.from(md5Bytes(concatenated))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');

    expect(result.etag).toBe(`${expectedHex}-2`);
    expect(result.etag.endsWith('-2')).toBe(true);
    expect(result.partCount).toBe(2);
    expect(result.singlePart).toBe(false);
  });

  it('固定字节切分后段数与总字节正确', () => {
    const parts = splitIntoParts('abcdefghij', 3);
    expect(parts).toHaveLength(4);
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    expect(total).toBe(10);
  });

  it('非法分段大小抛错', () => {
    expect(() => splitIntoParts('abc', 0)).toThrow();
    expect(() => splitIntoParts('abc', 1.5)).toThrow();
  });

  it('多行文本分段解析忽略空行', () => {
    const parts = parseMultilineParts('a\nb\n\n');
    expect(parts).toHaveLength(2);
  });

  it('空分段列表抛错', () => {
    expect(() => computeS3MultipartETag([])).toThrow();
  });
});
