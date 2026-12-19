export type EdgeKind = 'pre' | 'post' | 'run' | 'shorthand';

export type WarningCode =
  | 'dynamic-command'
  | 'command-substitution'
  | 'shell-syntax'
  | 'external-scope';

export interface ScriptInfo {
  name: string;
  command: string;
  lifecycle: 'pre' | 'post' | null;
  lifecycleTarget: string | null;
}

export interface ScriptEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  reference: string;
  occurrences: number;
  optionalOccurrences: number;
  optional: boolean;
}

export interface MissingScript {
  name: string;
  sources: string[];
  requiredReferences: number;
  optionalReferences: number;
  optional: boolean;
}

export interface AnalysisWarning {
  script: string;
  code: WarningCode;
  message: string;
}

export interface CallCycle {
  path: string[];
  self: boolean;
}

export interface ScriptGraph {
  scripts: ScriptInfo[];
  edges: ScriptEdge[];
  missing: MissingScript[];
  cycles: CallCycle[];
  cyclesTruncated: boolean;
  warnings: AnalysisWarning[];
  summary: {
    scriptCount: number;
    edgeCount: number;
    missingCount: number;
    cycleCount: number;
    warningCount: number;
  };
}

export type AnalysisResult =
  | { ok: true; graph: ScriptGraph }
  | { ok: false; error: string };

export interface ReachableNode {
  name: string;
  depth: number;
  path: string[];
  missing: boolean;
}

export interface ScriptInspection {
  name: string;
  exists: boolean;
  command: string | null;
  outgoing: ScriptEdge[];
  incoming: ScriptEdge[];
  direct: ReachableNode[];
  indirect: ReachableNode[];
}

interface ShellToken {
  value: string;
  dynamic: boolean;
}

interface ShellSegment {
  tokens: ShellToken[];
  hasSubstitution: boolean;
}

interface ShellScanResult {
  segments: ShellSegment[];
  closedQuote: boolean;
}

const MAX_CYCLES = 100;
const MAX_CYCLE_STEPS = 50_000;

const NPM_ALIASES: Record<string, string> = {
  t: 'test',
  test: 'test',
  start: 'start',
  stop: 'stop',
  restart: 'restart',
};

const NPM_BUILTIN_COMMANDS = new Set([
  'access',
  'adduser',
  'audit',
  'bugs',
  'build',
  'cache',
  'ci',
  'completion',
  'config',
  'dedupe',
  'deprecate',
  'diff',
  'dist-tag',
  'docs',
  'doctor',
  'edit',
  'exec',
  'explain',
  'explore',
  'find-dupes',
  'fund',
  'help',
  'help-search',
  'init',
  'install',
  'install-ci-test',
  'install-test',
  'link',
  'll',
  'login',
  'logout',
  'ls',
  'org',
  'outdated',
  'owner',
  'pack',
  'ping',
  'pkg',
  'prefix',
  'profile',
  'publish',
  'prune',
  'query',
  'rebuild',
  'repo',
  'root',
  'run-script',
  'search',
  'set',
  'shrinkwrap',
  'star',
  'stars',
  'team',
  'token',
  'uninstall',
  'unpublish',
  'unstar',
  'update',
  'version',
  'view',
  'whoami',
  'x',
]);

const SHELL_PREFIX_WORDS = new Set([
  '!',
  '{',
  '}',
  'if',
  'then',
  'else',
  'elif',
  'do',
  'while',
  'until',
]);

const EXTERNAL_VALUE_OPTIONS = new Set(['--prefix', '--workspace', '-w']);

const VALUE_OPTIONS = new Set([
  ...EXTERNAL_VALUE_OPTIONS,
  '--loglevel',
  '--registry',
  '--userconfig',
  '--globalconfig',
  '--cache',
  '--script-shell',
  '--shell',
  '--otp',
  '--tag',
  '--access',
  '--before',
  '--fetch-timeout',
  '--fetch-retries',
  '--report',
]);

const BOOLEAN_OPTIONS = new Set([
  '--silent',
  '-s',
  '--if-present',
  '--ignore-scripts',
  '--foreground-scripts',
  '--scripts-prepend-node-path',
  '--yes',
  '-y',
  '--no',
  '--dry-run',
  '--force',
  '--json',
  '--parseable',
  '--global',
  '-g',
  '--save',
  '--save-dev',
  '--save-optional',
  '--save-peer',
  '--no-save',
  '--no-audit',
  '--no-fund',
  '--no-package-lock',
  '--package-lock-only',
  '--include-workspace-root',
  '--workspaces',
  '-ws',
]);

function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isExplicitCallEdge(edge: ScriptEdge): boolean {
  return edge.kind === 'run' || edge.kind === 'shorthand';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEnvironmentAssignment(value: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(value);
}

function consumeBalancedSubstitution(
  command: string,
  openParenIndex: number,
): number {
  let depth = 1;
  let index = openParenIndex;
  let quote: '"' | "'" | null = null;

  while (index < command.length) {
    const char = command[index];
    if (!char) break;

    if (char === '\\') {
      index += 2;
      continue;
    }

    if (quote === "'") {
      if (char === "'") quote = null;
      index += 1;
      continue;
    }

    if (char === '"') {
      quote = quote === '"' ? null : '"';
      index += 1;
      continue;
    }

    if (char === "'") {
      quote = "'";
      index += 1;
      continue;
    }

    if (char === '(') depth += 1;
    if (char === ')') {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }

  return command.length;
}

function consumeBacktick(command: string, startIndex: number): number {
  let index = startIndex + 1;
  while (index < command.length) {
    const char = command[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '`') return index + 1;
    index += 1;
  }
  return command.length;
}

/**
 * 只做轻量 Shell 分词：识别未加引号的命令分隔符，避免把 echo 或引号里的
 * 文本误判为 npm 调用。变量、命令替换和未闭合引号会交由上层产生提醒。
 */
function scanShell(command: string): ShellScanResult {
  const segments: ShellSegment[] = [];
  const tokens: ShellToken[] = [];
  let tokenValue = '';
  let tokenDynamic = false;
  let hasToken = false;
  let hasSubstitution = false;
  let quote: '"' | "'" | null = null;
  let closedQuote = true;

  const pushToken = (): void => {
    if (!hasToken) return;
    tokens.push({ value: tokenValue, dynamic: tokenDynamic });
    tokenValue = '';
    tokenDynamic = false;
    hasToken = false;
  };

  const endSegment = (): void => {
    pushToken();
    if (tokens.length > 0) {
      segments.push({ tokens: [...tokens], hasSubstitution });
    }
    tokens.length = 0;
    hasSubstitution = false;
  };

  let index = 0;
  while (index < command.length) {
    const char = command[index];
    if (!char) break;

    if (quote === "'") {
      if (char === "'") quote = null;
      else tokenValue += char;
      hasToken = true;
      index += 1;
      continue;
    }

    if (char === '\\') {
      const next = command[index + 1];
      if (next === undefined) {
        tokenValue += char;
        hasToken = true;
        index += 1;
        continue;
      }
      tokenValue += next;
      hasToken = true;
      index += 2;
      continue;
    }

    if (char === '`') {
      tokenDynamic = true;
      hasToken = true;
      hasSubstitution = true;
      const end = consumeBacktick(command, index);
      tokenValue += command.slice(index, end);
      index = end;
      continue;
    }

    if (char === '$') {
      tokenDynamic = true;
      hasToken = true;
      if (command[index + 1] === '(') {
        hasSubstitution = true;
        const end = consumeBalancedSubstitution(command, index + 2);
        tokenValue += command.slice(index, end);
        index = end;
      } else {
        tokenValue += char;
        index += 1;
      }
      continue;
    }

    if (char === "'" && quote !== '"') {
      quote = "'";
      hasToken = true;
      index += 1;
      continue;
    }

    if (char === '"') {
      quote = quote === '"' ? null : '"';
      hasToken = true;
      index += 1;
      continue;
    }

    if (quote === '"') {
      tokenValue += char;
      hasToken = true;
      index += 1;
      continue;
    }

    if (/\s/.test(char)) {
      pushToken();
      index += 1;
      continue;
    }

    if (char === ';' || char === '|' || char === '&' || char === '\n' || char === '\r') {
      endSegment();
      index += 1;
      continue;
    }

    if (char === '(' || char === ')') {
      endSegment();
      index += 1;
      continue;
    }

    tokenValue += char;
    hasToken = true;
    index += 1;
  }

  if (quote !== null) closedQuote = false;
  endSegment();

  return { segments, closedQuote };
}

export function analyzePackageJson(input: string): AnalysisResult {
  if (input.trim() === '') {
    return { ok: false, error: '请输入 package.json 内容。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'JSON 语法错误';
    return { ok: false, error: `JSON 解析失败：${detail}` };
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, error: 'package.json 顶层必须是 JSON 对象，不能是数组、null 或原始值。' };
  }

  if (!Object.hasOwn(parsed, 'scripts')) {
    return { ok: false, error: '未找到 scripts 字段；请至少提供一个本地脚本。' };
  }

  const rawScripts = parsed.scripts;
  if (!isPlainRecord(rawScripts)) {
    return { ok: false, error: 'scripts 必须是“脚本名 → 命令字符串”的对象。' };
  }

  const entries = Object.entries(rawScripts);
  if (entries.length === 0) {
    return { ok: false, error: 'scripts 为空；添加至少一个脚本后才能分析调用关系。' };
  }

  const commands = new Map<string, string>();
  for (const [name, command] of entries) {
    if (typeof command !== 'string') {
      return {
        ok: false,
        error: `脚本 ${JSON.stringify(name)} 的值必须是字符串，当前为 ${
          Array.isArray(command) ? '数组' : command === null ? 'null' : typeof command
        }。`,
      };
    }
    commands.set(name, command);
  }

  const scriptNames = [...commands.keys()].sort(compareNames);
  const edges = new Map<string, ScriptEdge>();
  const warnings: AnalysisWarning[] = [];
  const warningKeys = new Set<string>();

  const addWarning = (
    script: string,
    code: WarningCode,
    message: string,
  ): void => {
    const key = `${script}\u0000${code}`;
    if (warningKeys.has(key)) return;
    warningKeys.add(key);
    warnings.push({ script, code, message });
  };

  const addEdge = (
    source: string,
    target: string,
    kind: EdgeKind,
    reference: string,
    optional = false,
  ): void => {
    const id = `${source}\u0000${target}\u0000${kind}`;
    const existing = edges.get(id);
    if (existing) {
      existing.occurrences += 1;
      existing.optionalOccurrences += optional ? 1 : 0;
      existing.optional = existing.optional && optional;
      if (!optional) existing.reference = reference;
      return;
    }
    edges.set(id, {
      id,
      source,
      target,
      kind,
      reference,
      occurrences: 1,
      optionalOccurrences: optional ? 1 : 0,
      optional,
    });
  };

  for (const name of scriptNames) {
    if (name.length > 3 && name.startsWith('pre')) {
      const target = name.slice(3);
      if (commands.has(target)) {
        addEdge(name, target, 'pre', `自动关联：${name} → ${target}`);
      }
    }
    if (name.length > 4 && name.startsWith('post')) {
      const target = name.slice(4);
      if (commands.has(target)) {
        addEdge(target, name, 'post', `自动关联：${target} → ${name}`);
      }
    }
  }

  const isExternalOption = (token: ShellToken): boolean => {
    if (token.dynamic || !token.value.startsWith('-')) return false;
    const [rawName] = token.value.split('=', 1);
    const name = rawName ?? token.value;
    if (name === '--workspaces' || name === '-ws') {
      return !/=(?:0|false|no)$/i.test(token.value);
    }
    return EXTERNAL_VALUE_OPTIONS.has(name);
  };

  const warnExternalScope = (script: string): void => {
    addWarning(
      script,
      'external-scope',
      '检测到 --prefix 或 --workspace 等跨目录 / workspace 范围参数，未将该调用归入当前清单。',
    );
  };

  const parseOption = (
    tokens: ShellToken[],
    index: number,
    script: string,
  ): { advanced: number; external: boolean } | null => {
    const token = tokens[index];
    if (!token || token.dynamic || !token.value.startsWith('-')) {
      return null;
    }

    const [rawName] = token.value.split('=', 1);
    const name = rawName ?? token.value;
    if (isExternalOption(token)) {
      warnExternalScope(script);
      return { advanced: 0, external: true };
    }

    if (token.value.includes('=')) return { advanced: 0, external: false };

    if (VALUE_OPTIONS.has(name)) {
      return { advanced: 1, external: false };
    }

    if (BOOLEAN_OPTIONS.has(name)) {
      return { advanced: 0, external: false };
    }

    return null;
  };

  const parseNpmSegment = (
    tokens: ShellToken[],
    npmIndex: number,
    source: string,
  ): void => {
    let index = npmIndex + 1;
    let runMode = false;
    let runCommand = 'run';
    let optional = false;

    while (index < tokens.length) {
      const token = tokens[index];
      if (!token) return;

      if (token.dynamic) {
        if (!token.value.includes('$(') && !token.value.includes('`')) {
          addWarning(
            source,
            'dynamic-command',
            'npm 命令或脚本名包含变量 / 动态表达式；未展开该调用，也未把变量文本当作脚本名。',
          );
        }
        return;
      }

      if (!runMode && isExternalOption(token)) {
        warnExternalScope(source);
        return;
      }

      if (!runMode) {
        if (token.value === 'run' || token.value === 'run-script') {
          runMode = true;
          runCommand = token.value;
          index += 1;
          continue;
        }

        if (token.value.startsWith('-') && token.value !== '-') {
          const option = parseOption(tokens, index, source);
          if (!option) {
            addWarning(
              source,
              'dynamic-command',
              `无法可靠解析 npm 全局参数 ${token.value}，因此未猜测后续脚本调用。`,
            );
            return;
          }
          index += 1 + Math.min(option.advanced, Math.max(0, tokens.length - index - 1));
          continue;
        }

        const aliasTarget = NPM_ALIASES[token.value];
        if (aliasTarget) {
          if (commands.has(aliasTarget)) {
            addEdge(source, aliasTarget, 'shorthand', `npm ${token.value}`, false);
          }
          return;
        }

        if (commands.has(token.value) && !NPM_BUILTIN_COMMANDS.has(token.value)) {
          addEdge(source, token.value, 'shorthand', `npm ${token.value}`, false);
        }
        return;
      }

      if (token.value === '--') {
        index += 1;
        continue;
      }

      if (token.value.startsWith('-') && token.value !== '-') {
        const option = parseOption(tokens, index, source);
        if (!option) {
          addWarning(
            source,
            'dynamic-command',
            `无法可靠解析 npm run 参数 ${token.value}，因此未猜测脚本名。`,
          );
          return;
        }
        if (option.external) return;
        const [optionName] = token.value.split('=', 1);
        if (
          optionName === '--if-present' &&
          !/=(?:0|false|no)$/i.test(token.value)
        ) {
          optional = true;
        }
        index += 1 + Math.min(option.advanced, Math.max(0, tokens.length - index - 1));
        continue;
      }

      for (let argumentIndex = index + 1; argumentIndex < tokens.length; argumentIndex += 1) {
        const argument = tokens[argumentIndex];
        if (!argument || argument.value === '--') break;
        if (isExternalOption(argument)) {
          warnExternalScope(source);
          return;
        }
        if (
          !argument.dynamic &&
          argument.value.startsWith('-') &&
          argument.value !== '-'
        ) {
          const [optionName] = argument.value.split('=', 1);
          if (
            optionName === '--if-present' &&
            !/=(?:0|false|no)$/i.test(argument.value)
          ) {
            optional = true;
          }
        }
      }

      addEdge(
        source,
        token.value,
        'run',
        `npm ${runCommand} ${token.value}`,
        optional,
      );
      return;
    }
  };

  for (const name of scriptNames) {
    const command = commands.get(name) ?? '';
    const scanned = scanShell(command);

    if (!scanned.closedQuote) {
      addWarning(
        name,
        'shell-syntax',
        '脚本中存在未闭合引号或不完整 Shell 结构；仅保留已能确定的调用边。',
      );
    }

    for (const segment of scanned.segments) {
      if (segment.hasSubstitution) {
        addWarning(
          name,
          'command-substitution',
          '脚本包含命令替换或反引号；不会执行或展开其中的内容，也不会解析可能隐藏的额外 npm 调用。',
        );
      }

      let commandIndex = 0;
      while (commandIndex < segment.tokens.length) {
        const token = segment.tokens[commandIndex];
        if (!token) break;
        if (
          isEnvironmentAssignment(token.value) ||
          SHELL_PREFIX_WORDS.has(token.value)
        ) {
          commandIndex += 1;
          continue;
        }
        break;
      }

      const commandToken = segment.tokens[commandIndex];
      if (!commandToken) continue;

      if (commandToken.dynamic) {
        addWarning(
          name,
          'dynamic-command',
          '命令名来自动态变量或替换，无法判断其中是否包含 npm 调用。',
        );
        continue;
      }

      if (commandToken.value === 'npm' || commandToken.value === 'npm.cmd') {
        parseNpmSegment(segment.tokens, commandIndex, name);
      }
    }
  }

  const edgeList = [...edges.values()].sort((a, b) => {
    return (
      compareNames(a.source, b.source) ||
      compareNames(a.target, b.target) ||
      compareNames(a.kind, b.kind)
    );
  });

  const missingMap = new Map<
    string,
    { name: string; sources: Set<string>; required: number; optional: number }
  >();

  for (const edge of edgeList) {
    if (commands.has(edge.target)) continue;
    let missing = missingMap.get(edge.target);
    if (!missing) {
      missing = {
        name: edge.target,
        sources: new Set<string>(),
        required: 0,
        optional: 0,
      };
      missingMap.set(edge.target, missing);
    }
    missing.sources.add(edge.source);
    missing.optional += edge.optionalOccurrences;
    missing.required += edge.occurrences - edge.optionalOccurrences;
  }

  const missing: MissingScript[] = [...missingMap.values()]
    .map((item) => ({
      name: item.name,
      sources: [...item.sources].sort(compareNames),
      requiredReferences: item.required,
      optionalReferences: item.optional,
      optional: item.required === 0,
    }))
    .sort((a, b) => compareNames(a.name, b.name));

  // 执行图包含脚本命令中的主动调用，以及 npm 自动触发的 pre/post。
  // 运行 main 会先执行 pre main，并在 main 结束后执行 post main；
  // 展示用的 pre 边方向是“先于 main”，与这里的执行触发方向相反。
  const executionAdjacency = new Map<string, string[]>();
  for (const name of scriptNames) executionAdjacency.set(name, []);
  for (const edge of edgeList) {
    if (!commands.has(edge.target)) continue;
    if (isExplicitCallEdge(edge)) {
      executionAdjacency.get(edge.source)?.push(edge.target);
    } else if (edge.kind === 'pre') {
      executionAdjacency.get(edge.target)?.push(edge.source);
    } else if (edge.kind === 'post') {
      executionAdjacency.get(edge.source)?.push(edge.target);
    }
  }
  for (const [source, targets] of executionAdjacency) {
    executionAdjacency.set(source, [...new Set(targets)].sort(compareNames));
  }

  const cycles: CallCycle[] = [];
  let cycleSteps = 0;
  let cyclesTruncated = false;

  interface CycleFrame {
    current: string;
    targetIndex: number;
  }

  for (const start of scriptNames) {
    if (cyclesTruncated) break;
    const path = [start];
    const inPath = new Set([start]);
    const frames: CycleFrame[] = [{ current: start, targetIndex: 0 }];

    // 使用显式栈，避免长脚本链在递归 DFS 中耗尽调用栈。
    while (frames.length > 0 && !cyclesTruncated) {
      const frame = frames[frames.length - 1];
      if (!frame) break;
      const targets = executionAdjacency.get(frame.current) ?? [];

      if (frame.targetIndex >= targets.length) {
        frames.pop();
        if (path.length > 1) {
          path.pop();
          inPath.delete(frame.current);
        }
        continue;
      }

      const target = targets[frame.targetIndex];
      frame.targetIndex += 1;
      if (target === undefined) continue;

      cycleSteps += 1;
      if (cycleSteps > MAX_CYCLE_STEPS) {
        cyclesTruncated = true;
        break;
      }
      if (target < start) continue;

      if (target === start) {
        if (cycles.length >= MAX_CYCLES) {
          cyclesTruncated = true;
          break;
        }
        cycles.push({ path: [...path, start], self: path.length === 1 });
        continue;
      }

      if (inPath.has(target)) continue;
      inPath.add(target);
      path.push(target);
      frames.push({ current: target, targetIndex: 0 });
    }
  }

  cycles.sort((a, b) => {
    return a.path.length - b.path.length || compareNames(a.path.join('\0'), b.path.join('\0'));
  });

  const scripts: ScriptInfo[] = scriptNames.map((name) => {
    const isPre = name.length > 3 && name.startsWith('pre') && commands.has(name.slice(3));
    const isPost = name.length > 4 && name.startsWith('post') && commands.has(name.slice(4));
    return {
      name,
      command: commands.get(name) ?? '',
      lifecycle: isPre ? 'pre' : isPost ? 'post' : null,
      lifecycleTarget: isPre ? name.slice(3) : isPost ? name.slice(4) : null,
    };
  });

  return {
    ok: true,
    graph: {
      scripts,
      edges: edgeList,
      missing,
      cycles,
      cyclesTruncated,
      warnings,
      summary: {
        scriptCount: scripts.length,
        edgeCount: edgeList.length,
        missingCount: missing.length,
        cycleCount: cycles.length,
        warningCount: warnings.length,
      },
    },
  };
}

export function getScriptInspection(
  graph: ScriptGraph,
  selectedName: string,
): ScriptInspection | null {
  const script = graph.scripts.find((item) => item.name === selectedName);
  const isMissing = graph.missing.some((item) => item.name === selectedName);
  if (!script && !isMissing) return null;

  const outgoing = graph.edges
    .filter((edge) => edge.source === selectedName)
    .sort((a, b) => compareNames(a.target, b.target) || compareNames(a.kind, b.kind));
  const incoming = graph.edges
    .filter((edge) => edge.target === selectedName)
    .sort((a, b) => compareNames(a.source, b.source) || compareNames(a.kind, b.kind));

  const directByTarget = new Map<string, ReachableNode>();
  for (const edge of outgoing) {
    if (!isExplicitCallEdge(edge) || directByTarget.has(edge.target)) continue;
    directByTarget.set(edge.target, {
      name: edge.target,
      depth: 1,
      path: [selectedName, edge.target],
      missing: !graph.scripts.some((item) => item.name === edge.target),
    });
  }

  const direct = [...directByTarget.values()].sort((a, b) => compareNames(a.name, b.name));
  const visited = new Set<string>([selectedName, ...directByTarget.keys()]);
  const queue: ReachableNode[] = direct.filter((item) => !item.missing);
  const indirect: ReachableNode[] = [];
  let queueIndex = 0;

  while (queueIndex < queue.length) {
    const current = queue[queueIndex];
    queueIndex += 1;
    if (!current) continue;

    for (const edge of outgoingFor(graph, current.name)) {
      if (visited.has(edge.target)) continue;
      visited.add(edge.target);
      const missing = !graph.scripts.some((item) => item.name === edge.target);
      const next: ReachableNode = {
        name: edge.target,
        depth: current.depth + 1,
        path: [...current.path, edge.target],
        missing,
      };
      indirect.push(next);
      if (!missing) queue.push(next);
    }
  }

  indirect.sort((a, b) => a.depth - b.depth || compareNames(a.name, b.name));

  return {
    name: selectedName,
    exists: Boolean(script),
    command: script?.command ?? null,
    outgoing,
    incoming,
    direct,
    indirect,
  };
}

function outgoingFor(graph: ScriptGraph, source: string): ScriptEdge[] {
  return graph.edges.filter(
    (edge) => edge.source === source && isExplicitCallEdge(edge),
  );
}

export const EDGE_KIND_LABELS: Record<EdgeKind, string> = {
  pre: 'pre 关联',
  post: 'post 关联',
  run: 'npm run',
  shorthand: 'npm 简写',
};
