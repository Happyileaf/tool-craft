import { describe, expect, it } from 'vitest';
import {
  lookupCodeowners,
  matchCodeownersPattern,
  normalizeRepositoryPath,
  parseCodeowners,
  resultsToCsv,
} from './matcher';

function ownersFor(codeowners: string, path: string): string[] {
  return lookupCodeowners(codeowners, path).results[0]?.owners ?? [];
}

describe('CODEOWNERS pattern matching', () => {
  it('让无斜杠 *.txt 匹配任意目录层级的同名文件', () => {
    const codeowners = '*.txt @octocat';

    expect(ownersFor(codeowners, 'README.txt')).toEqual(['@octocat']);
    expect(ownersFor(codeowners, 'docs/README.txt')).toEqual(['@octocat']);
    expect(ownersFor(codeowners, 'docs/nested/README.txt')).toEqual(['@octocat']);
    expect(ownersFor(codeowners, 'README.md')).toEqual([]);
  });

  it('让 /README.md 仅匹配仓库根文件', () => {
    const codeowners = '/README.md @root-team';

    expect(ownersFor(codeowners, 'README.md')).toEqual(['@root-team']);
    expect(ownersFor(codeowners, './README.md')).toEqual(['@root-team']);
    expect(ownersFor(codeowners, 'docs/README.md')).toEqual([]);
  });

  it('让含斜杠的 docs/* 锚定根目录且不跨越子目录', () => {
    const codeowners = 'docs/* docs@example.com';

    expect(ownersFor(codeowners, 'docs/getting-started.md')).toEqual(['docs@example.com']);
    expect(ownersFor(codeowners, 'docs/build-app/troubleshooting.md')).toEqual([]);
    expect(ownersFor(codeowners, 'guides/docs/getting-started.md')).toEqual([]);
  });

  it('让 /build/logs/ 匹配根目录目标及其所有子目录', () => {
    const codeowners = '/build/logs/ @doctocat';

    expect(ownersFor(codeowners, 'build/logs/output.log')).toEqual(['@doctocat']);
    expect(ownersFor(codeowners, 'build/logs/deep/nested/output.log')).toEqual(['@doctocat']);
    expect(ownersFor(codeowners, 'scripts/build/logs/output.log')).toEqual([]);
  });

  it('让 apps/ 匹配任意层级的 apps 目录', () => {
    const codeowners = 'apps/ @octocat';

    expect(ownersFor(codeowners, 'apps/web/index.tsx')).toEqual(['@octocat']);
    expect(ownersFor(codeowners, 'packages/apps/web/index.tsx')).toEqual(['@octocat']);
  });

  it('让 /docs/ 只匹配根 docs 目录', () => {
    const codeowners = '/docs/ @doctocat';

    expect(ownersFor(codeowners, 'docs/guide/start.md')).toEqual(['@doctocat']);
    expect(ownersFor(codeowners, 'packages/docs/guide/start.md')).toEqual([]);
  });

  it('让 **/logs 匹配任意深度的 logs 目录及内部文件', () => {
    const codeowners = '**/logs @octocat';

    for (const path of [
      'logs/app.log',
      'build/logs/app.log',
      'scripts/logs/app.log',
      'deeply/nested/logs/app.log',
      'build/logs/archive/old.log',
    ]) {
      expect(ownersFor(codeowners, path), path).toEqual(['@octocat']);
    }
  });

  it('支持 * 与 ? 且它们不跨越 /', () => {
    const codeowners = [
      'src/*.ts @ts-team',
      'file-?.txt @question',
      '*.md @markdown',
    ].join('\n');

    expect(ownersFor(codeowners, 'src/index.ts')).toEqual(['@ts-team']);
    expect(ownersFor(codeowners, 'src/nested/README.md')).toEqual(['@markdown']);
    expect(ownersFor(codeowners, 'file-a.txt')).toEqual(['@question']);
    expect(ownersFor(codeowners, 'file-ab.txt')).toEqual([]);
  });

  it('支持完整路径段 ** 跨越任意目录深度', () => {
    const codeowners = 'src/**/*.ts @typescript';

    expect(ownersFor(codeowners, 'src/index.ts')).toEqual(['@typescript']);
    expect(ownersFor(codeowners, 'src/components/Button/index.ts')).toEqual(['@typescript']);
    expect(ownersFor(codeowners, 'src/index.tsx')).toEqual([]);
    expect(ownersFor(codeowners, 'packages/src/index.ts')).toEqual([]);
  });

  it('让独立 ** 与 /** 匹配任意深度的全部路径', () => {
    expect(ownersFor('** @all', 'README.md')).toEqual(['@all']);
    expect(ownersFor('** @all', 'src/deep/nested/index.ts')).toEqual(['@all']);
    expect(ownersFor('/** @all', 'src/deep/nested/index.ts')).toEqual(['@all']);
  });

  it('支持末尾 /** 匹配目录下所有内容', () => {
    const codeowners = '/scripts/** @tools';

    expect(ownersFor(codeowners, 'scripts/check.mjs')).toEqual(['@tools']);
    expect(ownersFor(codeowners, 'scripts/ci/check.mjs')).toEqual(['@tools']);
    expect(ownersFor(codeowners, 'tools/scripts/check.mjs')).toEqual([]);
  });

  it('支持转义空格与转义 #', () => {
    const codeowners = [
      'docs/API\\ Guide.md @docs-team',
      '\\#special.txt @hash-team',
      'other\\ file\\ name.ts @octocat',
    ].join('\n');

    expect(ownersFor(codeowners, 'docs/API Guide.md')).toEqual(['@docs-team']);
    expect(ownersFor(codeowners, '#special.txt')).toEqual(['@hash-team']);
    expect(ownersFor(codeowners, 'other file name.ts')).toEqual(['@octocat']);
  });

  it('匹配区分大小写', () => {
    expect(ownersFor('*.TS @typescript', 'src/index.ts')).toEqual([]);
    expect(ownersFor('*.TS @typescript', 'src/index.TS')).toEqual(['@typescript']);
  });
});

describe('rule order and final owners', () => {
  it('按文件顺序让最后匹配规则生效，并保留完整命中链', () => {
    const codeowners = [
      '* @default-team',
      '*.ts @typescript-team',
      '/src/** @src-team',
      'src/special.ts @special-user',
    ].join('\n');

    const result = lookupCodeowners(codeowners, 'src/special.ts').results[0];

    expect(result?.owners).toEqual(['@special-user']);
    expect(result?.matchedRule?.lineNumber).toBe(4);
    expect(result?.matchedRules.map((rule) => rule.lineNumber)).toEqual([1, 2, 3, 4]);
    expect(result?.matchChain).toHaveLength(4);
    expect(result?.matchedRules.slice(0, 3).every((rule) => rule.status === 'overridden')).toBe(true);
    expect(result?.matchedRules[3]?.status).toBe('active');
    expect(result?.matchedRules[3]?.isFinal).toBe(true);
  });

  it('无 Owner 的最后命中规则清空此前 Owner', () => {
    const codeowners = ['/apps/ @octocat', '/apps/github'].join('\n');

    const nestedResult = lookupCodeowners(codeowners, 'apps/github/pulls.tsx').results[0];
    expect(nestedResult?.status).toBe('no-owners');
    expect(nestedResult?.owners).toEqual([]);
    expect(nestedResult?.finalOwners).toEqual([]);
    expect(nestedResult?.matchedRule?.lineNumber).toBe(2);
    expect(nestedResult?.matchedRules).toHaveLength(2);
    expect(nestedResult?.matchedRules[0]?.status).toBe('overridden');

    expect(ownersFor(codeowners, 'apps/web/index.tsx')).toEqual(['@octocat']);
  });

  it('没有任何规则命中时返回 no-match，而不是无 Owner 清除', () => {
    const result = lookupCodeowners('*.ts @typescript', 'README.md').results[0];

    expect(result?.status).toBe('no-match');
    expect(result?.owners).toEqual([]);
    expect(result?.matchedRule).toBeNull();
    expect(result?.matchedRules).toEqual([]);
  });

  it('同一规则中的多个 Owner 去重但保持顺序', () => {
    const result = lookupCodeowners('* @octocat @octocat @org/team', 'a.txt').results[0];

    expect(result?.owners).toEqual(['@octocat', '@org/team']);
  });

  it('无效 Owner 整行忽略，不覆盖先前有效规则', () => {
    const codeowners = ['* @octocat', '*.txt not-a-valid-owner'].join('\n');
    const parsed = parseCodeowners(codeowners);

    expect(parsed.rules).toHaveLength(1);
    expect(parsed.diagnostics[0]).toMatchObject({
      severity: 'error',
      code: 'invalid-owner',
      lineNumber: 2,
    });
    expect(ownersFor(codeowners, 'a.txt')).toEqual(['@octocat']);
  });

  it('接受 @user、@org/team 与 email，并拒绝明显非法值', () => {
    const valid = parseCodeowners([
      '* @octocat',
      '*.ts @octo-org/code-reviewers',
      '*.md docs@example.com',
    ].join('\n'));
    expect(valid.rules).toHaveLength(3);

    for (const owner of ['plain', '@', '@org/team/extra', 'a b@example.com', '@bad owner']) {
      const parsed = parseCodeowners(`* ${owner}`);
      expect(parsed.rules, owner).toHaveLength(0);
      expect(parsed.diagnostics.some((diagnostic) => diagnostic.code === 'invalid-owner')).toBe(true);
    }
  });
});

describe('comments, blanks and syntax diagnostics', () => {
  it('忽略空行、整行注释与行尾注释，并保留源码行号', () => {
    const codeowners = [
      '# top comment',
      '',
      '   ',
      '*.ts @typescript # inline comment',
      '\t# indented comment',
      '*.md docs@example.com#not-an-inline-comment',
    ].join('\n');

    const parsed = parseCodeowners(codeowners);

    expect(parsed.rules).toHaveLength(2);
    expect(parsed.rules[0]).toMatchObject({
      lineNumber: 4,
      pattern: '*.ts',
      owners: ['@typescript'],
    });
    expect(parsed.rules[1]).toMatchObject({
      lineNumber: 6,
      pattern: '*.md',
      owners: ['docs@example.com'],
    });
    expect(
      parsed.diagnostics.some(
        (diagnostic) =>
          diagnostic.lineNumber === 6 && diagnostic.code === 'comment-without-space',
      ),
    ).toBe(true);
  });

  it('为无 Owner 有效规则提供 info 诊断', () => {
    const parsed = parseCodeowners('/apps/github');
    expect(parsed.diagnostics).toContainEqual(
      expect.objectContaining({ severity: 'info', code: 'no-owners', lineNumber: 1 }),
    );
  });

  it('为字符区间、花括号、取反和非独立 ** 给出警告', () => {
    const parsed = parseCodeowners([
      'docs/[ab].md @octocat',
      'src/{a,b}.ts @octocat',
      '!generated.go @octocat',
      'src/**abc/*.ts @octocat',
    ].join('\n'));

    expect(parsed.rules).toHaveLength(4);
    expect(parsed.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(
      expect.arrayContaining([
        'unsupported-character-class',
        'unsupported-braces',
        'unsupported-negation',
        'unsupported-globstar-placement',
      ]),
    );
    expect(parsed.diagnostics.every((diagnostic) => diagnostic.lineNumber !== undefined)).toBe(true);
  });

  it('为可疑的未知反斜杠转义给出警告，并提示使用 / 分隔目录', () => {
    const parsed = parseCodeowners('src\\components\\Button.tsx @octocat');

    expect(parsed.rules).toHaveLength(1);
    expect(parsed.diagnostics).toContainEqual(
      expect.objectContaining({ severity: 'warning', code: 'unknown-escape', lineNumber: 1 }),
    );
  });

  it('拒绝根斜杠和未完成转义，并给出行号', () => {
    const parsed = parseCodeowners(['/ @octocat', 'docs/trailing\\'].join('\n'));

    expect(parsed.rules).toHaveLength(0);
    expect(parsed.diagnostics.map((diagnostic) => diagnostic.lineNumber)).toEqual([1, 2]);
    expect(parsed.diagnostics.every((diagnostic) => diagnostic.severity === 'error')).toBe(true);
  });
});

describe('path normalization and batch lookup', () => {
  it('统一反斜杠、绝对风格前导斜杠、重复斜杠与 . 段', () => {
    expect(normalizeRepositoryPath('\\src\\.\\components//Button.tsx')).toBe(
      'src/components/Button.tsx',
    );
    expect(normalizeRepositoryPath('/README.md')).toBe('README.md');
  });

  it('拒绝空路径和越过仓库根的 ..', () => {
    expect(() => normalizeRepositoryPath('   ')).toThrow(/路径为空/);
    expect(() => normalizeRepositoryPath('../outside.txt')).toThrow(/仓库根/);
  });

  it('批量处理多行路径并保留输入行号、规范化警告与统计', () => {
    const output = lookupCodeowners('*.ts @ts-team', [
      'src/a.ts',
      '/src/a.ts',
      '',
      'README.md',
      '../secret.ts',
    ]);

    expect(output.results).toHaveLength(5);
    expect(output.results.map((result) => result.lineNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(output.results[1]?.path).toBe('src/a.ts');
    expect(output.results[1]?.diagnostics[0]?.code).toBe('normalized-path');
    expect(output.results[3]?.status).toBe('no-match');
    expect(output.results[4]).toMatchObject({
      valid: false,
      status: 'invalid-path',
      owners: [],
      matchedRule: null,
    });
    expect(output.summary).toEqual({
      total: 5,
      valid: 3,
      withOwners: 2,
      withoutOwners: 0,
      unmatched: 1,
      invalidPaths: 2,
    });
  });

  it('字符串批量输入忽略空白行但保留原始行号', () => {
    const output = lookupCodeowners('* @octocat', 'a.txt\n\n  \r\nb.txt\r\n');

    expect(output.results.map((result) => result.lineNumber)).toEqual([1, 4]);
    expect(output.summary.total).toBe(2);
  });

  it('导出包含最终 Owner、生效规则和完整命中链的 CSV，并转义特殊字符', () => {
    const output = lookupCodeowners(
      ['* @default', '/docs/ @docs'].join('\n'),
      ['docs/a,"b".md', 'other.txt'],
    );
    const csv = resultsToCsv(output.results);
    const lines = csv.split('\r\n');

    expect(lines[0]).toContain('final_owners');
    expect(lines[1]).toContain('"docs/a,""b"".md"');
    expect(lines[1]).toContain('@docs');
    expect(lines[1]).toContain('L1 * [@default] | L2 /docs/ [@docs]');
    expect(lines[2]).toContain('other.txt');
  });
});

describe('direct pattern helper', () => {
  it('可直接测试单个 pattern，非法路径返回 false', () => {
    expect(matchCodeownersPattern('/docs/*.md', 'docs/guide.md')).toBe(true);
    expect(matchCodeownersPattern('/docs/*.md', 'docs/nested/guide.md')).toBe(false);
    expect(matchCodeownersPattern('docs/API\\ Guide.md', 'docs/API Guide.md')).toBe(true);
    expect(matchCodeownersPattern('*', '../outside')).toBe(false);
  });
});
