import { MAX_FILE_SIZE } from '../constants';

export interface SelectedFile {
  id: string;
  name: string;
  path: string;
  size: number;
}

export interface HashOutcome {
  fileId: string;
  ok: boolean;
  sha256?: string;
  error?: string;
}

export interface HashedFile extends SelectedFile {
  sha256: string;
}

export interface FileIssue {
  file: SelectedFile;
  kind: 'size-limit' | 'read-error';
  message: string;
}

export interface DuplicateFile extends HashedFile {
  redundant: boolean;
}

export interface DuplicateGroup {
  id: string;
  size: number;
  sha256: string;
  files: DuplicateFile[];
  redundantCount: number;
  reclaimableBytes: number;
}

export interface ScanStats {
  fileCount: number;
  candidateCount: number;
  duplicateGroupCount: number;
  redundantFileCount: number;
  reclaimableBytes: number;
  readFailureCount: number;
  oversizedCount: number;
  omittedCount: number;
}

export interface ScanResult {
  groups: DuplicateGroup[];
  issues: FileIssue[];
  stats: ScanStats;
}

export type GroupSortOption = 'reclaimable' | 'size' | 'file-count' | 'path';

export interface FileLike {
  name: string;
  size: number;
  webkitRelativePath?: string;
}

/** 将浏览器 File 转为可序列化的展示信息；浏览器不提供磁盘绝对路径。 */
export function toSelectedFiles(files: readonly FileLike[]): SelectedFile[] {
  return files.map((file, index) => {
    const path = file.webkitRelativePath || file.name;
    return {
      id: String(index),
      name: file.name || path.split('/').pop() || path,
      path,
      size: file.size,
    };
  });
}

/** 第一轮只按字节大小分组，不读取文件内容。 */
export function groupFilesBySize<T extends SelectedFile>(
  files: readonly T[],
): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const file of files) {
    const group = groups.get(file.size);
    if (group) {
      group.push(file);
    } else {
      groups.set(file.size, [file]);
    }
  }
  return groups;
}

/** 仅同大小文件需要 SHA-256；大小唯一的文件不可能与其他文件重复。 */
export function buildHashPlan<T extends SelectedFile>(files: readonly T[]): {
  candidates: T[];
  oversized: FileIssue[];
} {
  const candidates: T[] = [];
  const oversized: FileIssue[] = [];

  for (const sameSize of groupFilesBySize(files).values()) {
    if (sameSize.length < 2) continue;
    for (const file of sameSize) {
      if (file.size > MAX_FILE_SIZE) {
        oversized.push({
          file,
          kind: 'size-limit',
          message: '超过单文件 2 GiB 读取上限，已跳过；其他文件仍继续分析。',
        });
      } else {
        candidates.push(file);
      }
    }
  }

  return { candidates, oversized };
}

function comparePaths(a: SelectedFile, b: SelectedFile): number {
  return a.path.localeCompare(b.path, 'zh-CN');
}

/** 汇总哈希结果，并使用 size + SHA-256 双键识别真正的内容重复组。 */
export function buildScanResult(
  files: readonly SelectedFile[],
  outcomes: readonly HashOutcome[],
  options: {
    oversized?: readonly FileIssue[];
    omittedCount?: number;
  } = {},
): ScanResult {
  const fileById = new Map(files.map((file) => [file.id, file]));
  const hashedFiles: HashedFile[] = [];
  const issues: FileIssue[] = [...(options.oversized ?? [])];
  let readFailureCount = 0;

  for (const outcome of outcomes) {
    const file = fileById.get(outcome.fileId);
    if (!file) continue;
    if (outcome.ok && outcome.sha256) {
      hashedFiles.push({ ...file, sha256: outcome.sha256 });
    } else {
      readFailureCount += 1;
      issues.push({
        file,
        kind: 'read-error',
        message: outcome.error || '文件读取或 SHA-256 计算失败。',
      });
    }
  }

  const issuesByFileId = new Map(issues.map((issue) => [issue.file.id, issue]));
  const orderedIssues = files
    .map((file) => issuesByFileId.get(file.id))
    .filter((issue): issue is FileIssue => issue !== undefined);

  const bySizeAndHash = new Map<number, Map<string, HashedFile[]>>();
  for (const file of hashedFiles) {
    let hashGroups = bySizeAndHash.get(file.size);
    if (!hashGroups) {
      hashGroups = new Map<string, HashedFile[]>();
      bySizeAndHash.set(file.size, hashGroups);
    }
    const sameHash = hashGroups.get(file.sha256);
    if (sameHash) {
      sameHash.push(file);
    } else {
      hashGroups.set(file.sha256, [file]);
    }
  }

  const groups: DuplicateGroup[] = [];
  for (const [size, hashGroups] of bySizeAndHash) {
    for (const [sha256, sameHash] of hashGroups) {
      if (sameHash.length < 2) continue;
      const orderedFiles = [...sameHash].sort(comparePaths);
      const redundantCount = orderedFiles.length - 1;
      groups.push({
        id: '',
        size,
        sha256,
        files: orderedFiles.map((file, index) => ({
          ...file,
          redundant: index > 0,
        })),
        redundantCount,
        reclaimableBytes: redundantCount * size,
      });
    }
  }

  groups.sort(
    (a, b) =>
      b.reclaimableBytes - a.reclaimableBytes ||
      b.size - a.size ||
      a.sha256.localeCompare(b.sha256),
  );
  groups.forEach((group, index) => {
    group.id = `group-${index + 1}`;
  });

  const redundantFileCount = groups.reduce(
    (total, group) => total + group.redundantCount,
    0,
  );
  const reclaimableBytes = groups.reduce(
    (total, group) => total + group.reclaimableBytes,
    0,
  );
  const omittedCount = options.omittedCount ?? 0;

  return {
    groups,
    issues: orderedIssues,
    stats: {
      fileCount: files.length + omittedCount,
      candidateCount: outcomes.length,
      duplicateGroupCount: groups.length,
      redundantFileCount,
      reclaimableBytes,
      readFailureCount,
      oversizedCount: options.oversized?.length ?? 0,
      omittedCount,
    },
  };
}

export function filterAndSortGroups(
  groups: readonly DuplicateGroup[],
  query: string,
  sort: GroupSortOption,
): DuplicateGroup[] {
  const keyword = query.trim().toLocaleLowerCase();
  const filtered = groups.filter((group) => {
    if (!keyword) return true;
    return (
      group.id.toLocaleLowerCase().includes(keyword) ||
      group.sha256.includes(keyword) ||
      group.files.some(
        (file) =>
          file.name.toLocaleLowerCase().includes(keyword) ||
          file.path.toLocaleLowerCase().includes(keyword),
      )
    );
  });

  return [...filtered].sort((a, b) => {
    if (sort === 'size') return b.size - a.size || a.id.localeCompare(b.id);
    if (sort === 'file-count') {
      return b.files.length - a.files.length || a.id.localeCompare(b.id);
    }
    if (sort === 'path') {
      return (
        (a.files[0]?.path ?? '').localeCompare(b.files[0]?.path ?? '', 'zh-CN') ||
        a.id.localeCompare(b.id)
      );
    }
    return (
      b.reclaimableBytes - a.reclaimableBytes ||
      b.files.length - a.files.length ||
      a.id.localeCompare(b.id)
    );
  });
}

/** CSV 字段同时处理公式前缀与逗号、引号、换行，避免破坏表格结构。 */
export function escapeCsvField(value: string | number | boolean): string {
  let text = String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** 每个重复组输出全部文件，保留的第一行 redundant=false，其余为 true。 */
export function buildDuplicatesCsv(groups: readonly DuplicateGroup[]): string {
  const lines = [['group', 'path', 'size', 'sha256', 'redundant'].join(',')];
  for (const group of groups) {
    for (const file of group.files) {
      lines.push(
        [
          group.id,
          file.path,
          file.size,
          group.sha256,
          file.redundant,
        ]
          .map(escapeCsvField)
          .join(','),
      );
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 || value >= 100 ? 0 : exponent <= 2 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}
