/** 缺少 version 时的统一展示值，不根据依赖声明或路径猜测版本。 */
export const UNKNOWN_VERSION = '未记录';

export type LockfileVersion = 2 | 3;
export type SortBy = 'instances' | 'versions' | 'name';
export type SortOrder = 'asc' | 'desc';

/** packages 中一个依赖路径对应的实例。 */
export interface PackageInstance {
  name: string;
  path: string;
  version: string;
  dev: boolean;
  optional: boolean;
  peer: boolean;
  resolved: string | null;
}

export interface VersionCount {
  version: string;
  count: number;
}

/** 同一包名按当前筛选条件聚合后的结果。 */
export interface PackageGroup {
  name: string;
  instanceCount: number;
  versionCount: number;
  versions: VersionCount[];
  instances: PackageInstance[];
}

export interface AnalysisSummary {
  totalInstances: number;
  uniqueNames: number;
  multiVersionPackageCount: number;
}

export interface LockfileAnalysis {
  lockfileVersion: LockfileVersion;
  groups: PackageGroup[];
  summary: AnalysisSummary;
}

export interface FilterOptions {
  /** 包名子串，不区分大小写。 */
  query?: string;
  /** 默认 true；关闭时仅排除 dev: true 的实例。 */
  includeDev?: boolean;
  onlyMultipleVersions?: boolean;
  sortBy?: SortBy;
  sortOrder?: SortOrder;
}

export interface NormalizedFilterOptions {
  query: string;
  includeDev: boolean;
  onlyMultipleVersions: boolean;
  sortBy: SortBy;
  sortOrder: SortOrder;
}

export interface FilteredAnalysis extends LockfileAnalysis {
  filters: NormalizedFilterOptions;
}

export type ParseLockfileResult =
  | { ok: true; analysis: LockfileAnalysis }
  | { ok: false; error: string };

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function compareVersions(left: string, right: string): number {
  if (left === UNKNOWN_VERSION) {
    return right === UNKNOWN_VERSION ? 0 : 1;
  }
  if (right === UNKNOWN_VERSION) {
    return -1;
  }
  return compareText(left, right);
}

/**
 * 从 packages 的安装路径提取包名。
 * 只接受路径最后一个 node_modules 后的 unscoped 名称或 @scope/name。
 * 根路径、workspace 链接及其他非 node_modules 路径返回 null。
 */
export function parsePackagePath(packagePath: string): string | null {
  const marker = 'node_modules/';
  const markerIndex = packagePath.lastIndexOf(marker);
  if (markerIndex < 0) {
    return null;
  }

  const packageName = packagePath.slice(markerIndex + marker.length);
  if (!packageName) {
    return null;
  }

  if (packageName.startsWith('@')) {
    const parts = packageName.split('/');
    if (parts.length !== 2 || !parts[0] || parts[0].length < 2 || !parts[1]) {
      return null;
    }
    return packageName;
  }

  return packageName.includes('/') ? null : packageName;
}

function describeEntryType(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  return typeof value;
}

function buildVersionCounts(instances: PackageInstance[]): VersionCount[] {
  const counts = new Map<string, number>();
  for (const instance of instances) {
    counts.set(instance.version, (counts.get(instance.version) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([version, count]) => ({ version, count }))
    .sort((left, right) => compareVersions(left.version, right.version));
}

function summarizeGroups(groups: PackageGroup[]): AnalysisSummary {
  return groups.reduce<AnalysisSummary>(
    (summary, group) => ({
      totalInstances: summary.totalInstances + group.instanceCount,
      uniqueNames: summary.uniqueNames + 1,
      multiVersionPackageCount:
        summary.multiVersionPackageCount + (group.versionCount > 1 ? 1 : 0),
    }),
    { totalInstances: 0, uniqueNames: 0, multiVersionPackageCount: 0 },
  );
}

/**
 * 校验并聚合已经解析为 JSON 的锁文件对象。
 * 任一 package 条目不是对象时直接报错，不返回部分统计。
 */
export function analyzeLockfile(lockfile: unknown): LockfileAnalysis {
  if (!isRecord(lockfile)) {
    throw new Error('锁文件顶层必须是 JSON 对象。');
  }

  const rawVersion = lockfile.lockfileVersion;
  if (rawVersion !== 2 && rawVersion !== 3) {
    throw new Error(
      `不支持的 lockfileVersion：${String(rawVersion)}。仅支持 v2 和 v3，v1 不会从 dependencies 补全实例。`,
    );
  }

  if (!Object.prototype.hasOwnProperty.call(lockfile, 'packages')) {
    throw new Error(
      '缺少 packages 字段。本工具只从 packages 分析依赖实例，不读取 v2/v3 的 dependencies 树。',
    );
  }

  const packages = lockfile.packages;
  if (!isRecord(packages)) {
    throw new Error('packages 必须是对象，键应为依赖安装路径。');
  }

  const packageEntries = Object.entries(packages);
  if (packageEntries.length === 0) {
    throw new Error('packages 为空对象，未找到可分析的依赖条目。');
  }

  const invalidPaths = packageEntries
    .filter(([, entry]) => !isRecord(entry))
    .map(([packagePath, entry]) => `${JSON.stringify(packagePath)}（${describeEntryType(entry)}）`);

  if (invalidPaths.length > 0) {
    const visiblePaths = invalidPaths.slice(0, 5).join('、');
    const remaining = invalidPaths.length > 5 ? ` 等 ${invalidPaths.length} 项` : '';
    throw new Error(`packages 中存在非对象条目：${visiblePaths}${remaining}。未生成统计。`);
  }

  const grouped = new Map<string, PackageInstance[]>();

  for (const [packagePath, entry] of packageEntries) {
    const name = parsePackagePath(packagePath);
    if (!name) {
      continue;
    }

    // 上面的统一校验已排除非对象条目。
    const record = entry as JsonRecord;
    const version =
      typeof record.version === 'string' && record.version.length > 0
        ? record.version
        : UNKNOWN_VERSION;
    const instance: PackageInstance = {
      name,
      path: packagePath,
      version,
      dev: record.dev === true,
      optional: record.optional === true,
      peer: record.peer === true,
      resolved:
        typeof record.resolved === 'string' && record.resolved.length > 0
          ? record.resolved
          : null,
    };

    const instances = grouped.get(name);
    if (instances) {
      instances.push(instance);
    } else {
      grouped.set(name, [instance]);
    }
  }

  const groups: PackageGroup[] = [...grouped.entries()]
    .map(([name, instances]) => {
      const sortedInstances = [...instances].sort((left, right) =>
        compareText(left.path, right.path),
      );
      const versions = buildVersionCounts(sortedInstances);
      return {
        name,
        instanceCount: sortedInstances.length,
        versionCount: versions.length,
        versions,
        instances: sortedInstances,
      };
    })
    .sort((left, right) => compareText(left.name, right.name));

  return {
    lockfileVersion: rawVersion,
    groups,
    summary: summarizeGroups(groups),
  };
}

/** 解析锁文件文本；所有失败均以可展示的中文错误返回。 */
export function parseLockfileText(text: string): ParseLockfileResult {
  if (text.trim().length === 0) {
    return { ok: false, error: '请输入 package-lock.json 内容。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `JSON 语法错误，无法解析锁文件：${detail}` };
  }

  try {
    return { ok: true, analysis: analyzeLockfile(parsed) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '锁文件校验失败。',
    };
  }
}

export function normalizeFilterOptions(options: FilterOptions = {}): NormalizedFilterOptions {
  const sortBy = options.sortBy ?? 'instances';
  return {
    query: (options.query ?? '').trim().toLocaleLowerCase(),
    includeDev: options.includeDev ?? true,
    onlyMultipleVersions: options.onlyMultipleVersions ?? false,
    sortBy,
    sortOrder: options.sortOrder ?? (sortBy === 'name' ? 'asc' : 'desc'),
  };
}

function compareGroups(
  left: PackageGroup,
  right: PackageGroup,
  sortBy: SortBy,
  sortOrder: SortOrder,
): number {
  let comparison: number;
  if (sortBy === 'name') {
    comparison = compareText(left.name.toLocaleLowerCase(), right.name.toLocaleLowerCase());
  } else if (sortBy === 'versions') {
    comparison = left.versionCount - right.versionCount;
    if (comparison === 0) {
      comparison = left.instanceCount - right.instanceCount;
    }
  } else {
    comparison = left.instanceCount - right.instanceCount;
    if (comparison === 0) {
      comparison = left.versionCount - right.versionCount;
    }
  }

  if (comparison === 0) {
    return compareText(left.name, right.name);
  }
  return sortOrder === 'asc' ? comparison : -comparison;
}

/**
 * 筛选实例并重新聚合。多版本判断和汇总均基于筛选后的实例，
 * 因此关闭 dev 后只剩一个版本的包不会继续出现在“仅看多版本”结果中。
 */
export function filterAnalysis(
  analysis: LockfileAnalysis,
  options: FilterOptions = {},
): FilteredAnalysis {
  const filters = normalizeFilterOptions(options);
  const groups: PackageGroup[] = [];

  for (const group of analysis.groups) {
    if (filters.query && !group.name.toLocaleLowerCase().includes(filters.query)) {
      continue;
    }

    const instances = group.instances.filter(
      (instance) => filters.includeDev || !instance.dev,
    );
    if (instances.length === 0) {
      continue;
    }

    const versions = buildVersionCounts(instances);
    if (filters.onlyMultipleVersions && versions.length <= 1) {
      continue;
    }

    groups.push({
      name: group.name,
      instanceCount: instances.length,
      versionCount: versions.length,
      versions,
      instances,
    });
  }

  groups.sort((left, right) =>
    compareGroups(left, right, filters.sortBy, filters.sortOrder),
  );

  return {
    lockfileVersion: analysis.lockfileVersion,
    filters,
    groups,
    summary: summarizeGroups(groups),
  };
}

/** 导出当前筛选后的分组、版本分布与完整实例路径。 */
export function buildExportPayload(analysis: FilteredAnalysis): Record<string, unknown> {
  return {
    format: 'npm-lockfile-analyzer',
    lockfileVersion: analysis.lockfileVersion,
    filters: analysis.filters,
    summary: analysis.summary,
    packages: analysis.groups,
  };
}

export function serializeExport(analysis: FilteredAnalysis): string {
  return `${JSON.stringify(buildExportPayload(analysis), null, 2)}\n`;
}
