import { describe, expect, it } from 'vitest';
import { bytesToHex, parseHexBytes, parsePycHeader, PYC_HEADER_SIZE } from './pyc';

function header(flags: number, tail = new Uint8Array(8)) {
  const bytes = new Uint8Array(PYC_HEADER_SIZE + 3);
  bytes.set([0x6f, 0x0d, 0x0d, 0x0a], 0);
  new DataView(bytes.buffer).setUint32(4, flags, true);
  bytes.set(tail, 8);
  bytes.set([1, 2, 3], 16);
  return bytes;
}

describe('parsePycHeader', () => {
  it('parses timestamp-based fields as little-endian unsigned integers', () => {
    const tail = new Uint8Array(8);
    const view = new DataView(tail.buffer);
    view.setUint32(0, 1_700_000_000, true);
    view.setUint32(4, 42, true);
    const result = parsePycHeader(header(0, tail));
    expect(result.hashBased).toBe(false);
    expect(result.timestamp?.mtimeSeconds).toBe(1_700_000_000);
    expect(result.timestamp?.sourceSize).toBe(42);
    expect(result.payloadBytes).toBe(3);
    expect(result.magicNumber).toBe(0x0d6f);
  });

  it.each([[0b1, false], [0b11, true]])('parses hash mode flags %s', (flags, checked) => {
    const tail = Uint8Array.from([0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef]);
    const result = parsePycHeader(header(flags, tail));
    expect(result.hashBased).toBe(true);
    expect(result.checkedHash).toBe(checked);
    expect(result.sourceHash).toBe('01 23 45 67 89 AB CD EF');
    expect(result.timestamp).toBeUndefined();
  });

  it('rejects a truncated header', () => {
    expect(() => parsePycHeader(new Uint8Array(15))).toThrow(/至少需要 16 字节/);
  });

  it('rejects reserved flags and checked bit without hash mode', () => {
    expect(() => parsePycHeader(header(0b100))).toThrow(/无法识别的 flags/);
    expect(() => parsePycHeader(header(0b10))).toThrow(/只能在 bit 0/);
  });

  it('warns for an unexpected magic line ending', () => {
    const bytes = header(0);
    bytes[3] = 0;
    expect(parsePycHeader(bytes).warnings).toHaveLength(1);
  });
});

describe('hex input', () => {
  it('round-trips bytes and rejects malformed input', () => {
    expect(bytesToHex(parseHexBytes('6f0d 0D0A'))).toBe('6F 0D 0D 0A');
    expect(() => parseHexBytes('0')).toThrow(/偶数/);
    expect(() => parseHexBytes('zz')).toThrow(/非十六进制/);
  });
});
