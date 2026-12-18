import { describe, expect, it } from 'vitest';
import {
  evaluateGitignoreBatch,
  evaluateGitignorePath,
  MAX_PATHS,
  MAX_PATH_DEPTH,
  normalizeRepositoryPath,
  parseGitignore,
  type PathEvaluation,
} from './matcher';

function evaluate(rules: string, path: string): PathEvaluation {
  const parsed = parseGitignore(rules);
  return evaluateGitignorePath(parsed.rules, path);
}

function matchedLines(result: PathEvaluation): number[] {
  return result.chain.filter((item) => item.matched).map((item) => item.lineNumber);
}

describe('gitignore 基础语法与解析', () => {
  it('忽略空行和 # 注释，保留原始行号并返回完整规则链', () => {
    const parsed = parseGitignore('\n# 注释\n*.log\n\n!important.log\n');
    expect(parsed.rules.map((rule) => rule.lineNumber)).toEqual([3, 5]);
    expect(parsed.rules[1]).toMatchObject({ negated: true, pattern: 'important.log' });

    const result = evaluateGitignorePath(parsed.rules, 'debug.log', 8);
    expect(result.chain).toHaveLength(2);
    expect(result.chain.map((item) => item.lineNumber)).toEqual([3, 5]);
    expect(result.chain.every((item) => item.target.reason !== undefined)).toBe(true);
    expect(result.chain[0]).toMatchObject({ matched: true, negated: false });
    expect(result.chain[1]).toMatchObject({ matched: false, negated: true });
  });

  it('支持 \\#、\\!、\\* 和转义空格', () => {
    const rules = '\\#hash\n\\!bang\n\\*.literal\nspace\\ \n';
    expect(evaluate(rules, '#hash').status).toBe('ignored');
    expect(evaluate(rules, '!bang').status).toBe('ignored');
    expect(evaluate(rules, '*.literal').status).toBe('ignored');
    expect(evaluate(rules, 'output.literal').status).toBe('not-ignored');
    expect(evaluate(rules, 'space ').status).toBe('ignored');
  });

  it('只移除未转义的行尾空格；行内 # 不是注释', () => {
    const rules = 'trailing   \nescaped\\  \nfile#name\n';
    const parsed = parseGitignore(rules);
    expect(parsed.rules[0]?.pattern).toBe('trailing');
    expect(parsed.rules[1]?.pattern).toBe('escaped\\ ');
    expect(parsed.rules).toHaveLength(3);
    expect(evaluate(rules, 'trailing').status).toBe('ignored');
    expect(evaluate(rules, 'trailing   ').status).toBe('not-ignored');
    expect(evaluate(rules, 'escaped ').status).toBe('ignored');
    expect(evaluate(rules, 'file#name').status).toBe('ignored');
  });

  it('没有规则或没有命中时返回 not-ignored 与空最终规则', () => {
    const empty = evaluate('', 'src/index.ts');
    expect(empty.status).toBe('not-ignored');
    expect(empty.chain).toEqual([]);
    expect(empty.finalRule).toBeNull();

    const result = evaluate('*.log\n', 'src/index.ts');
    expect(result.status).toBe('not-ignored');
    expect(result.lastDirectMatch).toBeNull();
    expect(result.finalRule).toBeNull();
    expect(result.chain[0]).toMatchObject({ matched: false, reason: 'no-match' });
  });
});

describe('最后匹配决定与取反', () => {
  it.each([
    ['build/output.log', 'ignored', 3],
    ['build/keep.log', 'not-ignored', 2],
    ['build/other.txt', 'not-ignored', null],
  ])('按顺序覆盖：%s -> %s', (path, status, line) => {
    const rules = '*.log\n!build/keep.log\nbuild/output.log\n';
    const result = evaluate(rules, path);
    expect(result.status).toBe(status);
    expect(result.finalRule?.lineNumber ?? null).toBe(line);
  });

  it('同一文件最后一条命中的取反规则生效', () => {
    const result = evaluate('*.log\n!keep.log\nkeep.log\n', 'keep.log');
    expect(result.status).toBe('ignored');
    expect(result.lastDirectMatch).toMatchObject({ lineNumber: 3, negated: false });
    expect(matchedLines(result)).toEqual([1, 2, 3]);
  });

  it('build/* 不会排除 build 本身，因此可以直接重新包含其中的文件', () => {
    const result = evaluate('build/*\n!build/keep.log\n', 'build/keep.log');
    expect(result.ancestors).toEqual(['build']);
    expect(result.blockedBy).toBeNull();
    expect(result.status).toBe('not-ignored');
    expect(result.finalRule).toMatchObject({ lineNumber: 2, negated: true });
  });
});

describe('前导锚点、斜杠与 basename 规则', () => {
  it('/root-only 只匹配仓库根，不匹配任意层同名路径', () => {
    const rules = '/root-only\n';
    expect(evaluate(rules, 'root-only').status).toBe('ignored');
    expect(evaluate(rules, 'nested/root-only').status).toBe('not-ignored');
    expect(parseGitignore(rules).rules[0]).toMatchObject({ anchored: true, pattern: 'root-only' });
  });

  it('不含斜杠的 frotz 可匹配任意目录层级', () => {
    const rules = 'frotz\n';
    expect(evaluate(rules, 'frotz').status).toBe('ignored');
    expect(evaluate(rules, 'doc/frotz').status).toBe('ignored');
    expect(evaluate(rules, 'a/doc/frotz').status).toBe('ignored');
    expect(parseGitignore(rules).rules[0]).toMatchObject({ anchored: false });
  });

  it('doc/frotz 含内部斜杠，因此相对 .gitignore 所在目录锚定', () => {
    const rules = 'doc/frotz\n';
    expect(evaluate(rules, 'doc/frotz').status).toBe('ignored');
    expect(evaluate(rules, 'a/doc/frotz').status).toBe('not-ignored');
    expect(parseGitignore(rules).rules[0]).toMatchObject({ anchored: true });
  });
});

describe('目录尾斜杠与祖先目录继承', () => {
  it('docs/ 只直接命中目录，并让其中的文件继承忽略', () => {
    const rules = 'docs/\n';
    const directory = evaluate(rules, 'docs/');
    expect(directory.isDirectory).toBe(true);
    expect(directory.status).toBe('ignored');
    expect(directory.finalMatchPath).toBe('docs');

    const child = evaluate(rules, 'docs/guide.md');
    expect(child.status).toBe('ignored');
    expect(child.blockedBy).toMatchObject({ path: 'docs', ruleLineNumber: 1 });
    expect(child.lastDirectMatch).toBeNull();
    expect(child.chain[0]).toMatchObject({
      targetMatched: false,
      matched: true,
      reason: 'basename',
    });
    expect(child.chain[0]?.ancestors[0]).toMatchObject({ path: 'docs', matched: true });

    const file = evaluate(rules, 'docs');
    expect(file.isDirectory).toBe(false);
    expect(file.status).toBe('not-ignored');
    expect(file.chain[0]?.reason).toBe('directory-only');
  });

  it('doc/frotz/ 不匹配名为 frotz 的普通文件，但匹配目录内容', () => {
    const rules = 'doc/frotz/\n';
    expect(evaluate(rules, 'doc/frotz').status).toBe('not-ignored');
    expect(evaluate(rules, 'doc/frotz/').status).toBe('ignored');
    expect(evaluate(rules, 'doc/frotz/a.txt').status).toBe('ignored');
    expect(evaluate(rules, 'a/doc/frotz/a.txt').status).toBe('not-ignored');
  });

  it('父目录被排除后，无法仅靠 !child 重新包含文件', () => {
    const rules = 'build/\n!build/output.log\n';
    const result = evaluate(rules, 'build/output.log');
    expect(result.status).toBe('ignored');
    expect(result.blockedBy).toMatchObject({ path: 'build', ruleLineNumber: 1 });
    expect(result.lastDirectMatch).toMatchObject({ lineNumber: 2, negated: true });
    expect(result.finalRule).toMatchObject({ lineNumber: 1 });
    expect(result.chain[1]).toMatchObject({
      targetMatched: true,
      ineffectiveNegation: true,
    });
  });

  it('先重新包含父目录，再重新包含文件后可以解除忽略', () => {
    const rules = 'build/\n!build/\n!build/output.log\n';
    const result = evaluate(rules, 'build/output.log');
    expect(result.blockedBy).toBeNull();
    expect(result.status).toBe('not-ignored');
    expect(result.finalRule).toMatchObject({ lineNumber: 3, negated: true });
  });

  it('不会用兄弟目录或不存在的目标父目录解除当前阻断', () => {
    const result = evaluate('dist/\n!other/output.log\n!dist/output.log\n', 'dist/nested/output.log');
    expect(result.status).toBe('ignored');
    expect(result.blockedBy?.path).toBe('dist');
    expect(result.finalRule?.lineNumber).toBe(1);
    expect(result.chain[1]?.matched).toBe(false);
    expect(result.chain[2]?.targetMatched).toBe(false);
  });
});

describe('通配符与 globstar', () => {
  it('* 不跨越 /，? 只匹配一个非斜杠字符', () => {
    expect(evaluate('*.log\n', 'build/output.log').status).toBe('ignored');
    expect(evaluate('/build/*.log\n', 'build/output.log').status).toBe('ignored');
    expect(evaluate('/build/*.log\n', 'build/nested/output.log').status).toBe('not-ignored');
    expect(evaluate('file?.txt\n', 'file1.txt').status).toBe('ignored');
    expect(evaluate('file?.txt\n', 'file12.txt').status).toBe('not-ignored');
  });

  it('**/node_modules/foo.js 匹配零层或多层目录前缀', () => {
    const rules = '**/node_modules/foo.js\n';
    expect(evaluate(rules, 'node_modules/foo.js').status).toBe('ignored');
    expect(evaluate(rules, 'a/node_modules/foo.js').status).toBe('ignored');
    expect(evaluate(rules, 'a/b/node_modules/foo.js').status).toBe('ignored');
    expect(evaluate(rules, 'node_modules/other.js').status).toBe('not-ignored');
  });

  it('a/**/b 允许中间 ** 匹配零层或多层目录', () => {
    const rules = 'a/**/b\n';
    expect(evaluate(rules, 'a/b').status).toBe('ignored');
    expect(evaluate(rules, 'a/x/b').status).toBe('ignored');
    expect(evaluate(rules, 'a/x/y/b').status).toBe('ignored');
    expect(evaluate(rules, 'x/a/b').status).toBe('not-ignored');
  });

  it('abc/** 匹配目录内容，但不直接匹配 abc 本身', () => {
    const rules = 'abc/**\n';
    const directory = evaluate(rules, 'abc/');
    expect(directory.lastDirectMatch).toBeNull();
    expect(directory.status).toBe('not-ignored');
    expect(evaluate(rules, 'abc/a.js').status).toBe('ignored');
    expect(evaluate(rules, 'abc/x/a.js').status).toBe('ignored');
  });

  it('**/foo 与 foo/** 可分别匹配任意层级目标和目录后缀内容', () => {
    expect(evaluate('**/foo\n', 'a/b/foo').status).toBe('ignored');
    expect(evaluate('doc/**\n', 'doc/a/b.md').status).toBe('ignored');
    expect(evaluate('doc/**\n', 'other/doc/a.md').status).toBe('not-ignored');
  });
});

describe('字符类', () => {
  it('支持 [abc]、范围和 [!a]/[^a] 取反字符类', () => {
    expect(evaluate('[abc].txt\n', 'a.txt').status).toBe('ignored');
    expect(evaluate('[abc].txt\n', 'd.txt').status).toBe('not-ignored');
    expect(evaluate('[!a].txt\n', 'b.txt').status).toBe('ignored');
    expect(evaluate('[!a].txt\n', 'a.txt').status).toBe('not-ignored');
    expect(evaluate('[^a].txt\n', 'c.txt').status).toBe('ignored');
    expect(evaluate('file[0-9].txt\n', 'file7.txt').status).toBe('ignored');
  });

  it('未闭合的 [ 按普通字符处理', () => {
    const result = evaluate('a[bc\n', 'a[bc');
    expect(result.status).toBe('ignored');
  });
});

describe('路径规范化与非法输入', () => {
  it.each([
    '/etc/passwd',
    'C:/Windows/file.txt',
    '\\\\server\\share\\file.txt',
    '../outside.txt',
    'a/../../outside.txt',
    'a\\b.txt',
    '',
    '   ',
  ])('拒绝非法路径：%j', (path) => {
    const result = evaluate('*.txt\n', path);
    expect(result.valid).toBe(false);
    expect(result.status).toBe('invalid-path');
    expect(result.error).toBeTruthy();
    expect(result.chain).toEqual([]);
  });

  it('合并重复斜杠并移除 ./，保留真实空格文件名', () => {
    const normalized = normalizeRepositoryPath('./src//index.ts');
    expect(normalized.path).toBe('src/index.ts');
    expect(normalized.warnings.length).toBeGreaterThan(0);
    expect(normalizeRepositoryPath(' docs/guide.md ').path).toBe(' docs/guide.md ');
    expect(normalizeRepositoryPath('docs').isDirectory).toBe(false);
    expect(normalizeRepositoryPath('docs', true).isDirectory).toBe(true);
  });

  it('目录末尾 / 与目录覆盖参数生效', () => {
    const parsed = parseGitignore('docs/\n');
    expect(evaluateGitignorePath(parsed.rules, 'docs/').status).toBe('ignored');
    expect(evaluateGitignorePath(parsed.rules, 'docs', 1, true).status).toBe('ignored');
  });

  it('拒绝过深路径并限制批量路径数量', () => {
    const deep = `${Array.from({ length: MAX_PATH_DEPTH + 1 }, (_, i) => `d${i}`).join('/')}/file`;
    expect(evaluate('', deep).status).toBe('invalid-path');

    const paths = Array.from({ length: MAX_PATHS + 2 }, (_, index) => `f${index}.txt`).join('\n');
    const batch = evaluateGitignoreBatch('', paths);
    expect(batch.results).toHaveLength(MAX_PATHS);
    expect(batch.truncatedPaths).toBe(true);
    expect(batch.diagnostics.some((item) => item.code === 'path-limit')).toBe(true);
  });
});

describe('批量结果', () => {
  it('跳过空行但保留原始输入行号，逐行隔离非法路径', () => {
    const batch = evaluateGitignoreBatch(
      '*.log\n!keep.log\n',
      'debug.log\n\nkeep.log\n../bad\n',
    );
    expect(batch.results.map((item) => item.inputLine)).toEqual([1, 3, 4]);
    expect(batch.results.map((item) => item.status)).toEqual([
      'ignored',
      'not-ignored',
      'invalid-path',
    ]);
    expect(batch.summary).toEqual({ total: 3, ignored: 1, notIgnored: 1, invalid: 1 });
  });
});
