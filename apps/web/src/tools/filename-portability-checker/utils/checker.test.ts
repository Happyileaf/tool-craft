import { describe, expect, it } from 'vitest';
import {
  MAX_INPUT_LINES,
  MAX_SEGMENT_LENGTH,
  WINDOWS_MAX_PATH_LENGTH,
  checkPortablePaths,
  type IssueCode,
} from './checker';

function codes(input: string, options?: Parameters<typeof checkPortablePaths>[1]): IssueCode[] {
  return checkPortablePaths(input, options).issues.map((issue) => issue.code);
}

function issuesFor(
  input: string,
  code: IssueCode,
  options?: Parameters<typeof checkPortablePaths>[1],
) {
  return checkPortablePaths(input, options).issues.filter((issue) => issue.code === code);
}

describe('Windows 字符、设备名与路径段规则', () => {
  it.each(['<', '>', ':', '"', '|', '?', '*'])('报告路径段非法字符 %s', (character) => {
    const result = checkPortablePaths(`folder/file${character}name.txt`);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ line: 1, code: 'invalid-character', severity: 'error' }),
    );
  });

  it('不把 / 和 \\ 分隔符误报为非法字符', () => {
    const result = checkPortablePaths('folder\\sub/file name.txt');
    expect(codes('folder\\sub/file name.txt')).not.toContain('invalid-character');
    expect(result.issues).toEqual([]);
  });

  it('识别保留设备名的大小写与任意扩展名，并检查目录段', () => {
    const input = ['CON', 'prn.txt', 'AUX.tar.gz', 'NUL', 'com1', 'LPT9.log', 'folder/COM2.txt/file.txt'].join('\n');
    const reserved = issuesFor(input, 'reserved-name');
    expect(reserved).toHaveLength(7);
    expect(reserved.map((issue) => issue.line)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(codes('CONSOLE.txt\nCOM0.txt\nCOM10.txt\nLPT0.txt')).not.toContain('reserved-name');
  });

  it('报告路径段结尾点或空格，但不检查 . 与 .. 路径段', () => {
    const input = 'folder./file.txt \n..\n.\nnormal...txt';
    const trailing = issuesFor(input, 'trailing-dot-or-space');
    expect(trailing).toHaveLength(2);
    expect(trailing.map((issue) => issue.line)).toEqual([1, 1]);
    expect(codes('..\n.\nnormal...txt')).not.toContain('trailing-dot-or-space');
  });

  it('报告 ASCII 控制字符并保留原始行号', () => {
    const result = checkPortablePaths('ok.txt\nfolder/bad\tname.txt\nDEL\u007f.txt');
    const controls = result.issues.filter((issue) => issue.code === 'control-character');
    expect(controls.map((issue) => issue.line)).toEqual([2, 3]);
    expect(controls[0]?.messageZh).toContain('U+0009');
    expect(controls[1]?.messageZh).toContain('U+007F');
  });

  it('检查段长度和完整路径长度，并使用警告级别', () => {
    const longName = 'a'.repeat(MAX_SEGMENT_LENGTH + 1);
    const segment = issuesFor(longName, 'segment-too-long')[0];
    expect(segment).toMatchObject({
      severity: 'warning',
      details: { length: 256, limit: MAX_SEGMENT_LENGTH },
    });
    expect(codes('a'.repeat(MAX_SEGMENT_LENGTH))).not.toContain('segment-too-long');

    const directory = 'd'.repeat(100);
    const path = Array.from({ length: 3 }, () => directory).join('\\') + `/${longName}`;
    const fullPath = issuesFor(path, 'path-too-long')[0];
    expect(fullPath?.details?.length).toBeGreaterThan(WINDOWS_MAX_PATH_LENGTH);
  });
});

describe('同目录潜在重名', () => {
  it('检测同目录大小写折叠冲突并列出成员', () => {
    const result = checkPortablePaths('src/Readme.md\nsrc/README.MD\nother/Readme.md');
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({
      directory: 'src',
      reasons: ['case'],
    });
    expect(result.conflicts[0]?.members.map((member) => member.line)).toEqual([1, 2]);
    expect(result.stats.conflictMembers).toBe(2);
    expect(issuesFor('src/Readme.md\nsrc/README.MD\nother/Readme.md', 'name-collision')).toHaveLength(2);
  });

  it('检测同目录 NFC/NFD 冲突', () => {
    const nfc = 'caf\u00e9.txt';
    const nfd = 'cafe\u0301.txt';
    const result = checkPortablePaths(`${nfc}\n${nfd}`);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]?.reasons).toContain('normalization');
    expect(result.conflicts[0]?.members).toHaveLength(2);
  });

  it('检测大小写与 NFC/NFD 组合后的冲突', () => {
    const result = checkPortablePaths('folder/\u00c4.txt\nfolder/a\u0308.TXT');
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]?.reasons).toContain('combined');
  });

  it('不同目录及仅目录名大小写不同的路径不产生文件名冲突', () => {
    const result = checkPortablePaths('src/a.txt\nsource/A.txt\nsrc/other/A.txt');
    expect(result.conflicts).toHaveLength(0);
    expect(result.issues).toEqual([]);
  });

  it('完全重复路径只 warning 后续行，且不制造冲突组', () => {
    const result = checkPortablePaths('a.txt\na.txt\na.txt');
    const duplicates = result.issues.filter((issue) => issue.code === 'duplicate-path');
    expect(duplicates).toHaveLength(2);
    expect(duplicates.map((issue) => issue.line)).toEqual([2, 3]);
    expect(duplicates[0]?.details?.firstLine).toBe(1);
    expect(result.conflicts).toHaveLength(0);
    expect(result.stats.duplicates).toBe(2);
    expect(result.stats.paths).toBe(3);
  });

  it('可关闭冲突检测，重复路径警告仍保留', () => {
    const input = 'A.txt\na.txt\na.txt';
    const result = checkPortablePaths(input, { detectConflicts: false });
    expect(result.conflicts).toEqual([]);
    expect(result.issues.some((issue) => issue.code === 'name-collision')).toBe(false);
    expect(result.issues.filter((issue) => issue.code === 'duplicate-path')).toHaveLength(1);
  });
});

describe('目标平台、行号和输入上限', () => {
  it('POSIX 不检查 Windows 字符、保留名、结尾点空格或完整路径长度，但检查控制字符和段长', () => {
    const input = 'CON.txt\nfile?.txt \nbad\tname.txt\n' + 'p'.repeat(256);
    const result = checkPortablePaths(input, { target: 'posix' });
    const resultCodes = new Set(result.issues.map((issue) => issue.code));
    expect(resultCodes.has('reserved-name')).toBe(false);
    expect(resultCodes.has('invalid-character')).toBe(false);
    expect(resultCodes.has('trailing-dot-or-space')).toBe(false);
    expect(resultCodes.has('path-too-long')).toBe(false);
    expect(resultCodes.has('control-character')).toBe(true);
    expect(resultCodes.has('segment-too-long')).toBe(true);
  });

  it('默认 Windows 严格检查，POSIX 仍默认检查跨平台冲突', () => {
    const input = 'A.txt\na.txt';
    expect(checkPortablePaths(input).stats.conflictGroups).toBe(1);
    expect(checkPortablePaths(input, { target: 'posix' }).stats.conflictGroups).toBe(1);
  });

  it('CRLF 与 CR 都能保持正确行号', () => {
    const result = checkPortablePaths('ok.txt\r\nCON.txt\rNUL.txt\nfile?.txt');
    expect(result.issues.map((issue) => issue.line)).toEqual([2, 3, 4]);
    expect(result.processedLines).toBe(4);
  });

  it('空输入与空行不报错且不参与路径统计', () => {
    for (const input of ['', '\n\r\n']) {
      const result = checkPortablePaths(input);
      expect(result.issues).toEqual([]);
      expect(result.conflicts).toEqual([]);
      expect(result.stats.paths).toBe(0);
      expect(result.truncated).toBe(false);
    }
  });

  it('超过行数上限时停止处理并返回截断诊断状态', () => {
    const input = Array.from({ length: 8 }, (_, index) => `CON${index}.txt`).join('\n');
    const result = checkPortablePaths(input, { lineLimit: 5 });
    expect(result.truncated).toBe(true);
    expect(result.lineLimit).toBe(5);
    expect(result.processedLines).toBe(5);
    expect(result.issues.every((issue) => issue.line <= 5)).toBe(true);

    const manyLines = Array.from({ length: MAX_INPUT_LINES + 1 }, (_, index) => `file-${index}.txt`).join('\n');
    expect(checkPortablePaths(manyLines).truncated).toBe(true);
  });
});
