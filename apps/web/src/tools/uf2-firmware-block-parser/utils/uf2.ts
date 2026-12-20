/**
 * UF2 固件块的只读解析与结构校验。
 *
 * 块内多字节整数均为小端序。本模块不解析或执行载荷，也不验证 MD5、
 * 扩展标签内容，仅标识这些可选区域是否存在。
 */

export const UF2_BLOCK_SIZE = 512;
export const UF2_HEADER_SIZE = 32;
export const UF2_PAYLOAD_CAPACITY = 476;
export const UF2_MAGIC_START_0 = 0x0a324655;
export const UF2_MAGIC_START_1 = 0x9e5d5157;
export const UF2_MAGIC_END = 0x0ab16f30;

export const UF2_FLAG_NOT_MAIN_FLASH = 0x00000001;
export const UF2_FLAG_FILE_CONTAINER = 0x00001000;
export const UF2_FLAG_FAMILY_ID_PRESENT = 0x00002000;
export const UF2_FLAG_MD5_PRESENT = 0x00004000;
export const UF2_FLAG_EXTENSION_TAGS_PRESENT = 0x00008000;

export const UF2_FLAG_DEFINITIONS = [
  {
    value: UF2_FLAG_NOT_MAIN_FLASH,
    name: 'notMainFlash',
    description: '不写入主 Flash',
  },
  {
    value: UF2_FLAG_FILE_CONTAINER,
    name: 'fileContainer',
    description: '文件容器；偏移 28 为 fileSize',
  },
  {
    value: UF2_FLAG_FAMILY_ID_PRESENT,
    name: 'familyIDPresent',
    description: '偏移 28 为 familyID',
  },
  {
    value: UF2_FLAG_MD5_PRESENT,
    name: 'md5Present',
    description: '载荷末尾含 MD5 信息（仅标识，不校验）',
  },
  {
    value: UF2_FLAG_EXTENSION_TAGS_PRESENT,
    name: 'extensionTagsPresent',
    description: '含扩展标签（仅标识，不展开或校验）',
  },
] as const;

export type Uf2IssueSeverity = 'error' | 'warning';

export interface Uf2Issue {
  severity: Uf2IssueSeverity;
  code: string;
  message: string;
  /** 从 0 开始的物理完整块序号；文件级或缺失块问题为 null */
  blockIndex: number | null;
  /** 块内原始 blockNo；缺失块问题为区间起始序号；文件级问题为 null */
  blockNo: number | null;
  /** 相关绝对文件偏移；没有对应物理位置时为 null */
  offset: number | null;
}

export interface Uf2Block {
  /** 从 0 开始的物理块序号 */
  index: number;
  offset: number;
  magicStart0: number;
  magicStart1: number;
  flags: number;
  targetAddr: number;
  payloadSize: number;
  blockNo: number;
  numBlocks: number;
  /** familyIDPresent 时为 familyID，否则在 fileContainer 中通常解释为 fileSize */
  familyIdOrFileSize: number;
  magicEnd: number;
  hasFamilyId: boolean;
  notMainFlash: boolean;
  fileContainer: boolean;
  md5Present: boolean;
  extensionTagsPresent: boolean;
  /** targetAddr + payloadSize 的数学结束地址，可能超过 32 位范围 */
  addressEnd: number;
  addressOverflow: boolean;
  payloadPreview: string;
}

export interface Uf2Summary {
  fileSize: number;
  /** 实际可完整读取的 512 字节块数 */
  blockCount: number;
  /** 首块声明的 numBlocks；没有完整块时为 null */
  declaredBlocks: number | null;
  /** 按首块 numBlocks 计算的预期文件大小 */
  expectedFileSize: number | null;
  trailingBytes: number;
  familyId: number | null;
  familyIds: number[];
  familyFlaggedBlocks: number;
  totalPayloadBytes: number;
  minTargetAddr: number | null;
  maxAddressEnd: number | null;
  errorCount: number;
  warningCount: number;
}

export interface ParseUf2Result {
  fileSize: number;
  empty: boolean;
  summary: Uf2Summary;
  blocks: Uf2Block[];
  issues: Uf2Issue[];
}

interface IssueLocation {
  blockIndex?: number | null;
  blockNo?: number | null;
  offset?: number | null;
}

export interface Uf2BlockOptions {
  magicStart0?: number;
  magicStart1?: number;
  flags?: number;
  targetAddr?: number;
  payloadSize?: number;
  blockNo?: number;
  numBlocks?: number;
  familyIdOrFileSize?: number;
  magicEnd?: number;
  payload?: Uint8Array | number[];
}

export interface Uf2FileOptions extends Uf2BlockOptions {
  /** 为每个物理块提供独立覆盖值；与块级默认值合并 */
  blockOverrides?: Uf2BlockOptions[];
}

function hex32(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(8, '0')}`;
}

function compactHex(value: number, width = 2): string {
  return `0x${value.toString(16).toUpperCase().padStart(width, '0')}`;
}

function payloadPreview(bytes: Uint8Array, offset: number, payloadSize: number): string {
  const length = Math.min(16, payloadSize, UF2_PAYLOAD_CAPACITY);
  if (length <= 0) return '';
  const parts: string[] = [];
  for (let index = 0; index < length; index += 1) {
    parts.push((bytes[offset + UF2_HEADER_SIZE + index] ?? 0).toString(16).padStart(2, '0').toUpperCase());
  }
  return parts.join(' ');
}

/**
 * 解析 UF2 字节，不修改输入。即使文件为空、截断或字段严重异常也不会抛错。
 */
export function parseUf2(bytes: Uint8Array): ParseUf2Result {
  const fileSize = bytes.byteLength;
  const blocks: Uf2Block[] = [];
  const issues: Uf2Issue[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  function addIssue(
    severity: Uf2IssueSeverity,
    code: string,
    message: string,
    location: IssueLocation = {},
  ): void {
    issues.push({
      severity,
      code,
      message,
      blockIndex: location.blockIndex ?? null,
      blockNo: location.blockNo ?? null,
      offset: location.offset ?? null,
    });
  }

  if (fileSize === 0) {
    addIssue('error', 'EMPTY_FILE', '文件为空（0 字节），没有可解析的 UF2 块。', { offset: 0 });
  }

  const completeBlockCount = Math.floor(fileSize / UF2_BLOCK_SIZE);
  const trailingBytes = fileSize % UF2_BLOCK_SIZE;
  if (trailingBytes !== 0) {
    const trailingOffset = completeBlockCount * UF2_BLOCK_SIZE;
    addIssue(
      'error',
      'SIZE_NOT_MULTIPLE',
      `文件大小 ${fileSize} 不是 ${UF2_BLOCK_SIZE} 的整数倍；偏移 ${trailingOffset} 起有 ${trailingBytes} 字节不能组成完整块，可能存在截断或多余尾部数据。`,
      { offset: trailingOffset },
    );
  }

  for (let index = 0; index < completeBlockCount; index += 1) {
    const offset = index * UF2_BLOCK_SIZE;
    const magicStart0 = view.getUint32(offset, true);
    const magicStart1 = view.getUint32(offset + 4, true);
    const flags = view.getUint32(offset + 8, true);
    const targetAddr = view.getUint32(offset + 12, true);
    const payloadSize = view.getUint32(offset + 16, true);
    const blockNo = view.getUint32(offset + 20, true);
    const numBlocks = view.getUint32(offset + 24, true);
    const familyIdOrFileSize = view.getUint32(offset + 28, true);
    const magicEnd = view.getUint32(offset + 508, true);
    const location = { blockIndex: index, blockNo, offset };

    if (magicStart0 !== UF2_MAGIC_START_0) {
      addIssue(
        'error',
        'MAGIC_START0',
        `magicStart0 为 ${hex32(magicStart0)}，应为 ${hex32(UF2_MAGIC_START_0)}（字段偏移 ${offset}）。`,
        { ...location, offset },
      );
    }
    if (magicStart1 !== UF2_MAGIC_START_1) {
      addIssue(
        'error',
        'MAGIC_START1',
        `magicStart1 为 ${hex32(magicStart1)}，应为 ${hex32(UF2_MAGIC_START_1)}（字段偏移 ${offset + 4}）。`,
        { ...location, offset: offset + 4 },
      );
    }
    if (magicEnd !== UF2_MAGIC_END) {
      addIssue(
        'error',
        'MAGIC_END',
        `magicEnd 为 ${hex32(magicEnd)}，应为 ${hex32(UF2_MAGIC_END)}（字段偏移 ${offset + 508}）。`,
        { ...location, offset: offset + 508 },
      );
    }
    if (payloadSize > UF2_PAYLOAD_CAPACITY) {
      addIssue(
        'error',
        'PAYLOAD_SIZE_TOO_LARGE',
        `payloadSize 为 ${payloadSize}，超过块内可用的 ${UF2_PAYLOAD_CAPACITY} 字节（字段偏移 ${offset + 16}）；允许 0，但不能超过 476。`,
        { ...location, offset: offset + 16 },
      );
    }
    if (blockNo >= numBlocks) {
      const range = numBlocks === 0 ? '为空（没有有效 blockNo）' : `有效范围为 0..${numBlocks - 1}`;
      addIssue(
        'error',
        'BLOCK_NUMBER_OUT_OF_RANGE',
        `blockNo ${blockNo} 不满足 numBlocks ${numBlocks}：${range}（字段偏移 ${offset + 20}）。`,
        { ...location, offset: offset + 20 },
      );
    }

    const addressEnd = targetAddr + payloadSize;
    const addressOverflow = addressEnd > 0x100000000;
    if (addressOverflow) {
      addIssue(
        'error',
        'ADDRESS_OVERFLOW',
        `targetAddr ${hex32(targetAddr)} 加 payloadSize ${payloadSize} 后结束地址为 ${hex32(addressEnd)}，超出 32 位地址空间；结束地址最大为 0x100000000（字段偏移 ${offset + 12}）。`,
        { ...location, offset: offset + 12 },
      );
    }

    blocks.push({
      index,
      offset,
      magicStart0,
      magicStart1,
      flags,
      targetAddr,
      payloadSize,
      blockNo,
      numBlocks,
      familyIdOrFileSize,
      magicEnd,
      hasFamilyId: (flags & UF2_FLAG_FAMILY_ID_PRESENT) !== 0,
      notMainFlash: (flags & UF2_FLAG_NOT_MAIN_FLASH) !== 0,
      fileContainer: (flags & UF2_FLAG_FILE_CONTAINER) !== 0,
      md5Present: (flags & UF2_FLAG_MD5_PRESENT) !== 0,
      extensionTagsPresent: (flags & UF2_FLAG_EXTENSION_TAGS_PRESENT) !== 0,
      addressEnd,
      addressOverflow,
      payloadPreview: payloadPreview(bytes, offset, payloadSize),
    });
  }

  const first = blocks[0];
  const declaredBlocks = first ? first.numBlocks : null;
  const expectedFileSize = declaredBlocks === null ? null : declaredBlocks * UF2_BLOCK_SIZE;

  if (first && declaredBlocks !== null) {
    for (const block of blocks.slice(1)) {
      if (block.numBlocks !== declaredBlocks) {
        addIssue(
          'error',
          'NUM_BLOCKS_INCONSISTENT',
          `numBlocks 为 ${block.numBlocks}，与首块声明的 ${declaredBlocks} 不一致（字段偏移 ${block.offset + 24}）。`,
          {
            blockIndex: block.index,
            blockNo: block.blockNo,
            offset: block.offset + 24,
          },
        );
      }
    }

    if (declaredBlocks !== blocks.length) {
      let sizeDetail = '';
      if (expectedFileSize !== null && fileSize < expectedFileSize) {
        sizeDetail = `；当前文件比声明大小少 ${expectedFileSize - fileSize} 字节，可能截断或声明错误`;
      } else if (expectedFileSize !== null && fileSize > expectedFileSize) {
        sizeDetail = `；当前文件比声明大小多 ${fileSize - expectedFileSize} 字节，可能含额外块或尾部数据`;
      }
      addIssue(
        'error',
        'BLOCK_COUNT_MISMATCH',
        `首块声明共 ${declaredBlocks} 块，实际解析到 ${blocks.length} 个完整块${sizeDetail}。`,
        { blockIndex: 0, blockNo: first.blockNo, offset: 24 },
      );
    }
  }

  const blockNumberFirstSeen = new Map<number, Uf2Block>();
  for (const block of blocks) {
    const previous = blockNumberFirstSeen.get(block.blockNo);
    if (previous) {
      addIssue(
        'error',
        'DUPLICATE_BLOCK_NUMBER',
        `blockNo ${block.blockNo} 重复；首次出现在物理块 #${previous.index}（偏移 ${previous.offset}），当前块偏移 ${block.offset}。`,
        { blockIndex: block.index, blockNo: block.blockNo, offset: block.offset + 20 },
      );
    } else {
      blockNumberFirstSeen.set(block.blockNo, block);
    }

    if (block.index > 0) {
      const previousPhysical = blocks[block.index - 1]!;
      if (
        block.blockNo !== previousPhysical.blockNo &&
        block.blockNo !== previousPhysical.blockNo + 1
      ) {
        addIssue(
          block.blockNo < previousPhysical.blockNo ? 'error' : 'warning',
          block.blockNo < previousPhysical.blockNo
            ? 'BLOCK_ORDER'
            : 'BLOCK_SEQUENCE_DISCONTINUITY',
          `物理顺序中 blockNo 从 ${previousPhysical.blockNo} 变为 ${block.blockNo}，不是连续递增 1（前一块偏移 ${previousPhysical.offset}，当前字段偏移 ${block.offset + 20}）。`,
          { blockIndex: block.index, blockNo: block.blockNo, offset: block.offset + 20 },
        );
      }
    }
  }

  if (first && declaredBlocks !== null && declaredBlocks > 0) {
    const numbers = [...blockNumberFirstSeen.keys()].sort((a, b) => a - b);
    let expectedNumber = 0;
    for (const actualNumber of numbers) {
      if (actualNumber >= declaredBlocks) break;
      if (actualNumber > expectedNumber) {
        addMissingNumbersIssue(expectedNumber, actualNumber - 1, declaredBlocks);
      }
      expectedNumber = Math.max(expectedNumber, actualNumber + 1);
    }
    if (expectedNumber < declaredBlocks) {
      addMissingNumbersIssue(expectedNumber, declaredBlocks - 1, declaredBlocks);
    }
  }

  function addMissingNumbersIssue(start: number, end: number, total: number): void {
    const count = end - start + 1;
    const range = start === end ? `${start}` : `${start}..${end}`;
    addIssue(
      'error',
      'MISSING_BLOCK_NUMBERS',
      `按首块声明的 numBlocks ${total}，缺少 blockNo ${range}（共 ${count} 块）；缺失块没有可定位的物理偏移。`,
      { blockIndex: null, blockNo: start, offset: null },
    );
  }

  const familyBlocks = blocks.filter((block) => block.hasFamilyId);
  const familyIds = [...new Set(familyBlocks.map((block) => block.familyIdOrFileSize))];
  if (familyBlocks.length > 0) {
    const expectedFamilyId = familyIds[0]!;
    for (const block of familyBlocks.slice(1)) {
      if (block.familyIdOrFileSize !== expectedFamilyId) {
        addIssue(
          'error',
          'FAMILY_ID_MISMATCH',
          `familyID 为 ${hex32(block.familyIdOrFileSize)}，与首个带 familyIDPresent 块声明的 ${hex32(expectedFamilyId)} 不一致（字段偏移 ${block.offset + 28}）。`,
          { blockIndex: block.index, blockNo: block.blockNo, offset: block.offset + 28 },
        );
      }
    }

    const unflaggedBlocks = blocks.filter((block) => !block.hasFamilyId);
    if (unflaggedBlocks.length > 0) {
      const firstUnflagged = unflaggedBlocks[0]!;
      addIssue(
        'warning',
        'FAMILY_FLAG_MIXED',
        `${unflaggedBlocks.length} 个块未设置 familyIDPresent；这些块的偏移 28 未作为 familyID 参与一致性比较。`,
        {
          blockIndex: firstUnflagged.index,
          blockNo: firstUnflagged.blockNo,
          offset: firstUnflagged.offset + 8,
        },
      );
    }
  }

  let totalPayloadBytes = 0;
  let minTargetAddr: number | null = null;
  let maxAddressEnd: number | null = null;
  for (const block of blocks) {
    if (block.payloadSize <= UF2_PAYLOAD_CAPACITY) {
      totalPayloadBytes += block.payloadSize;
    }
    if (block.payloadSize <= UF2_PAYLOAD_CAPACITY && !block.addressOverflow) {
      minTargetAddr = minTargetAddr === null ? block.targetAddr : Math.min(minTargetAddr, block.targetAddr);
      maxAddressEnd = maxAddressEnd === null ? block.addressEnd : Math.max(maxAddressEnd, block.addressEnd);
    }
  }

  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.length - errorCount;
  const summary: Uf2Summary = {
    fileSize,
    blockCount: blocks.length,
    declaredBlocks,
    expectedFileSize,
    trailingBytes,
    familyId: familyBlocks.length > 0 ? familyIds[0]! : null,
    familyIds,
    familyFlaggedBlocks: familyBlocks.length,
    totalPayloadBytes,
    minTargetAddr,
    maxAddressEnd,
    errorCount,
    warningCount,
  };

  return { fileSize, empty: fileSize === 0, summary, blocks, issues };
}

/** 生成单个 512 字节 UF2 块；默认生成带 familyID 的合法块。 */
export function createUf2Block(options: Uf2BlockOptions = {}): Uint8Array {
  const bytes = new Uint8Array(UF2_BLOCK_SIZE);
  const view = new DataView(bytes.buffer);
  const payload = options.payload ?? new Uint8Array(16);
  const flags = options.flags ?? UF2_FLAG_FAMILY_ID_PRESENT;

  view.setUint32(0, options.magicStart0 ?? UF2_MAGIC_START_0, true);
  view.setUint32(4, options.magicStart1 ?? UF2_MAGIC_START_1, true);
  view.setUint32(8, flags, true);
  view.setUint32(12, options.targetAddr ?? 0x08000000, true);
  view.setUint32(16, options.payloadSize ?? payload.length, true);
  view.setUint32(20, options.blockNo ?? 0, true);
  view.setUint32(24, options.numBlocks ?? 1, true);
  view.setUint32(28, options.familyIdOrFileSize ?? 0x55aa55aa, true);
  view.setUint32(508, options.magicEnd ?? UF2_MAGIC_END, true);

  const copyLength = Math.min(payload.length, UF2_PAYLOAD_CAPACITY);
  for (let index = 0; index < copyLength; index += 1) {
    bytes[UF2_HEADER_SIZE + index] = payload[index] ?? 0;
  }
  return bytes;
}

/** 按顺序拼接多个 UF2 块，并自动写入一致的 blockNo/numBlocks。 */
export function createUf2File(options: Uf2FileOptions = {}): Uint8Array {
  const count = options.blockOverrides?.length ?? 2;
  const chunks: Uint8Array[] = [];
  for (let index = 0; index < count; index += 1) {
    const override = options.blockOverrides?.[index];
    chunks.push(
      createUf2Block({
        ...options,
        blockNo: index,
        numBlocks: count,
        ...override,
      }),
    );
  }

  const result = new Uint8Array(count * UF2_BLOCK_SIZE);
  chunks.forEach((chunk, index) => result.set(chunk, index * UF2_BLOCK_SIZE));
  return result;
}

/** 生成用于界面演示的 3 块固件数据；不包含真实固件。 */
export function createSampleUf2(): Uint8Array {
  const payloads = [0, 1, 2].map((blockIndex) => {
    const payload = new Uint8Array(64);
    const marker = `UF2-DEMO-${blockIndex + 1}`;
    for (let index = 0; index < payload.length; index += 1) {
      payload[index] = index < marker.length ? marker.charCodeAt(index) : (blockIndex * 0x40 + index) & 0xff;
    }
    return payload;
  });

  return createUf2File({
    targetAddr: 0x08000000,
    flags: UF2_FLAG_FAMILY_ID_PRESENT,
    familyIdOrFileSize: 0x55aa55aa,
    blockOverrides: payloads.map((payload, index) => ({
      payload,
      targetAddr: 0x08000000 + index * 0x100,
    })),
  });
}

/** 输出不含原始固件载荷的结构化 JSON，避免报告本身复制整份固件。 */
export function serializeUf2Result(result: ParseUf2Result): string {
  return JSON.stringify(result, null, 2);
}

export { hex32 as formatUf2Hex32, compactHex as formatUf2Hex };
