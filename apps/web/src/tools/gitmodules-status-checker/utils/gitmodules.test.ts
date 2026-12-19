import { describe, expect, it } from 'vitest';
import { checkGitmodules, normalizeSubmodulePath, parseGitmodules, parseSubmoduleStatus } from './gitmodules';

const hash = 'a'.repeat(40);
const otherHash = 'b'.repeat(40);

describe('.gitmodules parser', () => {
  it('parses names, fields, line numbers, comments and quoted values', () => {
    const result = parseGitmodules(`[submodule "vendor/ui"]
  path = vendor/ui # trailing comment
  url = "https://example.com/a.git"
  branch = main ; branch comment
[submodule "empty"]
  path = empty
  url = ../empty.git`);
    expect(result.modules).toHaveLength(2);
    expect(result.modules[0]).toMatchObject({ name: 'vendor/ui', path: 'vendor/ui', url: 'https://example.com/a.git', branch: 'main', pathLine: 2 });
    expect(result.issues).toEqual([]);
  });

  it('reports duplicate names, duplicate normalized paths and missing required fields', () => {
    const result = parseGitmodules(`[submodule "same"]
path = vendor/ui
[submodule "same"]
path = ./vendor/ui/`);
    expect(result.issues.some((issue) => issue.message.includes('重复子模块名称'))).toBe(true);
    expect(result.issues.some((issue) => issue.message.includes('重复'))).toBe(true);
    expect(result.issues.filter((issue) => issue.message.includes('缺少必填 url'))).toHaveLength(2);
  });

  it.each(['/etc/passwd', '../outside', 'vendor/../../outside', 'C:\\Windows\\system'])('rejects unsafe path %s', (path) => {
    const result = parseGitmodules(`[submodule "x"]\npath = ${path}\nurl = ../x.git`);
    expect(result.issues.some((issue) => issue.message.includes('逃逸仓库根目录') || issue.message.includes('绝对路径'))).toBe(true);
  });

  it('allows nested parent segments that remain inside the repository', () => {
    expect(normalizeSubmodulePath('vendor/../libs/ui')).toBe('libs/ui');
    const result = parseGitmodules('[submodule "x"]\npath = vendor/../libs/ui\nurl = ../x.git');
    expect(result.issues).toEqual([]);
  });

  it('reports malformed sections and orphan fields with line numbers', () => {
    const result = parseGitmodules('path = outside\n[submodule "broken"\nurl = x');
    expect(result.issues.map((issue) => issue.line)).toEqual([1, 2, 3]);
  });
});

describe('submodule status association', () => {
  const config = '[submodule "ui"]\npath = vendor/ui\nurl = ../ui.git\n[submodule "docs"]\npath = docs\nurl = ../docs.git';

  it.each([
    [' ', '一致'],
    ['-', '未初始化'],
    ['+', '不一致'],
    ['U', '冲突'],
  ] as const)('maps status prefix %s', (flag, text) => {
    const result = checkGitmodules(config, `${flag}${hash} vendor/ui (v1.0.0)`);
    expect(result.modules[0]!.status?.flag).toBe(flag);
    expect(result.modules[0]!.status?.describe).toBe('v1.0.0');
    if (flag === ' ') expect(result.issues.some((issue) => issue.message.includes(text))).toBe(false);
    else expect(result.issues.some((issue) => issue.message.includes(text))).toBe(true);
  });

  it('reports missing status records and unassociated status paths', () => {
    const result = checkGitmodules(config, `-${hash} vendor/ui\n+${otherHash} unknown/path`);
    expect(result.issues.some((issue) => issue.message.includes('docs 在 status 输出中缺少'))).toBe(true);
    expect(result.issues.some((issue) => issue.message.includes('无法关联'))).toBe(true);
  });

  it('does not require status entries when status input is omitted', () => {
    const result = checkGitmodules(config);
    expect(result.statusProvided).toBe(false);
    expect(result.issues).toEqual([]);
  });

  it('reports malformed status lines with source line', () => {
    const result = parseSubmoduleStatus(`not-a-status\n-${hash} docs`);
    expect(result.issues[0]?.line).toBe(1);
    expect(result.statuses).toHaveLength(1);
  });
});
