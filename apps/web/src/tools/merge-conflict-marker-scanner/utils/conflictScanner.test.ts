import { describe, expect, it } from 'vitest';
import { buildCsvReport, buildJsonReport } from './report';
import {
  filterBlocks,
  filterIssues,
  getBlockHealth,
  scanConflictMarkers,
  splitPhysicalLines,
  type ScanIssue,
} from './conflictScanner';

function onlyFile(input: string) {
  const report = scanConflictMarkers(input);
  const file = report.files[0];
  if (!file) throw new Error('expected one file');
  return file;
}

function issueCodes(issues: readonly ScanIssue[]): string[] {
  return issues.map((issue) => issue.code);
}

describe('standard conflict blocks', () => {
  it('记录开始、分隔、结束物理行号、标签及 ours/theirs 原文', () => {
    const file = onlyFile([
      'before',
      '<<<<<<< HEAD',
      'ours one',
      'ours two',
      '=======',
      'theirs',
      '>>>>>>> feature/discount',
      'after',
    ].join('\n'));

    expect(file.status).toBe('conflict');
    expect(file.issues).toEqual([]);
    expect(file.markers).toEqual({ start: 1, separator: 1, end: 1 });
    expect(file.blocks).toHaveLength(1);

    const block = file.blocks[0]!;
    expect(block).toMatchObject({
      startLine: 2,
      separatorLine: 5,
      endLine: 7,
      rangeEndLine: 7,
      startGlobalLine: 2,
      separatorGlobalLine: 5,
      endGlobalLine: 7,
      oursLabel: 'HEAD',
      theirsLabel: 'feature/discount',
      spannedLineCount: 6,
      depth: 1,
      nested: false,
    });
    expect(block.ours).toEqual({
      startLine: 3,
      endLine: 4,
      startGlobalLine: 3,
      endGlobalLine: 4,
      lineCount: 2,
      text: 'ours one\nours two',
    });
    expect(block.theirs).toMatchObject({
      startLine: 6,
      endLine: 6,
      lineCount: 1,
      text: 'theirs',
    });
    expect(getBlockHealth(block, file.issues)).toBe('complete');
  });

  it('允许标签紧跟七个起始字符，并接受分隔行后的空白', () => {
    const file = onlyFile(
      ['<<<<<<<HEAD', 'ours', '======= \t', 'theirs', '>>>>>>>origin/main'].join('\n'),
    );
    expect(file.issues).toEqual([]);
    expect(file.blocks[0]).toMatchObject({ oursLabel: 'HEAD', theirsLabel: 'origin/main' });
  });

  it('正确表示紧邻标记的空 ours 或 theirs 区间', () => {
    const file = onlyFile(['<<<<<<< HEAD', '=======', '>>>>>>> main'].join('\n'));
    const block = file.blocks[0]!;
    expect(block.ours.lineCount).toBe(0);
    expect(block.ours.startLine).toBeNull();
    expect(block.theirs.lineCount).toBe(0);
    expect(block.theirs.text).toBe('');
  });
});

describe('multiple files and physical line numbering', () => {
  it('识别 ### file: 分隔，排除头行并保留各文件独立行号与全局行号', () => {
    const report = scanConflictMarkers([
      '### file: src/a.ts',
      '<<<<<<< HEAD',
      'a ours',
      '=======',
      'a theirs',
      '>>>>>>> main',
      '### file: src/b.ts',
      'clean line',
      '### file: src/c.ts',
      '<<<<<<< HEAD',
      'c ours',
      '>>>>>>> main',
    ].join('\n'));

    expect(report.files.map((file) => file.path)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/c.ts',
    ]);
    expect(report.files[0]).toMatchObject({
      lineCount: 5,
      firstGlobalLine: 2,
      lastGlobalLine: 6,
      blockCount: 1,
    });
    expect(report.files[0]!.blocks[0]).toMatchObject({
      startLine: 1,
      startGlobalLine: 2,
      separatorLine: 3,
      separatorGlobalLine: 4,
      endLine: 5,
      endGlobalLine: 6,
    });
    expect(report.files[1]).toMatchObject({ status: 'clean', lineCount: 1 });
    expect(report.files[2]).toMatchObject({ status: 'error', blockCount: 1 });
    expect(report.files[2]!.blocks[0]).toMatchObject({
      startLine: 1,
      startGlobalLine: 10,
      endLine: 3,
      endGlobalLine: 12,
    });
    expect(report.summary).toMatchObject({
      fileCount: 3,
      filesWithConflicts: 2,
      filesWithErrors: 1,
      blockCount: 2,
      completeBlockCount: 1,
      errorIssueCount: 1,
      markerCount: 5,
    });
  });

  it('保留第一个文件头之前的非空内容为未命名文件，忽略纯空白前言', () => {
    const withPreamble = scanConflictMarkers(
      ['pasted first', '### file: a.txt', 'a'].join('\n'),
    );
    expect(withPreamble.files.map((file) => file.path)).toEqual([
      '(untitled)',
      'a.txt',
    ]);
    expect(withPreamble.files[0]!.firstGlobalLine).toBe(1);

    const blankPreamble = scanConflictMarkers(
      ['', '   ', '### file: a.txt', 'a'].join('\n'),
    );
    expect(blankPreamble.files).toHaveLength(1);
    expect(blankPreamble.files[0]!.path).toBe('a.txt');
  });

  it('前一文件异常不会中断后续文件扫描', () => {
    const report = scanConflictMarkers([
      '### file: broken.txt',
      '>>>>>>> stray',
      '<<<<<<< HEAD',
      'no end',
      '### file: healthy.txt',
      '<<<<<<< HEAD',
      'ours',
      '=======',
      'theirs',
      '>>>>>>> main',
    ].join('\n'));

    expect(report.files).toHaveLength(2);
    expect(report.files[0]!.status).toBe('error');
    expect(report.files[0]!.unclosedBlockCount).toBe(1);
    expect(report.files[1]!.blocks).toHaveLength(1);
    expect(report.files[1]!.issues).toEqual([]);
  });

  it('允许重复路径，以文件序号区分而不合并内容', () => {
    const report = scanConflictMarkers(
      ['### file: same.txt', 'one', '### file: same.txt', 'two'].join('\n'),
    );
    expect(report.files.map((file) => file.index)).toEqual([0, 1]);
    expect(report.files.map((file) => file.lineCount)).toEqual([1, 1]);
  });
});

describe('nesting and malformed state transitions', () => {
  it('识别嵌套块、记录深度，并把嵌套错误关联到外层块', () => {
    const file = onlyFile([
      '<<<<<<< HEAD outer',
      'outer ours',
      '<<<<<<< origin/inner',
      'inner ours',
      '=======',
      'inner theirs',
      '>>>>>>> origin/inner',
      '=======',
      'outer theirs',
      '>>>>>>> feature',
    ].join('\n'));

    expect(file.blocks).toHaveLength(2);
    const [outer, inner] = file.blocks;
    expect(outer).toMatchObject({ depth: 1, nested: false, startLine: 1, separatorLine: 8 });
    expect(inner).toMatchObject({ depth: 2, nested: true, startLine: 3, separatorLine: 5 });
    expect(outer!.ours.text).toContain('<<<<<<< origin/inner');
    expect(outer!.ours.text).toContain('inner theirs');
    expect(outer!.theirs.text).toBe('outer theirs');
    expect(issueCodes(file.issues)).toEqual(['nested-start']);
    expect(file.issues[0]).toMatchObject({ line: 3, blockId: outer!.id, relatedLine: 1 });
    expect(getBlockHealth(outer!, file.issues)).toBe('error');
    expect(getBlockHealth(inner!, file.issues)).toBe('complete');
    expect(file.unclosedBlockCount).toBe(0);
    expect(file.nestedBlockCount).toBe(1);
  });

  it('诊断缺失分隔、未闭合、多余结束和孤立分隔', () => {
    const file = onlyFile([
      '<<<<<<< HEAD',
      'ours',
      '>>>>>>> main',
      '>>>>>>> stray',
      '=======',
      '<<<<<<< HEAD',
      'ours two',
    ].join('\n'));

    expect(file.blocks).toHaveLength(2);
    expect(file.blocks[0]).toMatchObject({
      startLine: 1,
      separatorLine: null,
      endLine: 3,
      ours: { text: 'ours' },
      theirs: { text: '', lineCount: 0 },
    });
    expect(file.blocks[1]).toMatchObject({
      startLine: 6,
      separatorLine: null,
      endLine: null,
      rangeEndLine: 7,
      ours: { text: 'ours two' },
    });
    expect(file.issues.map((issue) => [issue.line, issue.code])).toEqual([
      [3, 'missing-separator'],
      [4, 'unexpected-end'],
      [5, 'unexpected-separator'],
      [6, 'missing-separator'],
      [6, 'unclosed-block'],
    ]);
    expect(file.unclosedBlockCount).toBe(1);
    expect(file.status).toBe('error');
  });

  it('重复分隔只保留第一次作为 ours/theirs 边界并报告错误', () => {
    const file = onlyFile([
      '<<<<<<< HEAD',
      'ours',
      '=======',
      'theirs',
      '=======',
      'still theirs',
      '>>>>>>> main',
    ].join('\n'));

    expect(file.blocks[0]!.separatorLine).toBe(3);
    expect(file.blocks[0]!.theirs.text).toBe('theirs\n=======\nstill theirs');
    expect(issueCodes(file.issues)).toEqual(['duplicate-separator']);
    expect(file.issues[0]!.line).toBe(5);
  });
});

describe('line endings and binary handling', () => {
  it('兼容 CRLF，且不把末尾换行算成额外空行', () => {
    const text = '<<<<<<< HEAD\r\nours\r\n=======\r\ntheirs\r\n>>>>>>> main\r\n';
    expect(splitPhysicalLines(text)).toHaveLength(5);
    const file = onlyFile(text);
    expect(file.lineCount).toBe(5);
    expect(file.newlineCounts).toEqual({ lf: 0, crlf: 5, cr: 0 });
    expect(file.mixedNewlines).toBe(false);
    expect(file.blocks[0]).toMatchObject({ startLine: 1, endLine: 5 });
    expect(file.blocks[0]!.ours.text).toBe('ours');
  });

  it('兼容单独 CR 换行', () => {
    const file = onlyFile('<<<<<<< HEAD\rours\r=======\rtheirs\r>>>>>>> main');
    expect(file.lineCount).toBe(5);
    expect(file.newlineCounts.cr).toBe(4);
    expect(file.blocks).toHaveLength(1);
    expect(file.issues).toEqual([]);
  });

  it('诊断同一文件混用 LF 与 CRLF，同时保留正确行号', () => {
    const file = onlyFile(
      'a\r\n<<<<<<< HEAD\nours\r\n=======\r\ntheirs\n>>>>>>> main',
    );
    expect(file.newlineCounts).toEqual({ lf: 2, crlf: 3, cr: 0 });
    expect(file.mixedNewlines).toBe(true);
    expect(file.blocks[0]!.startLine).toBe(2);
    expect(file.blocks[0]!.endLine).toBe(6);
    expect(file.issues).toHaveLength(1);
    expect(file.issues[0]).toMatchObject({ code: 'mixed-newlines', line: 2, severity: 'warning' });
  });

  it('疑似二进制文件跳过状态机并给出独立状态', () => {
    const file = onlyFile('<<<<<<< HEAD\nours\0data\n>>>>>>> main');
    expect(file.binary).toBe(true);
    expect(file.status).toBe('binary');
    expect(file.blocks).toHaveLength(0);
    expect(file.markers.start).toBe(0);
    expect(issueCodes(file.issues)).toEqual(['binary-file']);
  });
});

describe('false-positive boundaries', () => {
  it.each([
    ['  <<<<<<< HEAD', 'suspect-marker'],
    ['\t>>>>>>> main', 'suspect-marker'],
    ['<<<<<< HEAD', 'suspect-marker'],
    ['<<<<<<<< HEAD', 'suspect-marker'],
    ['========', 'suspect-marker'],
    ['======= // diff3 label', 'suspect-marker'],
    ['>>>>>> main', 'suspect-marker'],
    ["const s = '<<<<<<< HEAD';", 'suspect-marker'],
    ['not a line start >>>>>>>', 'suspect-marker'],
  ])('不把相似行静默当作标准标记：%j', (line, code) => {
    const file = onlyFile(line);
    expect(file.blocks).toHaveLength(0);
    expect(file.markers.start + file.markers.separator + file.markers.end).toBe(0);
    expect(file.issues).toHaveLength(1);
    expect(file.issues[0]!.code).toBe(code);
  });

  it('恰好七个等号但不在块内时给出孤立分隔诊断而非建立块', () => {
    const file = onlyFile('=======\n');
    expect(file.blocks).toHaveLength(0);
    expect(file.markers.separator).toBe(1);
    expect(issueCodes(file.issues)).toEqual(['unexpected-separator']);
  });

  it('不把普通代码、缩进代码或普通 Markdown 横线标记为疑似冲突', () => {
    const file = onlyFile([
      'const equality = a === b;',
      '    indentedCode();',
      '-------',
      '***',
      'Markdown ======',
      'normal text',
    ].join('\n'));
    expect(file.issues).toEqual([]);
    expect(file.status).toBe('clean');
  });
});

describe('empty states, filtering and reports', () => {
  it('区分完全空输入、空文件、纯空白文件与无冲突文本', () => {
    const emptyInput = scanConflictMarkers('');
    expect(emptyInput.inputEmpty).toBe(true);
    expect(emptyInput.files).toEqual([]);
    expect(emptyInput.summary.fileCount).toBe(0);

    const namedEmpty = scanConflictMarkers('### file: empty.txt');
    expect(namedEmpty.files[0]).toMatchObject({ status: 'empty', lineCount: 0 });

    const blank = onlyFile('   \n\t\n');
    expect(blank.status).toBe('blank');
    expect(blank.lineCount).toBe(2);

    const clean = onlyFile('hello\nworld');
    expect(clean.status).toBe('clean');
    expect(clean.blocks).toHaveLength(0);
    expect(clean.issues).toEqual([]);
  });

  it('按文件、块健康状态和内容搜索过滤，不修改原报告', () => {
    const report = scanConflictMarkers([
      '### file: good.txt',
      '<<<<<<< HEAD',
      'alpha unique',
      '=======',
      'theirs',
      '>>>>>>> main',
      '### file: broken.txt',
      '<<<<<<< HEAD',
      'beta unique',
    ].join('\n'));

    expect(filterBlocks(report, { fileIndex: 0 })).toHaveLength(1);
    expect(filterBlocks(report, { fileIndex: 1 })[0]!.filePath).toBe('broken.txt');
    expect(filterBlocks(report, { blockStatus: 'error' })).toHaveLength(1);
    expect(filterBlocks(report, { blockStatus: 'complete' })).toHaveLength(1);
    expect(filterBlocks(report, { query: 'ALPHA' })[0]!.ours.text).toBe('alpha unique');
    expect(filterBlocks(report, { query: 'no-such-text' })).toEqual([]);
    expect(filterIssues(report, { fileIndex: 0 })).toEqual([]);
    expect(filterIssues(report, { query: 'unclosed' })).toHaveLength(1);
    expect(report.files[1]!.issues).toHaveLength(2);
  });

  it('JSON 保留完整报告，CSV 包含全部文件、块、孤立诊断与双侧内容', () => {
    const report = scanConflictMarkers([
      '### file: =formula.txt',
      '<<<<<<< HEAD',
      '=1+1',
      '=======',
      '"theirs"',
      '>>>>>>> main',
      '### file: clean.txt',
      'ok',
      '### file: orphan.txt',
      '>>>>>>> stray',
    ].join('\n'));

    expect(JSON.parse(buildJsonReport(report))).toEqual(report);

    const csv = buildCsvReport(report);
    expect(csv).toContain('recordType,fileIndex,filePath');
    expect(csv).toContain("block,0,'=formula.txt");
    expect(csv).toContain('file,1,clean.txt');
    expect(csv).toContain('issue,2,orphan.txt');
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"""theirs"""');
    expect(csv.split('\r\n').length).toBe(1 + 3 + 1 + 1);
  });
});
