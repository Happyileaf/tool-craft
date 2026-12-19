import { describe, expect, it } from 'vitest';
import { CobsError, decodeCobs, encodeCobs, formatHex, parseHex } from './cobs';

const bytes = (hex: string) => parseHex(hex);

describe('COBS', () => {
  it.each([
    ['', '01'],
    ['00', '01 01'],
    ['00 00', '01 01 01'],
    ['11 22 00 33', '03 11 22 02 33'],
    ['11 22 33 44', '05 11 22 33 44'],
    ['11 00 00 22', '02 11 01 02 22'],
  ])('encodes %s', (raw, encoded) => {
    expect(formatHex(encodeCobs(bytes(raw)))).toBe(encoded);
  });

  it('round-trips long blocks at 254 and 255 bytes', () => {
    const input = Uint8Array.from({ length: 600 }, (_, index) => index % 251 === 0 ? 0 : (index % 255) + 1);
    const encoded = encodeCobs(input);
    expect(encoded.some((value) => value === 0)).toBe(false);
    expect(decodeCobs(encoded)).toEqual(input);
  });

  it('accepts one optional frame delimiter', () => {
    const encoded = bytes('03 11 22 02 33 00');
    expect(formatHex(decodeCobs(encoded))).toBe('11 22 00 33');
  });

  it('rejects an interior zero byte', () => {
    expect(() => decodeCobs(bytes('02 11 00 01'))).toThrow(/帧内 0x00/);
  });

  it('rejects a truncated code block', () => {
    expect(() => decodeCobs(bytes('05 11 22'))).toThrow(/超出输入范围/);
  });

  it('rejects empty encoded input', () => {
    expect(() => decodeCobs(new Uint8Array())).toThrow(CobsError);
  });
});

describe('hex parsing', () => {
  it('accepts whitespace and 0x prefixes', () => {
    expect(formatHex(parseHex('0x00 11\nA2'))).toBe('00 11 A2');
  });

  it('rejects odd length and invalid characters', () => {
    expect(() => parseHex('ABC')).toThrow(/偶数/);
    expect(() => parseHex('GG')).toThrow(/无效十六进制/);
  });
});
