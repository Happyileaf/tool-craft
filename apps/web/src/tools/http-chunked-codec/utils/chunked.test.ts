import { describe, expect, it } from 'vitest';
import {
  buildChunked,
  bytesToHex,
  DEFAULT_LIMITS,
  encodeText,
  parseChunked,
  parseExtensionInput,
  parseTrailerInput,
  type ChunkedLimits,
} from './chunked';
import { DEFAULT_SAMPLE_INPUT } from '../constants';

function parseText(text: string, limits?: Partial<ChunkedLimits>, encoding?: 'utf-8' | 'latin1') {
  return parseChunked(new TextEncoder().encode(text), { limits, encoding });
}

function textBytes(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

describe('parseChunked', () => {
  it('解析单块并记录偏移、预览和 data 区间', () => {
    const result = parseText('4\r\nWiki\r\n0\r\n\r\n');

    expect(result.error).toBeNull();
    expect(result.complete).toBe(true);
    expect(result.chunks).toHaveLength(2);
    expect(result.chunks[0]).toMatchObject({
      index: 1,
      size: 4,
      actualSize: 4,
      sizeLineOffset: 0,
      dataOffset: 3,
      dataEnd: 7,
      sizeLine: 1,
      complete: true,
      isLast: false,
    });
    expect(result.chunks[0]?.dataPreview).toBe('Wiki');
    expect(result.chunks[0]?.dataHex).toBe('57 69 6B 69');
    expect(result.chunks[1]?.isLast).toBe(true);
    expect(textBytes(result.payload)).toBe('Wiki');
    expect(result.consumedBytes).toBe(14);
  });

  it('解析多块并拼接 payload', () => {
    const result = parseText('5\r\nHello\r\n2\r\n C\r\n1\r\nR\r\n0\r\n\r\n');

    expect(result.error).toBeNull();
    expect(result.dataChunkCount).toBe(3);
    expect(result.chunks.map((chunk) => chunk.size)).toEqual([5, 2, 1, 0]);
    expect(textBytes(result.payload)).toBe('Hello CR');
  });

  it('接受独立的 last-chunk 与空 trailer 区，表示空 body', () => {
    const result = parseText('0\r\n\r\n');

    expect(result.error).toBeNull();
    expect(result.payloadBytes).toBe(0);
    expect(result.payload).toEqual(new Uint8Array());
    expect(result.trailers).toEqual([]);
    expect(result.consumedBytes).toBe(5);
  });

  it('接受大小写 hex，并记录非最短表示而不拒绝', () => {
    const upper = parseText('A\r\n0123456789\r\n0\r\n\r\n');
    const lower = parseText('a\r\n0123456789\r\n0\r\n\r\n');
    const padded = parseText('000A\r\n0123456789\r\n000\r\n\r\n');

    expect(upper.error).toBeNull();
    expect(lower.error).toBeNull();
    expect(padded.error).toBeNull();
    expect(padded.warnings.map((warning) => warning.code)).toEqual([
      'non-minimal-size',
      'non-minimal-size',
    ]);
    expect(padded.warnings[0]?.offset).toBe(0);
  });

  it('解析可含分号和转义引号的 quoted-string 扩展', () => {
    const result = parseText('4;foo="a;b\\"c";flag;x=token\r\nWiki\r\n0;done=yes\r\n\r\n');

    expect(result.error).toBeNull();
    expect(result.chunks[0]?.extensions).toEqual([
      expect.objectContaining({ name: 'foo', value: 'a;b"c', quoted: true }),
      expect.objectContaining({ name: 'flag', value: null, quoted: false }),
      expect.objectContaining({ name: 'x', value: 'token', quoted: false }),
    ]);
    expect(result.chunks[1]?.extensions[0]?.value).toBe('yes');
  });

  it('解析 trailer 字段、去除值两侧 OWS 并保留偏移和行号', () => {
    const input = '0\r\nX-Checksum:  abc123 \r\nX-Empty:\r\n\r\n';
    const result = parseText(input);

    expect(result.error).toBeNull();
    expect(result.trailers).toEqual([
      { name: 'X-Checksum', value: 'abc123', offset: 3, line: 2, index: 1 },
      { name: 'X-Empty', value: '', offset: 25, line: 3, index: 2 },
    ]);
  });

  it('将 chunk data 中的 CRLF 和二进制字节视为数据', () => {
    const payload = new Uint8Array([13, 10, 0, 255, 10]);
    const input = new Uint8Array([
      ...new TextEncoder().encode('5\r\n'),
      ...payload,
      ...new TextEncoder().encode('\r\n0\r\n\r\n'),
    ]);
    const result = parseChunked(input, { encoding: 'latin1' });

    expect(result.error).toBeNull();
    expect(result.payload).toEqual(payload);
    expect(result.chunks[0]?.dataHex).toBe('0D 0A 00 FF 0A');
    expect(result.chunks[0]?.dataPreview).toBe('\\r\\n\\x00ÿ\\n');
  });

  it('截断 data 时保留不完整 chunk 和已确认 payload', () => {
    const result = parseText('5\r\nab');

    expect(result.complete).toBe(false);
    expect(result.error).toMatchObject({
      code: 'truncated-data',
      category: 'truncated',
      offset: 5,
      line: 1,
    });
    expect(result.chunks[0]).toMatchObject({ size: 5, actualSize: 2, complete: false });
    expect(textBytes(result.payload)).toBe('ab');
  });

  it('截断 size 行时返回定位错误', () => {
    const result = parseText('4\r\nWiki\r\n0');

    expect(result.error).toMatchObject({ code: 'truncated-line', offset: 10, line: 3 });
    expect(result.chunks).toHaveLength(1);
    expect(textBytes(result.payload)).toBe('Wiki');
  });

  it('chunk data 后缺少 CRLF 或 CRLF 错误时报错', () => {
    const missing = parseText('4\r\nWiki');
    const wrong = parseText('4\r\nWikiXX0\r\n\r\n');

    expect(missing.error?.code).toBe('missing-data-crlf');
    expect(missing.error?.category).toBe('truncated');
    expect(wrong.error).toMatchObject({ code: 'missing-data-crlf', offset: 7 });
  });

  it('拒绝非法 chunk-size、溢出和错误 LF', () => {
    expect(parseText('Z4\r\nWiki\r\n0\r\n\r\n').error?.code).toBe('invalid-size');
    expect(parseText('10000000000000000\r\n').error?.code).toBe('size-overflow');
    expect(parseText('4\nWiki\r\n0\r\n\r\n').error?.code).toBe('invalid-crlf');
    expect(parseText('4\rWiki\r\n0\r\n\r\n').error?.code).toBe('invalid-crlf');
  });

  it('报告未结束的 quoted-string、非法扩展和异常 trailer', () => {
    const quote = parseText('4;foo="a;b\r\nWiki\r\n0\r\n\r\n');
    const extension = parseText('4 nope\r\nWiki\r\n0\r\n\r\n');
    const noColon = parseText('0\r\nBad-Trailer\r\n\r\n');
    const badName = parseText('0\r\nBad Name: value\r\n\r\n');
    const folded = parseText('0\r\nX-Test: ok\r\n folded\r\n\r\n');

    expect(quote.error?.code).toBe('invalid-extension');
    expect(quote.error?.offset).toBe(6);
    expect(extension.error?.code).toBe('invalid-extension');
    expect(noColon.error).toMatchObject({ code: 'invalid-trailer', line: 2 });
    expect(badName.error?.code).toBe('invalid-trailer');
    expect(folded.error?.code).toBe('invalid-trailer');
  });

  it('拒绝结束空行后的多余字节以及空输入', () => {
    const trailing = parseText('0\r\n\r\nextra');

    expect(trailing.error?.code).toBe('trailing-data');
    expect(trailing.consumedBytes).toBe(5);
    expect(parseText('').error?.code).toBe('empty-input');
  });

  it('限制输入、payload、chunk 数和 trailer 数', () => {
    const input = parseText('0\r\n\r\n', { maxInputBytes: 4 });
    const payload = parseText('5\r\nabcde\r\n0\r\n\r\n', { maxPayloadBytes: 4 });
    const chunks = parseText('1\r\na\r\n1\r\nb\r\n0\r\n\r\n', { maxChunks: 1 });
    const trailers = parseText('0\r\nX-A: 1\r\nX-B: 2\r\n\r\n', { maxTrailers: 1 });

    expect(input.error?.code).toBe('input-limit');
    expect(payload.error?.code).toBe('payload-limit');
    expect(chunks.error?.code).toBe('chunk-limit');
    expect(trailers.error?.code).toBe('trailer-limit');
    expect(trailers.trailers).toHaveLength(1);
  });

  it('预览有独立字节上限，完整 payload 不受预览上限影响', () => {
    const input = buildChunked(encodeText('abcdefghij'), { chunkSize: 10 });
    const result = parseChunked(input, { limits: { previewBytes: 3 } });

    expect(result.error).toBeNull();
    expect(result.chunks[0]?.dataPreview).toBe('abc');
    expect(result.chunks[0]?.previewTruncated).toBe(true);
    expect(result.payloadBytes).toBe(10);
  });
});

describe('buildChunked', () => {
  it('零字节精确输出 0 CRLF CRLF', () => {
    const result = buildChunked(new Uint8Array(), { chunkSize: 8 });

    expect(new TextDecoder().decode(result)).toBe('0\r\n\r\n');
    expect(result).toEqual(new Uint8Array([48, 13, 10, 13, 10]));
  });

  it('按 chunkSize 切分，使用大写 hex 和精确 CRLF', () => {
    const result = buildChunked(encodeText('abcdefgh'), { chunkSize: 3 });

    expect(new TextDecoder().decode(result)).toBe(
      '3\r\nabc\r\n3\r\ndef\r\n2\r\ngh\r\n0\r\n\r\n',
    );
  });

  it('构造扩展与 trailer，特殊扩展值自动使用 quoted-string', () => {
    const result = buildChunked(encodeText('ok'), {
      chunkSize: 2,
      extensions: [{ name: 'foo', value: 'a;b' }, { name: 'flag', value: null }],
      trailers: [{ name: 'X-Checksum', value: 'abc' }],
    });
    const text = new TextDecoder().decode(result);

    expect(text).toContain('2;foo="a;b";flag\r\nok\r\n');
    expect(text.endsWith('0\r\nX-Checksum: abc\r\n\r\n')).toBe(true);
    const parsed = parseChunked(result);
    expect(parsed.error).toBeNull();
    expect(parsed.trailers[0]?.value).toBe('abc');
  });

  it.each([
    { payload: new Uint8Array(), chunkSize: 1 },
    { payload: encodeText('hello world'), chunkSize: 1 },
    { payload: new Uint8Array([0, 13, 10, 255, 128, 10]), chunkSize: 2 },
  ])('构造→解析往返，chunkSize=$chunkSize', ({ payload, chunkSize }) => {
    const wire = buildChunked(payload, {
      chunkSize,
      extensions: [{ name: 'test', value: 'a;b"c' }],
      trailers: [{ name: 'X-Binary-Safe', value: 'visible ascii' }],
    });
    const parsed = parseChunked(wire);

    expect(parsed.error).toBeNull();
    expect(parsed.complete).toBe(true);
    expect(parsed.payload).toEqual(payload);
    expect(parsed.consumedBytes).toBe(wire.length);
  });

  it('拒绝非法 chunkSize、extension、trailer 和超限构造', () => {
    expect(() => buildChunked(new Uint8Array(), { chunkSize: 0 })).toThrow('chunkSize');
    expect(() => buildChunked(new Uint8Array(), {
      chunkSize: 2,
      extensions: [{ name: 'bad name' }],
    })).toThrow('extension 名称');
    expect(() => buildChunked(new Uint8Array(), {
      chunkSize: 2,
      trailers: [{ name: 'X-Test', value: 'bad\r\nInjected: yes' }],
    })).toThrow('trailer');
    expect(() => buildChunked(encodeText('abcd'), {
      chunkSize: 1,
      limits: { maxChunks: 2 },
    })).toThrow('chunk');
    expect(() => buildChunked(encodeText('abcd'), {
      chunkSize: 4,
      limits: { maxWireBytes: 10 },
    })).toThrow('构造结果');
  });

  it('解析简单的逐行扩展与 trailer 输入', () => {
    expect(parseExtensionInput('foo=a;b\nflag\nx="a;b"')).toEqual([
      { name: 'foo', value: 'a;b' },
      { name: 'flag', value: null },
      { name: 'x', value: 'a;b', quoted: true },
    ]);
    expect(parseTrailerInput('X-A: one\n\nX-B:two')).toEqual([
      { name: 'X-A', value: 'one' },
      { name: 'X-B', value: 'two' },
    ]);
    expect(() => parseTrailerInput('missing-colon')).toThrow('冒号');
  });

  it('内置默认示例可直接解析，包含扩展与 trailer', () => {
    const result = parseText(DEFAULT_SAMPLE_INPUT);

    expect(result.error).toBeNull();
    expect(textBytes(result.payload)).toBe('Hello, chunked body!');
    expect(result.chunks[0]?.extensions[0]).toMatchObject({ name: 'seq', value: '1' });
    expect(result.chunks[0]?.extensions[1]?.value).toBe('first; block');
    expect(result.trailers).toHaveLength(2);
  });

  it('UTF-8 trailer 值可往返，且不影响字节偏移', () => {
    const wire = buildChunked(encodeText('ok'), {
      chunkSize: 2,
      trailers: [{ name: 'X-Note', value: '你好' }],
    });
    const parsed = parseChunked(wire);

    expect(parsed.error).toBeNull();
    expect(parsed.trailers[0]?.value).toBe('你好');
  });

  it('默认预览和输入限制在明确范围内', () => {
    expect(DEFAULT_LIMITS.maxInputBytes).toBeGreaterThanOrEqual(DEFAULT_LIMITS.maxWireBytes);
    expect(bytesToHex(new Uint8Array([0, 15, 255]))).toBe('00 0F FF');
  });
});
