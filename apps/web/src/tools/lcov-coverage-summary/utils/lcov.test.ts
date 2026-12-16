import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  buildFileRows,
  buildJsonExport,
  buildMarkdownExport,
  filterFiles,
  formatPercent,
  isLowCoverage,
  parseLcov,
  sortFiles,
  validateThreshold,
} from './lcov';

const DERIVED_ONLY = `TN:derived
SF:src/only.ts
DA:1,4
DA:2,0
DA:2,0
DA:3,9
BRDA:1,0,0,2
BRDA:1,0,1,-
BRDA:4,2,7,0
FN:1,alpha
FN:5,beta
FNDA:0,alpha
FNDA:2,beta
end_of_record
`;

const EMPTY_METRICS = `SF:src/empty.ts
DA:1,0
end_of_record
SF:src/no-objects.ts
LF:0
LH:0
BRF:0
BRH:0
FNF:0
FNH:0
end_of_record
`;

describe('parseLcov 汇总与推导', () => {
  it('解析双 SF 示例的 TN、汇总字段和明细，总体按 hit/found 求和', () => {
    const report = parseLcov(DEFAULT_SAMPLE_INPUT);
    expect(report.testName).toBe('demo-service');
    expect(report.files).toHaveLength(2);
    expect(report.files[0]).toMatchObject({
      path: 'src/math.ts',
      lines: { found: 4, hit: 2, percent: 50 },
      branches: { found: 3, hit: 1 },
      functions: { found: 2, hit: 1 },
    });
    expect(report.files[1]).toMatchObject({
      path: 'src/logger.ts',
      lines: { found: 2, hit: 2 },
      branches: { found: 2, hit: 1 },
      functions: { found: 1, hit: 1 },
    });
    expect(report.lines).toMatchObject({ found: 6, hit: 4 });
    expect(report.branches.found).toBe(5);
    expect(report.branches.hit).toBe(2);
    expect(report.functions).toMatchObject({ found: 3, hit: 2 });
    expect(report.functions.percent).toBeCloseTo((2 / 3) * 100);
  });

  it('LF/LH、BRF/BRH、FNF/FNH 缺失时分别由 DA、BRDA、FN/FNDA 推导', () => {
    const file = parseLcov(DERIVED_ONLY).files[0]!;
    expect(file.lines).toMatchObject({ found: 3, hit: 2 });
    expect(file.branches).toMatchObject({ found: 3, hit: 1 });
    expect(file.functions).toMatchObject({ found: 2, hit: 1 });
    expect(file.functionDetails).toEqual([
      { name: 'alpha', line: 1, hits: 0, covered: false },
      { name: 'beta', line: 5, hits: 2, covered: true },
    ]);
  });

  it('显式汇总值优先于明细推导，即使 DA 与汇总不一致', () => {
    const report = parseLcov(`SF:a.ts
DA:1,1
DA:2,0
LF:10
LH:8
BRF:4
BRH:3
FNF:5
FNH:4
end_of_record
`);
    expect(report.files[0]!.lines).toMatchObject({ found: 10, hit: 8 });
    expect(report.files[0]!.branches).toMatchObject({ found: 4, hit: 3 });
    expect(report.files[0]!.functions).toMatchObject({ found: 5, hit: 4 });
    expect(report.files[0]!.uncoveredLines).toEqual([{ line: 2, hits: 0 }]);
  });

  it('没有覆盖对象时 percent 为 null，而不是 NaN、Infinity 或 100%', () => {
    const report = parseLcov(EMPTY_METRICS);
    expect(report.files[0]!.lines).toMatchObject({ found: 1, hit: 0, percent: 0 });
    expect(report.files[0]!.branches.percent).toBeNull();
    expect(report.files[0]!.functions.percent).toBeNull();
    expect(report.files[1]!.lines).toMatchObject({ found: 0, hit: 0, percent: null });
    expect(report.lines.found).toBe(1);
    expect(formatPercent(report.files[1]!.lines.percent)).toBe('—');
  });
});

describe('未覆盖行、分支与函数明细', () => {
  it('未覆盖行只包含累计执行次数为 0 的行，重复 DA 会合并', () => {
    const file = parseLcov(DERIVED_ONLY).files[0]!;
    expect(file.uncoveredLines).toEqual([{ line: 2, hits: 0 }]);
    expect(file.uncoveredLines.map((item) => item.line)).not.toContain(1);
    expect(file.uncoveredLines.map((item) => item.line)).not.toContain(3);
  });

  it('未覆盖分支只包含 taken 为 - 或 0 的记录，并保留行号、block 和 branch', () => {
    const file = parseLcov(DEFAULT_SAMPLE_INPUT).files[0]!;
    expect(file.uncoveredBranches).toEqual([
      { line: 3, block: 0, branch: 1, taken: '0' },
      { line: 6, block: 0, branch: 0, taken: '-' },
    ]);
    expect(parseLcov(DERIVED_ONLY).files[0]!.uncoveredBranches).toEqual([
      { line: 1, block: 0, branch: 1, taken: '-' },
      { line: 4, block: 2, branch: 7, taken: '0' },
    ]);
  });

  it('FN/FNDA 保留函数名、定义行和执行次数；逗号后的函数名不被截断', () => {
    const file = parseLcov(`SF:a.ts
FN:10,factory, create
FNDA:0,factory, create
FN:12,run
FNDA:7,run
end_of_record
`).files[0]!;
    expect(file.functionDetails).toEqual([
      { name: 'factory, create', line: 10, hits: 0, covered: false },
      { name: 'run', line: 12, hits: 7, covered: true },
    ]);
  });
});

describe('错误边界与未知标签', () => {
  it('缺少 SF 的记录段报告起始行号', () => {
    expect(() => parseLcov('TN:x\nLF:1\nLH:0\nend_of_record\n')).toThrow(/第 2 行.*LF.*SF/);
    expect(() => parseLcov('TN:x\nUNKNOWN:y\nend_of_record\n')).toThrow(/第 1 行.*缺少 SF/);
    expect(() => parseLcov('\n\nUNKNOWN:x\nend_of_record\n')).toThrow(/第 4 行.*缺少 SF/);
  });

  it.each([
    ['SF:a.ts\nDA:1\nend_of_record', /第 2 行.*DA.*字段/],
    ['SF:a.ts\nBRDA:1,0,0\nend_of_record', /第 2 行.*BRDA.*字段/],
    ['SF:a.ts\nFNDA:-1,fn\nend_of_record', /第 2 行.*非负整数/],
    ['SF:a.ts\nLF:1.5\nend_of_record', /第 2 行.*LF.*非负整数/],
    ['SF:a.ts\nLH:abc\nend_of_record', /第 2 行.*LH.*非负整数/],
    ['SF:a.ts\nBRDA:1,0,0,sometimes\nend_of_record', /第 2 行.*taken/],
    ['SF:a.ts\nSF:b.ts\nend_of_record', /第 2 行.*多个 SF/],
    ['SF:\nend_of_record', /第 1 行.*SF.*路径/],
  ])('已知畸形记录给出准确行号与原因：%s', (input, expected) => {
    expect(() => parseLcov(input)).toThrow(expected);
  });

  it('未知标签被忽略，但没有任何有效 SF 时明确报错', () => {
    const report = parseLcov(`SF:a.ts
FUTURE_TAG:whatever:with:colons
VERSF:1.0
DA:1,0
end_of_record
`);
    expect(report.files).toHaveLength(1);
    expect(() => parseLcov('SF:b.ts\nDA:1,1\nend_of_record\nAFTER_RECORD:x\n')).not.toThrow();
    expect(() => parseLcov('TN:only\nUNKNOWN:x\nend_of_record\n')).toThrow(/缺少 SF/);
    expect(() => parseLcov('UNKNOWN:x\n')).toThrow(/SF/);
    expect(() => parseLcov('   \n')).toThrow(/未找到任何有效 SF/);
  });
});

describe('阈值、筛选与排序', () => {
  const report = parseLcov(DEFAULT_SAMPLE_INPUT);

  it('阈值变化立即改变低覆盖标记；恰好等于阈值不算低于', () => {
    expect(isLowCoverage(report.files[0]!, 80)).toBe(true);
    expect(isLowCoverage(report.files[1]!, 80)).toBe(false);
    expect(isLowCoverage(report.files[0]!, 50)).toBe(false);
    expect(buildFileRows(report.files, 50).map((file) => file.lowCoverage)).toEqual([false, false]);
    expect(buildFileRows(report.files, 50.0001).map((file) => file.lowCoverage)).toEqual([true, false]);
    expect(() => validateThreshold(-1)).toThrow(/0 到 100/);
    expect(() => validateThreshold(101)).toThrow(/0 到 100/);
    expect(() => validateThreshold(Number.NaN)).toThrow(/0 到 100/);
  });

  it('低覆盖默认按行覆盖率升序，可切换分支排序和文件名排序', () => {
    const sorted = sortFiles(report.files, 'line-asc');
    expect(sorted.map((file) => file.path)).toEqual(['src/math.ts', 'src/logger.ts']);
    const branchSorted = sortFiles(report.files, 'branch-asc');
    expect(branchSorted.map((file) => file.path)).toEqual(['src/math.ts', 'src/logger.ts']);
    expect(sortFiles(report.files, 'name').map((file) => file.path)).toEqual([
      'src/logger.ts',
      'src/math.ts',
    ]);
  });

  it('文件名筛选为大小写不敏感的子串匹配，筛选后仍可排序和标记', () => {
    expect(filterFiles(report.files, 'MATH').map((file) => file.path)).toEqual(['src/math.ts']);
    expect(filterFiles(report.files, ' no-match ')).toEqual([]);
    const rows = buildFileRows(report.files, 60, 'logger', 'name');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ path: 'src/logger.ts', lowCoverage: false });
  });

  it('无行对象的文件排序时置于末尾，且不会被误标为低覆盖', () => {
    const files = parseLcov(EMPTY_METRICS).files;
    const rows = buildFileRows(files, 80, '', 'line-asc');
    expect(rows.map((file) => file.path)).toEqual(['src/empty.ts', 'src/no-objects.ts']);
    expect(rows.find((file) => file.path === 'src/no-objects.ts')?.lowCoverage).toBe(false);
  });
});

describe('JSON 与 Markdown 导出', () => {
  it('JSON 可重新解析，且总体、逐文件计数、阈值和未覆盖明细与当前报告一致', () => {
    const report = parseLcov(DEFAULT_SAMPLE_INPUT);
    const exported = buildJsonExport(report, 75);
    const data = JSON.parse(exported);
    expect(data.threshold).toEqual({ line: 75 });
    expect(data.totals.lines).toEqual(report.lines);
    expect(data.files).toHaveLength(2);
    expect(data.files[0]).toMatchObject({
      path: 'src/math.ts',
      lowCoverage: true,
      lines: report.files[0]!.lines,
      uncoveredLines: [{ line: 6, hits: 0 }, { line: 7, hits: 0 }],
    });
    expect(data.files[0].uncoveredBranches).toHaveLength(2);
    expect(data.files[0].functionDetails).toHaveLength(2);
    expect(data.files[1].lowCoverage).toBe(false);
  });

  it('Markdown 包含总体/文件摘要表、阈值及未覆盖行、分支和函数信息', () => {
    const report = parseLcov(DEFAULT_SAMPLE_INPUT);
    const markdown = buildMarkdownExport(report, 80);
    expect(markdown).toContain('# LCOV 覆盖率摘要');
    expect(markdown).toContain('行覆盖率阈值：80.00%');
    expect(markdown).toContain('| 行 | 4 / 6 | 66.67% |');
    expect(markdown).toContain('src/math.ts');
    expect(markdown).toContain('未覆盖行（2）：6, 7');
    expect(markdown).toContain('行 3 / block 0 / branch 1');
    expect(markdown).toContain('行 6 / block 0 / branch 0');
    expect(markdown).toContain('| divide | 6 | 0 | 未覆盖 |');
    expect(markdown).toContain('低于阈值');
  });

  it('导出可使用当前筛选后的文件子集，但仍保留总体汇总', () => {
    const report = parseLcov(DEFAULT_SAMPLE_INPUT);
    const subset = filterFiles(report.files, 'logger');
    const json = JSON.parse(buildJsonExport(report, 80, subset));
    expect(json.files.map((file: { path: string }) => file.path)).toEqual(['src/logger.ts']);
    expect(json.totals.lines.found).toBe(6);
    const markdown = buildMarkdownExport(report, 80, subset);
    expect(markdown).toContain('src/logger.ts');
    expect(markdown).not.toContain('### src/math.ts');
  });
});
