/**
 * robots.txt 解析与路径匹配纯函数。
 * 仅在内存中处理文本，不抓取 robots.txt，也不访问待测试 URL。
 */

export type RobotsDecision = 'allow' | 'disallow';
export type RobotsDirective = 'Allow' | 'Disallow';

export interface RobotsRule {
  directive: RobotsDirective;
  /** 去掉注释和首尾空白后的路径值 */
  value: string;
  /** 原始指令行（保留行内注释） */
  raw: string;
  lineNumber: number;
  /** 路径值长度，用于最长规则优先比较 */
  length: number;
  hasAsterisk: boolean;
  endAnchored: boolean;
  /** 包含 * 或结尾 $ 时为 true */
  wildcard: boolean;
}

export interface RobotsGroup {
  /** 从 1 开始的规则组序号 */
  index: number;
  agents: string[];
  rules: RobotsRule[];
}

export interface MatchedRule extends RobotsRule {
  groupIndex: number;
  /** 正则实际匹配到的目标前缀长度 */
  matchedLength: number;
}

export interface SelectedUserAgentGroup {
  group: RobotsGroup;
  /** 组内实际命中的 User-agent；回退时为 * */
  matchedAgent: string;
  matchedAgentLength: number;
  isWildcard: boolean;
}

export interface MatchChainItem {
  stage: 'group' | 'rule' | 'decision';
  message: string;
  detail: string;
  raw?: string;
  lineNumber?: number;
  groupIndex?: number;
  directive?: RobotsDirective;
  length?: number;
  matchedLength?: number;
  wildcard?: boolean;
  decision?: RobotsDecision;
}

export interface RobotsMatchResult {
  decision: RobotsDecision;
  allowed: boolean;
  /** 用于匹配的 path + query，fragment 已移除 */
  path: string;
  userAgent: string;
  emptyUserAgent: boolean;
  selection: SelectedUserAgentGroup | null;
  selectedGroup: RobotsGroup | null;
  /** 按优先级排序的全部命中规则 */
  matchedRules: MatchedRule[];
  /** 最终获胜规则；没有任何规则命中时为 null */
  matchedRule: MatchedRule | null;
  isDefaultAllow: boolean;
  chain: MatchChainItem[];
}

/**
 * 解析 robots.txt。连续的 User-agent 行归入同一组；一旦该组已有 Allow /
 * Disallow 指令（包括空 Disallow），再出现 User-agent 时开启新组。
 * Sitemap、Crawl-delay 等无关指令忽略。
 */
export function parseRobotsTxt(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let currentGroup: RobotsGroup | null = null;
  let groupHasDirectives = false;

  text.split(/\r?\n/).forEach((sourceLine, lineIndex) => {
    const lineNumber = lineIndex + 1;
    const raw = sourceLine.trim();
    const withoutComment = sourceLine.split('#', 1)[0] ?? '';
    const content = withoutComment.trim();

    if (content === '') {
      return;
    }

    const separatorIndex = content.indexOf(':');
    if (separatorIndex === -1) {
      return;
    }

    const key = content.slice(0, separatorIndex).trim().toLowerCase();
    const value = content.slice(separatorIndex + 1).trim();

    if (key === 'user-agent') {
      if (value === '') {
        return;
      }
      if (currentGroup === null || groupHasDirectives) {
        currentGroup = { index: groups.length + 1, agents: [], rules: [] };
        groups.push(currentGroup);
        groupHasDirectives = false;
      }
      currentGroup.agents.push(value);
      return;
    }

    if (key !== 'allow' && key !== 'disallow') {
      return;
    }

    if (currentGroup === null) {
      return;
    }

    // 空 Disallow 表示允许，但仍是结束当前 UA 组的指令。
    groupHasDirectives = true;
    if (value === '') {
      return;
    }

    const endAnchored = value.endsWith('$');
    const hasAsterisk = value.includes('*');
    currentGroup.rules.push({
      directive: key === 'allow' ? 'Allow' : 'Disallow',
      value,
      raw,
      lineNumber,
      length: value.length,
      hasAsterisk,
      endAnchored,
      wildcard: hasAsterisk || endAnchored,
    });
  });

  return groups;
}

/**
 * 从完整 URL 或相对路径中提取 path + query。
 * 相对路径必须以 / 开头，也接受 ?query；fragment 不参与匹配。
 */
export function resolveTargetPath(input: string): string {
  const target = input.trim();
  if (target === '') {
    throw new Error('请输入要测试的 URL 或路径。');
  }

  if (/^[a-z][a-z\d+.-]*:/i.test(target)) {
    let url: URL;
    try {
      url = new URL(target);
    } catch {
      throw new Error('URL 格式无效，请输入完整的 http(s) URL 或 /path?query。');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('仅支持 http(s) URL；也可以直接输入 /path?query。');
    }
    return `${url.pathname}${url.search}`;
  }

  if (/\s/.test(target)) {
    throw new Error('路径中不能包含未转义的空白，请检查 URL。');
  }

  const withoutFragment = target.split('#', 1)[0] ?? '';
  if (withoutFragment.startsWith('/')) {
    return withoutFragment;
  }
  if (withoutFragment.startsWith('?')) {
    return `/${withoutFragment}`;
  }

  throw new Error('相对路径必须以 / 开头，或输入完整的 http(s) URL。');
}

/** 判断候选 User-agent 是否是 UA 中某个产品 token 的大小写不敏感前缀。 */
function userAgentMatches(candidate: string, userAgent: string): boolean {
  const normalizedCandidate = candidate.trim().toLowerCase();
  if (normalizedCandidate === '' || normalizedCandidate === '*') {
    return false;
  }

  const tokens = userAgent.toLowerCase().split(/[\s;]+/).filter(Boolean);
  return tokens.some((token) => token.startsWith(normalizedCandidate));
}

/**
 * 选择 User-agent 组：所有具体候选中取匹配 token 前缀最长者；
 * 没有具体匹配时回退到任意 * 组，同长度或多个 * 均取最先出现者。
 */
export function selectUserAgentGroup(
  groups: RobotsGroup[],
  userAgent: string,
): SelectedUserAgentGroup | null {
  const normalizedUserAgent = userAgent.trim();
  let bestSpecific: SelectedUserAgentGroup | null = null;
  let firstWildcard: SelectedUserAgentGroup | null = null;

  for (const group of groups) {
    for (const agent of group.agents) {
      if (agent.trim() === '*') {
        if (firstWildcard === null) {
          firstWildcard = {
            group,
            matchedAgent: agent,
            matchedAgentLength: 1,
            isWildcard: true,
          };
        }
        continue;
      }

      if (!userAgentMatches(agent, normalizedUserAgent)) {
        continue;
      }

      const matchedAgentLength = agent.trim().length;
      if (
        bestSpecific === null ||
        matchedAgentLength > bestSpecific.matchedAgentLength
      ) {
        bestSpecific = {
          group,
          matchedAgent: agent,
          matchedAgentLength,
          isWildcard: false,
        };
      }
    }
  }

  return bestSpecific ?? firstWildcard;
}

function escapeRegExpCharacter(character: string): string {
  return /[.*+?^${}()|[\]\\]/.test(character) ? `\\${character}` : character;
}

/** 返回规则是否命中以及实际匹配的目标前缀长度。 */
export function matchPathRule(
  rule: RobotsRule,
  path: string,
): { matched: boolean; matchedLength: number } {
  let source = '^';
  const characters = Array.from(rule.value);

  characters.forEach((character, index) => {
    if (character === '*') {
      source += '.*';
      return;
    }
    if (character === '$' && index === characters.length - 1) {
      source += '$';
      return;
    }
    source += escapeRegExpCharacter(character);
  });

  const match = new RegExp(source).exec(path);
  return {
    matched: match !== null,
    matchedLength: match?.[0].length ?? 0,
  };
}

function compareMatchedRules(left: MatchedRule, right: MatchedRule): number {
  if (left.length !== right.length) {
    return right.length - left.length;
  }
  if (left.directive !== right.directive) {
    return left.directive === 'Allow' ? -1 : 1;
  }
  return 0;
}

/** 解析并判定 robots 文本与目标 URL；URL 非法时抛出中文错误。 */
export function matchRobots(
  robotsTxt: string,
  userAgent: string,
  urlOrPath: string,
): RobotsMatchResult {
  const path = resolveTargetPath(urlOrPath);
  const groups = parseRobotsTxt(robotsTxt);
  const emptyUserAgent = userAgent.trim() === '';
  const selection = selectUserAgentGroup(groups, userAgent);
  const chain: MatchChainItem[] = [];

  if (selection === null) {
    chain.push({
      stage: 'group',
      message: '未找到可用的 User-agent 组',
      detail: emptyUserAgent
        ? 'User-Agent 为空，且 robots.txt 中没有 * 组；按默认允许处理。'
        : '没有具体 User-agent 匹配，也没有 * 组；按默认允许处理。',
    });
  } else {
    chain.push({
      stage: 'group',
      groupIndex: selection.group.index,
      message: `命中第 ${selection.group.index} 组 · User-agent: ${selection.matchedAgent}`,
      detail: selection.isWildcard
        ? `${emptyUserAgent ? 'User-Agent 为空' : '无具体 UA 匹配'}，回退到 * 组；UA 匹配长度 ${selection.matchedAgentLength}。`
        : `具体 User-agent 前缀匹配，匹配长度 ${selection.matchedAgentLength}，优先于 * 及更短候选。`,
    });
  }

  const matchedRules: MatchedRule[] = [];
  if (selection !== null) {
    for (const rule of selection.group.rules) {
      const result = matchPathRule(rule, path);
      if (result.matched) {
        matchedRules.push({
          ...rule,
          groupIndex: selection.group.index,
          matchedLength: result.matchedLength,
        });
      }
    }
  }

  matchedRules.sort(compareMatchedRules);

  for (const rule of matchedRules) {
    chain.push({
      stage: 'rule',
      groupIndex: rule.groupIndex,
      lineNumber: rule.lineNumber,
      directive: rule.directive,
      raw: rule.raw,
      length: rule.length,
      matchedLength: rule.matchedLength,
      wildcard: rule.wildcard,
      decision: rule.directive === 'Allow' ? 'allow' : 'disallow',
      message: `${rule.directive}: ${rule.value}`,
      detail: `第 ${rule.lineNumber} 行 · 规则长度 ${rule.length} · 实际匹配 ${rule.matchedLength} 字符 · ${
        rule.wildcard
          ? `通配（${rule.hasAsterisk ? '*' : ''}${rule.hasAsterisk && rule.endAnchored ? ' + ' : ''}${rule.endAnchored ? '结尾 $' : ''}）`
          : '无通配'
      }`,
    });
  }

  const matchedRule = matchedRules[0] ?? null;
  const decision: RobotsDecision =
    matchedRule?.directive === 'Disallow' ? 'disallow' : 'allow';
  const isDefaultAllow = matchedRule === null;

  if (isDefaultAllow) {
    chain.push({
      stage: 'decision',
      decision: 'allow',
      message: '最终决定：允许（默认）',
      detail: '所选组中没有任何 Allow / Disallow 规则命中，因此默认允许。',
    });
  } else {
    chain.push({
      stage: 'decision',
      decision,
      raw: matchedRule.raw,
      lineNumber: matchedRule.lineNumber,
      groupIndex: matchedRule.groupIndex,
      message: `最终决定：${decision === 'allow' ? '允许' : '禁止'}`,
      detail: `采用优先级最高的 ${matchedRule.directive} 规则（第 ${matchedRule.lineNumber} 行）：规则长度 ${matchedRule.length}，${
        matchedRule.length === matchedRules[1]?.length && matchedRules[1] !== undefined
          ? '同长时 Allow 优先'
          : '最长匹配路径优先'
      }。`,
    });
  }

  return {
    decision,
    allowed: decision === 'allow',
    path,
    userAgent,
    emptyUserAgent,
    selection,
    selectedGroup: selection?.group ?? null,
    matchedRules,
    matchedRule,
    isDefaultAllow,
    chain,
  };
}

/** matchRobots 的语义化别名，便于界面按“评估”调用。 */
export const evaluateRobots = matchRobots;
