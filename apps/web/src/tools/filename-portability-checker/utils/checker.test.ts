import { describe, expect, it } from 'vitest';
import {
  analyzeFilenamePaths,
  createReportText,
  filterIssues,
  issuesToCsv,
  MAX_SEGMENT_LENGTH,
} from './checker';

function rulesAtLine(input: string, line: number): string[] {
  return analyzeFilenamePaths(input).issues
    .filter((issue) => issue.line === line)
    .map((issue) => issue.rule);
}

describe('analyzeFilenamePaths Windows rules', () => {
  it('allows forward and backward path separators while rejecting illegal characters inside segments', () => {
    const valid = analyzeFilenamePaths('src/components\\Button.tsx');
    expect(valid.issues).toHaveLength(0);
    expect(valid.stats.illegalPaths).toBe(0);

    const result = analyzeFilenamePaths('folder/a<b>c:d"e|f?g*h.txt');
    expect(rulesAtLine('folder/a<b>c:d"e|f?g*h.txt', 1)).toContain(
      'windows-invalid-character',
    );
    expect(result.stats.errors).toBe(1);
    expect(result.stats.illegalPaths).toBe(1);
  });

  it('reports C0 control characters including tab and NUL', () => {
    const input = 'bad\tname\0.txt';
    const result = analyzeFilenamePaths(input);
    expect(result.issues.find((issue) => issue.rule === 'control-character')?.locations[0]).toContain(
      '列 4',
    );
    expect(result.stats.illegalPaths).toBe(1);
  });

  it('matches reserved device names before the extension and ignores harmless prefixes', () => {
    const input = [
      'CON',
      'con.txt',
      'COM9.dat',
      'lpt1.log',
      'console.txt',
      'COM10.txt',
      'src/AUX.tar.gz',
    ].join('\n');
    const result = analyzeFilenamePaths(input);
    const reservedLines = result.issues
      .filter((issue) => issue.rule === 'windows-reserved-device-name')
      .map((issue) => issue.line);

    expect(reservedLines).toEqual([1, 2, 3, 4, 7]);
    expect(result.stats.errors).toBe(5);
  });

  it('reports trailing dots and spaces but accepts dotfiles such as .env', () => {
    const invalidInput = 'folder./file.txt\nfile.txt \nfile.';
    const result = analyzeFilenamePaths(invalidInput);
    expect(
      result.issues.filter((issue) => issue.rule === 'trailing-dot-or-space'),
    ).toHaveLength(3);

    const dotfiles = analyzeFilenamePaths('.env\n.config/.env.local');
    expect(dotfiles.issues).toHaveLength(0);
  });

  it('checks segment length in UTF-16 code units and gives a conservative full-path warning', () => {
    const segmentAtLimit = `${'a'.repeat(MAX_SEGMENT_LENGTH - 4)}.txt`;
    expect(analyzeFilenamePaths(segmentAtLimit).stats.errors).toBe(0);

    const longSegment = analyzeFilenamePaths('a'.repeat(MAX_SEGMENT_LENGTH + 1));
    expect(longSegment.issues.some((issue) => issue.rule === 'segment-too-long')).toBe(true);

    const longPathInput = `${'a'.repeat(120)}/${'b'.repeat(120)}/${'c'.repeat(45)}`;
    const longPath = analyzeFilenamePaths(longPathInput);
    expect(longPathInput.length).toBeGreaterThan(260);
    expect(longPath.issues.some((issue) => issue.rule === 'long-full-path')).toBe(true);
    expect(longPath.issues.some((issue) => issue.rule === 'segment-too-long')).toBe(false);
  });

  it('warns for absolute paths, drive prefixes, and dot or dot-dot segments', () => {
    const input = ['/etc/passwd', 'C:\\temp\\a.txt', '../secret.txt', './local.txt'].join('\n');
    const result = analyzeFilenamePaths(input);

    expect(result.issues.filter((issue) => issue.rule === 'absolute-or-drive-path')).toHaveLength(2);
    expect(result.issues.filter((issue) => issue.rule === 'dot-or-dotdot-segment')).toHaveLength(2);
    expect(result.stats.illegalPaths).toBe(1);
  });
});

describe('analyzeFilenamePaths duplicates and conflicts', () => {
  it('reports repeated identical paths separately from conflicts', () => {
    const result = analyzeFilenamePaths('a.txt\na.txt');
    expect(result.stats.duplicatePaths).toBe(1);
    expect(result.issues.some((issue) => issue.rule === 'exact-duplicate')).toBe(true);
    expect(result.stats.caseConflictGroups).toBe(0);
    expect(result.stats.conflictGroups).toBe(0);
  });

  it('detects case-folded full-path collisions in the same directory', () => {
    const result = analyzeFilenamePaths('src/Readme.md\nsrc/readme.MD');
    expect(result.stats.caseConflictGroups).toBe(1);
    expect(result.stats.conflictGroups).toBe(1);

    const group = result.conflictGroups[0];
    expect(group).toBeDefined();
    if (!group) {
      throw new Error('Expected a case conflict group');
    }
    expect(group.kind).toBe('case');
    expect(group.directory).toBe('src');
    expect(group.canonicalKey).toBe('src/readme.md');
    expect(group.members.map((member) => member.line)).toEqual([1, 2]);
    expect(result.issues.filter((issue) => issue.rule === 'case-conflict')).toHaveLength(2);
  });

  it('does not report case collisions across different directories', () => {
    const result = analyzeFilenamePaths('src/A.txt\ndocs/a.txt\nsrc/inner/A.txt');
    expect(result.conflictGroups).toHaveLength(0);
  });

  it('does not mistake separator-only spelling differences for case or Unicode conflicts', () => {
    const result = analyzeFilenamePaths('src/café.txt\\assets\nsrc/café.txt/assets');
    expect(result.stats.caseConflictGroups).toBe(0);
    expect(result.stats.unicodeConflictGroups).toBe(0);
    expect(result.issues.some((issue) => issue.conflict)).toBe(false);
  });

  it('detects NFC/NFD collisions and does not confuse different directories', () => {
    const nfcPath = 'caf\u00e9.txt';
    const nfdPath = 'cafe\u0301.txt';
    const result = analyzeFilenamePaths(`${nfcPath}\n${nfdPath}`);

    expect(result.normalizationSupported).toBe(true);
    expect(result.stats.unicodeConflictGroups).toBe(1);
    const group = result.conflictGroups[0];
    expect(group).toBeDefined();
    if (!group) {
      throw new Error('Expected a Unicode conflict group');
    }
    expect(group).toMatchObject({
      kind: 'unicode',
      canonicalKey: nfcPath,
      directory: '.',
    });
    expect(result.issues.every((issue) => issue.conflict?.canonicalKey === nfcPath)).toBe(true);

    const differentDirectories = analyzeFilenamePaths(`a/${nfcPath}\nb/${nfdPath}`);
    expect(differentDirectories.conflictGroups).toHaveLength(0);
  });
});

describe('input parsing, statistics and reports', () => {
  it('normalizes CRLF and counts internal blank lines without inventing a trailing blank line', () => {
    const result = analyzeFilenamePaths('a.txt\r\n\r\nb.txt\r\n');
    expect(result.entries.map((entry) => entry.path)).toEqual(['a.txt', '', 'b.txt']);
    expect(result.stats.totalLines).toBe(3);
    expect(result.stats.totalPaths).toBe(2);
    expect(result.stats.blankLines).toBe(1);
    expect(result.issues.map((issue) => issue.rule)).toEqual(['empty-line']);
  });

  it('handles empty input and a single newline', () => {
    const empty = analyzeFilenamePaths('');
    expect(empty.entries).toEqual([]);
    expect(empty.issues).toEqual([]);
    expect(empty.stats).toMatchObject({
      totalLines: 0,
      totalPaths: 0,
      errors: 0,
      warnings: 0,
      conflictGroups: 0,
      illegalPaths: 0,
    });

    const newline = analyzeFilenamePaths('\n');
    expect(newline.stats.totalLines).toBe(1);
    expect(newline.stats.blankLines).toBe(1);
  });

  it('computes aggregate statistics and supports filtered text and CSV reports', () => {
    const input = [
      'A.txt',
      'A.txt',
      'CON.txt',
      '',
      'caf\u00e9.txt',
      'cafe\u0301.txt',
    ].join('\n');
    const result = analyzeFilenamePaths(input);

    expect(result.stats).toMatchObject({
      totalLines: 6,
      totalPaths: 5,
      total: 5,
      blankLines: 1,
      errors: 1,
      warnings: 4,
      issueCount: 5,
      illegalPaths: 1,
      conflictGroups: 1,
      unicodeConflictGroups: 1,
      duplicatePaths: 1,
    });

    const conflicts = filterIssues(result.issues, 'conflict', '');
    expect(conflicts).toHaveLength(2);
    expect(filterIssues(result.issues, 'error', '')).toHaveLength(1);
    expect(filterIssues(result.issues, 'warning', '')).toHaveLength(4);
    expect(filterIssues(result.issues, 'all', 'canonical')).toHaveLength(2);
    expect(filterIssues(result.issues, 'all', 'CON.txt')).toHaveLength(1);

    const report = createReportText(result, conflicts);
    expect(report).toContain('错误：1；警告：4；冲突组：1；非法路径：1');
    expect(report).toContain('报告问题：2 条');
    expect(report).toContain('规范键');

    const csv = issuesToCsv(conflicts);
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(csv).toContain('conflict_kind');
    expect(csv).toContain('unicode');
  });
});
