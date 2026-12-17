/**
 * 目录清单对齐与 CSV 导出纯函数。
 * 只处理相对路径、字节大小和最后修改时间，不读取文件内容，也不依赖浏览器 DOM。
 */

/** 从 File 中提取并剥离第一层根目录后的清单条目 */
export interface ManifestFile {
  relativePath: string;
  size: number;
  lastModified: number;
}

/** 对齐后的文件状态 */
export type ManifestStatus = 'only-left' | 'only-right' | 'modified' | 'unchanged';

/** 已匹配文件的修改类型；仅大小、仅修改时间或两者同时变化 */
export type ModifiedKind = 'size' | 'mtime' | 'both';

/** 状态筛选值，all 表示不过滤 */
export type ManifestStatusFilter = 'all' | ManifestStatus;

/** 一条按相对路径对齐的清单结果 */
export interface ManifestEntry {
  relativePath: string;
  status: ManifestStatus;
  /** 仅 modified 条目有值 */
  modifiedKind: ModifiedKind | null;
  /** 仅双侧都存在的条目有布尔值；单侧独有条目为 null */
  sizeChanged: boolean | null;
  mtimeChanged: boolean | null;
  left: ManifestFile | null;
  right: ManifestFile | null;
}

/** 四类状态及修改构成的数量 */
export interface ManifestSummary {
  onlyLeft: number;
  onlyRight: number;
  modified: number;
  unchanged: number;
  total: number;
  sizeOnly: number;
  mtimeOnly: number;
  both: number;
}

/** 重复路径在两侧的原始出现次数，0 表示该侧没有此路径 */
export interface DuplicatePathIssue {
  relativePath: string;
  leftCount: number;
  rightCount: number;
}

/** 完整对齐结果 */
export interface ManifestDiffResult {
  entries: ManifestEntry[];
  summary: ManifestSummary;
  /** 任一侧出现重复的路径；这些路径不会进入 entries */
  duplicates: DuplicatePathIssue[];
}

/** 修改时间比较选项；大小始终精确比较 */
export interface ManifestCompareOptions {
  /** 允许的最后修改时间差绝对值，默认 1000ms；恰好等于容差不算变化 */
  mtimeToleranceMs?: number;
  /** 为 true 时完全忽略修改时间，仅由大小决定是否修改 */
  ignoreMtime?: boolean;
}

/** 筛选选项，搜索对相对路径做不区分大小写的包含匹配 */
export interface ManifestFilterOptions {
  status?: ManifestStatusFilter;
  search?: string;
}

interface IndexedManifest {
  unique: Map<string, ManifestFile>;
  counts: Map<string, number>;
}

function indexManifest(files: ManifestFile[]): IndexedManifest {
  const unique = new Map<string, ManifestFile>();
  const counts = new Map<string, number>();

  for (const file of files) {
    counts.set(file.relativePath, (counts.get(file.relativePath) ?? 0) + 1);
    if (!unique.has(file.relativePath)) {
      unique.set(file.relativePath, file);
    }
  }

  for (const [relativePath, count] of counts) {
    if (count > 1) {
      unique.delete(relativePath);
    }
  }

  return { unique, counts };
}

function comparePath(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** 统计一组对齐结果；传入筛选后的条目即可得到当前筛选汇总 */
export function summarizeManifestEntries(entries: ManifestEntry[]): ManifestSummary {
  const summary: ManifestSummary = {
    onlyLeft: 0,
    onlyRight: 0,
    modified: 0,
    unchanged: 0,
    total: entries.length,
    sizeOnly: 0,
    mtimeOnly: 0,
    both: 0,
  };

  for (const entry of entries) {
    if (entry.status === 'only-left') {
      summary.onlyLeft += 1;
    } else if (entry.status === 'only-right') {
      summary.onlyRight += 1;
    } else if (entry.status === 'modified') {
      summary.modified += 1;
      if (entry.modifiedKind === 'size') {
        summary.sizeOnly += 1;
      } else if (entry.modifiedKind === 'mtime') {
        summary.mtimeOnly += 1;
      } else if (entry.modifiedKind === 'both') {
        summary.both += 1;
      }
    } else {
      summary.unchanged += 1;
    }
  }

  return summary;
}

/**
 * 按相对路径对齐两份清单。
 * 任一侧重复出现的路径会被排除并列入 duplicates，避免猜测应匹配哪一条记录。
 */
export function compareManifests(
  leftFiles: ManifestFile[],
  rightFiles: ManifestFile[],
  options: ManifestCompareOptions = {},
): ManifestDiffResult {
  const tolerance = options.mtimeToleranceMs ?? 1000;
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new RangeError('修改时间容差必须是大于或等于 0 的有限数值');
  }
  const ignoreMtime = options.ignoreMtime ?? false;
  const leftIndex = indexManifest(leftFiles);
  const rightIndex = indexManifest(rightFiles);

  const duplicatePaths = new Set<string>();
  for (const [relativePath, count] of leftIndex.counts) {
    if (count > 1) {
      duplicatePaths.add(relativePath);
    }
  }
  for (const [relativePath, count] of rightIndex.counts) {
    if (count > 1) {
      duplicatePaths.add(relativePath);
    }
  }

  const duplicates = [...duplicatePaths].sort(comparePath).map((relativePath) => ({
    relativePath,
    leftCount: leftIndex.counts.get(relativePath) ?? 0,
    rightCount: rightIndex.counts.get(relativePath) ?? 0,
  }));

  const allPaths = new Set(
    [...leftIndex.unique.keys(), ...rightIndex.unique.keys()].filter(
      (relativePath) => !duplicatePaths.has(relativePath),
    ),
  );
  const entries: ManifestEntry[] = [];

  for (const relativePath of [...allPaths].sort(comparePath)) {
    const left = leftIndex.unique.get(relativePath) ?? null;
    const right = rightIndex.unique.get(relativePath) ?? null;

    if (!left && right) {
      entries.push({
        relativePath,
        status: 'only-right',
        modifiedKind: null,
        sizeChanged: null,
        mtimeChanged: null,
        left: null,
        right,
      });
      continue;
    }

    if (left && !right) {
      entries.push({
        relativePath,
        status: 'only-left',
        modifiedKind: null,
        sizeChanged: null,
        mtimeChanged: null,
        left,
        right: null,
      });
      continue;
    }

    if (!left || !right) {
      continue;
    }

    const sizeChanged = left.size !== right.size;
    const mtimeChanged = ignoreMtime
      ? false
      : Math.abs(left.lastModified - right.lastModified) > tolerance;
    let status: ManifestStatus = 'unchanged';
    let modifiedKind: ModifiedKind | null = null;

    if (sizeChanged && mtimeChanged) {
      status = 'modified';
      modifiedKind = 'both';
    } else if (sizeChanged) {
      status = 'modified';
      modifiedKind = 'size';
    } else if (mtimeChanged) {
      status = 'modified';
      modifiedKind = 'mtime';
    }

    entries.push({
      relativePath,
      status,
      modifiedKind,
      sizeChanged,
      mtimeChanged,
      left,
      right,
    });
  }

  return { entries, summary: summarizeManifestEntries(entries), duplicates };
}

/** 按状态与路径关键字筛选；不修改传入的条目数组 */
export function filterManifestEntries(
  entries: ManifestEntry[],
  options: ManifestFilterOptions = {},
): ManifestEntry[] {
  const status = options.status ?? 'all';
  const query = (options.search ?? '').trim().toLocaleLowerCase();

  return entries.filter((entry) => {
    if (status !== 'all' && entry.status !== status) {
      return false;
    }
    return query.length === 0 || entry.relativePath.toLocaleLowerCase().includes(query);
  });
}

/** CSV 字段转义：逗号、双引号、CR/LF 用双引号包裹，内部双引号双写 */
export function escapeManifestCsvField(value: string | number): string {
  let text = String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * 生成清单差异 CSV。relative_path 之外只包含大小、毫秒时间戳及差值，
 * 不包含磁盘绝对路径或任何文件内容；空条目集合仍会输出表头。
 */
export function buildManifestDiffCsv(entries: ManifestEntry[]): string {
  const header = [
    'relative_path',
    'status',
    'modified_kind',
    'left_size',
    'right_size',
    'left_last_modified',
    'right_last_modified',
    'size_delta',
    'mtime_delta_ms',
  ];
  const lines = [header.join(',')];

  for (const entry of entries) {
    const left = entry.left;
    const right = entry.right;
    const values: Array<string | number> = [
      entry.relativePath,
      entry.status,
      entry.modifiedKind ?? '',
      left?.size ?? '',
      right?.size ?? '',
      left?.lastModified ?? '',
      right?.lastModified ?? '',
      left && right ? right.size - left.size : '',
      left && right ? right.lastModified - left.lastModified : '',
    ];
    lines.push(values.map(escapeManifestCsvField).join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}

/** 直接接收左右原始清单数组，完成对齐并导出 CSV；重复路径按 compareManifests 规则排除 */
export function buildManifestDiffCsvFromFiles(
  leftFiles: ManifestFile[],
  rightFiles: ManifestFile[],
  options: ManifestCompareOptions = {},
): string {
  return buildManifestDiffCsv(compareManifests(leftFiles, rightFiles, options).entries);
}

/** File 所需的最小结构，便于在测试中直接构造并确认不会调用内容读取方法 */
export interface RelativePathFileLike {
  webkitRelativePath: string;
  size: number;
  lastModified: number;
}

/**
 * 去掉 webkitRelativePath 的第一层目录。
 * 缺少目录前缀或剥离后路径为空时返回 null，由界面给出不支持提示。
 */
export function toManifestFile(file: RelativePathFileLike): ManifestFile | null {
  const relativePathValue = file.webkitRelativePath;
  const firstSlash = relativePathValue.indexOf('/');
  if (firstSlash <= 0 || firstSlash === relativePathValue.length - 1) {
    return null;
  }

  const relativePath = relativePathValue.slice(firstSlash + 1);
  if (relativePath.length === 0 || relativePath.endsWith('/')) {
    return null;
  }

  return {
    relativePath,
    size: file.size,
    lastModified: file.lastModified,
  };
}
