/**
 * .dockerignore 规则拼装与命中匹配（零依赖纯函数）
 *
 * 匹配语义对齐 Docker 构建上下文忽略规则（基于 Go filepath.Match + `**`）：
 * - 前导 `/` 表示仅锚定构建上下文根目录；不带 `/` 的规则可匹配任意层级
 * - 末尾 `/` 表示仅匹配目录
 * - 前导 `!` 为例外规则，可重新包含此前被忽略的路径（后写优先）
 * - `*` 不跨越路径分隔符，`**` 可匹配零到多级目录
 * 不触碰 DOM 与 React，错误以结果对象返回而非抛出。
 */

export interface DockerignoreGroup {
  id: string;
  label: string;
  rules: string[];
}

/** 内置预设分组，规则按组聚合后全局去重并稳定排序 */
export const PRESET_GROUPS: DockerignoreGroup[] = [
  {
    id: 'node',
    label: 'Node.js',
    rules: ['node_modules/', 'npm-debug.log*', 'yarn-debug.log*', 'yarn-error.log*', '.npm/'],
  },
  {
    id: 'python',
    label: 'Python',
    rules: ['__pycache__/', '*.py[cod]', '.venv/', 'venv/', '.pytest_cache/', '*.egg-info/'],
  },
  {
    id: 'go',
    label: 'Go',
    rules: ['*.test', '*.out', '/bin/', '/dist/'],
  },
  {
    id: 'java',
    label: 'Java / JVM',
    rules: ['target/', '.gradle/', '*.class', 'out/'],
  },
  {
    id: 'git',
    label: 'Git',
    rules: ['.git/', '.gitignore', '.gitattributes'],
  },
  {
    id: 'editor',
    label: '编辑器 / IDE',
    rules: ['.idea/', '.vscode/', '*.swp', '.DS_Store'],
  },
  {
    id: 'build',
    label: '构建产物',
    rules: ['build/', 'dist/', 'coverage/', '.cache/'],
  },
  {
    id: 'logs',
    label: '日志',
    rules: ['logs/', '*.log'],
  },
  {
    id: 'ci',
    label: 'CI / 缓存',
    rules: ['.github/', '.gitlab-ci.yml', '.circleci/'],
  },
  {
    id: 'secrets',
    label: '密钥 / 环境文件',
    rules: ['.env', '.env.*', '*.pem', '*.key'],
  },
  {
    id: 'docs-tests',
    label: '文档 / 测试',
    rules: ['docs/', '*.md', 'tests/', '__tests__/'],
  },
];

/** 安全相关的高优先级规则，未包含时在冗余提示中提醒 */
export const RECOMMENDED_RULES: { rule: string; tip: string }[] = [
  { rule: '.env', tip: '未忽略 .env，可能把环境变量与密钥打进构建上下文' },
  { rule: '.git/', tip: '未忽略 .git/，会把版本历史送入构建上下文并增大体积' },
  { rule: 'node_modules/', tip: 'Node 项目建议忽略 node_modules/，在镜像内重新安装依赖' },
];

/** 去除首尾空白与多余分隔符，得到规范化路径片段（统一为正斜杠、无首导斜杠） */
function normalizePath(path: string): string {
  return path
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

/** 普通片段（无 **）：`*`/`?` 不跨路径分隔符 */
function matchPlainSegment(pattern: string, value: string): boolean {
  let regex = '^';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern.charAt(i);
    if (ch === '*') {
      regex += '[^/]*';
    } else if (ch === '?') {
      regex += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
  }
  regex += '$';
  return new RegExp(regex).test(value);
}

/**
 * 递归匹配路径片段数组与 glob 片段数组，正确处理 `**`（跨零到多级）。
 */
function matchSegments(patterns: string[], values: string[]): boolean {
  if (patterns.length === 0) {
    return values.length === 0;
  }
  const [head, ...restPatterns] = patterns;

  if (head === '**') {
    // `**` 可吞掉零到多个路径片段，逐一枚举剩余起点
    for (let skip = 0; skip <= values.length; skip += 1) {
      if (matchSegments(restPatterns, values.slice(skip))) {
        return true;
      }
    }
    return false;
  }

  if (values.length === 0) {
    return false;
  }
  const [firstValue, ...restValues] = values;
  if (!matchPlainSegment(head ?? '', firstValue ?? '')) {
    return false;
  }
  return matchSegments(restPatterns, restValues);
}

export interface CompiledRule {
  negation: boolean;
  anchored: boolean;
  directoryOnly: boolean;
  patterns: string[];
}

/** 解析单条 .dockerignore 规则为结构化匹配描述 */
export function parseRule(rawRule: string): CompiledRule {
  let rule = rawRule.trim();
  const negation = rule.startsWith('!');
  if (negation) {
    rule = rule.slice(1);
  }
  const anchored = rule.startsWith('/');
  if (anchored) {
    rule = rule.slice(1);
  }
  const directoryOnly = rule.endsWith('/');
  if (directoryOnly) {
    rule = rule.slice(0, -1);
  }
  const patterns = rule.split('/').filter((segment) => segment !== '');
  return { negation, anchored, directoryOnly, patterns };
}

/** 判断某条规则是否命中目标路径片段；非锚定规则可从任意层级开始匹配 */
function ruleMatches(compiled: CompiledRule, valueSegments: string[]): boolean {
  const { anchored, patterns, directoryOnly } = compiled;
  const starts = anchored ? [0] : valueSegments.map((_, index) => index);
  return starts.some((start) => {
    const slice = valueSegments.slice(start);
    if (directoryOnly) {
      // 目录规则：命中目录本身或其后代，模式作为路径前缀出现即可
      if (patterns.length > slice.length) {
        return false;
      }
      return matchSegments(patterns, slice.slice(0, patterns.length));
    }
    // 文件/普通规则：模式需完整覆盖该层级起的全部路径片段
    return matchSegments(patterns, slice);
  });
}

export interface MatchResult {
  ignored: boolean;
  /** 命中的最后一条生效规则（含例外 `!`）；无命中为 null */
  matchedRule: string | null;
}

/**
 * 按规则出现顺序评估路径，后写的规则可覆盖先前结论（例外 `!` 重新包含）。
 * @param path 构建上下文内的相对路径，如 node_modules/debug/package.json
 */
export function matchPath(path: string, rules: string[]): MatchResult {
  const target = normalizePath(path);
  const valueSegments = target === '' ? [] : target.split('/');
  let ignored = false;
  let matchedRule: string | null = null;

  rules.forEach((rawRule) => {
    const rule = rawRule.trim();
    if (rule === '' || rule.startsWith('#')) {
      return;
    }
    const compiled = parseRule(rule);
    if (ruleMatches(compiled, valueSegments)) {
      ignored = !compiled.negation;
      matchedRule = rule;
    }
  });

  return { ignored, matchedRule };
}

/** 汇总选中分组规则与自定义规则，去重并保持稳定顺序（首次出现顺序） */
export function collectRules(selectedGroupIds: string[], customRules: string[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const push = (rule: string) => {
    const trimmed = rule.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      return;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      ordered.push(trimmed);
    }
  };

  PRESET_GROUPS.filter((group) => selectedGroupIds.includes(group.id)).forEach((group) => {
    group.rules.forEach(push);
  });
  customRules.forEach(push);

  return ordered;
}

/** 生成带分组注释的 .dockerignore 文件文本 */
export function buildDockerignore(selectedGroupIds: string[], customRules: string[]): string {
  const blocks: string[] = ['# Generated by .dockerignore generator'];

  PRESET_GROUPS.filter((group) => selectedGroupIds.includes(group.id)).forEach((group) => {
    const lines = group.rules;
    blocks.push(`\n# ${group.label}\n${lines.join('\n')}`);
  });

  const custom = customRules.map((rule) => rule.trim()).filter((rule) => rule !== '');
  if (custom.length > 0) {
    blocks.push(`\n# Custom rules\n${custom.join('\n')}`);
  }

  return `${blocks.join('\n')}\n`;
}

/** 针对已收集规则计算冗余/安全提示 */
export function findWarnings(rules: string[]): string[] {
  const joined = rules.join('\n');
  return RECOMMENDED_RULES.filter((item) => !joined.includes(item.rule)).map((item) => item.tip);
}
