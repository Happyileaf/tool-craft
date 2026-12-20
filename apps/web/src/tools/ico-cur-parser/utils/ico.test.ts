import { describe, expect, it } from 'vitest';
import { SAMPLE_CUR_HEX, SAMPLE_ICO_HEX } from '../constants';
import {
  ICONDIR_SIZE,
  ICONDIRENTRY_SIZE,
  bytesToHex,
  parseHexBytes,
  parseIcoBytes,
  type IcoParseResult,
} from './ico';

interface EntrySpec {
  width?: number;
  height?: number;
  colorCount?: number;
  reserved?: number;
  planesOrHotspotX?: number;
  bitCountOrHotspotY?: number;
  payload?: Uint8Array;
}

function makeContainer(entries: EntrySpec[], type = 1): Uint8Array {
  const directoryEnd = ICONDIR_SIZE + entries.length * ICONDIRENTRY_SIZE;
  const payloadBytes = entries.reduce((sum, entry) => sum + (entry.payload?.length ?? 0), 0);
  const bytes = new Uint8Array(directoryEnd + payloadBytes);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, type, true);
  view.setUint16(4, entries.length, true);

  let payloadOffset = directoryEnd;
  entries.forEach((entry, index) => {
    const offset = ICONDIR_SIZE + index * ICONDIRENTRY_SIZE;
    const payload = entry.payload ?? new Uint8Array();
    bytes[offset] = entry.width ?? 32;
    bytes[offset + 1] = entry.height ?? 32;
    bytes[offset + 2] = entry.colorCount ?? 0;
    bytes[offset + 3] = entry.reserved ?? 0;
    view.setUint16(offset + 4, entry.planesOrHotspotX ?? 1, true);
    view.setUint16(offset + 6, entry.bitCountOrHotspotY ?? 32, true);
    view.setUint32(offset + 8, payload.length, true);
    view.setUint32(offset + 12, payloadOffset, true);
    bytes.set(payload, payloadOffset);
    payloadOffset += payload.length;
  });
  return bytes;
}

function pngPayload(width = 64, height = 32): Uint8Array {
  const payload = new Uint8Array(40);
  payload.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(payload.buffer);
  view.setUint32(8, 13, false);
  payload.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  payload[24] = 8;
  payload[25] = 6;
  return payload;
}

function dibPayload(width = 48, rawHeight = 96, bitCount = 32): Uint8Array {
  const payload = new Uint8Array(40);
  const view = new DataView(payload.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, width, true);
  view.setInt32(8, rawHeight, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, bitCount, true);
  view.setUint32(16, 0, true);
  return payload;
}

function codes(result: IcoParseResult): string[] {
  return result.issues.map((item) => item.code);
}

describe('ICONDIR and directory entries', () => {
  it('parses little-endian ICO fields and CUR hotspots', () => {
    const ico = parseIcoBytes(makeContainer([
      { width: 0, height: 0, colorCount: 0, planesOrHotspotX: 1, bitCountOrHotspotY: 32, payload: pngPayload() },
    ]));
    expect(ico.header).toMatchObject({ reserved: 0, type: 1, count: 1, completeEntries: 1 });
    expect(ico.entries[0]).toMatchObject({
      widthByte: 0,
      heightByte: 0,
      width: 256,
      height: 256,
      colorCount: 0,
      planes: 1,
      bitCount: 32,
      hotspotX: null,
      hotspotY: null,
    });

    const cur = parseIcoBytes(makeContainer([
      { width: 16, height: 16, planesOrHotspotX: 7, bitCountOrHotspotY: 9, payload: pngPayload(16, 16) },
    ], 2));
    expect(cur.header?.typeLabel).toBe('CUR');
    expect(cur.entries[0]).toMatchObject({
      hotspotX: 7,
      hotspotY: 9,
      planes: 7,
      bitCount: 9,
    });
  });

  it('parses both built-in minimal PNG samples without structural errors', () => {
    const ico = parseIcoBytes(parseHexBytes(SAMPLE_ICO_HEX));
    const cur = parseIcoBytes(parseHexBytes(SAMPLE_CUR_HEX));
    expect(ico.entries[0]?.image.format).toBe('png');
    expect(ico.errorCount).toBe(0);
    expect(cur.entries[0]?.hotspotX).toBe(3);
    expect(cur.entries[0]?.hotspotY).toBe(5);
    expect(cur.errorCount).toBe(0);
  });

  it('rejects a truncated ICONDIR header without throwing', () => {
    const result = parseIcoBytes(new Uint8Array(5));
    expect(result.header).toBeNull();
    expect(codes(result)).toContain('header_truncated');
    expect(result.errorCount).toBe(1);
  });

  it('reports a truncated directory and retains complete entries', () => {
    const bytes = makeContainer([{ payload: pngPayload() }, { payload: pngPayload() }]);
    const result = parseIcoBytes(bytes.slice(0, ICONDIR_SIZE + ICONDIRENTRY_SIZE + 4));
    expect(result.header).toMatchObject({ count: 2, completeEntries: 1 });
    expect(result.entries).toHaveLength(1);
    expect(codes(result)).toContain('directory_truncated');
  });

  it('reports invalid reserved, unknown type, and nonzero entry reserved', () => {
    const bytes = makeContainer([{ reserved: 9, payload: pngPayload() }]);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, 1, true);
    view.setUint16(2, 3, true);
    const result = parseIcoBytes(bytes);
    expect(codes(result)).toEqual(expect.arrayContaining(['invalid_reserved', 'unknown_type', 'entry_reserved_nonzero']));
  });

  it('warns for an empty directory', () => {
    const result = parseIcoBytes(makeContainer([]));
    expect(result.entries).toHaveLength(0);
    expect(codes(result)).toContain('empty_directory');
  });
});

describe('payload validation and recognition', () => {
  it('recognizes PNG dimensions, bit depth, and color type', () => {
    const result = parseIcoBytes(makeContainer([{ payload: pngPayload() }]));
    expect(result.entries[0]?.image).toMatchObject({
      format: 'png',
      width: 64,
      height: 32,
      bitCount: 8,
      colorType: 6,
      metadataComplete: true,
    });
    expect(codes(result)).not.toContain('unknown_payload');
  });

  it('recognizes DIB dimensions, bit depth, and doubled XOR/AND height', () => {
    const result = parseIcoBytes(makeContainer([{ payload: dibPayload() }]));
    expect(result.entries[0]?.image).toMatchObject({
      format: 'dib',
      width: 48,
      height: 96,
      dibHeight: 96,
      xorHeight: 48,
      bitCount: 32,
      compression: 0,
      dibHeaderSize: 40,
      metadataComplete: true,
    });
  });

  it('reports out-of-bounds image ranges', () => {
    const bytes = makeContainer([{ payload: pngPayload() }]);
    const view = new DataView(bytes.buffer);
    view.setUint32(ICONDIR_SIZE + 8, 100, true);
    view.setUint32(ICONDIR_SIZE + 12, bytes.length - 4, true);
    const result = parseIcoBytes(bytes);
    expect(result.entries[0]?.inBounds).toBe(false);
    expect(codes(result)).toContain('payload_out_of_bounds');
  });

  it('warns when two in-bounds payload ranges overlap', () => {
    const bytes = makeContainer([{ payload: pngPayload() }, { payload: pngPayload() }]);
    const view = new DataView(bytes.buffer);
    const firstOffset = view.getUint32(ICONDIR_SIZE + 12, true);
    const secondEntryOffset = ICONDIR_SIZE + ICONDIRENTRY_SIZE;
    view.setUint32(secondEntryOffset + 12, firstOffset, true);
    view.setUint32(secondEntryOffset + 8, 20, true);
    const result = parseIcoBytes(bytes);
    expect(result.entries[0]?.overlaps).toContain(1);
    expect(result.entries[1]?.overlaps).toContain(0);
    expect(codes(result).filter((code) => code === 'payload_overlap')).toHaveLength(1);
  });

  it('warns for an unrecognized payload and zero length', () => {
    const unknown = parseIcoBytes(makeContainer([{ payload: new Uint8Array([1, 2, 3, 4]) }]));
    expect(unknown.entries[0]?.image.format).toBe('unknown');
    expect(codes(unknown)).toContain('unknown_payload');

    const empty = parseIcoBytes(makeContainer([]));
    expect(empty.entries).toHaveLength(0);
    const zeroSizedBytes = makeContainer([{ payload: pngPayload() }]);
    new DataView(zeroSizedBytes.buffer).setUint32(ICONDIR_SIZE + 8, 0, true);
    const zeroSized = parseIcoBytes(zeroSizedBytes);
    expect(codes(zeroSized)).toContain('empty_payload');
    expect(zeroSized.entries[0]?.inBounds).toBe(true);
    expect(empty.warningCount).toBeGreaterThan(0);
  });
});

describe('hex helpers', () => {
  it('round-trips whitespace-separated hex and optional 0x prefix', () => {
    expect(parseHexBytes('0x 00 01\nA5 FF')).toEqual(Uint8Array.from([0, 1, 0xa5, 0xff]));
    expect(bytesToHex(parseHexBytes('0001a5ff'))).toBe('00 01 A5 FF');
    expect(parseHexBytes('   ')).toHaveLength(0);
  });

  it('rejects odd-length and non-hex input', () => {
    expect(() => parseHexBytes('abc')).toThrow(/偶数/);
    expect(() => parseHexBytes('GG')).toThrow(/非十六进制/);
  });
});
