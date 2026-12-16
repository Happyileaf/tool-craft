import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  UNKNOWN_VERSION,
  analyzeLockfile,
  buildExportPayload,
  filterAnalysis,
  parseLockfileText,
  parsePackagePath,
  serializeExport,
  type LockfileAnalysis,
} from './npmLockfile';

function makeLock(packages: unknown, lockfileVersion: unknown = 3): Record<string, unknown> {
  return { name: 'fixture', lockfileVersion, packages };
}

function analyze(packages: Record<string, unknown>, version: 2 | 3 = 3): LockfileAnalysis {
  return analyzeLockfile(makeLock(packages, version));
}

function expectAnalysisError(input: unknown, pattern: RegExp): void {
  expect(() => analyzeLockfile(input)).toThrowError(pattern);
}

describe('parsePackagePath', () => {
  it('解析 unscoped、scoped 与多层嵌套安装路径', () => {
    expect(parsePackagePath('node_modules/lodash')).toBe('lodash');
    expect(parsePackagePath('node_modules/@babel/core')).toBe('@babel/core');
    expect(parsePackagePath('node_modules/a/node_modules/lodash')).toBe('lodash');
    expect(
      parsePackagePath('node_modules/a/node_modules/@scope/tool/node_modules/lodash'),
    ).toBe('lodash');
    expect(parsePackagePath('node_modules/a/node_modules/@scope/tool')).toBe('@scope/tool');
  });

  it('忽略根路径、workspace 和无法确定包名的路径', () => {
    expect(parsePackagePath('')).toBeNull();
    expect(parsePackagePath('packages/app')).toBeNull();
    expect(parsePackagePath('node_modules/@scope')).toBeNull();
    expect(parsePackagePath('node_modules/@scope/tool/extra')).toBeNull();
    expect(parsePackagePath('node_modules/plain/extra')).toBeNull();
  });
});

describe('analyzeLockfile 提取与聚合', () => {
  it('固定 v3 示例正确统计且根条目不计入实例', () => {
    const result = parseLockfileText(DEFAULT_SAMPLE_INPUT);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.analysis.lockfileVersion).toBe(3);
    expect(result.analysis.summary).toEqual({
      totalInstances: 8,
      uniqueNames: 7,
      multiVersionPackageCount: 1,
    });

    const lodash = result.analysis.groups.find((group) => group.name === 'lodash');
    expect(lodash?.instanceCount).toBe(2);
    expect(lodash?.versionCount).toBe(2);
    expect(lodash?.versions).toEqual([
      { version: '4.17.20', count: 1 },
      { version: '4.17.21', count: 1 },
    ]);
    expect(lodash?.instances.map((instance) => instance.path)).toEqual([
      'node_modules/foo/node_modules/@scope/tool/node_modules/lodash',
      'node_modules/lodash',
    ]);
    expect(result.analysis.groups.some((group) => group.name === 'fixture')).toBe(false);
  });

  it('保留 version、dev、optional、peer 与 resolved 信息', () => {
    const analysis = analyze({
      'node_modules/@scope/tool': {
        version: '2.1.0',
        dev: true,
        optional: true,
        peer: false,
        resolved: 'https://example.test/tool.tgz',
      },
      'node_modules/plain': {
        version: '1.0.0',
        peer: true,
      },
    });

    const scoped = analysis.groups.find((group) => group.name === '@scope/tool')?.instances[0];
    expect(scoped).toMatchObject({
      name: '@scope/tool',
      path: 'node_modules/@scope/tool',
      version: '2.1.0',
      dev: true,
      optional: true,
      peer: false,
      resolved: 'https://example.test/tool.tgz',
    });

    const plain = analysis.groups.find((group) => group.name === 'plain')?.instances[0];
    expect(plain?.peer).toBe(true);
    expect(plain?.resolved).toBeNull();
  });

  it('按包名汇总两个版本和多个完整实例路径', () => {
    const analysis = analyze({
      'node_modules/a': { version: '1.0.0' },
      'node_modules/a/node_modules/a': { version: '2.0.0' },
      'node_modules/host/node_modules/a': { version: '1.0.0' },
    });

    expect(analysis.summary).toEqual({
      totalInstances: 3,
      uniqueNames: 1,
      multiVersionPackageCount: 1,
    });
    expect(analysis.groups[0]).toMatchObject({
      name: 'a',
      instanceCount: 3,
      versionCount: 2,
      versions: [
        { version: '1.0.0', count: 2 },
        { version: '2.0.0', count: 1 },
      ],
    });
  });

  it('缺少 version 时归为未记录且不猜测', () => {
    const analysis = analyze({
      'node_modules/missing': {},
      'node_modules/host/node_modules/missing': { version: '' },
      'node_modules/known': { version: '3.0.0' },
    });

    const missing = analysis.groups.find((group) => group.name === 'missing');
    expect(missing?.versions).toEqual([{ version: UNKNOWN_VERSION, count: 2 }]);
    expect(missing?.versionCount).toBe(1);
  });

  it('v2 只读取 packages，不使用 dependencies 树补全', () => {
    const input = {
      lockfileVersion: 2,
      packages: {
        '': { name: 'root', version: '1.0.0' },
        'node_modules/real': { version: '1.2.3' },
      },
      dependencies: {
        ghost: { version: '9.9.9' },
        real: {
          version: '1.2.3',
          dependencies: { nestedGhost: { version: '8.0.0' } },
        },
      },
    };

    const analysis = analyzeLockfile(input);
    expect(analysis.lockfileVersion).toBe(2);
    expect(analysis.groups.map((group) => group.name)).toEqual(['real']);
    expect(analysis.summary.totalInstances).toBe(1);
  });
});

describe('错误边界', () => {
  it('非法 JSON 返回可读语法错误且没有分析结果', () => {
    const result = parseLockfileText('{"lockfileVersion": 3,');
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain('JSON 语法错误');
  });

  it('空输入给出明确提示', () => {
    const result = parseLockfileText('   ');
    expect(result).toEqual({ ok: false, error: '请输入 package-lock.json 内容。' });
  });

  it('拒绝非对象顶层 JSON', () => {
    expectAnalysisError([], /顶层必须是 JSON 对象/);
    expectAnalysisError(null, /顶层必须是 JSON 对象/);
  });

  it('拒绝 v1 和其他不支持的版本', () => {
    expectAnalysisError(makeLock({ 'node_modules/a': { version: '1.0.0' } }, 1), /不支持.*v2 和 v3/);
    expectAnalysisError(makeLock({}, 4), /不支持的 lockfileVersion：4/);
    expectAnalysisError({ packages: {} }, /不支持的 lockfileVersion：undefined/);
  });

  it('缺少 packages 与 packages 类型错误分别报错', () => {
    expectAnalysisError({ lockfileVersion: 3 }, /缺少 packages/);
    expectAnalysisError(makeLock(null), /packages 必须是对象/);
    expectAnalysisError(makeLock([]), /packages 必须是对象/);
    expectAnalysisError(makeLock('nope'), /packages 必须是对象/);
  });

  it('接受空 packages 并返回空聚合结果', () => {
    const analysis = analyzeLockfile(makeLock({}));
    expect(analysis.groups).toEqual([]);
    expect(analysis.summary).toEqual({
      totalInstances: 0,
      uniqueNames: 0,
      multiVersionPackageCount: 0,
    });
  });

  it('非对象 package 条目报告路径且不产生部分统计', () => {
    expect(() =>
      analyzeLockfile(
        makeLock({
          'node_modules/good': { version: '1.0.0' },
          'node_modules/broken': null,
        }),
      ),
    ).toThrowError(/node_modules\/broken.*null.*未生成统计/);

    expect(() => analyzeLockfile(makeLock({ 'node_modules/list': [] }))).toThrowError(
      /node_modules\/list.*array/,
    );
  });
});

describe('filterAnalysis 筛选、排序和导出', () => {
  const analysis = analyze({
    'node_modules/alpha': { version: '1.0.0' },
    'node_modules/host/node_modules/alpha': { version: '2.0.0', dev: true },
    'node_modules/@scope/tool': { version: '2.0.0', optional: true },
    'node_modules/peer-only': { version: '4.0.0', peer: true },
    'node_modules/dev-only': { version: '5.0.0', dev: true },
    'node_modules/zeta': { version: '1.0.0' },
    'node_modules/zeta/node_modules/zeta': { version: '2.0.0' },
  });

  it('关闭包含 dev 时只排除 dev: true，optional 与 peer 保留', () => {
    const filtered = filterAnalysis(analysis, { includeDev: false, sortBy: 'name' });
    const names = filtered.groups.map((group) => group.name);
    expect(names).toContain('@scope/tool');
    expect(names).toContain('peer-only');
    expect(names).not.toContain('dev-only');

    const alpha = filtered.groups.find((group) => group.name === 'alpha');
    expect(alpha?.instanceCount).toBe(1);
    expect(alpha?.versions).toEqual([{ version: '1.0.0', count: 1 }]);
  });

  it('名称搜索不区分大小写并忽略首尾空白', () => {
    const filtered = filterAnalysis(analysis, { query: '  SCOPE/tool ', sortBy: 'name' });
    expect(filtered.groups).toHaveLength(1);
    expect(filtered.groups[0]?.name).toBe('@scope/tool');
    expect(filtered.filters.query).toBe('scope/tool');
  });

  it('仅看多版本基于筛选后的版本数重新判断', () => {
    const withDev = filterAnalysis(analysis, { onlyMultipleVersions: true });
    expect(withDev.groups.map((group) => group.name)).toEqual(['alpha', 'zeta']);

    const withoutDev = filterAnalysis(analysis, {
      includeDev: false,
      onlyMultipleVersions: true,
    });
    expect(withoutDev.groups.map((group) => group.name)).toEqual(['zeta']);
    expect(withoutDev.summary).toEqual({
      totalInstances: 2,
      uniqueNames: 1,
      multiVersionPackageCount: 1,
    });
  });

  it('名称、dev 与多版本条件可组合且汇总同步', () => {
    const filtered = filterAnalysis(analysis, {
      query: 'alpha',
      includeDev: false,
      onlyMultipleVersions: true,
    });
    // alpha 命中名称，但排除 dev 后只剩一个版本，因此不再满足多版本条件。
    expect(filtered.groups).toEqual([]);
    expect(filtered.summary).toEqual({
      totalInstances: 0,
      uniqueNames: 0,
      multiVersionPackageCount: 0,
    });
  });

  it('按实例数、版本数和名称排序', () => {
    const byInstances = filterAnalysis(analysis, { sortBy: 'instances' });
    expect(byInstances.groups[0]?.name).toBe('alpha');
    expect(byInstances.groups[0]?.instanceCount).toBe(2);

    const byVersionsAsc = filterAnalysis(analysis, { sortBy: 'versions', sortOrder: 'asc' });
    expect(byVersionsAsc.groups[0]?.versionCount).toBe(1);
    expect(byVersionsAsc.groups.at(-1)?.name).toBe('zeta');

    const namesDesc = filterAnalysis(analysis, { sortBy: 'name', sortOrder: 'desc' });
    expect(namesDesc.groups.map((group) => group.name)).toEqual([
      'zeta',
      'peer-only',
      'dev-only',
      'alpha',
      '@scope/tool',
    ]);
  });

  it('导出可重新解析，且与当前筛选后的分组和路径完全一致', () => {
    const filtered = filterAnalysis(analysis, {
      query: 'zeta',
      includeDev: false,
      onlyMultipleVersions: true,
    });
    const serialized = serializeExport(filtered);
    const reparsed = JSON.parse(serialized) as ReturnType<typeof buildExportPayload>;

    expect(reparsed.format).toBe('npm-lockfile-analyzer');
    expect(reparsed.lockfileVersion).toBe(3);
    expect(reparsed.summary).toEqual(filtered.summary);
    expect(reparsed.filters).toEqual(filtered.filters);
    expect(reparsed.packages).toEqual(filtered.groups);

    const exportedGroups = reparsed.packages as typeof filtered.groups;
    expect(exportedGroups[0]?.instances.map((instance) => instance.path)).toEqual([
      'node_modules/zeta',
      'node_modules/zeta/node_modules/zeta',
    ]);
  });

  it('筛选不修改原始分析结果', () => {
    const snapshot = JSON.stringify(analysis);
    filterAnalysis(analysis, { includeDev: false, query: 'alpha' });
    expect(JSON.stringify(analysis)).toBe(snapshot);
  });
});
