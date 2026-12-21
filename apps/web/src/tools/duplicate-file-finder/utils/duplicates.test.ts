import { describe, expect, it } from 'vitest';
import { EMPTY_FILE_SHA256, MAX_FILE_SIZE } from '../constants';
import {
  buildDuplicatesCsv,
  buildHashPlan,
  buildScanResult,
  escapeCsvField,
  filterAndSortGroups,
  groupFilesBySize,
  toSelectedFiles,
  type HashOutcome,
  type SelectedFile,
} from './duplicates';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function file(id: string, size: number, name = `${id}.bin`): SelectedFile {
  return { id, size, name, path: `folder/${name}` };
}

function outcome(fileId: string, sha256: string): HashOutcome {
  return { fileId, ok: true, sha256 };
}

function analyze(files: SelectedFile[], outcomes: HashOutcome[]) {
  return buildScanResult(files, outcomes);
}

describe('大小预分组与哈希计划', () => {
  it('保留全部大小分组及组内选择顺序', () => {
    const a = file('a', 10);
    const b = file('b', 20);
    const c = file('c', 10);
    const groups = groupFilesBySize([a, b, c]);

    expect([...groups.keys()]).toEqual([10, 20]);
    expect(groups.get(10)).toEqual([a, c]);
    expect(groups.get(20)).toEqual([b]);
  });

  it('只让同大小候选进入哈希，大小唯一的文件不读取', () => {
    const sameA = file('same-a', 100);
    const sameB = file('same-b', 100);
    const unique = file('unique', 200);
    const plan = buildHashPlan([sameA, unique, sameB]);

    expect(plan.candidates.map((item) => item.id)).toEqual(['same-a', 'same-b']);
    expect(plan.oversized).toHaveLength(0);
  });

  it('同大小但超过读取上限的文件单独标记，不阻断其他候选', () => {
    const huge = file('huge', MAX_FILE_SIZE + 1);
    const anotherHuge = file('another-huge', MAX_FILE_SIZE + 1);
    const normalA = file('normal-a', 100);
    const normalB = file('normal-b', 100);
    const plan = buildHashPlan([huge, anotherHuge, normalA, normalB]);

    expect(plan.candidates.map((item) => item.id)).toEqual(['normal-a', 'normal-b']);
    expect(plan.oversized.map((item) => item.file.id)).toEqual(['huge', 'another-huge']);
    expect(plan.oversized.every((item) => item.kind === 'size-limit')).toBe(true);
  });
});

describe('重复内容分组', () => {
  it('同大小且 SHA-256 相同的文件进入同一重复组', () => {
    const files = [file('a', 100, 'one.bin'), file('b', 100, 'two.bin')];
    const result = analyze(files, [outcome('a', HASH_A), outcome('b', HASH_A)]);

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.files.map((item) => item.id)).toEqual(['a', 'b']);
    expect(result.stats.duplicateGroupCount).toBe(1);
    expect(result.stats.redundantFileCount).toBe(1);
  });

  it('同大小但不同哈希不误判为重复', () => {
    const files = [file('a', 100), file('b', 100)];
    const result = analyze(files, [outcome('a', HASH_A), outcome('b', HASH_B)]);

    expect(result.groups).toEqual([]);
    expect(result.stats.reclaimableBytes).toBe(0);
  });

  it('同名但内容不同不重复，同名且内容相同可跨路径分组', () => {
    const different = [
      { ...file('a', 10, 'same.txt'), path: 'first/same.txt' },
      { ...file('b', 20, 'same.txt'), path: 'second/same.txt' },
    ];
    const differentResult = analyze(different, [
      outcome('a', HASH_A),
      outcome('b', HASH_B),
    ]);
    expect(differentResult.groups).toHaveLength(0);

    const same = [
      { ...file('c', 10, 'same.txt'), path: 'first/same.txt' },
      { ...file('d', 10, 'same.txt'), path: 'second/same.txt' },
    ];
    const sameResult = analyze(same, [outcome('c', HASH_A), outcome('d', HASH_A)]);
    expect(sameResult.groups).toHaveLength(1);
    expect(sameResult.groups[0]?.files.map((item) => item.path)).toEqual([
      'first/same.txt',
      'second/same.txt',
    ]);
  });

  it('零字节文件使用标准空内容 SHA-256 并可分为一组', () => {
    const files = [file('empty-a', 0), file('empty-b', 0), file('other', 1)];
    const result = analyze(files, [
      outcome('empty-a', EMPTY_FILE_SHA256),
      outcome('empty-b', EMPTY_FILE_SHA256),
      outcome('other', HASH_A),
    ]);

    expect(EMPTY_FILE_SHA256).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.size).toBe(0);
    expect(result.groups[0]?.reclaimableBytes).toBe(0);
  });

  it('三份副本保留一份时，冗余两份且可释放两倍单文件大小', () => {
    const files = [file('a', 1024), file('b', 1024), file('c', 1024)];
    const result = analyze(files, [
      outcome('a', HASH_A),
      outcome('b', HASH_A),
      outcome('c', HASH_A),
    ]);

    expect(result.groups[0]?.redundantCount).toBe(2);
    expect(result.groups[0]?.reclaimableBytes).toBe(2048);
    expect(result.groups[0]?.files.map((item) => item.redundant)).toEqual([
      false,
      true,
      true,
    ]);
    expect(result.stats.redundantFileCount).toBe(2);
    expect(result.stats.reclaimableBytes).toBe(2048);
  });

  it('size 与 hash 共同作为分组键，即使测试注入相同 hash 也不合并不同大小', () => {
    const files = [file('a', 10), file('b', 10), file('c', 20), file('d', 20)];
    const result = analyze(files, [
      outcome('a', HASH_A),
      outcome('b', HASH_A),
      outcome('c', HASH_A),
      outcome('d', HASH_A),
    ]);

    expect(result.groups).toHaveLength(2);
    expect(result.groups.map((group) => group.size)).toEqual([20, 10]);
  });

  it('单个文件失败保留错误行，不影响其他重复组和统计', () => {
    const files = [file('bad', 10), file('a', 20), file('b', 20)];
    const result = analyze(files, [
      { fileId: 'bad', ok: false, error: '读取失败' },
      outcome('a', HASH_A),
      outcome('b', HASH_A),
    ]);

    expect(result.groups).toHaveLength(1);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.file.id).toBe('bad');
    expect(result.stats.readFailureCount).toBe(1);
    expect(result.stats.reclaimableBytes).toBe(20);
  });

  it('目录路径优先于文件名，缺失相对路径时退回文件名', () => {
    const selected = toSelectedFiles([
      { name: 'a.txt', size: 1, webkitRelativePath: 'root/sub/a.txt' },
      { name: 'b.txt', size: 2 },
    ]);
    expect(selected.map((item) => item.path)).toEqual([
      'root/sub/a.txt',
      'b.txt',
    ]);
  });
});

describe('筛选排序与 CSV', () => {
  it('按路径或 hash 筛选，并可按可释放空间排序', () => {
    const files = [
      file('a', 10, 'same.txt'),
      file('b', 10, 'same.txt'),
      file('c', 100, 'large.bin'),
      file('d', 100, 'large.bin'),
    ];
    const result = analyze(files, [
      outcome('a', HASH_A),
      outcome('b', HASH_A),
      outcome('c', HASH_B),
      outcome('d', HASH_B),
    ]);

    expect(filterAndSortGroups(result.groups, 'large.bin', 'reclaimable')).toHaveLength(1);
    expect(filterAndSortGroups(result.groups, HASH_A, 'reclaimable')[0]?.sha256).toBe(
      HASH_A,
    );
    expect(filterAndSortGroups(result.groups, '', 'reclaimable')[0]?.size).toBe(100);
  });

  it('转义逗号、双引号、换行和公式前缀', () => {
    expect(escapeCsvField('plain')).toBe('plain');
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('a"b')).toBe('"a""b"');
    expect(escapeCsvField('a\nb')).toBe('"a\nb"');
    expect(escapeCsvField('=1+1')).toBe("'=1+1");
    expect(escapeCsvField(true)).toBe('true');
  });

  it('CSV 包含规定列、组内全部路径及 redundant 标记，使用 CRLF', () => {
    const specialPath = 'root/a,"quoted".txt';
    const files = [
      { ...file('a', 10), path: specialPath },
      { ...file('b', 10), path: 'root/b.txt' },
    ];
    const result = analyze(files, [outcome('a', HASH_A), outcome('b', HASH_A)]);
    const csv = buildDuplicatesCsv(result.groups);

    expect(csv.startsWith('group,path,size,sha256,redundant\r\n')).toBe(true);
    expect(csv).toContain(`"${specialPath.replace(/"/g, '""')}"`);
    expect(csv).toContain(`${HASH_A},false`);
    expect(csv).toContain(`${HASH_A},true`);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(4);
  });
});
