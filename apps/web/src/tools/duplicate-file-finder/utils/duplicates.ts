/** 参与重复查找的文件身份信息，不包含文件内容。 */
export interface FileIdentity {
  id: string;
  path: string;
  name: string;
  size: number;
}

/** 已计算 SHA-256 的文件。 */
export type HashedFile<T extends FileIdentity> = T & { sha256: string };

/** 读取或哈希失败的文件。 */
export interface HashFailure<T extends FileIdentity> {
  file: T;
  error: unknown;
}

export interface HashOptions<T extends FileIdentity> {
  isCancelled?: () => boolean;
  onProgress?: (processed: number, total: number) => void;
}

export interface HashRunResult<T extends FileIdentity> {
  hashes: HashedFile<T>[];
  failures: HashFailure<T>[];
  cancelled: boolean;
}

/** 一组内容完全相同的文件。 */
export interface DuplicateGroup<T extends FileIdentity> {
  /** 从 1 开始的展示及 CSV 组号。 */
  group: number;
  size: number;
  sha256: string;
  files: HashedFile<T>[];
  fileCount: number;
  /** 保留一份后，其余可视为冗余的份数。 */
  redundantCount: number;
  /** 每组按 (fileCount - 1) * size 计算。 */
  reclaimableBytes: number;
}

export interface DuplicateSummary {
  groupCount: number;
  fileCount: number;
  redundantCount: number;
  reclaimableBytes: number;
}

/** 读取 Web Crypto 摘要并转为小写十六进制。 */
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** 优先使用文件夹选择得到的相对路径。 */
export function getFilePath(file: {
  name: string;
  webkitRelativePath?: string;
}): string {
  return file.webkitRelativePath || file.name;
}

/** 按字节大小分组，保留各组内的输入顺序。 */
export function groupBySize<T extends FileIdentity>(
  files: readonly T[],
): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const file of files) {
    const group = groups.get(file.size);
    if (group) group.push(file);
    else groups.set(file.size, [file]);
  }
  return groups;
}

/** 只返回存在同大小文件的候选，避免给大小唯一的文件做哈希。 */
export function findHashCandidates<T extends FileIdentity>(
  files: readonly T[],
): T[] {
  const groups = groupBySize(files);
  return files.filter((file) => (groups.get(file.size)?.length ?? 0) > 1);
}

/**
 * 逐个读取并哈希文件；每次 await 完成后才处理下一个，避免同时读入全部大文件。
 * 单文件失败会记录并继续，取消后不再写入后续结果。
 */
export async function hashCandidates<T extends FileIdentity>(
  files: readonly T[],
  readBytes: (file: T) => Promise<ArrayBuffer>,
  digest: (data: ArrayBuffer) => Promise<string> = sha256Hex,
  options: HashOptions<T> = {},
): Promise<HashRunResult<T>> {
  const hashes: HashedFile<T>[] = [];
  const failures: HashFailure<T>[] = [];
  const total = files.length;
  let processed = 0;

  for (const file of files) {
    if (options.isCancelled?.()) return { hashes, failures, cancelled: true };

    try {
      const bytes = await readBytes(file);
      if (options.isCancelled?.()) return { hashes, failures, cancelled: true };

      const sha256 = await digest(bytes);
      if (options.isCancelled?.()) return { hashes, failures, cancelled: true };
      hashes.push({ ...file, sha256 });
    } catch (error) {
      if (options.isCancelled?.()) return { hashes, failures, cancelled: true };
      failures.push({ file, error });
    }

    processed += 1;
    options.onProgress?.(processed, total);
  }

  return { hashes, failures, cancelled: false };
}

/** 仅将大小和 SHA-256 都相同的文件归为重复组，至少包含两个文件。 */
export function groupDuplicates<T extends FileIdentity>(
  files: readonly HashedFile<T>[],
): DuplicateGroup<T>[] {
  const buckets = new Map<string, HashedFile<T>[]>();
  for (const file of files) {
    const key = JSON.stringify([file.size, file.sha256]);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(file);
    else buckets.set(key, [file]);
  }

  const groups: DuplicateGroup<T>[] = [];
  for (const [key, groupFiles] of buckets) {
    if (groupFiles.length < 2) continue;
    const first = groupFiles[0];
    if (!first) continue;

    const [size, sha256] = JSON.parse(key) as [number, string];
    const fileCount = groupFiles.length;
    const redundantCount = fileCount - 1;
    groups.push({
      group: groups.length + 1,
      size,
      sha256,
      files: groupFiles,
      fileCount,
      redundantCount,
      reclaimableBytes: redundantCount * size,
    });
  }
  return groups;
}

/** 汇总所有重复组；这里的空间只是理论值，不代表工具会删除文件。 */
export function summarizeDuplicates<T extends FileIdentity>(
  groups: readonly DuplicateGroup<T>[],
): DuplicateSummary {
  return groups.reduce<DuplicateSummary>(
    (summary, group) => ({
      groupCount: summary.groupCount + 1,
      fileCount: summary.fileCount + group.fileCount,
      redundantCount: summary.redundantCount + group.redundantCount,
      reclaimableBytes: summary.reclaimableBytes + group.reclaimableBytes,
    }),
    { groupCount: 0, fileCount: 0, redundantCount: 0, reclaimableBytes: 0 },
  );
}

/** 按 1024 进制格式化文件大小。 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 ? 0 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}

/** 按 RFC 4180 规则转义单个 CSV 字段。 */
export function escapeCsvCell(value: string | number): string {
  const text = String(value);
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

/** 生成包含所有重复文件的 CSV，组号与页面展示一致。 */
export function generateDuplicateCsv<T extends FileIdentity>(
  groups: readonly DuplicateGroup<T>[],
): string {
  const rows: (string | number)[][] = [['group', 'path', 'size', 'sha256']];
  for (const group of groups) {
    for (const file of group.files) {
      rows.push([group.group, file.path, file.size, group.sha256]);
    }
  }
  return rows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}
