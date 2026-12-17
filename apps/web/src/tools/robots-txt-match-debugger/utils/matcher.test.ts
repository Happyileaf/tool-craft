import { describe, expect, it } from 'vitest';
import {
  matchRobots,
  parseRobotsTxt,
  resolveTargetPath,
  selectUserAgentGroup,
} from './matcher';

const GOOGLEBOT =
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

describe('parseRobotsTxt', () => {
  it('忽略注释、空行和 Sitemap，并记录行号与规则原文', () => {
    const robots = [
      '# 顶部注释',
      '',
      'User-agent: * # 行内注释',
      'Disallow: /private # 私有目录',
      '',
      'Sitemap: https://example.com/sitemap.xml',
      'Crawl-delay: 10',
      'Allow: /public',
    ].join('\n');

    const groups = parseRobotsTxt(robots);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.agents).toEqual(['*']);
    expect(groups[0]?.rules).toHaveLength(2);
    expect(groups[0]?.rules[0]).toMatchObject({
      directive: 'Disallow',
      value: '/private',
      raw: 'Disallow: /private # 私有目录',
      lineNumber: 4,
    });
    expect(groups[0]?.rules[1]?.lineNumber).toBe(8);
  });

  it('将同一组连续多个 User-agent 合并，空 Disallow 不当作禁止规则', () => {
    const groups = parseRobotsTxt(
      'User-agent: Googlebot\nUser-agent: Googlebot-Image\nDisallow:\nAllow: /images',
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]?.agents).toEqual(['Googlebot', 'Googlebot-Image']);
    expect(groups[0]?.rules).toHaveLength(1);
    expect(groups[0]?.rules[0]?.directive).toBe('Allow');
  });
});

describe('User-agent 组选择', () => {
  it('优先最长具体 token 前缀，其次 *，而非跨组合并规则', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /fallback',
      'User-agent: Googlebot',
      'Disallow: /short',
      'User-agent: Googlebot-Image',
      'Allow: /images',
      'Disallow: /private-images',
    ].join('\n');

    const result = matchRobots(robots, 'Googlebot-Image/1.0', '/private-images');
    expect(result.selection?.matchedAgent).toBe('Googlebot-Image');
    expect(result.selectedGroup?.index).toBe(3);
    expect(result.matchedRule?.directive).toBe('Disallow');
    expect(result.matchedRules).toHaveLength(1);

    const short = matchRobots(robots, GOOGLEBOT, '/short');
    expect(short.selection?.matchedAgent).toBe('Googlebot');
    expect(short.decision).toBe('disallow');

    const fallback = matchRobots(robots, 'Baiduspider/2.0', '/fallback');
    expect(fallback.selection?.matchedAgent).toBe('*');
    expect(fallback.decision).toBe('disallow');
  });

  it('空 Disallow 也会结束当前 UA 组，后续 User-agent 不继承前组', () => {
    const robots = [
      'User-agent: Googlebot',
      'Disallow:',
      'User-agent: Googlebot-Image',
      'Disallow: /images',
    ].join('\n');

    const groups = parseRobotsTxt(robots);
    expect(groups).toHaveLength(2);

    const result = matchRobots(robots, 'Googlebot/1.0', '/images');
    expect(result.selection?.matchedAgent).toBe('Googlebot');
    expect(result.selectedGroup?.index).toBe(1);
    expect(result.allowed).toBe(true);
    expect(result.isDefaultAllow).toBe(true);
  });

  it('空 UA 明确按 * 回退；没有 * 时不选择具体组', () => {
    const withWildcard = parseRobotsTxt('User-agent: *\nDisallow: /admin');
    const empty = matchRobots('User-agent: *\nDisallow: /admin', '   ', '/admin');
    expect(empty.emptyUserAgent).toBe(true);
    expect(empty.selection?.isWildcard).toBe(true);
    expect(empty.decision).toBe('disallow');

    const withoutWildcard = parseRobotsTxt('User-agent: Googlebot\nDisallow: /');
    expect(selectUserAgentGroup(withoutWildcard, '')).toBeNull();
    expect(selectUserAgentGroup(withWildcard, GOOGLEBOT)?.matchedAgent).toBe('*');
  });
});

describe('路径优先级', () => {
  it('最长匹配路径优先，即使短规则写在后面', () => {
    const robots = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /private',
      'Allow: /private/public',
    ].join('\n');

    const result = matchRobots(robots, GOOGLEBOT, '/private/public/page');
    expect(result.allowed).toBe(true);
    expect(result.matchedRule?.value).toBe('/private/public');
    expect(result.matchedRules.map((rule) => rule.value)).toEqual([
      '/private/public',
      '/private',
      '/',
    ]);
  });

  it('等长 Allow 优先于 Disallow，且不受指令顺序影响', () => {
    const disallowFirst = matchRobots(
      'User-agent: *\nDisallow: /page\nAllow: /page',
      GOOGLEBOT,
      '/page',
    );
    expect(disallowFirst.allowed).toBe(true);
    expect(disallowFirst.matchedRule?.directive).toBe('Allow');
    expect(disallowFirst.matchedRules[1]?.directive).toBe('Disallow');

    const allowFirst = matchRobots(
      'User-agent: *\nAllow: /page\nDisallow: /page',
      GOOGLEBOT,
      '/page',
    );
    expect(allowFirst.allowed).toBe(true);
    expect(allowFirst.matchedRule?.lineNumber).toBe(2);
  });

  it('普通路径按前缀匹配，* 匹配任意序列，结尾 $ 固定到目标末尾', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /*/private',
      'Allow: /public/*.pdf$',
      'Disallow: /exact$',
    ].join('\n');

    expect(matchRobots(robots, GOOGLEBOT, '/area/private/data').allowed).toBe(false);
    expect(matchRobots(robots, GOOGLEBOT, '/public/report.pdf?download=1').allowed).toBe(
      true,
    );
    expect(matchRobots(robots, GOOGLEBOT, '/public/report.pdf/page').allowed).toBe(true);
    expect(matchRobots(robots, GOOGLEBOT, '/exact').allowed).toBe(false);
    expect(matchRobots(robots, GOOGLEBOT, '/exact/child').allowed).toBe(true);

    const wildcard = matchRobots(robots, GOOGLEBOT, '/area/private/data');
    expect(wildcard.matchedRule?.wildcard).toBe(true);
    expect(wildcard.matchedRule?.hasAsterisk).toBe(true);
  });
});

describe('URL 与默认决定', () => {
  it('完整 URL 使用 path+query，忽略 fragment', () => {
    const robots = 'User-agent: *\nDisallow: /search?private=1\nDisallow: /fragment';
    const result = matchRobots(
      robots,
      GOOGLEBOT,
      'https://example.com/search?private=1#/fragment',
    );

    expect(result.path).toBe('/search?private=1');
    expect(result.decision).toBe('disallow');
    expect(result.matchedRule?.value).toBe('/search?private=1');
    expect(resolveTargetPath('/search?x=1#section')).toBe('/search?x=1');
  });

  it('相对 path?query 直接匹配；仅 fragment 不参与', () => {
    expect(
      matchRobots('User-agent: *\nDisallow: /search?q=secret', GOOGLEBOT, '/search?q=secret#top')
        .decision,
    ).toBe('disallow');
    expect(resolveTargetPath('?q=secret#top')).toBe('/?q=secret');
  });

  it('没有命中规则时默认允许，并明确标记默认允许', () => {
    const result = matchRobots(
      'User-agent: *\nDisallow: /admin\nAllow: /private',
      GOOGLEBOT,
      '/welcome',
    );
    expect(result.allowed).toBe(true);
    expect(result.isDefaultAllow).toBe(true);
    expect(result.matchedRule).toBeNull();
    expect(result.chain.at(-1)?.message).toBe('最终决定：允许（默认）');

    const noGroup = matchRobots('User-agent: Googlebot\nDisallow: /', 'Baiduspider', '/');
    expect(noGroup.isDefaultAllow).toBe(true);
    expect(noGroup.selection).toBeNull();
  });

  it('非法 URL、非 http(s) 协议和空目标给出错误', () => {
    expect(() => resolveTargetPath('not a url')).toThrow(/不能包含未转义的空白/);
    expect(() => resolveTargetPath('relative/path')).toThrow(/必须以 \/ 开头/);
    expect(() => resolveTargetPath('https://exa mple.com/path')).toThrow(/URL 格式无效/);
    expect(() => resolveTargetPath('ftp://example.com/file')).toThrow(/仅支持 http/);
    expect(() => resolveTargetPath('   ')).toThrow(/请输入/);
  });
});

describe('命中链', () => {
  it('至少包含组、规则原文、行号、匹配长度、通配信息和最终决定', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /admin*',
      'Allow: /admin/public',
    ].join('\n');
    const result = matchRobots(robots, '', '/admin/public/page');

    expect(result.chain[0]).toMatchObject({
      stage: 'group',
      groupIndex: 1,
      message: expect.stringContaining('User-agent: *'),
    });
    const winningRule = result.chain.find(
      (item) => item.stage === 'rule' && item.raw === 'Allow: /admin/public',
    );
    expect(winningRule).toMatchObject({
      lineNumber: 3,
      length: '/admin/public'.length,
      matchedLength: '/admin/public'.length,
      wildcard: false,
      decision: 'allow',
    });
    expect(result.chain.at(-1)).toMatchObject({
      stage: 'decision',
      decision: 'allow',
      lineNumber: 3,
    });
    expect(result.chain.some((item) => item.stage === 'rule')).toBe(true);
  });
});
