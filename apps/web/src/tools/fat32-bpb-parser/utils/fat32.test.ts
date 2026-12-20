import { describe, expect, it } from 'vitest';
import {
  createFat32BootSector,
  createFat32FsInfoSector,
  FAT32_MIN_CLUSTERS,
  FSINFO_RR_SIG,
  FSINFO_STRUC_SIG,
  FSINFO_TRAIL_SIG,
  FSINFO_UNKNOWN_VALUE,
  parseFat32BootSector,
  serializeFat32Result,
  type Fat32SectorOptions,
} from './fat32';

function withFsInfo(fsInfo: Uint8Array, fsInfoSector = 1): Uint8Array {
  const boot = createFat32BootSector({ fsInfoSector });
  const image = new Uint8Array(512 + fsInfo.length);
  image.set(boot, 0);
  image.set(fsInfo, 512);
  return image;
}

function sectorForClusters(clusters: number, options: Fat32SectorOptions = {}): Uint8Array {
  const reservedSectorCount = 7;
  const numFATs = 1;
  const fatSize32 = 1;
  const dataStart = reservedSectorCount + numFATs * fatSize32;
  return createFat32BootSector({
    reservedSectorCount,
    numFATs,
    fatSize32,
    totalSectors32: dataStart + clusters,
    fsInfoSector: 1,
    backupBootSector: 6,
    ...options,
  });
}

function codes(bytes: Uint8Array, severity?: 'error' | 'warning'): string[] {
  return parseFat32BootSector(bytes).issues
    .filter((issue) => !severity || issue.severity === severity)
    .map((issue) => issue.code);
}

describe('FAT32 BPB 标准样例与派生值', () => {
  it('构造并解析一个无多余诊断的最小合法 FAT32 引导扇区', () => {
    const bytes = createFat32BootSector();
    const result = parseFat32BootSector(bytes);

    expect(bytes).toHaveLength(512);
    expect(result.bootSectorComplete).toBe(true);
    expect(result.boot).toMatchObject({
      jumpBoot: [0xeb, 0x58, 0x90],
      oemName: 'MSDOS5.0',
      bytesPerSector: 512,
      sectorsPerCluster: 1,
      reservedSectorCount: 32,
      numFATs: 2,
      rootEntryCount: 0,
      totalSectors16: 0,
      media: 0xf8,
      fatSize16: 0,
      hiddenSectors: 0,
      totalSectors32: 69653,
      fatSize32: 2048,
      fsVersion: 0,
      rootCluster: 2,
      fsInfoSector: 1,
      backupBootSector: 6,
      volumeID: 0x12345678,
      fsType: 'FAT32   ',
    });
    expect(result.derived).toMatchObject({
      totalSectors: 69653,
      totalSectorsSource: 'totalSectors32',
      fatSize: 2048,
      fatSizeSource: 'fatSize32',
      dataStartSector: 4128,
      dataSectors: 65525,
      totalClusters: FAT32_MIN_CLUSTERS,
      fatType: 'FAT32',
      fsInfoByteOffset: 512,
      backupBootByteOffset: 3072,
    });
    expect(result.derived.capacity).toEqual({
      bytes: 35662336,
      kib: 34826.5,
      mib: 34.01025390625,
      gib: 0.033213138580322266,
    });
    expect(result.fsInfo.status).toBe('not-provided');
    expect(result.fsInfo.byteOffset).toBe(512);
    expect(result.issues).toEqual([]);
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
    expect(() => serializeFat32Result(result)).not.toThrow();
  });

  it('totalSectors16 非 0 时优先于 totalSectors32', () => {
    const options: Fat32SectorOptions = {
      totalSectors16: 65533,
      totalSectors32: 69653,
      reservedSectorCount: 7,
      numFATs: 1,
      fatSize32: 1,
    };
    const result = parseFat32BootSector(createFat32BootSector(options));

    expect(result.derived.totalSectors).toBe(65533);
    expect(result.derived.totalSectorsSource).toBe('totalSectors16');
    expect(result.derived.dataStartSector).toBe(8);
    expect(result.derived.totalClusters).toBe(FAT32_MIN_CLUSTERS);
    expect(result.derived.capacity.bytes).toBe(65533 * 512);
    expect(result.issues).toEqual([]);
  });

  it('不依赖 fsType 字符串判定 FAT 类型', () => {
    const result = parseFat32BootSector(
      sectorForClusters(FAT32_MIN_CLUSTERS - 1, { fsType: 'FAT32   ' }),
    );

    expect(result.boot.fsType).toContain('FAT32');
    expect(result.derived.fatType).toBe('FAT16');
    expect(result.derived.totalClusters).toBe(FAT32_MIN_CLUSTERS - 1);
    expect(codes(sectorForClusters(FAT32_MIN_CLUSTERS - 1, { fsType: 'FAT32   ' }))).toContain(
      'CLUSTER_COUNT_NOT_FAT32',
    );
  });

  it('支持其他合法扇区大小并按该大小计算字节偏移', () => {
    const result = parseFat32BootSector(
      createFat32BootSector({ bytesPerSector: 4096, fsInfoSector: 1, backupBootSector: 6 }),
    );

    expect(result.derived.capacity.bytes).toBe(69653 * 4096);
    expect(result.derived.fsInfoByteOffset).toBe(4096);
    expect(result.derived.backupBootByteOffset).toBe(24576);
    expect(codes(createFat32BootSector({ bytesPerSector: 4096 }))).toEqual([]);
  });
});

describe('FSInfo 读取', () => {
  it('读取有效 FSInfo 的签名、空闲簇数和下一空闲簇', () => {
    const image = withFsInfo(
      createFat32FsInfoSector({ freeCount: 12345, nextFree: 20 }),
    );
    const result = parseFat32BootSector(image);

    expect(result.fsInfo).toMatchObject({
      status: 'valid',
      byteOffset: 512,
      rrSig: FSINFO_RR_SIG,
      strucSig: FSINFO_STRUC_SIG,
      trailSig: FSINFO_TRAIL_SIG,
      freeCount: 12345,
      nextFree: 20,
    });
    expect(result.issues).toEqual([]);
  });

  it('0xFFFFFFFF 保留为未知值而不是报错', () => {
    const result = parseFat32BootSector(withFsInfo(createFat32FsInfoSector()));

    expect(result.fsInfo.status).toBe('valid');
    expect(result.fsInfo.freeCount).toBe(FSINFO_UNKNOWN_VALUE);
    expect(result.fsInfo.nextFree).toBe(FSINFO_UNKNOWN_VALUE);
    expect(result.issues).toEqual([]);
  });

  it('分别报告三个无效签名的字段、绝对偏移、实际值和期望值', () => {
    const image = withFsInfo(
      createFat32FsInfoSector({
        rrSig: 0,
        strucSig: 0x12345678,
        trailSig: 0,
      }),
    );
    const result = parseFat32BootSector(image);

    expect(result.fsInfo.status).toBe('invalid');
    expect(result.issues).toHaveLength(3);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'FSINFO_RR_SIG',
      'FSINFO_STRUC_SIG',
      'FSINFO_TRAIL_SIG',
    ]);
    expect(result.issues.map((issue) => issue.offset)).toEqual([512, 996, 1020]);
    for (const issue of result.issues) {
      expect(issue.severity).toBe('error');
      expect(issue.field).toBe('fsInfoSector');
      expect(issue.actual).toContain('0x');
      expect(issue.expected).toContain('0x');
      expect(issue.message).toContain('期望');
    }
  });

  it('已知 freeCount/nextFree 超出派生簇范围时给出警告，未知值不警告', () => {
    const result = parseFat32BootSector(
      withFsInfo(createFat32FsInfoSector({ freeCount: 99999999, nextFree: 1 })),
    );

    expect(result.fsInfo.status).toBe('valid');
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'FSINFO_FREE_COUNT_OUT_OF_RANGE',
      'FSINFO_NEXT_FREE_OUT_OF_RANGE',
    ]);
    expect(result.issues.every((issue) => issue.severity === 'warning')).toBe(true);
    expect(result.issues.every((issue) => issue.offset !== null && issue.actual && issue.expected)).toBe(true);
  });

  it('FSInfo 扇区被截断时报告缺失范围并保留可读字段', () => {
    const fsInfo = createFat32FsInfoSector({ freeCount: 77, nextFree: 9 });
    const image = withFsInfo(fsInfo.slice(0, 500));
    const result = parseFat32BootSector(image);

    expect(result.fsInfo.status).toBe('truncated');
    expect(result.fsInfo.rrSig).toBe(FSINFO_RR_SIG);
    expect(result.fsInfo.strucSig).toBe(FSINFO_STRUC_SIG);
    expect(result.fsInfo.freeCount).toBe(77);
    expect(result.fsInfo.nextFree).toBe(9);
    expect(result.fsInfo.trailSig).toBeNull();
    const issue = result.issues.find((item) => item.code === 'FSINFO_TRUNCATED');
    expect(issue).toMatchObject({ severity: 'error', offset: 512 });
    expect(issue?.message).toContain('500 字节');
  });

  it('支持从大镜像按需读取独立 FSInfo 扇区，同时保持绝对偏移', () => {
    const boot = createFat32BootSector();
    const fsInfo = createFat32FsInfoSector({ freeCount: 88, nextFree: 12 });
    const result = parseFat32BootSector(boot, { fsInfoSectorBytes: fsInfo });

    expect(result.inputSize).toBe(512);
    expect(result.fsInfo).toMatchObject({
      status: 'valid',
      byteOffset: 512,
      freeCount: 88,
      nextFree: 12,
    });
    expect(result.issues).toEqual([]);
  });

  it('只有 BPB 时明确未提供 FSInfo，而不是错误', () => {
    const result = parseFat32BootSector(createFat32BootSector());

    expect(result.fsInfo.status).toBe('not-provided');
    expect(codes(createFat32BootSector())).not.toContain('FSINFO_TRUNCATED');
    expect(result.errorCount).toBe(0);
  });

  it('FSInfo 位置非法时不读取也不崩溃', () => {
    const result = parseFat32BootSector(
      createFat32BootSector({ fsInfoSector: 99, reservedSectorCount: 32 }),
    );

    expect(result.fsInfo.status).toBe('not-located');
    expect(result.fsInfo.byteOffset).toBe(99 * 512);
    expect(codes(createFat32BootSector({ fsInfoSector: 99 }))).toContain(
      'FSINFO_SECTOR_OUT_OF_RANGE',
    );
  });
});

describe('非法 BPB 字段', () => {
  const invalidCases: Array<{
    name: string;
    options: Fat32SectorOptions;
    code: string;
  }> = [
    { name: '跳转指令', options: { jumpBoot: [0, 0, 0] }, code: 'INVALID_JUMP_BOOT' },
    { name: '每扇区字节数', options: { bytesPerSector: 511 }, code: 'INVALID_BYTES_PER_SECTOR' },
    { name: '每簇扇区数为 3', options: { sectorsPerCluster: 3 }, code: 'INVALID_SECTORS_PER_CLUSTER' },
    { name: '每簇扇区数为 0', options: { sectorsPerCluster: 0 }, code: 'INVALID_SECTORS_PER_CLUSTER' },
    { name: '保留扇区为 0', options: { reservedSectorCount: 0 }, code: 'INVALID_RESERVED_SECTOR_COUNT' },
    { name: 'FAT 数为 0', options: { numFATs: 0 }, code: 'INVALID_NUM_FATS' },
    { name: '介质值', options: { media: 0x42 }, code: 'INVALID_MEDIA' },
    { name: 'FAT16 根目录项非 0', options: { rootEntryCount: 512 }, code: 'INVALID_ROOT_ENTRY_COUNT' },
    { name: 'fatSize16 非 0', options: { fatSize16: 1 }, code: 'INVALID_FAT_SIZE16' },
    { name: 'fatSize32 为 0', options: { fatSize32: 0 }, code: 'INVALID_FAT_SIZE32' },
    { name: '主版本非 0', options: { fsVersion: 0x0100 }, code: 'UNSUPPORTED_FS_VERSION_MAJOR' },
    { name: '次版本非 0', options: { fsVersion: 0x0001 }, code: 'UNSUPPORTED_FS_VERSION_MINOR' },
    { name: '根簇小于 2', options: { rootCluster: 1 }, code: 'INVALID_ROOT_CLUSTER' },
    { name: '根簇超出数据区', options: { rootCluster: 99999999 }, code: 'ROOT_CLUSTER_OUT_OF_RANGE' },
    { name: 'FSInfo 为 0', options: { fsInfoSector: 0 }, code: 'FSINFO_SECTOR_OUT_OF_RANGE' },
    { name: 'FSInfo 超出保留区', options: { fsInfoSector: 32 }, code: 'FSINFO_SECTOR_OUT_OF_RANGE' },
    { name: '备份引导扇区超出保留区', options: { backupBootSector: 32 }, code: 'BACKUP_BOOT_SECTOR_OUT_OF_RANGE' },
    {
      name: '总扇区无法容纳一个簇',
      options: { totalSectors32: 100 },
      code: 'TOTAL_SECTORS_TOO_SMALL',
    },
  ];

  it.each(invalidCases)('报告$name', ({ options, code }) => {
    const bytes = createFat32BootSector(options);
    const result = parseFat32BootSector(bytes);
    const issue = result.issues.find((item) => item.code === code);

    expect(issue).toBeDefined();
    expect(issue?.severity).toBe('error');
    expect(issue?.field).toBeTruthy();
    expect(issue?.fieldLabel).toBeTruthy();
    expect(issue?.actual).toBeTruthy();
    expect(issue?.expected).toBeTruthy();
    expect(issue?.message).toContain('期望');
  });

  it('55AA 签名错误时给出偏移和字节序说明', () => {
    const bytes = createFat32BootSector();
    bytes[510] = 0;
    bytes[511] = 0;
    const result = parseFat32BootSector(bytes);
    const issue = result.issues.find((item) => item.code === 'INVALID_BOOT_SIGNATURE');

    expect(issue).toMatchObject({ offset: 510, actual: '0 (0x0)', expected: '0xAA55（磁盘字节顺序为 55 AA）' });
  });

  it('16 位和 32 位总扇区同时为 0 时报告无效总容量', () => {
    const result = parseFat32BootSector(createFat32BootSector({ totalSectors32: 0 }));

    expect(result.derived.totalSectors).toBe(0);
    expect(codes(createFat32BootSector({ totalSectors32: 0 }))).toContain('INVALID_TOTAL_SECTORS');
  });

  it('备份引导扇区为 0 按未提供处理，不误报越界', () => {
    const result = parseFat32BootSector(createFat32BootSector({ backupBootSector: 0 }));

    expect(result.derived.backupBootByteOffset).toBe(0);
    expect(result.issues.some((issue) => issue.code === 'BACKUP_BOOT_SECTOR_OUT_OF_RANGE')).toBe(false);
  });
});

describe('输入长度与异常数据', () => {
  it('空文件只报告空输入且可序列化', () => {
    const result = parseFat32BootSector(new Uint8Array());

    expect(result.inputSize).toBe(0);
    expect(result.bootSectorComplete).toBe(false);
    expect(result.derived.totalSectors).toBeNull();
    expect(result.derived.totalClusters).toBeNull();
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.code).toBe('EMPTY_FILE');
    expect(() => serializeFat32Result(result)).not.toThrow();
  });

  it('511 字节报告引导扇区截断，已完整字段仍保留', () => {
    const result = parseFat32BootSector(createFat32BootSector().slice(0, 511));

    expect(result.bootSectorComplete).toBe(false);
    expect(result.boot.bytesPerSector).toBe(512);
    expect(result.boot.fsType).toBe('FAT32   ');
    expect(result.derived.totalSectors).toBe(69653);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ code: 'BOOT_SECTOR_TRUNCATED', offset: 0 });
  });

  it('短于 BPB 固定尾部时安全返回 null，不产生连锁崩溃', () => {
    const result = parseFat32BootSector(createFat32BootSector().slice(0, 34));

    expect(result.boot.totalSectors32).toBeNull();
    expect(result.boot.fsType).toBeNull();
    expect(result.derived.totalSectors).toBeNull();
    expect(result.derived.fsInfoByteOffset).toBeNull();
    expect(result.issues.map((issue) => issue.code)).toEqual(['BOOT_SECTOR_TRUNCATED']);
  });

  it('非 512 整数倍但已有完整引导扇区时仍可解析，不要求完整镜像', () => {
    const bytes = new Uint8Array(513);
    bytes.set(createFat32BootSector());
    const result = parseFat32BootSector(bytes);

    expect(result.bootSectorComplete).toBe(true);
    expect(result.derived.totalClusters).toBe(FAT32_MIN_CLUSTERS);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.code).toBe('FSINFO_TRUNCATED');
  });

  it('随机或全零数据不会使解析和 JSON 导出崩溃', () => {
    const random = Uint8Array.from({ length: 1024 }, (_, index) => (index * 197 + 31) & 0xff);
    expect(() => serializeFat32Result(parseFat32BootSector(random))).not.toThrow();
    expect(() => serializeFat32Result(parseFat32BootSector(new Uint8Array(512)))).not.toThrow();
    expect(codes(new Uint8Array(512))).toContain('INVALID_BYTES_PER_SECTOR');
  });
});

describe('FAT 类型的簇数边界', () => {
  it.each([
    { clusters: FAT32_MIN_CLUSTERS, type: 'FAT32', valid: true },
    { clusters: FAT32_MIN_CLUSTERS - 1, type: 'FAT16', valid: false },
    { clusters: 4085, type: 'FAT16', valid: false },
    { clusters: 4084, type: 'FAT12', valid: false },
  ])('$clusters 簇判定为 $type，FAT32 合法性=$valid', ({ clusters, type, valid }) => {
    const result = parseFat32BootSector(sectorForClusters(clusters));

    expect(result.derived.totalClusters).toBe(clusters);
    expect(result.derived.fatType).toBe(type);
    expect(result.issues.some((issue) => issue.code === 'CLUSTER_COUNT_NOT_FAT32')).toBe(!valid);
    if (valid) expect(result.issues).toEqual([]);
  });
});
