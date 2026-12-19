import { describe, expect, it } from 'vitest';
import {
  evaluateGitignore,
  normalizeRepoTargetPath,
  normalizeTargetPath,
  parseGitignore,
  type PathEvaluation,
} from './matcher';

function evaluateOne(
  rules: string,
  path: string,
  options: { baseDir?: string; kind?: 'file' | 'directory' } = {},
): PathEvaluation {
  const result = evaluateGitignore(rules, path, options).entries[0];
  expect(result).toBeDefined();
  if (!result || result.error !== null) {
    throw new Error(result && 'error' in result ? result.error : '缺少评估结果');
  }
  return result;
}

describe('规则解析与转义', () => {
  it('忽略空行和 # 注释，但保留原始行号、取反与目录标记', () => {
    const rules = parseGitignore(
      ['# 注释', '', '   ', '*.log', '!important.log', 'build/'].join('\n'),
    );

    expect(rules).toHaveLength(3);
    expect(rules[0]).toMatchObject({ lineNumber: 4, pattern: '*.log', negated: false });
    expect(rules[1]).toMatchObject({ lineNumber: 5, negated: true });
    expect(rules[2]).toMatchObject({
      lineNumber: 6,
      pattern: 'build',
      directoryOnly: true,
    });
  });

  it('支持转义空格、行首 #、! 和末尾空格', () => {
    const result = evaluateOne(
      ['keep\\ file.txt', '\\#notes.txt', '\\!literal.log', 'trailing\\ '].join('\n'),
      'keep file.txt',
    );
    expect(result.ignored).toBe(true);

    expect(evaluateOne('\\#notes.txt', '#notes.txt').ignored).toBe(true);
    expect(evaluateOne('\\!literal.log', '!literal.log').ignored).toBe(true);
    const trailingSpaceRule = parseGitignore('trailing\\ ')[0];
    expect(trailingSpaceRule?.regex.test('trailing ')).toBe(true);
    expect(evaluateOne('trailing\\ ', 'trailing ').ignored).toBe(true);
    expect(evaluateOne('\\ leading', ' leading').ignored).toBe(true);
  });
});

describe('固定规则的 Git 匹配语义', () => {
  const rules = [
    '# 固定验收规则',
    '*.log',
    '!important.log',
    'build/',
    '!build/keep.js',
    '/root-only.txt',
    'docs/*.tmp',
    '?at.txt',
    '*.py[cod]',
    '**/cache/**',
  ].join('\n');

  it('无斜杠规则匹配任意层级，后序取反覆盖同层前序忽略', () => {
    const ignored = evaluateOne(rules, 'logs/debug.log');
    expect(ignored.ignored).toBe(true);
    expect(ignored.decisiveRule?.lineNumber).toBe(2);

    const reinstated = evaluateOne(rules, 'nested/important.log');
    expect(reinstated.ignored).toBe(false);
    expect(reinstated.decisiveRule?.negated).toBe(true);
    expect(reinstated.decisiveRule?.lineNumber).toBe(3);
  });

  it('结尾 / 只忽略目录，并使其后代继承排除；父目录排除后普通取反无法救回文件', () => {
    const directory = evaluateOne(rules, 'build', { kind: 'directory' });
    expect(directory.ignored).toBe(true);
    expect(directory.decisiveRule?.directoryOnly).toBe(true);

    const fileNamedBuild = evaluateOne(rules, 'build', { kind: 'file' });
    expect(fileNamedBuild.ignored).toBe(false);

    const child = evaluateOne(rules, 'build/output.js');
    expect(child.ignored).toBe(true);
    expect(child.blockedByParent).toBe(true);
    expect(child.decisiveRule?.lineNumber).toBe(4);

    const kept = evaluateOne(rules, 'build/keep.js');
    expect(kept.ignored).toBe(true);
    expect(kept.blockedByParent).toBe(true);
    const blockedNegation = kept.matchedRules.find((item) => item.rule.negated);
    expect(blockedNegation?.effect).toBe('blocked');
  });

  it('前导 / 锚定规则根目录，含斜杠模式相对规则目录匹配', () => {
    expect(evaluateOne(rules, 'root-only.txt').ignored).toBe(true);
    expect(evaluateOne(rules, 'nested/root-only.txt').ignored).toBe(false);
    expect(evaluateOne(rules, 'docs/a.tmp').ignored).toBe(true);
    expect(evaluateOne(rules, 'docs/sub/a.tmp').ignored).toBe(false);
  });

  it('支持 ?、字符类及范围，且 * 不跨越目录', () => {
    expect(evaluateOne(rules, 'cat.txt').ignored).toBe(true);
    expect(evaluateOne(rules, 'scat.txt').ignored).toBe(false);
    expect(evaluateOne(rules, 'a.pyc').ignored).toBe(true);
    expect(evaluateOne(rules, 'a.pyx').ignored).toBe(false);
    expect(evaluateOne('file[0-9].txt', 'file7.txt').ignored).toBe(true);
    expect(evaluateOne('data[!0].bin', 'data1.bin').ignored).toBe(true);
    expect(evaluateOne('data[!0].bin', 'data0.bin').ignored).toBe(false);
    expect(evaluateOne('docs/*.tmp', 'docs/sub/a.tmp').ignored).toBe(false);
  });

  it('** 可跨零个或多个目录，abc/** 不直接匹配 abc 本身', () => {
    expect(evaluateOne('docs/**/*.md', 'docs/readme.md').ignored).toBe(true);
    expect(evaluateOne('docs/**/*.md', 'docs/guides/setup.md').ignored).toBe(true);
    expect(evaluateOne('**/cache/**', 'cache/a.js').ignored).toBe(true);
    expect(evaluateOne('**/cache/**', 'a/b/cache/sub/a.js').ignored).toBe(true);
    expect(evaluateOne('abc/**', 'abc').ignored).toBe(false);
    expect(evaluateOne('abc/**', 'abc/child.js').ignored).toBe(true);
  });
});

describe('祖先目录与同父目录覆盖', () => {
  it('父目录先排除再由同层 ! 解除后，子文件可以重新包含', () => {
    const rules = 'private/\n!private/\n*.log';
    const result = evaluateOne(rules, 'private/keep.txt');

    expect(result.ignored).toBe(false);
    expect(result.blockedByParent).toBe(false);
    expect(result.stages[0]?.rules[1]?.effect).toBe('unignore');
  });

  it('同父目录中后序 ! 覆盖前序规则，但不会越过已排除的祖先', () => {
    const sibling = evaluateOne('*.log\n!keep.log', 'keep.log');
    expect(sibling.ignored).toBe(false);
    expect(sibling.stages[0]?.rules[0]?.effect).toBe('overridden');
    expect(sibling.stages[0]?.rules[1]?.effect).toBe('unignore');

    const blocked = evaluateOne('logs/\n!important.log', 'logs/important.log');
    expect(blocked.ignored).toBe(true);
    expect(blocked.decisiveRule?.raw).toBe('logs/');
    expect(blocked.stages[1]?.rules[1]?.effect).toBe('blocked');
  });

  it('目录规则不会在每个后代阶段重复参与后序覆盖', () => {
    const rules = '*.js\nbuild\n!build';
    const result = evaluateOne(rules, 'build/app.js');
    expect(result.stages[0]?.ignored).toBe(false);
    expect(result.stages[1]?.decisiveRule?.lineNumber).toBe(1);
    expect(result.ignored).toBe(true);
  });

  it('常见 .vscode/* 加子文件取反可以重新包含直接子文件', () => {
    const result = evaluateOne(
      '.vscode/*\n!.vscode/extensions.json',
      '.vscode/extensions.json',
    );
    expect(result.ignored).toBe(false);
    expect(result.blockedByParent).toBe(false);
  });
});

describe('路径规范化与非法路径', () => {
  it('规范化重复斜杠、./ 与仍在目录内的 ..，并拼接规则目录前缀', () => {
    const target = normalizeTargetPath('./src//components/../index.ts', 'packages/app');
    expect(target.path).toBe('src/index.ts');
    expect(target.repoPath).toBe('packages/app/src/index.ts');

    const repoTarget = normalizeRepoTargetPath(
      'packages/app/./src//components/../index.ts',
      'packages/app',
    );
    expect(repoTarget.path).toBe('src/index.ts');
    expect(repoTarget.repoPath).toBe('packages/app/src/index.ts');

    const repoEvaluation = evaluateGitignore('*.log', 'packages/app/a.log', {
      baseDir: 'packages/app',
      pathBase: 'repo-root',
    });
    expect(repoEvaluation.entries[0]).toMatchObject({ error: null, ignored: true });

    const directory = normalizeTargetPath('dist/', '', 'file');
    expect(directory.kind).toBe('directory');
  });

  it('拒绝绝对路径、Windows 盘符、反斜杠和 .. 越界，并保留多行错误行号', () => {
    const batch = evaluateGitignore('*.log', ['/etc/passwd', '../secret', 'C:/x'].join('\n'));
    expect(batch.entries[0]).toMatchObject({ inputLine: 1, error: expect.stringContaining('绝对路径') });
    expect(batch.entries[1]).toMatchObject({ inputLine: 2, error: expect.stringContaining('..') });
    expect(batch.entries[2]).toMatchObject({ inputLine: 3, error: expect.stringContaining('绝对路径') });

    expect(() => normalizeTargetPath('../../outside', 'packages/app')).toThrow(/\.\./);
    expect(() => normalizeRepoTargetPath('packages/other/a.ts', 'packages/app')).toThrow(
      /不在规则目录/,
    );
    expect(() => normalizeTargetPath('src\\index.ts')).toThrow(/反斜杠/);
  });
});

describe('命中链与无命中', () => {
  it('每个阶段保留全部规则的行号、原文、是否命中及最终决定', () => {
    const result = evaluateOne('*.log\n!important.log', 'nested/important.log');

    expect(result.stages).toHaveLength(2);
    for (const stage of result.stages) {
      expect(stage.rules).toHaveLength(2);
      expect(stage.rules.map((item) => item.rule.lineNumber)).toEqual([1, 2]);
      expect(stage.rules.every((item) => item.rule.raw.length > 0)).toBe(true);
    }
    expect(result.matchedRules.map((item) => item.rule.lineNumber)).toEqual([1, 2]);
    expect(result.decisiveRule?.lineNumber).toBe(2);
    expect(result.ignored).toBe(false);
  });

  it('没有任何命中时明确为未忽略，且最终规则为空', () => {
    const result = evaluateOne('*.log\nbuild/', 'src/index.ts');
    expect(result.ignored).toBe(false);
    expect(result.matchedRules).toHaveLength(0);
    expect(result.decisiveRule).toBeNull();
    expect(result.stages.every((stage) => stage.rules.every((item) => !item.matched))).toBe(true);
  });
});
