import { describe, expect, it } from 'vitest';
import { parseIcoCur } from './ico-parser';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_PAYLOAD = [...PNG_SIGNATURE, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52];
const DIB_PAYLOAD = [40, 0, 0, 0, ...new Array<number>(36).fill(0)];

interface FixtureEntry {
  widthRaw?: number;
  heightRaw?: number;
  colorCount?: number;
  reserved?: number;
  planesOrHotspotX?: number;
  bitCountOrHotspotY?: number;
  bytesInRes?: number;
  imageOffset?: number;
  payload?: number[];
}

interface FixtureOptions {
  type?: 1 | 2 | number;
  reserved?: number;
  count?: number;
  entries?: FixtureEntry[];
}

/** 用代码生成小文件，避免在仓库中保存二进制 fixture。 */
function createFixture(options: FixtureOptions = {}): Uint8Array {
  const entries = options.entries ?? [];
  const directoryEnd = 6 + entries.length * 16;
  const resolved = entries.map((entry) => {
    const payload = entry.payload ?? DIB_PAYLOAD;
    return {
      ...entry,
      payload,
      actualOffset: 0,
      actualSize: payload.length,
    };
  });

  let cursor = directoryEnd;
  for (const entry of resolved) {
    entry.actualOffset = cursor;
    cursor += entry.payload.length;
  }

  const bytes = new Uint8Array(cursor);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, options.reserved ?? 0, true);
  view.setUint16(2, options.type ?? 1, true);
  view.setUint16(4, options.count ?? entries.length, true);

  resolved.forEach((entry, index) => {
    const offset = 6 + index * 16;
    bytes[offset] = entry.widthRaw ?? 16;
    bytes[offset + 1] = entry.heightRaw ?? 16;
    bytes[offset + 2] = entry.colorCount ?? 0;
    bytes[offset + 3] = entry.reserved ?? 0;
    view.setUint16(offset + 4, entry.planesOrHotspotX ?? 1, true);
    view.setUint16(offset + 6, entry.bitCountOrHotspotY ?? 32, true);
    view.setUint32(offset + 8, entry.bytesInRes ?? entry.actualSize, true);
    view.setUint32(offset + 12, entry.imageOffset ?? entry.actualOffset, true);
    bytes.set(entry.payload, entry.actualOffset);
  });

  return bytes;
}

function expectFailure(bytes: Uint8Array, fragment: string) {
  const result = parseIcoCur(bytes);
  expect(result.ok).toBe(false);
  expect(result.error).toContain(fragment);
  return result;
}

describe('parseIcoCur', () => {
  it('解析 ICO 两条目：0 尺寸映射为 256，并识别 PNG 与 DIB', () => {
    const bytes = createFixture({
      entries: [
        { widthRaw: 0, heightRaw: 0, bitCountOrHotspotY: 32, payload: PNG_PAYLOAD },
        { widthRaw: 32, heightRaw: 32, planesOrHotspotX: 1, bitCountOrHotspotY: 24 },
      ],
    });

    const result = parseIcoCur(bytes, 'sample.ico');
    expect(result.ok).toBe(true);
    expect(result.fileName).toBe('sample.ico');
    expect(result.fileSize).toBe(bytes.length);
    expect(result.header).toMatchObject({ reserved: 0, type: 1, count: 2 });
    expect(result.entries).toHaveLength(2);
    expect(result.entries[0]).toMatchObject({
      index: 0,
      width: 256,
      height: 256,
      widthRaw: 0,
      heightRaw: 0,
      colorCount: 0,
      reserved: 0,
      planes: 1,
      bitCount: 32,
      bytesInRes: PNG_PAYLOAD.length,
      imageKind: 'png',
      directoryOffset: 6,
    });
    expect(result.entries[0]?.hotspotX).toBeUndefined();
    expect(result.entries[1]).toMatchObject({
      width: 32,
      height: 32,
      planes: 1,
      bitCount: 24,
      imageKind: 'dib',
      directoryOffset: 22,
    });
    expect(result.entries[0]?.directoryHex.split(' ')).toHaveLength(16);
    expect(result.entries[0]?.payloadHex.startsWith('89 50 4E 47')).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it('解析 CUR hotspot，并保留 Uint8Array 视图偏移', () => {
    const raw = createFixture({
      type: 2,
      entries: [
        {
          widthRaw: 0,
          heightRaw: 0,
          planesOrHotspotX: 12,
          bitCountOrHotspotY: 7,
          payload: PNG_PAYLOAD,
        },
      ],
    });
    const padded = new Uint8Array(raw.length + 8);
    padded.set(raw, 8);

    const result = parseIcoCur(padded.subarray(8), 'pointer.cur');
    expect(result.ok).toBe(true);
    expect(result.header?.type).toBe(2);
    expect(result.entries[0]).toMatchObject({
      width: 256,
      height: 256,
      hotspotX: 12,
      hotspotY: 7,
      imageKind: 'png',
    });
    expect(result.entries[0]?.planes).toBeUndefined();
    expect(result.entries[0]?.bitCount).toBeUndefined();
  });

  it('支持 ArrayBuffer 输入', () => {
    const bytes = createFixture({ entries: [{}] });
    const result = parseIcoCur(bytes.buffer as ArrayBuffer);
    expect(result.ok, result.error).toBe(true);
    expect(result.entries).toHaveLength(1);
  });

  it('截断 ICONDIR 头部时给出中文错误', () => {
    expectFailure(new Uint8Array(5), '文件头被截断');
  });

  it('截断 ENTRY 目录时指出缺少的字节数', () => {
    const bytes = createFixture({ entries: [{}, {}] }).slice(0, 30);
    expectFailure(bytes, '图像目录被截断');
    expectFailure(bytes, '缺少 8 字节');
  });

  it('载荷 size 越界时拒绝解析并指明条目', () => {
    const bytes = createFixture({ entries: [{ bytesInRes: DIB_PAYLOAD.length + 1 }] });
    const result = expectFailure(bytes, '第 1 个条目载荷越界');
    expect(result.error).toContain(`${bytes.length}`);
  });

  it('offset 加 size 溢出安全且不会访问越界 DataView', () => {
    const bytes = createFixture({
      entries: [{ imageOffset: 0xffffffff, bytesInRes: 0xffffffff }],
    });
    expect(() => parseIcoCur(bytes)).not.toThrow();
    expectFailure(bytes, '载荷越界');
  });

  it('拒绝非零 header reserved 和非法 type', () => {
    expectFailure(createFixture({ reserved: 1 }), 'ICONDIR.reserved');
    expectFailure(createFixture({ type: 3 }), 'ICONDIR.type');
  });

  it('拒绝非零 ENTRY reserved', () => {
    expectFailure(createFixture({ entries: [{ reserved: 9 }] }), 'ENTRY reserved');
  });

  it('count 为 0 时给出错误', () => {
    expectFailure(createFixture({ count: 0, entries: [] }), 'count');
  });

  it('两个条目载荷重叠时产生 warning', () => {
    const bytes = createFixture({
      entries: [
        { payload: DIB_PAYLOAD },
        { payload: PNG_PAYLOAD, imageOffset: 40 },
      ],
    });
    const result = parseIcoCur(bytes);
    expect(result.ok).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('重叠');
  });
});
