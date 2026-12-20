import { describe, expect, it } from 'vitest';
import {
  UF2_BLOCK_SIZE,
  UF2_FLAG_EXTENSION_TAGS_PRESENT,
  UF2_FLAG_FAMILY_ID_PRESENT,
  UF2_FLAG_FILE_CONTAINER,
  UF2_FLAG_MD5_PRESENT,
  UF2_FLAG_NOT_MAIN_FLASH,
  UF2_MAGIC_END,
  UF2_MAGIC_START_0,
  UF2_MAGIC_START_1,
  createSampleUf2,
  createUf2Block,
  createUf2File,
  parseUf2,
  serializeUf2Result,
  type ParseUf2Result,
  type Uf2IssueSeverity,
} from './uf2';

function codes(result: ParseUf2Result, severity: Uf2IssueSeverity = 'error'): string[] {
  return result.issues.filter((issue) => issue.severity === severity).map((issue) => issue.code);
}

function issueCodesInclude(result: ParseUf2Result, code: string): boolean {
  return result.issues.some((issue) => issue.code === code);
}

function setUint32(bytes: Uint8Array, offset: number, value: number): void {
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(offset, value, true);
}

describe('UF2 合法文件解析', () => {
  it('解析多块文件、地址范围、payload 总量和 family ID', () => {
    const bytes = createUf2File({
      familyIdOrFileSize: 0x12345678,
      blockOverrides: [
        { targetAddr: 0x08000100, payload: new Uint8Array([1, 2, 3]) },
        { targetAddr: 0x08000000, payload: new Uint8Array(32) },
      ],
    });

    const result = parseUf2(bytes);

    expect(result.fileSize).toBe(1024);
    expect(result.blocks).toHaveLength(2);
    expect(result.issues).toEqual([]);
    expect(result.summary).toMatchObject({
      blockCount: 2,
      declaredBlocks: 2,
      expectedFileSize: 1024,
      trailingBytes: 0,
      familyId: 0x12345678,
      familyFlaggedBlocks: 2,
      totalPayloadBytes: 35,
      minTargetAddr: 0x08000000,
      maxAddressEnd: 0x08000103,
      errorCount: 0,
      warningCount: 0,
    });
    expect(result.blocks[0]).toMatchObject({
      index: 0,
      offset: 0,
      blockNo: 0,
      numBlocks: 2,
      payloadSize: 3,
      magicStart0: UF2_MAGIC_START_0,
      magicStart1: UF2_MAGIC_START_1,
      magicEnd: UF2_MAGIC_END,
      hasFamilyId: true,
      payloadPreview: '01 02 03',
    });
    expect(result.blocks[1]?.offset).toBe(512);
  });

  it('允许零 payload，并接受恰好 476 字节', () => {
    const emptyPayload = parseUf2(createUf2Block({ payload: [], targetAddr: 0x10000000 }));
    expect(codes(emptyPayload)).toEqual([]);
    expect(emptyPayload.summary.totalPayloadBytes).toBe(0);
    expect(emptyPayload.summary.minTargetAddr).toBe(0x10000000);
    expect(emptyPayload.summary.maxAddressEnd).toBe(0x10000000);

    const maxPayload = parseUf2(
      createUf2Block({ payloadSize: 476, payload: new Uint8Array(476), targetAddr: 0x10000000 }),
    );
    expect(codes(maxPayload)).toEqual([]);
    expect(maxPayload.summary.totalPayloadBytes).toBe(476);
  });

  it('识别全部常见 flags，但不把 MD5 和扩展内容当作已校验', () => {
    const flags =
      UF2_FLAG_NOT_MAIN_FLASH |
      UF2_FLAG_FILE_CONTAINER |
      UF2_FLAG_FAMILY_ID_PRESENT |
      UF2_FLAG_MD5_PRESENT |
      UF2_FLAG_EXTENSION_TAGS_PRESENT;
    const result = parseUf2(createUf2Block({ flags }));

    expect(codes(result)).toEqual([]);
    expect(result.blocks[0]).toMatchObject({
      notMainFlash: true,
      fileContainer: true,
      hasFamilyId: true,
      md5Present: true,
      extensionTagsPresent: true,
    });
  });

  it('内置演示是 3 块合法 UF2，可序列化且不包含完整原始载荷', () => {
    const bytes = createSampleUf2();
    const result = parseUf2(bytes);

    expect(bytes).toHaveLength(3 * UF2_BLOCK_SIZE);
    expect(result.issues).toEqual([]);
    expect(result.summary.totalPayloadBytes).toBe(192);
    const json = serializeUf2Result(result);
    const restored = JSON.parse(json) as ParseUf2Result;
    expect(restored.summary.blockCount).toBe(3);
    expect(json).toContain('payloadPreview');
    expect(json.length).toBeLessThan(bytes.length * 4);
  });
});

describe('UF2 magic、长度与块号校验', () => {
  it.each([
    { offset: 0, code: 'MAGIC_START0', value: 0 },
    { offset: 4, code: 'MAGIC_START1', value: 0 },
    { offset: 508, code: 'MAGIC_END', value: 0 },
  ])('报告 $code 及字段绝对偏移', ({ offset, code, value }) => {
    const bytes = createUf2Block();
    setUint32(bytes, offset, value);

    const result = parseUf2(bytes);
    const issue = result.issues.find((item) => item.code === code);

    expect(issue).toMatchObject({ severity: 'error', blockIndex: 0, blockNo: 0, offset });
  });

  it('拒绝超过 476 的 payloadSize，并定位长度字段', () => {
    const bytes = createUf2Block({ payloadSize: 477 });
    const result = parseUf2(bytes);
    const issue = result.issues.find((item) => item.code === 'PAYLOAD_SIZE_TOO_LARGE');

    expect(issue?.offset).toBe(16);
    expect(issue?.blockNo).toBe(0);
    expect(result.summary.totalPayloadBytes).toBe(0);
  });

  it('拒绝 blockNo >= numBlocks', () => {
    const result = parseUf2(createUf2Block({ blockNo: 1, numBlocks: 1 }));
    const issue = result.issues.find((item) => item.code === 'BLOCK_NUMBER_OUT_OF_RANGE');

    expect(issue?.offset).toBe(20);
    expect(issue?.message).toContain('0..0');

    const zeroTotal = parseUf2(createUf2Block({ blockNo: 0, numBlocks: 0 }));
    const zeroIssue = zeroTotal.issues.find((item) => item.code === 'BLOCK_NUMBER_OUT_OF_RANGE');
    expect(zeroIssue?.message).toContain('没有有效 blockNo');
  });

  it('报告各块 numBlocks 与首块不一致', () => {
    const bytes = createUf2File({ blockOverrides: [{}, { numBlocks: 3 }] });
    const result = parseUf2(bytes);
    const issue = result.issues.find((item) => item.code === 'NUM_BLOCKS_INCONSISTENT');

    expect(issue).toMatchObject({ blockIndex: 1, blockNo: 1, offset: 512 + 24 });
    expect(issue?.message).toContain('首块声明的 2');
  });

  it('声明块数多于实际块数时报告缺失和文件截断', () => {
    const result = parseUf2(createUf2Block({ numBlocks: 2 }));

    expect(issueCodesInclude(result, 'BLOCK_COUNT_MISMATCH')).toBe(true);
    expect(issueCodesInclude(result, 'MISSING_BLOCK_NUMBERS')).toBe(true);
    const mismatch = result.issues.find((item) => item.code === 'BLOCK_COUNT_MISMATCH');
    expect(mismatch?.message).toContain('少 512 字节');
    expect(result.summary).toMatchObject({ declaredBlocks: 2, expectedFileSize: 1024, blockCount: 1 });
  });

  it('声明块数少于实际块数时报告额外块', () => {
    const bytes = createUf2File({
      blockOverrides: [{ numBlocks: 1 }, { numBlocks: 1 }],
    });
    const result = parseUf2(bytes);
    const mismatch = result.issues.find((item) => item.code === 'BLOCK_COUNT_MISMATCH');

    expect(mismatch?.message).toContain('多 512 字节');
  });

  it('报告重复 blockNo，并保留两个物理块位置', () => {
    const bytes = createUf2File({ blockOverrides: [{ blockNo: 0 }, { blockNo: 0 }] });
    const result = parseUf2(bytes);
    const duplicate = result.issues.find((item) => item.code === 'DUPLICATE_BLOCK_NUMBER');

    expect(duplicate).toMatchObject({ blockIndex: 1, blockNo: 0, offset: 532 });
    expect(duplicate?.message).toContain('物理块 #0');
    expect(issueCodesInclude(result, 'MISSING_BLOCK_NUMBERS')).toBe(true);
  });

  it('检测物理顺序倒退、前向跳号和集合缺号', () => {
    const reordered = parseUf2(
      createUf2File({
        blockOverrides: [{ blockNo: 0 }, { blockNo: 2 }, { blockNo: 1 }],
      }),
    );
    expect(issueCodesInclude(reordered, 'BLOCK_SEQUENCE_DISCONTINUITY')).toBe(true);
    expect(issueCodesInclude(reordered, 'BLOCK_ORDER')).toBe(true);
    expect(codes(reordered, 'warning')).toContain('BLOCK_SEQUENCE_DISCONTINUITY');

    const missing = parseUf2(
      createUf2File({
        blockOverrides: [{ blockNo: 0 }, { blockNo: 2 }],
      }),
    );
    const gap = missing.issues.find((item) => item.code === 'MISSING_BLOCK_NUMBERS');
    expect(gap?.blockNo).toBe(1);
    expect(gap?.offset).toBeNull();
    expect(gap?.message).toContain('blockNo 1');
  });
});

describe('UF2 地址与 family 校验', () => {
  it('检测 targetAddr + payloadSize 超过 32 位地址空间', () => {
    const result = parseUf2(
      createUf2Block({ targetAddr: 0xfffffff0, payload: new Uint8Array(32) }),
    );
    const overflow = result.issues.find((item) => item.code === 'ADDRESS_OVERFLOW');

    expect(overflow?.offset).toBe(12);
    expect(overflow?.message).toContain('0x100000010');
    expect(result.summary.minTargetAddr).toBeNull();
  });

  it('结束地址恰好为 0x100000000 不算溢出', () => {
    const result = parseUf2(
      createUf2Block({ targetAddr: 0xffffff00, payload: new Uint8Array(256) }),
    );
    expect(issueCodesInclude(result, 'ADDRESS_OVERFLOW')).toBe(false);
    expect(result.summary.maxAddressEnd).toBe(0x100000000);
  });

  it('报告 familyID 不一致，且不带 family 标志的字段不参与比较', () => {
    const mismatch = parseUf2(
      createUf2File({
        flags: UF2_FLAG_FAMILY_ID_PRESENT,
        familyIdOrFileSize: 0x11111111,
        blockOverrides: [{}, { familyIdOrFileSize: 0x22222222 }],
      }),
    );
    const familyIssue = mismatch.issues.find((item) => item.code === 'FAMILY_ID_MISMATCH');
    expect(familyIssue).toMatchObject({ blockIndex: 1, offset: 512 + 28 });
    expect(mismatch.summary.familyIds).toEqual([0x11111111, 0x22222222]);

    const mixed = parseUf2(
      createUf2File({
        flags: UF2_FLAG_FAMILY_ID_PRESENT,
        blockOverrides: [{}, { flags: 0, familyIdOrFileSize: 0x22222222 }],
      }),
    );
    expect(issueCodesInclude(mixed, 'FAMILY_ID_MISMATCH')).toBe(false);
    expect(codes(mixed, 'warning')).toContain('FAMILY_FLAG_MIXED');
    expect(mixed.summary.familyId).toBe(0x55aa55aa);
  });
});

describe('UF2 文件级异常与健壮性', () => {
  it('空文件给出明确提示，不产生块', () => {
    const result = parseUf2(new Uint8Array());

    expect(result.empty).toBe(true);
    expect(result.blocks).toEqual([]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ code: 'EMPTY_FILE', offset: 0, blockIndex: null });
  });

  it('非 512 整数倍报告尾部字节及偏移', () => {
    const valid = createUf2Block();
    const bytes = new Uint8Array(valid.length + 10);
    bytes.set(valid);

    const result = parseUf2(bytes);
    const issue = result.issues.find((item) => item.code === 'SIZE_NOT_MULTIPLE');

    expect(issue?.offset).toBe(512);
    expect(issue?.message).toContain('10 字节');
    expect(result.summary.trailingBytes).toBe(10);
  });

  it('完整块后截断时仍解析已有块，并报告缺失与长度异常', () => {
    const truncated = createUf2File().slice(0, 700);
    const result = parseUf2(truncated);

    expect(result.blocks).toHaveLength(1);
    expect(result.summary.trailingBytes).toBe(188);
    expect(issueCodesInclude(result, 'SIZE_NOT_MULTIPLE')).toBe(true);
    expect(issueCodesInclude(result, 'BLOCK_COUNT_MISMATCH')).toBe(true);
    expect(issueCodesInclude(result, 'MISSING_BLOCK_NUMBERS')).toBe(true);
  });

  it('不足一个完整块的截断文件不会崩溃', () => {
    const result = parseUf2(createUf2Block().slice(0, 511));

    expect(result.blocks).toEqual([]);
    expect(result.summary.declaredBlocks).toBeNull();
    expect(codes(result)).toContain('SIZE_NOT_MULTIPLE');
    expect(() => serializeUf2Result(result)).not.toThrow();
  });

  it('全零、随机短数据和损坏字段均可安全解析', () => {
    expect(() => parseUf2(new Uint8Array(512))).not.toThrow();
    expect(codes(parseUf2(new Uint8Array(512)))).toEqual(
      expect.arrayContaining(['MAGIC_START0', 'MAGIC_START1', 'MAGIC_END']),
    );

    const random = Uint8Array.from({ length: 1025 }, (_, index) => (index * 197 + 31) & 0xff);
    const result = parseUf2(random);
    expect(result.blocks).toHaveLength(2);
    expect(codes(result)).toContain('SIZE_NOT_MULTIPLE');
    expect(result.summary.errorCount).toBeGreaterThan(0);
  });
});
