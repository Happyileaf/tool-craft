import { describe, expect, it } from 'vitest';
import {
  buildManifestDiffCsv,
  buildManifestDiffCsvFromFiles,
  compareManifests,
  escapeManifestCsvField,
  filterManifestEntries,
  toManifestFile,
  type ManifestFile,
} from './manifest';

function file(
  relativePath: string,
  size: number,
  lastModified = 1_700_000_000_000,
): ManifestFile {
  return { relativePath, size, lastModified };
}

describe('目录清单对齐', () => {
  it('识别 only-left、only-right、modified 与 unchanged，并按路径排序', () => {
    const result = compareManifests(
      [file('z-left.txt', 1), file('same.txt', 10), file('changed.txt', 20)],
      [file('a-right.txt', 2), file('same.txt', 10), file('changed.txt', 21)],
      { mtimeToleranceMs: 0 },
    );

    expect(result.entries.map((entry) => entry.relativePath)).toEqual([
      'a-right.txt',
      'changed.txt',
      'same.txt',
      'z-left.txt',
    ]);
    expect(result.entries.map((entry) => entry.status)).toEqual([
      'only-right',
      'modified',
      'unchanged',
      'only-left',
    ]);
    expect(result.summary).toMatchObject({
      onlyLeft: 1,
      onlyRight: 1,
      modified: 1,
      unchanged: 1,
      total: 4,
      sizeOnly: 1,
    });
    expect(result.duplicates).toEqual([]);
  });

  it('大小不同且 mtime 相同标记为 size，大小始终精确比较', () => {
    const result = compareManifests(
      [file('data.bin', 100)],
      [file('data.bin', 101)],
      { mtimeToleranceMs: 2000 },
    );
    const entry = result.entries[0];

    expect(entry?.status).toBe('modified');
    expect(entry?.modifiedKind).toBe('size');
    expect(entry?.sizeChanged).toBe(true);
    expect(entry?.mtimeChanged).toBe(false);
    expect(result.summary.sizeOnly).toBe(1);
  });

  it('大小相同且 mtime 超出容差标记为 mtime', () => {
    const result = compareManifests(
      [file('a.txt', 10, 100_000)],
      [file('a.txt', 10, 101_001)],
      { mtimeToleranceMs: 1000 },
    );

    expect(result.entries[0]?.status).toBe('modified');
    expect(result.entries[0]?.modifiedKind).toBe('mtime');
    expect(result.entries[0]?.sizeChanged).toBe(false);
    expect(result.entries[0]?.mtimeChanged).toBe(true);
    expect(result.summary.mtimeOnly).toBe(1);
  });

  it('大小和 mtime 同时不同标记为 both', () => {
    const result = compareManifests(
      [file('a.txt', 10, 100_000)],
      [file('a.txt', 11, 103_000)],
      { mtimeToleranceMs: 2000 },
    );

    expect(result.entries[0]?.modifiedKind).toBe('both');
    expect(result.summary.both).toBe(1);
  });

  it('默认允许 1000ms 绝对时间差，恰好 1000ms 仍为 unchanged', () => {
    const result = compareManifests(
      [file('a.txt', 10, 100_000)],
      [file('a.txt', 10, 101_000)],
    );

    expect(result.entries[0]?.status).toBe('unchanged');
    expect(result.entries[0]?.mtimeChanged).toBe(false);
  });

  it('0ms 与 2000ms 容差按绝对值和边界生效', () => {
    const zero = compareManifests(
      [file('a.txt', 10, 100_000)],
      [file('a.txt', 10, 100_001)],
      { mtimeToleranceMs: 0 },
    );
    const twoSeconds = compareManifests(
      [file('a.txt', 10, 103_000)],
      [file('a.txt', 10, 101_000)],
      { mtimeToleranceMs: 2000 },
    );
    const overTwoSeconds = compareManifests(
      [file('a.txt', 10, 103_001)],
      [file('a.txt', 10, 101_000)],
      { mtimeToleranceMs: 2000 },
    );

    expect(zero.entries[0]?.status).toBe('modified');
    expect(twoSeconds.entries[0]?.status).toBe('unchanged');
    expect(overTwoSeconds.entries[0]?.status).toBe('modified');
  });

  it('ignoreMtime 只忽略时间，不忽略大小变化', () => {
    const sameSize = compareManifests(
      [file('a.txt', 10, 0)],
      [file('a.txt', 10, 9_999_999)],
      { ignoreMtime: true },
    );
    const changedSize = compareManifests(
      [file('a.txt', 10, 0)],
      [file('a.txt', 11, 9_999_999)],
      { ignoreMtime: true },
    );

    expect(sameSize.entries[0]?.status).toBe('unchanged');
    expect(sameSize.entries[0]?.mtimeChanged).toBe(false);
    expect(changedSize.entries[0]?.modifiedKind).toBe('size');
  });

  it('交换左右后 only-left / only-right 与左右元数据正确映射', () => {
    const left = [file('left.txt', 1, 1000), file('same.txt', 5, 2000)];
    const right = [file('right.txt', 2, 3000), file('same.txt', 5, 2000)];
    const first = compareManifests(left, right, { mtimeToleranceMs: 0 });
    const swapped = compareManifests(right, left, { mtimeToleranceMs: 0 });
    const firstByPath = Object.fromEntries(
      first.entries.map((entry) => [entry.relativePath, entry]),
    );
    const swappedByPath = Object.fromEntries(
      swapped.entries.map((entry) => [entry.relativePath, entry]),
    );

    expect(firstByPath['left.txt']?.status).toBe('only-left');
    expect(swappedByPath['left.txt']?.status).toBe('only-right');
    expect(swappedByPath['left.txt']?.right).toEqual(firstByPath['left.txt']?.left);
    expect(firstByPath['right.txt']?.status).toBe('only-right');
    expect(swappedByPath['right.txt']?.status).toBe('only-left');
    expect(swappedByPath['right.txt']?.left).toEqual(firstByPath['right.txt']?.right);
    expect(swapped.summary.onlyLeft).toBe(first.summary.onlyRight);
    expect(swapped.summary.onlyRight).toBe(first.summary.onlyLeft);
  });

  it('交换后 modified 的大小差值方向反转，修改类型保持不变', () => {
    const left = [file('a.txt', 10, 1000)];
    const right = [file('a.txt', 12, 5000)];
    const first = compareManifests(left, right, { mtimeToleranceMs: 0 }).entries[0];
    const swapped = compareManifests(right, left, { mtimeToleranceMs: 0 }).entries[0];

    expect(first?.modifiedKind).toBe('both');
    expect(swapped?.modifiedKind).toBe('both');
    expect((first?.right?.size ?? 0) - (first?.left?.size ?? 0)).toBe(2);
    expect((swapped?.right?.size ?? 0) - (swapped?.left?.size ?? 0)).toBe(-2);
    expect(swapped?.left).toEqual(first?.right);
    expect(swapped?.right).toEqual(first?.left);
  });

  it('任一侧重复的相对路径被排除并报告两侧出现次数，不被静默覆盖', () => {
    const result = compareManifests(
      [file('dup.txt', 1), file('dup.txt', 2), file('left-only.txt', 3)],
      [file('dup.txt', 1), file('other.txt', 4)],
    );

    expect(result.duplicates).toEqual([
      { relativePath: 'dup.txt', leftCount: 2, rightCount: 1 },
    ]);
    expect(result.entries.map((entry) => entry.relativePath)).toEqual([
      'left-only.txt',
      'other.txt',
    ]);
    expect(result.summary.total).toBe(2);
  });

  it('空清单与双侧空清单返回空结果和全零统计', () => {
    expect(compareManifests([], []).entries).toEqual([]);
    expect(compareManifests([], []).summary).toMatchObject({
      onlyLeft: 0,
      onlyRight: 0,
      modified: 0,
      unchanged: 0,
      total: 0,
    });

    const leftOnlyEmpty = compareManifests([], [file('right.txt', 1)]);
    expect(leftOnlyEmpty.summary.onlyRight).toBe(1);
    expect(leftOnlyEmpty.entries[0]?.left).toBeNull();
  });

  it('筛选支持状态与不区分大小写的路径搜索，且不修改原数组', () => {
    const result = compareManifests(
      [file('src/App.tsx', 1), file('src/a.css', 2), file('README.md', 3)],
      [file('src/App.tsx', 2), file('src/a.css', 2), file('new.txt', 4)],
      { mtimeToleranceMs: 0 },
    );

    expect(filterManifestEntries(result.entries, { status: 'modified' })).toHaveLength(1);
    expect(filterManifestEntries(result.entries, { search: 'APP.TSX' })[0]?.relativePath).toBe(
      'src/App.tsx',
    );
    expect(
      filterManifestEntries(result.entries, { status: 'unchanged', search: 'css' }),
    ).toHaveLength(1);
    expect(filterManifestEntries(result.entries, { search: ' 不存在 ' })).toEqual([]);
    expect(result.entries).toHaveLength(4);
  });

  it('剥离 webkitRelativePath 的第一层根目录，保留子目录与特殊字符', () => {
    expect(
      toManifestFile({
        webkitRelativePath: 'release-v1/src/报告 2026,"终版".txt',
        size: 42,
        lastModified: 123,
      }),
    ).toEqual({
      relativePath: 'src/报告 2026,"终版".txt',
      size: 42,
      lastModified: 123,
    });
    expect(
      toManifestFile({ webkitRelativePath: 'missing-root-prefix.txt', size: 1, lastModified: 2 }),
    ).toBeNull();
    expect(
      toManifestFile({ webkitRelativePath: 'root/', size: 0, lastModified: 2 }),
    ).toBeNull();
  });

  it('拒绝负数、非有限容差，避免意外把所有文件视为未变化', () => {
    expect(() => compareManifests([], [], { mtimeToleranceMs: -1 })).toThrow(RangeError);
    expect(() => compareManifests([], [], { mtimeToleranceMs: Number.NaN })).toThrow(RangeError);
    expect(() => compareManifests([], [], { mtimeToleranceMs: Infinity })).toThrow(RangeError);
  });
});

describe('清单 CSV 导出', () => {
  it('转义逗号、双引号、换行与中文，并保留精确数值', () => {
    const result = compareManifests(
      [file('reports/q1,"final"\n.csv', 100, 1_700_000_000_000)],
      [file('reports/q1,"final"\n.csv', 104, 1_700_000_002_000)],
      { mtimeToleranceMs: 1000 },
    );
    const csv = buildManifestDiffCsv(result.entries);
    const lines = csv.split('\r\n');

    expect(csv.startsWith('relative_path,status,modified_kind,')).toBe(true);
    expect(lines[1]).toContain('"reports/q1,""final""\n.csv",modified,both,100,104,');
    expect(csv).toContain('4,2000');
    expect(escapeManifestCsvField('普通路径/文件.txt')).toBe('普通路径/文件.txt');
    expect(escapeManifestCsvField('a,b')).toBe('"a,b"');
    expect(escapeManifestCsvField('=2+2')).toBe("'=2+2");
    expect(escapeManifestCsvField('+cmd')).toBe("'+cmd");
    expect(escapeManifestCsvField('-cmd')).toBe("'-cmd");
    expect(escapeManifestCsvField('@cmd')).toBe("'@cmd");
    expect(escapeManifestCsvField('  =2+2')).toBe("'  =2+2");
    expect(escapeManifestCsvField('=2+2,"quoted"')).toBe(`"'=2+2,""quoted"""`);
  });

  it('only-left 与 only-right 的缺失侧字段留空，差值也留空', () => {
    const csv = buildManifestDiffCsv([
      {
        relativePath: 'left-only.txt',
        status: 'only-left',
        modifiedKind: null,
        sizeChanged: null,
        mtimeChanged: null,
        left: file('left-only.txt', 12, 100),
        right: null,
      },
      {
        relativePath: 'right-only.txt',
        status: 'only-right',
        modifiedKind: null,
        sizeChanged: null,
        mtimeChanged: null,
        left: null,
        right: file('right-only.txt', 18, 200),
      },
    ]);

    expect(csv).toContain('left-only.txt,only-left,,12,,100,,,');
    expect(csv).toContain('right-only.txt,only-right,,,18,,200,,');
  });

  it('原始左右清单数组可直接对齐并导出，接受相同的时间容差选项', () => {
    const csv = buildManifestDiffCsvFromFiles(
      [file('a.txt', 10, 1000), file('left.txt', 20, 2000)],
      [file('a.txt', 10, 1500), file('right.txt', 30, 3000)],
      { mtimeToleranceMs: 1000 },
    );

    expect(csv).toContain('a.txt,unchanged');
    expect(csv).toContain('left.txt,only-left');
    expect(csv).toContain('right.txt,only-right');
  });

  it('空条目集合仍输出表头，筛选后的导出只包含传入条目', () => {
    const headerOnly = buildManifestDiffCsv([]);
    expect(headerOnly.split('\r\n')).toHaveLength(2);
    expect(headerOnly).toContain('relative_path,status,modified_kind');

    const result = compareManifests(
      [file('a.txt', 1), file('b.txt', 2)],
      [file('a.txt', 1), file('b.txt', 3)],
      { mtimeToleranceMs: 0 },
    );
    const onlyModified = filterManifestEntries(result.entries, { status: 'modified' });
    const csv = buildManifestDiffCsv(onlyModified);
    expect(csv).toContain('b.txt');
    expect(csv).not.toContain('a.txt,unchanged');
  });
});
