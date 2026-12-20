export const FAT32_BOOT_SECTOR_SIZE = 512;
export const FAT32_MIN_CLUSTERS = 65525;
export const FAT12_MAX_CLUSTERS = 4085;
export const FSINFO_SECTOR_SIZE = 512;

export const FSINFO_RR_SIG = 0x41615252;
export const FSINFO_STRUC_SIG = 0x61417272;
export const FSINFO_TRAIL_SIG = 0xaa550000;
export const FSINFO_UNKNOWN_VALUE = 0xffffffff;

export type Fat32IssueSeverity = 'error' | 'warning';
export type Fat32FatType = 'FAT12' | 'FAT16' | 'FAT32' | 'UNKNOWN';
export type Fat32FsInfoStatus =
  | 'valid'
  | 'invalid'
  | 'truncated'
  | 'not-provided'
  | 'not-located'
  | 'unavailable';

export interface Fat32Issue {
  code: string;
  severity: Fat32IssueSeverity;
  field: string;
  fieldLabel: string;
  offset: number | null;
  actual: string;
  expected: string;
  message: string;
}

export interface Fat32BootSector {
  jumpBoot: number[] | null;
  oemName: string | null;
  bytesPerSector: number | null;
  sectorsPerCluster: number | null;
  reservedSectorCount: number | null;
  numFATs: number | null;
  rootEntryCount: number | null;
  totalSectors16: number | null;
  media: number | null;
  fatSize16: number | null;
  sectorsPerTrack: number | null;
  numHeads: number | null;
  hiddenSectors: number | null;
  totalSectors32: number | null;
  fatSize32: number | null;
  extFlags: number | null;
  fsVersion: number | null;
  rootCluster: number | null;
  fsInfoSector: number | null;
  backupBootSector: number | null;
  driveNumber: number | null;
  bootSignature: number | null;
  volumeID: number | null;
  volumeLabel: string | null;
  fsType: string | null;
}

export interface Fat32Capacity {
  bytes: number | null;
  kib: number | null;
  mib: number | null;
  gib: number | null;
}

export interface Fat32Derived {
  totalSectors: number | null;
  totalSectorsSource: 'totalSectors16' | 'totalSectors32' | null;
  fatSize: number | null;
  fatSizeSource: 'fatSize32' | 'fatSize16' | null;
  dataStartSector: number | null;
  dataSectors: number | null;
  totalClusters: number | null;
  fatType: Fat32FatType;
  capacity: Fat32Capacity;
  fsInfoByteOffset: number | null;
  backupBootByteOffset: number | null;
}

export interface Fat32FsInfo {
  status: Fat32FsInfoStatus;
  byteOffset: number | null;
  rrSig: number | null;
  strucSig: number | null;
  trailSig: number | null;
  freeCount: number | null;
  nextFree: number | null;
}

export interface Fat32ParseResult {
  inputSize: number;
  bootSectorComplete: boolean;
  boot: Fat32BootSector;
  derived: Fat32Derived;
  fsInfo: Fat32FsInfo;
  issues: Fat32Issue[];
  errorCount: number;
  warningCount: number;
}

export interface Fat32FieldDefinition {
  key: keyof Fat32BootSector;
  label: string;
  offset: number;
  length: number;
  description: string;
}

export const FAT32_BPB_FIELDS: Fat32FieldDefinition[] = [
  { key: 'jumpBoot', label: '跳转指令', offset: 0, length: 3, description: '引导入口；常见为 EB xx 90 或 E9 xx xx。' },
  { key: 'oemName', label: 'OEM 名称', offset: 3, length: 8, description: '格式化程序写入的 OEM 名称，仅作识别信息。' },
  { key: 'bytesPerSector', label: '每扇区字节数', offset: 11, length: 2, description: '合法值为 512、1024、2048 或 4096。' },
  { key: 'sectorsPerCluster', label: '每簇扇区数', offset: 13, length: 1, description: '必须是 2 的幂，且大于 0。' },
  { key: 'reservedSectorCount', label: '保留扇区数', offset: 14, length: 2, description: '从卷起点到第一个 FAT 之前的扇区数，必须大于 0。' },
  { key: 'numFATs', label: 'FAT 数量', offset: 16, length: 1, description: '文件分配表副本数量，至少为 1；通常为 2。' },
  { key: 'rootEntryCount', label: '根目录项数', offset: 17, length: 2, description: 'FAT32 不使用固定根目录区，因此该字段必须为 0。' },
  { key: 'totalSectors16', label: '总扇区数（16 位）', offset: 19, length: 2, description: '非 0 时优先使用；为 0 时使用 totalSectors32。' },
  { key: 'media', label: '介质描述符', offset: 21, length: 1, description: '常见合法值为 F0、F8、F9、FA、FB、FC、FD、FE、FF。' },
  { key: 'fatSize16', label: '每 FAT 扇区数（16 位）', offset: 22, length: 2, description: 'FAT32 必须为 0，实际大小使用 fatSize32。' },
  { key: 'sectorsPerTrack', label: '每磁道扇区数', offset: 24, length: 2, description: '传统 CHS 几何参数；不用于容量推算。' },
  { key: 'numHeads', label: '磁头数', offset: 26, length: 2, description: '传统 CHS 几何参数；不用于容量推算。' },
  { key: 'hiddenSectors', label: '隐藏扇区数', offset: 28, length: 4, description: '分区前的扇区数；本工具的偏移均相对于所提供卷或引导扇区起点，不加此值。' },
  { key: 'totalSectors32', label: '总扇区数（32 位）', offset: 32, length: 4, description: 'totalSectors16 为 0 时使用的卷总扇区数。' },
  { key: 'fatSize32', label: '每 FAT 扇区数（32 位）', offset: 36, length: 4, description: 'FAT32 的每个 FAT 所占扇区数，必须大于 0。' },
  { key: 'extFlags', label: '扩展标志', offset: 40, length: 2, description: '位 7 表示是否仅启用一个 FAT；位 0–3 指示活动 FAT 编号。' },
  { key: 'fsVersion', label: '文件系统版本', offset: 42, length: 2, description: '高字节为主版本、低字节为次版本；FAT32 通常为 0.0。' },
  { key: 'rootCluster', label: '根目录起始簇', offset: 44, length: 4, description: '根目录簇号，通常为 2；必须至少为 2。' },
  { key: 'fsInfoSector', label: 'FSInfo 扇区号', offset: 48, length: 2, description: '保留区内 FSInfo 的扇区号；通常为 1，且必须位于保留区。' },
  { key: 'backupBootSector', label: '备份引导扇区号', offset: 50, length: 2, description: '非 0 时必须位于保留区；常见为 6，0 可表示未提供或不使用。' },
  { key: 'driveNumber', label: '驱动器号', offset: 64, length: 1, description: 'BIOS INT 13h 驱动器号，例如 0x80；仅展示，不参与校验。' },
  { key: 'bootSignature', label: '扩展引导签名', offset: 66, length: 1, description: '通常为 0x29，表示后续卷 ID、卷标和文件系统类型字段存在。' },
  { key: 'volumeID', label: '卷序列号', offset: 67, length: 4, description: '格式化时生成的 32 位卷 ID，仅展示。' },
  { key: 'volumeLabel', label: '卷标', offset: 71, length: 11, description: '11 字节 OEM 卷标，尾部通常以空格填充。' },
  { key: 'fsType', label: '文件系统类型字符串', offset: 82, length: 8, description: '通常为 FAT32；该字符串只用于展示，不参与 FAT 类型判定。' },
];

export interface Fat32SectorOptions {
  jumpBoot?: [number, number, number];
  oemName?: string;
  bytesPerSector?: number;
  sectorsPerCluster?: number;
  reservedSectorCount?: number;
  numFATs?: number;
  rootEntryCount?: number;
  totalSectors16?: number;
  media?: number;
  fatSize16?: number;
  sectorsPerTrack?: number;
  numHeads?: number;
  hiddenSectors?: number;
  totalSectors32?: number;
  fatSize32?: number;
  extFlags?: number;
  fsVersion?: number;
  rootCluster?: number;
  fsInfoSector?: number;
  backupBootSector?: number;
  driveNumber?: number;
  bootSignature?: number;
  volumeID?: number;
  volumeLabel?: string;
  fsType?: string;
}

const DEFAULT_TOTAL_SECTORS = 69653;
const DEFAULT_FAT_SIZE = 2048;

const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  FAT32_BPB_FIELDS.map((field) => [field.key, field.label]),
);

function readU8(bytes: Uint8Array, offset: number): number | null {
  return offset >= 0 && offset < bytes.length ? (bytes[offset] ?? null) : null;
}

function readU16(bytes: Uint8Array, offset: number): number | null {
  if (offset + 2 > bytes.length) return null;
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readU32(bytes: Uint8Array, offset: number): number | null {
  if (offset + 4 > bytes.length) return null;
  return (
    ((bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string | null {
  if (offset + length > bytes.length) return null;
  let value = '';
  for (let index = 0; index < length; index += 1) {
    const byte = bytes[offset + index] ?? 0;
    value += byte >= 0x20 && byte <= 0x7e ? String.fromCharCode(byte) : '.';
  }
  return value;
}

function powerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

function formatNumber(value: number): string {
  return `${value} (0x${value.toString(16).toUpperCase()})`;
}

function createEmptyBoot(): Fat32BootSector {
  return {
    jumpBoot: null,
    oemName: null,
    bytesPerSector: null,
    sectorsPerCluster: null,
    reservedSectorCount: null,
    numFATs: null,
    rootEntryCount: null,
    totalSectors16: null,
    media: null,
    fatSize16: null,
    sectorsPerTrack: null,
    numHeads: null,
    hiddenSectors: null,
    totalSectors32: null,
    fatSize32: null,
    extFlags: null,
    fsVersion: null,
    rootCluster: null,
    fsInfoSector: null,
    backupBootSector: null,
    driveNumber: null,
    bootSignature: null,
    volumeID: null,
    volumeLabel: null,
    fsType: null,
  };
}

function createEmptyFsInfo(): Fat32FsInfo {
  return {
    status: 'not-provided',
    byteOffset: null,
    rrSig: null,
    strucSig: null,
    trailSig: null,
    freeCount: null,
    nextFree: null,
  };
}

function addIssue(
  issues: Fat32Issue[],
  issue: Omit<Fat32Issue, 'fieldLabel' | 'message' | 'offset'> & {
    fieldLabel?: string;
    offset?: number | null;
  },
): void {
  const fieldLabel = issue.fieldLabel ?? FIELD_LABELS[issue.field] ?? issue.field;
  const offset =
    issue.offset === undefined
      ? (FAT32_BPB_FIELDS.find((field) => field.key === issue.field)?.offset ?? null)
      : issue.offset;
  issues.push({
    ...issue,
    offset,
    fieldLabel,
    message: `${fieldLabel}${offset === null ? '' : `（偏移 0x${offset.toString(16).toUpperCase()}）`}：实际为 ${issue.actual}；期望 ${issue.expected}。`,
  });
}

function validateNumericField(
  issues: Fat32Issue[],
  boot: Fat32BootSector,
  field: keyof Fat32BootSector,
  valid: (value: number) => boolean,
  expected: string,
  code: string,
  severity: Fat32IssueSeverity = 'error',
): void {
  const value = boot[field];
  if (typeof value !== 'number' || valid(value)) return;
  const definition = FAT32_BPB_FIELDS.find((item) => item.key === field);
  addIssue(issues, {
    code,
    severity,
    field,
    offset: definition?.offset ?? null,
    actual: formatNumber(value),
    expected,
  });
}

function derive(boot: Fat32BootSector): Fat32Derived {
  const totalSectors =
    boot.totalSectors16 !== null && boot.totalSectors16 !== 0
      ? boot.totalSectors16
      : boot.totalSectors32;
  const totalSectorsSource =
    boot.totalSectors16 !== null && boot.totalSectors16 !== 0
      ? 'totalSectors16'
      : boot.totalSectors32 !== null && boot.totalSectors32 !== 0
        ? 'totalSectors32'
        : null;

  const fatSize =
    boot.fatSize16 !== null && boot.fatSize16 !== 0 ? boot.fatSize16 : boot.fatSize32;
  const fatSizeSource =
    boot.fatSize16 !== null && boot.fatSize16 !== 0
      ? 'fatSize16'
      : boot.fatSize32 !== null
        ? 'fatSize32'
        : null;

  const dataStartSector =
    boot.reservedSectorCount !== null && boot.numFATs !== null && fatSize !== null
      ? boot.reservedSectorCount + boot.numFATs * fatSize
      : null;
  const dataSectors =
    totalSectors !== null && dataStartSector !== null ? totalSectors - dataStartSector : null;
  const totalClusters =
    dataSectors !== null &&
    boot.sectorsPerCluster !== null &&
    boot.sectorsPerCluster > 0 &&
    dataSectors >= 0
      ? Math.floor(dataSectors / boot.sectorsPerCluster)
      : null;

  let fatType: Fat32FatType = 'UNKNOWN';
  if (totalClusters !== null) {
    if (totalClusters < FAT12_MAX_CLUSTERS) fatType = 'FAT12';
    else if (totalClusters < FAT32_MIN_CLUSTERS) fatType = 'FAT16';
    else fatType = 'FAT32';
  }

  const byteSectorSize =
    boot.bytesPerSector !== null &&
    [512, 1024, 2048, 4096].includes(boot.bytesPerSector)
      ? boot.bytesPerSector
      : null;
  const bytes = totalSectors !== null && byteSectorSize !== null ? totalSectors * byteSectorSize : null;
  const capacity: Fat32Capacity = {
    bytes,
    kib: bytes !== null ? bytes / 1024 : null,
    mib: bytes !== null ? bytes / (1024 * 1024) : null,
    gib: bytes !== null ? bytes / (1024 * 1024 * 1024) : null,
  };

  return {
    totalSectors,
    totalSectorsSource,
    fatSize,
    fatSizeSource,
    dataStartSector,
    dataSectors,
    totalClusters,
    fatType,
    capacity,
    fsInfoByteOffset:
      boot.fsInfoSector !== null && byteSectorSize !== null
        ? boot.fsInfoSector * byteSectorSize
        : null,
    backupBootByteOffset:
      boot.backupBootSector !== null && byteSectorSize !== null
        ? boot.backupBootSector * byteSectorSize
        : null,
  };
}

function parseFsInfo(
  bytes: Uint8Array,
  boot: Fat32BootSector,
  derived: Fat32Derived,
  issues: Fat32Issue[],
  externalSectorBytes?: Uint8Array,
): Fat32FsInfo {
  const result = createEmptyFsInfo();
  result.byteOffset = derived.fsInfoByteOffset;

  if (
    boot.fsInfoSector === null ||
    boot.reservedSectorCount === null ||
    boot.fsInfoSector <= 0 ||
    boot.fsInfoSector >= boot.reservedSectorCount ||
    derived.fsInfoByteOffset === null
  ) {
    result.status = 'not-located';
    return result;
  }

  const offset = derived.fsInfoByteOffset;
  const sectorSize = boot.bytesPerSector ?? FSINFO_SECTOR_SIZE;
  const source = externalSectorBytes ?? bytes;
  const sourceOffset = externalSectorBytes ? 0 : offset;
  if (!externalSectorBytes && offset >= bytes.length) {
    result.status = 'not-provided';
    return result;
  }

  if (sourceOffset + sectorSize > source.length) {
    result.status = 'truncated';
    addIssue(issues, {
      code: 'FSINFO_TRUNCATED',
      severity: 'error',
      field: 'fsInfoSector',
      fieldLabel: 'FSInfo 扇区',
      offset,
      actual: `从偏移 ${offset} 起仅有 ${Math.max(0, source.length - sourceOffset)} 字节可用`,
      expected: `完整的 ${sectorSize} 字节 FSInfo 扇区`,
    });
    result.rrSig = readU32(source, sourceOffset);
    result.strucSig = readU32(source, sourceOffset + 484);
    result.trailSig = readU32(source, sourceOffset + 508);
    result.freeCount = readU32(source, sourceOffset + 488);
    result.nextFree = readU32(source, sourceOffset + 492);
    return result;
  }

  result.rrSig = readU32(source, sourceOffset);
  result.strucSig = readU32(source, sourceOffset + 484);
  result.trailSig = readU32(source, sourceOffset + 508);
  result.freeCount = readU32(source, sourceOffset + 488);
  result.nextFree = readU32(source, sourceOffset + 492);

  const signatures: Array<{
    value: number | null;
    expected: number;
    name: string;
    relativeOffset: number;
    code: string;
  }> = [
    { value: result.rrSig, expected: FSINFO_RR_SIG, name: 'RrSig', relativeOffset: 0, code: 'FSINFO_RR_SIG' },
    {
      value: result.strucSig,
      expected: FSINFO_STRUC_SIG,
      name: 'StrucSig',
      relativeOffset: 484,
      code: 'FSINFO_STRUC_SIG',
    },
    {
      value: result.trailSig,
      expected: FSINFO_TRAIL_SIG,
      name: 'TrailSig',
      relativeOffset: 508,
      code: 'FSINFO_TRAIL_SIG',
    },
  ];

  let valid = true;
  for (const signature of signatures) {
    if (signature.value === signature.expected) continue;
    valid = false;
    addIssue(issues, {
      code: signature.code,
      severity: 'error',
      field: 'fsInfoSector',
      fieldLabel: `FSInfo ${signature.name}`,
      offset: offset + signature.relativeOffset,
      actual: signature.value === null ? '不可用' : formatNumber(signature.value),
      expected: formatNumber(signature.expected),
    });
  }

  result.status = valid ? 'valid' : 'invalid';

  if (valid && derived.totalClusters !== null) {
    if (
      result.freeCount !== null &&
      result.freeCount !== FSINFO_UNKNOWN_VALUE &&
      result.freeCount > derived.totalClusters
    ) {
      addIssue(issues, {
        code: 'FSINFO_FREE_COUNT_OUT_OF_RANGE',
        severity: 'warning',
        field: 'fsInfoSector',
        fieldLabel: 'FSInfo freeCount',
        offset: offset + 488,
        actual: formatNumber(result.freeCount),
        expected: `0 到总簇数 ${derived.totalClusters}，或 0xFFFFFFFF（未知）`,
      });
    }
    if (
      result.nextFree !== null &&
      result.nextFree !== FSINFO_UNKNOWN_VALUE &&
      (result.nextFree < 2 || result.nextFree > derived.totalClusters + 1)
    ) {
      addIssue(issues, {
        code: 'FSINFO_NEXT_FREE_OUT_OF_RANGE',
        severity: 'warning',
        field: 'fsInfoSector',
        fieldLabel: 'FSInfo nextFree',
        offset: offset + 492,
        actual: formatNumber(result.nextFree),
        expected: `2 到 ${derived.totalClusters + 1}，或 0xFFFFFFFF（未知）`,
      });
    }
  }

  return result;
}

export function parseFat32BootSector(
  bytes: Uint8Array,
  options: { fsInfoSectorBytes?: Uint8Array } = {},
): Fat32ParseResult {
  const issues: Fat32Issue[] = [];
  const boot = createEmptyBoot();
  const bootSectorComplete = bytes.length >= FAT32_BOOT_SECTOR_SIZE;

  if (bytes.length === 0) {
    addIssue(issues, {
      code: 'EMPTY_FILE',
      severity: 'error',
      field: 'file',
      fieldLabel: '输入文件',
      offset: 0,
      actual: '0 字节',
      expected: '至少 512 字节的引导扇区',
    });
  } else if (!bootSectorComplete) {
    addIssue(issues, {
      code: 'BOOT_SECTOR_TRUNCATED',
      severity: 'error',
      field: 'file',
      fieldLabel: '引导扇区',
      offset: 0,
      actual: `${bytes.length} 字节`,
      expected: `至少 ${FAT32_BOOT_SECTOR_SIZE} 字节`,
    });
  }

  boot.jumpBoot =
    readU8(bytes, 0) !== null && readU8(bytes, 2) !== null
      ? [readU8(bytes, 0) ?? 0, readU8(bytes, 1) ?? 0, readU8(bytes, 2) ?? 0]
      : null;
  boot.oemName = readAscii(bytes, 3, 8);
  boot.bytesPerSector = readU16(bytes, 11);
  boot.sectorsPerCluster = readU8(bytes, 13);
  boot.reservedSectorCount = readU16(bytes, 14);
  boot.numFATs = readU8(bytes, 16);
  boot.rootEntryCount = readU16(bytes, 17);
  boot.totalSectors16 = readU16(bytes, 19);
  boot.media = readU8(bytes, 21);
  boot.fatSize16 = readU16(bytes, 22);
  boot.sectorsPerTrack = readU16(bytes, 24);
  boot.numHeads = readU16(bytes, 26);
  boot.hiddenSectors = readU32(bytes, 28);
  boot.totalSectors32 = readU32(bytes, 32);
  boot.fatSize32 = readU32(bytes, 36);
  boot.extFlags = readU16(bytes, 40);
  boot.fsVersion = readU16(bytes, 42);
  boot.rootCluster = readU32(bytes, 44);
  boot.fsInfoSector = readU16(bytes, 48);
  boot.backupBootSector = readU16(bytes, 50);
  boot.driveNumber = readU8(bytes, 64);
  boot.bootSignature = readU8(bytes, 66);
  boot.volumeID = readU32(bytes, 67);
  boot.volumeLabel = readAscii(bytes, 71, 11);
  boot.fsType = readAscii(bytes, 82, 8);

  if (boot.jumpBoot !== null) {
    const [first, , third] = boot.jumpBoot;
    const validJump = (first === 0xeb && third === 0x90) || first === 0xe9;
    if (!validJump) {
      addIssue(issues, {
        code: 'INVALID_JUMP_BOOT',
        severity: 'error',
        field: 'jumpBoot',
        offset: 0,
        actual: boot.jumpBoot.map((value) => value.toString(16).padStart(2, '0').toUpperCase()).join(' '),
        expected: 'EB xx 90 或 E9 xx xx',
      });
    }
  }

  const signature = readU16(bytes, 510);
  if (signature !== null && signature !== 0xaa55) {
    addIssue(issues, {
      code: 'INVALID_BOOT_SIGNATURE',
      severity: 'error',
      field: 'bootSectorSignature',
      fieldLabel: '引导扇区结束签名 55 AA',
      offset: 510,
      actual: formatNumber(signature),
      expected: '0xAA55（磁盘字节顺序为 55 AA）',
    });
  }

  validateNumericField(
    issues,
    boot,
    'bytesPerSector',
    (value) => [512, 1024, 2048, 4096].includes(value),
    '512、1024、2048 或 4096',
    'INVALID_BYTES_PER_SECTOR',
  );
  validateNumericField(
    issues,
    boot,
    'sectorsPerCluster',
    powerOfTwo,
    '大于 0 的 2 的幂（1、2、4、8……）',
    'INVALID_SECTORS_PER_CLUSTER',
  );
  validateNumericField(
    issues,
    boot,
    'reservedSectorCount',
    (value) => value > 0,
    '大于 0',
    'INVALID_RESERVED_SECTOR_COUNT',
  );
  validateNumericField(issues, boot, 'numFATs', (value) => value >= 1, '至少 1', 'INVALID_NUM_FATS');
  validateNumericField(
    issues,
    boot,
    'media',
    (value) => [0xf0, 0xf8, 0xf9, 0xfa, 0xfb, 0xfc, 0xfd, 0xfe, 0xff].includes(value),
    'F0、F8–FF 中的常见介质值',
    'INVALID_MEDIA',
  );
  validateNumericField(
    issues,
    boot,
    'rootEntryCount',
    (value) => value === 0,
    'FAT32 中必须为 0',
    'INVALID_ROOT_ENTRY_COUNT',
  );
  validateNumericField(
    issues,
    boot,
    'fatSize16',
    (value) => value === 0,
    'FAT32 中必须为 0',
    'INVALID_FAT_SIZE16',
  );
  validateNumericField(
    issues,
    boot,
    'fatSize32',
    (value) => value > 0,
    '大于 0',
    'INVALID_FAT_SIZE32',
  );
  if (boot.fsVersion !== null) {
    const major = (boot.fsVersion >>> 8) & 0xff;
    const minor = boot.fsVersion & 0xff;
    if (major !== 0) {
      addIssue(issues, {
        code: 'UNSUPPORTED_FS_VERSION_MAJOR',
        severity: 'error',
        field: 'fsVersion',
        offset: 43,
        actual: `${major}（主版本）`,
        expected: '0',
      });
    }
    if (minor !== 0) {
      addIssue(issues, {
        code: 'UNSUPPORTED_FS_VERSION_MINOR',
        severity: 'error',
        field: 'fsVersion',
        offset: 42,
        actual: `${minor}（次版本）`,
        expected: '0',
      });
    }
  }

  validateNumericField(
    issues,
    boot,
    'rootCluster',
    (value) => value >= 2,
    '至少为 2',
    'INVALID_ROOT_CLUSTER',
  );

  const derived = derive(boot);

  if (
    boot.totalSectors16 !== null &&
    boot.totalSectors32 !== null &&
    boot.totalSectors16 === 0 &&
    boot.totalSectors32 === 0
  ) {
    addIssue(issues, {
      code: 'INVALID_TOTAL_SECTORS',
      severity: 'error',
      field: 'totalSectors32',
      offset: 32,
      actual: 'totalSectors16=0，totalSectors32=0',
      expected: '两者至少一个非 0，且总容量足以容纳 FAT 和至少一个数据簇',
    });
  }

  if (
    derived.totalSectors !== null &&
    derived.dataStartSector !== null &&
    boot.sectorsPerCluster !== null &&
    boot.sectorsPerCluster > 0
  ) {
    const requiredSectors = derived.dataStartSector + boot.sectorsPerCluster;
    if (derived.totalSectors < requiredSectors) {
      addIssue(issues, {
        code: 'TOTAL_SECTORS_TOO_SMALL',
        severity: 'error',
        field: derived.totalSectorsSource ?? 'totalSectors32',
        actual: `${derived.totalSectors} 个总扇区；按当前参数数据区起始于 ${derived.dataStartSector}`,
        expected: `至少 ${requiredSectors} 个扇区（FAT、保留区及一个完整数据簇）`,
      });
    }
  }

  if (
    derived.totalClusters !== null &&
    boot.rootCluster !== null &&
    derived.totalClusters + 1 < boot.rootCluster
  ) {
    addIssue(issues, {
      code: 'ROOT_CLUSTER_OUT_OF_RANGE',
      severity: 'error',
      field: 'rootCluster',
      offset: 44,
      actual: `${boot.rootCluster}；有效数据簇号为 2–${derived.totalClusters + 1}`,
      expected: `2 到 ${derived.totalClusters + 1} 之间`,
    });
  }

  if (derived.totalClusters !== null && derived.totalClusters < FAT32_MIN_CLUSTERS) {
    addIssue(issues, {
      code: 'CLUSTER_COUNT_NOT_FAT32',
      severity: 'error',
      field: 'totalClusters',
      fieldLabel: '数据簇总数（派生值）',
      offset: null,
      actual: `${derived.totalClusters}，按簇数启发式公式判定为 ${derived.fatType}`,
      expected: `FAT32 通常至少 ${FAT32_MIN_CLUSTERS} 个数据簇；本工具不支持 FAT12/FAT16`,
    });
  }

  if (boot.reservedSectorCount !== null && boot.reservedSectorCount > 0) {
    if (
      boot.fsInfoSector !== null &&
      (boot.fsInfoSector === 0 || boot.fsInfoSector >= boot.reservedSectorCount)
    ) {
      addIssue(issues, {
        code: 'FSINFO_SECTOR_OUT_OF_RANGE',
        severity: 'error',
        field: 'fsInfoSector',
        offset: 48,
        actual: `${boot.fsInfoSector}；保留区为 0–${boot.reservedSectorCount - 1}`,
        expected: `大于 0 且小于 reservedSectorCount（${boot.reservedSectorCount}）`,
      });
    }
    if (
      boot.backupBootSector !== null &&
      boot.backupBootSector !== 0 &&
      boot.backupBootSector >= boot.reservedSectorCount
    ) {
      addIssue(issues, {
        code: 'BACKUP_BOOT_SECTOR_OUT_OF_RANGE',
        severity: 'error',
        field: 'backupBootSector',
        offset: 50,
        actual: `${boot.backupBootSector}；保留区为 0–${boot.reservedSectorCount - 1}`,
        expected: `0（未提供/不使用）或小于 reservedSectorCount（${boot.reservedSectorCount}）`,
      });
    }
  }

  const fsInfo = parseFsInfo(bytes, boot, derived, issues, options.fsInfoSectorBytes);

  return {
    inputSize: bytes.length,
    bootSectorComplete,
    boot,
    derived,
    fsInfo,
    issues,
    errorCount: issues.filter((issue) => issue.severity === 'error').length,
    warningCount: issues.filter((issue) => issue.severity === 'warning').length,
  };
}

export function formatFat32FieldValue(result: Fat32ParseResult, key: keyof Fat32BootSector): string {
  const value = result.boot[key];
  if (value === null) return '不可用（数据截断）';
  if (key === 'jumpBoot') return (value as number[]).map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
  if (key === 'oemName' || key === 'volumeLabel' || key === 'fsType') {
    return JSON.stringify(value);
  }
  if (key === 'fsVersion' && typeof value === 'number') {
    return `${(value >>> 8) & 0xff}.${value & 0xff}（raw 0x${value.toString(16).padStart(4, '0').toUpperCase()}）`;
  }
  if (typeof value === 'number') return formatNumber(value);
  return String(value);
}

export function serializeFat32Result(result: Fat32ParseResult): string {
  return JSON.stringify(result, null, 2);
}

function writeU16(target: Uint8Array, offset: number, value: number): void {
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength);
  view.setUint16(offset, value & 0xffff, true);
}

function writeU32(target: Uint8Array, offset: number, value: number): void {
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength);
  view.setUint32(offset, value >>> 0, true);
}

function writeAscii(target: Uint8Array, offset: number, length: number, value: string): void {
  for (let index = 0; index < length; index += 1) {
    target[offset + index] = index < value.length ? (value.charCodeAt(index) & 0xff) : 0x20;
  }
}

export function createFat32BootSector(options: Fat32SectorOptions = {}): Uint8Array {
  const bytes = new Uint8Array(FAT32_BOOT_SECTOR_SIZE);
  const defaults: Required<Omit<Fat32SectorOptions, 'jumpBoot' | 'oemName' | 'volumeLabel' | 'fsType'>> = {
    bytesPerSector: 512,
    sectorsPerCluster: 1,
    reservedSectorCount: 32,
    numFATs: 2,
    rootEntryCount: 0,
    totalSectors16: 0,
    media: 0xf8,
    fatSize16: 0,
    sectorsPerTrack: 63,
    numHeads: 255,
    hiddenSectors: 0,
    totalSectors32: DEFAULT_TOTAL_SECTORS,
    fatSize32: DEFAULT_FAT_SIZE,
    extFlags: 0,
    fsVersion: 0,
    rootCluster: 2,
    fsInfoSector: 1,
    backupBootSector: 6,
    driveNumber: 0x80,
    bootSignature: 0x29,
    volumeID: 0x12345678,
  };
  const values = { ...defaults, ...options };

  bytes.set(options.jumpBoot ?? [0xeb, 0x58, 0x90], 0);
  writeAscii(bytes, 3, 8, options.oemName ?? 'MSDOS5.0');
  writeU16(bytes, 11, values.bytesPerSector);
  bytes[13] = values.sectorsPerCluster & 0xff;
  writeU16(bytes, 14, values.reservedSectorCount);
  bytes[16] = values.numFATs & 0xff;
  writeU16(bytes, 17, values.rootEntryCount);
  writeU16(bytes, 19, values.totalSectors16);
  bytes[21] = values.media & 0xff;
  writeU16(bytes, 22, values.fatSize16);
  writeU16(bytes, 24, values.sectorsPerTrack);
  writeU16(bytes, 26, values.numHeads);
  writeU32(bytes, 28, values.hiddenSectors);
  writeU32(bytes, 32, values.totalSectors32);
  writeU32(bytes, 36, values.fatSize32);
  writeU16(bytes, 40, values.extFlags);
  writeU16(bytes, 42, values.fsVersion);
  writeU32(bytes, 44, values.rootCluster);
  writeU16(bytes, 48, values.fsInfoSector);
  writeU16(bytes, 50, values.backupBootSector);
  bytes[64] = values.driveNumber & 0xff;
  bytes[66] = values.bootSignature & 0xff;
  writeU32(bytes, 67, values.volumeID);
  writeAscii(bytes, 71, 11, options.volumeLabel ?? 'FAT32 DEMO ');
  writeAscii(bytes, 82, 8, options.fsType ?? 'FAT32   ');
  bytes[510] = 0x55;
  bytes[511] = 0xaa;
  return bytes;
}

export interface Fat32FsInfoOptions {
  rrSig?: number;
  strucSig?: number;
  trailSig?: number;
  freeCount?: number;
  nextFree?: number;
}

export function createFat32FsInfoSector(options: Fat32FsInfoOptions = {}): Uint8Array {
  const bytes = new Uint8Array(FSINFO_SECTOR_SIZE);
  writeU32(bytes, 0, options.rrSig ?? FSINFO_RR_SIG);
  writeU32(bytes, 484, options.strucSig ?? FSINFO_STRUC_SIG);
  writeU32(bytes, 488, options.freeCount ?? FSINFO_UNKNOWN_VALUE);
  writeU32(bytes, 492, options.nextFree ?? FSINFO_UNKNOWN_VALUE);
  writeU32(bytes, 508, options.trailSig ?? FSINFO_TRAIL_SIG);
  return bytes;
}
