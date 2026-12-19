import { describe, expect, it } from 'vitest';
import { buildCsvReport, buildJsonReport } from './report';
import {
  filterRefRows,
  getRowStatus,
  validateRefEntries,
  validateRefLines,
  validateOneRef,
  type RefLineResult,
} from './refValidator';

function codes(row: RefLineResult): string[] {
  return row.issues.map((issue) => issue.code);
}

function firstRow(input: string, mode: 'branch' | 'tag' | 'full' = 'branch') {
  return validateOneRef(input, mode);
}

const formatIssue = (issue: { code: string }) => issue.code;

describe('normalization and namespaces', () => {
  it('校验 branch 短名并规范化到 refs/heads，同时保留用户输入', () => {
    const row = firstRow('feature/checkout');
    expect(row).toMatchObject({
      input: 'feature/checkout',
      fullRef: 'refs/heads/feature/checkout',
      issues: [],
    });
  });

  it('校验 tag 短名并规范化到 refs/tags', () => {
    const row = firstRow('release/2026.12', 'tag');
    expect(row.fullRef).toBe('refs/tags/release/2026.12');
    expect(row.issues).toEqual([]);
  });

  it('接受以 refs/ 开头的完整 ref，不再次添加命名空间', () => {
    const row = firstRow('refs/remotes/origin/main', 'full');
    expect(row.fullRef).toBe('refs/remotes/origin/main');
    expect(row.issues).toEqual([]);
  });

  it('拒绝 full 模式下不以 refs/ 开头的输入', () => {
    const row = firstRow('heads/main', 'full');
    expect(codes(row)).toContain('invalid-full-prefix');
    expect(row.fullRef).toBeNull();
  });

  it('不自动剥离或补写 branch 输入中显式出现的 refs/heads', () => {
    const row = firstRow('refs/heads/main');
    expect(row.fullRef).toBe('refs/heads/refs/heads/main');
    expect(row.issues).toEqual([]);
  });
});

describe('syntax validation', () => {
  it.each([
    ['/feature', 'leading-slash'],
    ['feature/', 'trailing-slash'],
    ['feature//checkout', 'consecutive-slashes'],
  ] as const)('识别斜杠结构错误：%s', (input, code) => {
    expect(codes(firstRow(input))).toContain(code);
  });

  it('检查每个路径组件开头的点，而不只检查整个名称', () => {
    expect(codes(firstRow('feature/.hidden'))).toContain('dot-component');
    expect(codes(firstRow('.hidden/feature'))).toContain('dot-component');
    expect(firstRow('feature/version.1').issues).toEqual([]);
  });

  it('检查每个组件的 .lock 后缀且区分大小写', () => {
    expect(codes(firstRow('feature/index.lock'))).toContain('lock-suffix');
    expect(codes(firstRow('index.lock/sub'))).toContain('lock-suffix');
    expect(firstRow('feature/index.LOCK').issues).toEqual([]);
  });

  it('拒绝 .. 与 @{，包括不支持的 @{-1} 扩展', () => {
    expect(codes(firstRow('feature/../main'))).toContain('double-dot');
    expect(codes(firstRow('main@{1}'))).toContain('at-brace');
    expect(codes(firstRow('@{-1}'))).toContain('at-brace');
  });

  it('拒绝完整名称或任意路径组件末尾的点', () => {
    expect(codes(firstRow('release/main.'))).toContain('trailing-dot');
    expect(codes(firstRow('release./main'))).toContain('trailing-dot');
    expect(firstRow('release/main.v2').issues).not.toContain('trailing-dot');
  });

  it.each(['bad name', 'bad\tname', 'bad\u0001name', 'bad\u007fname'])(
    '拒绝空白或 ASCII 控制字符：%j',
    (input) => {
      expect(codes(firstRow(input))).toContain('whitespace-or-control');
    },
  );

  it.each(['~', '^', ':', '?', '*', '[', '\\'])('拒绝保留字符 %s', (character) => {
    expect(codes(firstRow(`feature${character}name`))).toContain('forbidden-character');
  });

  it('只拒绝恰好为单个 @ 的名称，允许名称内部的 @', () => {
    expect(codes(firstRow('@'))).toContain('single-at');
    expect(firstRow('user@feature').issues).toEqual([]);
  });

  it('稳定地一次报告多个独立错误', () => {
    const row = firstRow('//bad..name.lock/');
    expect(codes(row)).toEqual([
      'leading-slash',
      'trailing-slash',
      'consecutive-slashes',
      'double-dot',
      'lock-suffix',
    ]);
    expect(row.fullRef).toBeNull();
  });
});

describe('physical lines and summaries', () => {
  it('忽略空行和纯空白行，但保留原始行号并兼容 CRLF', () => {
    const result = validateRefLines('main\r\n\r\n  \r\nfeature/a\r\n', 'branch');
    expect(result.rows.map((row) => row.lineNumber)).toEqual([1, 4]);
    expect(result.blankLineCount).toBe(3);
    expect(result.totalCount).toBe(2);
  });

  it('不 trim 非空行的首尾空格', () => {
    const result = validateRefLines(' main \n', 'branch');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.input).toBe(' main ');
    expect(codes(result.rows[0]!)).toContain('whitespace-or-control');
  });

  it('空输入返回空结果，不产生虚构行', () => {
    const result = validateRefLines('', 'tag');
    expect(result).toMatchObject({
      rows: [],
      totalCount: 0,
      errorCount: 0,
      warningCount: 0,
      blankLineCount: 0,
    });
  });

  it('分别统计通过、无问题、错误行、含警告行及问题数', () => {
    const result = validateRefLines('main\nmain\nbad..name', 'branch');
    expect(result).toMatchObject({
      totalCount: 3,
      passedCount: 2,
      validCount: 0,
      errorCount: 1,
      warningCount: 2,
      errorIssueCount: 1,
      warningIssueCount: 2,
    });
    expect(result.rows[0]?.issues[0]).toMatchObject({
      severity: 'warning',
      code: 'duplicate-ref',
      relatedLines: [2],
    });
  });
});

describe('duplicate refs and file/directory conflicts', () => {
  it('跨 branch 与等价 full 输入识别重复完整 ref', () => {
    const result = validateRefEntries([
      { input: 'feature/x', mode: 'branch', lineNumber: 3 },
      { input: 'refs/heads/feature/x', mode: 'full', lineNumber: 8 },
    ]);
    expect(result.rows[0]?.issues[0]).toMatchObject({
      code: 'duplicate-ref',
      severity: 'warning',
      relatedLines: [8],
    });
    expect(result.rows[1]?.issues[0]).toMatchObject({
      code: 'duplicate-ref',
      relatedLines: [3],
    });
  });

  it('不同命名空间中的同名短 ref 不算重复', () => {
    const result = validateRefEntries([
      { input: 'main', mode: 'branch' },
      { input: 'main', mode: 'tag' },
      { input: 'refs/remotes/origin/main', mode: 'full' },
    ]);
    expect(result.warningIssueCount).toBe(0);
    expect(result.errorIssueCount).toBe(0);
  });

  it('识别同命名空间 foo 与 foo/bar 的双向前缀冲突并附关联行', () => {
    const result = validateRefLines('foo\nother\nfoo/bar', 'branch');
    const foo = result.rows[0]!;
    const descendant = result.rows[2]!;

    expect(foo.issues).toContainEqual(
      expect.objectContaining({
        code: 'directory-file-conflict',
        relatedRef: 'refs/heads/foo/bar',
        relatedLines: [3],
      }),
    );
    expect(descendant.issues).toContainEqual(
      expect.objectContaining({
        code: 'directory-file-conflict',
        relatedRef: 'refs/heads/foo',
        relatedLines: [1],
      }),
    );
    expect(result.errorCount).toBe(2);
    expect(result.rows[1]?.issues).toEqual([]);
  });

  it('检测多层祖先冲突，且不把普通字符串前缀误判为目录冲突', () => {
    const nested = validateRefLines('a/b\na/b/c/d\na/bc', 'tag');
    expect(codes(nested.rows[0]!)).toContain('directory-file-conflict');
    expect(codes(nested.rows[1]!)).toContain('directory-file-conflict');
    expect(codes(nested.rows[2]!)).not.toContain('directory-file-conflict');

    const similar = validateRefLines('foo\nfoobar\nfoo-bar/baz\nfoo/baz', 'branch');
    const conflicts = similar.rows.filter((row) =>
      row.issues.some((issue) => issue.code === 'directory-file-conflict'),
    );
    expect(conflicts.map((row) => row.lineNumber)).toEqual([1, 4]);
  });

  it('跨 branch/tag 命名空间不检测 foo 与 foo/bar 冲突', () => {
    const result = validateRefEntries([
      { input: 'foo', mode: 'branch' },
      { input: 'foo/bar', mode: 'tag' },
      { input: 'refs/remotes/origin/foo/baz', mode: 'full' },
    ]);
    expect(
      result.rows.flatMap((row) => row.issues.filter((issue) => issue.code === 'directory-file-conflict')),
    ).toEqual([]);
  });
});

describe('filtering and reports', () => {
  it('按状态以及输入、完整 ref、错误码和行号筛选', () => {
    const result = validateRefLines('main\nmain\nbad..name\nfeature/x', 'branch');
    expect(filterRefRows(result.rows, 'error', '').map((row) => row.lineNumber)).toEqual([3]);
    expect(filterRefRows(result.rows, 'warning', '').map((row) => row.lineNumber)).toEqual([1, 2]);
    expect(filterRefRows(result.rows, 'valid', '').map((row) => row.lineNumber)).toEqual([4]);
    expect(filterRefRows(result.rows, 'all', 'REFS/HEADS/FEATURE').map((row) => row.lineNumber)).toEqual([4]);
    expect(filterRefRows(result.rows, 'all', 'double-dot').map((row) => row.lineNumber)).toEqual([3]);
    expect(filterRefRows(result.rows, 'all', '3').map((row) => row.lineNumber)).toContain(3);
    expect(getRowStatus(result.rows[0]!)).toBe('warning');
  });

  it('JSON 报告包含摘要、行号、完整 ref、稳定 code 与格式化消息', () => {
    const result = validateRefLines('main\nmain\nbad..name', 'branch');
    const parsed = JSON.parse(buildJsonReport(result, formatIssue)) as {
      summary: { total: number; warningIssues: number };
      rows: Array<{ lineNumber: number; issues: Array<{ code: string; message: string }> }>;
    };

    expect(parsed.summary).toMatchObject({ total: 3, warningIssues: 2 });
    expect(parsed.rows[0]?.lineNumber).toBe(1);
    expect(parsed.rows[0]?.issues[0]).toMatchObject({
      code: 'duplicate-ref',
      message: 'duplicate-ref',
    });
    expect(parsed.rows[2]?.issues[0]?.code).toBe('double-dot');
  });

  it('CSV 正确转义逗号、引号和换行，并保留错误码与行号', () => {
    const result = validateRefEntries([
      { input: 'feature/x', mode: 'branch', lineNumber: 4 },
      { input: 'bad..x', mode: 'branch', lineNumber: 7 },
    ]);
    const csv = buildCsvReport(result, (issue) => `message, "${issue.code}"`);
    const lines = csv.split('\r\n');

    expect(lines[0]).toContain('line,input,mode,fullRef');
    expect(lines[1]).toContain('4,feature/x,branch,refs/heads/feature/x,valid,,,');
    expect(lines[2]).toContain('7,bad..x,branch,,error,double-dot,,"[error] double-dot:');
    expect(lines[2]?.endsWith('"[error] double-dot: message, ""double-dot"""')).toBe(true);
  });

  it('CSV 对电子表格公式起始字符做单元格保护', () => {
    const result = validateRefLines('=feature', 'branch');
    const csv = buildCsvReport(result, formatIssue);
    expect(csv).toContain("1,'=feature,branch");
  });
});
