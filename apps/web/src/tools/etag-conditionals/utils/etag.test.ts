import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeMultipartSummary,
  concatenateRawMd5Parts,
  evaluateConditionals,
  generateETag,
  multipartETagFromRawParts,
  parseETagList,
  strongMatch,
  weakMatch,
} from './etag';
import { md5BytesHex } from './md5';

const encoder = new TextEncoder();
const abc = encoder.encode('abc');
const abcMD5 = '900150983cd24fb0d6963f7d28e17f72';

function rawMD5(hex: string): Uint8Array {
  return Uint8Array.from(
    Array.from({ length: 16 }, (_, index) =>
      Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16),
    ),
  );
}

describe('摘要与 ETag 输出', () => {
  it('MD5(abc) 符合标准向量，并输出强弱 ETag', async () => {
    expect(md5BytesHex(abc)).toBe(abcMD5);
    await expect(generateETag(abc, 'MD5')).resolves.toMatchObject({
      opaque: abcMD5,
      etag: `"${abcMD5}"`,
      weak: false,
    });
    await expect(generateETag(abc, 'MD5', { weak: true })).resolves.toMatchObject({
      etag: `W/"${abcMD5}"`,
    });
  });

  it('MD5 支持空字节和任意二进制内容', () => {
    expect(md5BytesHex(new Uint8Array(0))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5BytesHex(new Uint8Array([0, 255, 128, 1]))).toMatch(/^[0-9a-f]{32}$/);
  });

  it('SHA-1 与 SHA-256 对 abc 符合标准向量', async () => {
    await expect(generateETag(abc, 'SHA-1')).resolves.toMatchObject({
      opaque: 'a9993e364706816aba3e25717850c26c9cd0d89d',
    });
    await expect(generateETag(abc, 'SHA-256')).resolves.toMatchObject({
      opaque: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      etag: '"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"',
    });
  });

  it('subtle 不可用时明确提示安全上下文要求', async () => {
    const originalCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', { subtle: undefined });
    await expect(generateETag(abc, 'SHA-256')).rejects.toThrow(/安全上下文/);
    vi.stubGlobal('crypto', originalCrypto);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
});

describe('parseETagList 与强弱比较', () => {
  it('解析逗号列表、空白、弱前缀和标签内逗号', () => {
    const list = parseETagList(' "abc",\tW/"a,b" , "C" ');
    expect(list.wildcard).toBe(false);
    expect(list.tags).toHaveLength(3);
    expect(list.tags[0]).toMatchObject({ weak: false, opaque: 'abc' });
    expect(list.tags[1]).toMatchObject({ weak: true, opaque: 'a,b' });
    expect(list.tags[2]?.opaque).toBe('C');
    expect(parseETagList('*')).toEqual({ tags: [], wildcard: true });
    expect(parseETagList('*,')).toEqual({ tags: [], wildcard: true });
  });

  it('拒绝未闭合引号、裸值、错误 W 前缀和混用 *', () => {
    expect(() => parseETagList('"abc')).toThrow(/缺少结束双引号/);
    expect(() => parseETagList('abc')).toThrow(/entity-tag/);
    expect(() => parseETagList('w/"abc"')).toThrow(/W\//);
    expect(() => parseETagList('*, "abc"')).toThrow(/单独出现/);
    expect(() => parseETagList('"a" "b"')).toThrow(/逗号/);
  });

  it('弱比较忽略 W/，强比较要求双方均为强标签且 opaque 相同', () => {
    const strong = `"${abcMD5}"`;
    const weak = `W/"${abcMD5}"`;
    expect(weakMatch(weak, strong)).toBe(true);
    expect(strongMatch(weak, strong)).toBe(false);
    expect(strongMatch(strong, weak)).toBe(false);
    expect(strongMatch(weak, weak)).toBe(false);
    expect(strongMatch(strong, strong)).toBe(true);
    expect(weakMatch(strong, '"other"')).toBe(false);
    expect(strongMatch('"ABC"', '"abc"')).toBe(false);
  });
});

describe('evaluateConditionals', () => {
  const current = `"${abcMD5}"`;

  it('If-None-Match 对 GET/HEAD 弱匹配返回 304', () => {
    for (const method of ['GET', 'HEAD'] as const) {
      const result = evaluateConditionals({
        ifNoneMatch: `W/"${abcMD5}"`,
        currentETag: current,
        method,
      });
      expect(result).toMatchObject({
        matched: true,
        comparison: 'weak',
        suggestedStatus: 304,
        action: '304',
        shouldProceed: false,
      });
      expect(result.candidates[0]?.strongMatchesCurrent).toBe(false);
    }
  });

  it('If-None-Match 对 PUT/PATCH/DELETE 匹配返回 412', () => {
    for (const method of ['PUT', 'PATCH', 'DELETE'] as const) {
      const result = evaluateConditionals({
        ifNoneMatch: `"${abcMD5}"`,
        currentETag: current,
        method,
      });
      expect(result.suggestedStatus).toBe(412);
      expect(result.shouldProceed).toBe(false);
    }
  });

  it('If-None-Match 不匹配时继续，* 以当前 ETag 是否非空判断资源存在', () => {
    expect(evaluateConditionals({
      ifNoneMatch: '"other"', currentETag: current, method: 'GET',
    }).shouldProceed).toBe(true);

    expect(evaluateConditionals({
      ifNoneMatch: '*', currentETag: '', method: 'GET',
    })).toMatchObject({ matched: false, action: 'continue' });

    expect(evaluateConditionals({
      ifNoneMatch: '*', currentETag: current, method: 'PUT',
    })).toMatchObject({ matched: true, suggestedStatus: 412 });
  });

  it('If-Match 使用强比较，失败返回 412，通过则继续', () => {
    const failed = evaluateConditionals({
      ifMatch: `W/"${abcMD5}"`, currentETag: current, method: 'PUT',
    });
    expect(failed).toMatchObject({ comparison: 'strong', matched: false, suggestedStatus: 412 });

    expect(evaluateConditionals({
      ifMatch: `"${abcMD5}"`, currentETag: current, method: 'PUT',
    })).toMatchObject({ matched: true, action: 'continue', suggestedStatus: null });
  });

  it('If-Match: * 要求当前资源存在', () => {
    expect(evaluateConditionals({
      ifMatch: '*', currentETag: '', method: 'DELETE',
    })).toMatchObject({ matched: false, suggestedStatus: 412 });
    expect(evaluateConditionals({
      ifMatch: '*', currentETag: '""', method: 'DELETE',
    })).toMatchObject({ matched: true, shouldProceed: true });
  });

  it('If-Match 失败时不解析 If-None-Match，通过后继续评估后者', () => {
    const failed = evaluateConditionals({
      ifMatch: '"other"',
      ifNoneMatch: '这不是合法 ETag',
      currentETag: current,
      method: 'GET',
    });
    expect(failed.activeHeader).toBe('If-Match');
    expect(failed.suggestedStatus).toBe(412);
    expect(failed.steps.join('\n')).toContain('也不再评估 If-None-Match');

    const passed = evaluateConditionals({
      ifMatch: current,
      ifNoneMatch: `W/"${abcMD5}"`,
      currentETag: current,
      method: 'GET',
    });
    expect(passed.activeHeader).toBe('If-None-Match');
    expect(passed.action).toBe('304');
    expect(passed.suggestedStatus).toBe(304);
    expect(passed.steps).toContain('If-Match 通过：继续评估后续条件。');
  });

  it('报告非法条件 ETag 列表，空条件则继续', () => {
    expect(() => evaluateConditionals({
      ifNoneMatch: '"unclosed', currentETag: current, method: 'GET',
    })).toThrow(/缺少结束双引号/);
    expect(() => evaluateConditionals({
      ifMatch: '"a", nope', currentETag: current, method: 'PUT',
    })).toThrow(/位置/);

    expect(evaluateConditionals({
      ifMatch: ' ', ifNoneMatch: '', currentETag: current, method: 'GET',
    })).toMatchObject({ activeHeader: null, action: 'continue' });
  });
});

describe('S3 multipart 摘要', () => {
  const abcRaw = rawMD5(abcMD5);
  const defMD5 = '4ed9407630eb1000c0f6b63842defa7d';
  const ghiMD5 = '826bbc5d0522f5f20a1da4b60fa8c871';

  it('拼接每段原始 16 字节 MD5，而不是拼接十六进制字符串', () => {
    expect(concatenateRawMd5Parts([abcRaw, rawMD5(defMD5)])).toHaveLength(32);
    expect(multipartETagFromRawParts([abcRaw, rawMD5(defMD5)])).toBe(
      '4c8e93283780e078db9e0c6b9b3f8043-2',
    );
    expect(multipartETagFromRawParts([abcRaw, rawMD5(defMD5), rawMD5(ghiMD5)])).toBe(
      '4421950f664d810f0438efcb9ad4f592-3',
    );
  });

  it('按 partSize 字节切分并统计段数，最后一段可较小', () => {
    const twoParts = computeMultipartSummary(encoder.encode('abcdef'), 3);
    expect(twoParts.partCount).toBe(2);
    expect(twoParts.parts.map((part) => [part.byteLength, part.md5])).toEqual([
      [3, abcMD5],
      [3, defMD5],
    ]);
    expect(twoParts.digest).toBe('4c8e93283780e078db9e0c6b9b3f8043-2');

    const lastSmall = computeMultipartSummary(encoder.encode('abcdefg'), 3);
    expect(lastSmall.partCount).toBe(3);
    expect(lastSmall.parts.map((part) => part.byteLength)).toEqual([3, 3, 1]);
  });

  it('空数据不能生成 multipart，空原始分段或长度错误也会被拒绝', async () => {
    expect(() => computeMultipartSummary(new Uint8Array(0), 5)).toThrow(/空文件/);
    expect(() => multipartETagFromRawParts([])).toThrow(/空文件/);
    expect(() => multipartETagFromRawParts([new Uint8Array(15)])).toThrow(/16 字节/);
    await expect(generateETag(new Uint8Array(0), 'MD5', { multipart: true })).rejects.toThrow(/空文件/);
  });
});
