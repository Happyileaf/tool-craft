/**
 * 单份根目录 .gitignore 的路径匹配纯函数。
 * 不读取文件系统、不调用 Git，也不模拟已跟踪文件或多来源忽略规则。
 */

export const MAX_RULES = 300;
export const MAX_PATHS = 200;
export const MAX_PATH_LENGTH = 1024;
export const MAX_RULE_LENGTH = 1024;
export const MAX_PATH_DEPTH = 64;
export const MAX_RULES_TEXT_LENGTH = 200_000;
export const MAX_PATHS_TEXT_LENGTH = 100_000;

export type PathStatus = 'ignored' | 'not-ignored' | 'invalid-path';
export type DiagnosticSeverity = 'warning' | 'error';
export type MatchReason =
  | 'literal'
  | 'basename'
  | 'wildcard'
  | 'globstar'
  | 'character-class'
  | 'directory-only'
  | 'no-match';

export interface GitignoreDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  message: string;
  lineNumber?: number;
  raw?: string;
}

export interface GitignoreRule {
  lineNumber: number;
  /** 原始规则文本，保留转义与尾随标记 */
  raw: string;
  /** 去掉开头取反符后的模式 */
  pattern: string;
  negated: boolean;
  directoryOnly: boolean;
  /** 前导 /，或模式内部含有 /（不含末尾目录斜杠） */
  anchored: boolean;
  regex: RegExp;
}

export interface ParsedGitignore {
  rules: GitignoreRule[];
  diagnostics: GitignoreDiagnostic[];
}

export interface NormalizedRepositoryPath {
  path: string;
  isDirectory: boolean;
  warnings: string[];
}

export interface RuleNodeMatch {
  path: string;
  matched: boolean;
  reason: MatchReason;
}

export interface RuleChainItem extends GitignoreRule {
  /** 目标本身或任一祖先目录是否命中 */
  matched: boolean;
  targetMatched: boolean;
  reason: MatchReason;
  /** 目标自身的匹配检查 */
  target: RuleNodeMatch;
  /** 从仓库根到目标父目录的全部祖先检查结果 */
  ancestors: RuleNodeMatch[];
  /** 对当前目标最终判定起决定作用 */
  isFinal: boolean;
  /** 取反命中了已被排除的祖先目录，因而无法重新包含 */
  ineffectiveNegation: boolean;
}

export interface PathEvaluation {
  inputLine: number;
  inputPath: string;
  path: string;
  displayPath: string;
  isDirectory: boolean;
  valid: boolean;
  status: PathStatus;
  ignored: boolean;
  warnings: string[];
  error?: string;
  ancestors: string[];
  chain: RuleChainItem[];
  /** 最后一条直接命中目标本身的规则，不代表一定能越过被排除的父目录 */
  lastDirectMatch: RuleChainItem | null;
  /** 最终生效规则；默认未忽略时为 null */
  finalRule: RuleChainItem | null;
  finalMatchPath: string | null;
  /** 阻断目标重新包含的祖先目录及其生效规则 */
  blockedBy: {
    path: string;
    ruleLineNumber: number;
    rulePattern: string;
  } | null;
}

export interface PathEvaluationSummary {
  total: number;
  ignored: number;
  notIgnored: number;
  invalid: number;
}

export interface BatchEvaluation {
  results: PathEvaluation[];
  rules: GitignoreRule[];
  diagnostics: GitignoreDiagnostic[];
  summary: PathEvaluationSummary;
  truncatedPaths: boolean;
}

export interface EvaluateOptions {
  /** 按输入行号强制把未知类型的目标视为目录；末尾 / 始终表示目录 */
  directoryOverrides?: Record<number, boolean>;
}

const REGEX_SPECIAL_CHARACTERS = new Set([
  '\\',
  '^',
  '$',
  '.',
  '|',
  '+',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  '*',
  '?',
]);

function escapeRegExpCharacter(character: string): string {
  return REGEX_SPECIAL_CHARACTERS.has(character) ? `\\${character}` : character;
}

function isEscaped(raw: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && raw[cursor] === '\\'; cursor -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function stripUnescapedTrailingSpaces(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === ' ' && !isEscaped(value, end - 1)) {
    end -= 1;
  }
  return value.slice(0, end);
}

/** 读取字符类；找不到合法右括号时把左括号按普通字符处理。 */
function appendCharacterClass(source: string[], pattern: string, start: number): number {
  let index = start + 1;
  let body = '';

  if (pattern[index] === '!' || pattern[index] === '^') {
    body += '^';
    index += 1;
  }

  let closed = false;
  while (index < pattern.length) {
    const character = pattern[index] ?? '';
    if (character === '\\' && index + 1 < pattern.length) {
      body += escapeRegExpCharacter(pattern[index + 1] ?? '');
      index += 2;
      continue;
    }
    if (character === ']' && body !== '' && body !== '^') {
      closed = true;
      index += 1;
      break;
    }
    if (character === '\\' || character === ']' || character === '[') {
      body += `\\${character}`;
    } else {
      body += character;
    }
    index += 1;
  }

  if (!closed || body === '' || body === '^') {
    source.push('\\[');
    return start + 1;
  }

  source.push(`[${body}]`);
  return index;
}

interface GlobOptions {
  /** 不含前导 / 且不含内部 / 的规则可以匹配任意层级的同名路径段 */
  basename: boolean;
}

/** 将 gitignore glob 转为针对单个已知路径节点的正则。 */
function compileGlob(pattern: string, options: GlobOptions): RegExp {
  // 连续的独立 ** 对目录集合的重复量化没有意义；合并也可避免深层回溯。
  const segments = pattern
    .split('/')
    .filter((segment, index, all) => !(segment === '**' && all[index - 1] === '**'));

  const compileSegment = (segment: string): string => {
    let result = '';
    for (let index = 0; index < segment.length; ) {
      const character = segment[index] ?? '';
      if (character === '\\' && index + 1 < segment.length) {
        result += escapeRegExpCharacter(segment[index + 1] ?? '');
        index += 2;
        continue;
      }
      if (character === '[') {
        const classParts: string[] = [];
        const nextIndex = appendCharacterClass(classParts, segment, index);
        result += classParts[0] ?? '\\[';
        index = nextIndex;
        continue;
      }
      if (character === '*') {
        let starCount = 1;
        while (segment[index + starCount] === '*') {
          starCount += 1;
        }
        result += '[^/]*';
        index += starCount;
        continue;
      }
      if (character === '?') {
        result += '[^/]';
        index += 1;
        continue;
      }
      result += escapeRegExpCharacter(character);
      index += 1;
    }
    return result;
  };

  const build = (index: number): string => {
    if (index >= segments.length) {
      return '';
    }
    const segment = segments[index] ?? '';
    if (segment === '**') {
      if (index === segments.length - 1) {
        return '.*';
      }
      // 前缀 **/ 或中间 /**/：消费零个或多个完整目录段及其斜杠。
      return `(?:[^/]+\\/)*${build(index + 1)}`;
    }
    const atom = compileSegment(segment);
    if (index === segments.length - 1) {
      return atom;
    }
    return `${atom}\\/${build(index + 1)}`;
  };

  const basenamePrefix = options.basename ? '(?:.*/)?' : '';
  return new RegExp(`^${basenamePrefix}${build(0)}$`);
}

/** 解析单份根目录 .gitignore；空行和 # 注释不进入规则链。 */
export function parseGitignore(text: string): ParsedGitignore {
  const rules: GitignoreRule[] = [];
  const diagnostics: GitignoreDiagnostic[] = [];

  if (text.length > MAX_RULES_TEXT_LENGTH) {
    diagnostics.push({
      severity: 'error',
      code: 'rules-text-too-large',
      message: `规则文本超过 ${MAX_RULES_TEXT_LENGTH} 字符上限，已停止解析；请缩小到单份根目录 .gitignore 后重试。`,
    });
    return { rules, diagnostics };
  }

  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const raw = lines[index] ?? '';
    if (raw.length > MAX_RULE_LENGTH) {
      diagnostics.push({
        severity: 'warning',
        code: 'rule-too-long',
        lineNumber,
        raw,
        message: `规则超过 ${MAX_RULE_LENGTH} 字符，已跳过，避免高成本匹配。`,
      });
      continue;
    }

    let value = raw;
    // gitignore 注释只识别行首 #；行内 # 是普通字符。
    if (value.startsWith('#')) {
      continue;
    }
    value = stripUnescapedTrailingSpaces(value);
    if (value === '') {
      continue;
    }

    let negated = false;
    if (value.startsWith('!')) {
      negated = true;
      value = value.slice(1);
    } else if (value.startsWith('\\!') || value.startsWith('\\#')) {
      // 保留反斜杠，交给 glob 编译器解码为字面量。
    }

    if (value === '') {
      continue;
    }

    const directoryOnly = value.endsWith('/') && !isEscaped(value, value.length - 1);
    let pattern = value;
    if (directoryOnly) {
      pattern = pattern.slice(0, -1);
    }

    const leadingSlash = pattern.startsWith('/');
    if (leadingSlash) {
      pattern = pattern.slice(1);
    }
    const anchored = leadingSlash || pattern.includes('/');
    if (pattern === '') {
      continue;
    }

    if (rules.length >= MAX_RULES) {
      if (!diagnostics.some((item) => item.code === 'rule-limit')) {
        diagnostics.push({
          severity: 'warning',
          code: 'rule-limit',
          message: `有效规则超过 ${MAX_RULES} 条，仅解析前 ${MAX_RULES} 条；后续规则未参与判定。`,
        });
      }
      continue;
    }

    try {
      rules.push({
        lineNumber,
        raw,
        pattern,
        negated,
        directoryOnly,
        anchored,
        regex: compileGlob(pattern, { basename: !anchored }),
      });
    } catch {
      diagnostics.push({
        severity: 'warning',
        code: 'invalid-glob',
        lineNumber,
        raw,
        message: '该 glob 无法编译，已跳过；请检查反斜杠与字符类括号是否成对。',
      });
    }
  }

  return { rules, diagnostics };
}

/** 规范化仓库相对路径；绝对路径、盘符路径、反斜杠与 .. 会被拒绝。 */
export function normalizeRepositoryPath(
  input: string,
  forceDirectory = false,
): NormalizedRepositoryPath {
  // 空格可以是合法文件名字符；只把纯空白输入视为空，不裁剪路径首尾空格。
  const trimmed = input;
  if (trimmed.trim() === '') {
    throw new Error('路径为空，请输入仓库内的文件或目录。');
  }
  if (trimmed.length > MAX_PATH_LENGTH * 2) {
    throw new Error(`输入路径过长；规范化后的路径不能超过 ${MAX_PATH_LENGTH} 字符。`);
  }
  if (/[\0-\x1f\x7f]/.test(trimmed)) {
    throw new Error('路径包含控制字符，请移除后重试。');
  }
  if (trimmed.startsWith('/')) {
    throw new Error('拒绝绝对路径：请输入相对于仓库根目录的路径，不要以 / 开头。');
  }
  if (/^[A-Za-z]:/.test(trimmed)) {
    throw new Error('拒绝 Windows 盘符或绝对路径：请使用仓库相对路径。');
  }
  if (trimmed.includes('\\')) {
    throw new Error('请使用 / 作为路径分隔符；不接受反斜杠或 UNC 路径。');
  }
  if (trimmed.split('/').includes('..')) {
    throw new Error('拒绝包含 .. 的路径；请输入不会越过仓库根目录的规范相对路径。');
  }

  const isDirectory = forceDirectory || trimmed.endsWith('/');
  const warnings: string[] = [];
  const segments: string[] = [];
  for (const segment of trimmed.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    segments.push(segment);
  }

  if (segments.length === 0) {
    throw new Error('该路径没有有效的仓库内路径段；仓库根目录本身不作为查询目标。');
  }
  if (segments.length > MAX_PATH_DEPTH) {
    throw new Error(`路径深度超过 ${MAX_PATH_DEPTH} 层上限。`);
  }

  const path = segments.join('/');
  if (path.length > MAX_PATH_LENGTH) {
    throw new Error(`规范化后的路径超过 ${MAX_PATH_LENGTH} 字符上限。`);
  }
  if (trimmed.includes('//')) {
    warnings.push('路径中的重复 / 已合并。');
  }
  if (trimmed.split('/').includes('.')) {
    warnings.push('路径中的 ./ 段已移除。');
  }

  return { path, isDirectory, warnings };
}

function matchNode(rule: GitignoreRule, path: string, isDirectory: boolean): RuleNodeMatch {
  const globMatched = rule.regex.test(path);
  if (globMatched && rule.directoryOnly && !isDirectory) {
    return { path, matched: false, reason: 'directory-only' };
  }
  if (!globMatched) {
    return { path, matched: false, reason: 'no-match' };
  }

  let reason: MatchReason = 'literal';
  if (rule.pattern.includes('**')) {
    reason = 'globstar';
  } else if (/(^|[^\\])\[/.test(rule.pattern)) {
    reason = 'character-class';
  } else if (rule.pattern.includes('*') || rule.pattern.includes('?')) {
    reason = 'wildcard';
  } else if (!rule.anchored) {
    reason = 'basename';
  }
  return { path, matched: true, reason };
}

function invalidResult(inputLine: number, inputPath: string, error: string): PathEvaluation {
  return {
    inputLine,
    inputPath,
    path: '',
    displayPath: inputPath,
    isDirectory: inputPath.trimEnd().endsWith('/'),
    valid: false,
    status: 'invalid-path',
    ignored: false,
    warnings: [],
    error,
    ancestors: [],
    chain: [],
    lastDirectMatch: null,
    finalRule: null,
    finalMatchPath: null,
    blockedBy: null,
  };
}

function evaluateValidPath(
  rules: GitignoreRule[],
  inputLine: number,
  inputPath: string,
  normalized: NormalizedRepositoryPath,
): PathEvaluation {
  const { path, isDirectory, warnings } = normalized;
  const segments = path.split('/');
  const ancestors = segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'));
  const nodes = [
    ...ancestors.map((ancestor) => ({ path: ancestor, isDirectory: true })),
    { path, isDirectory },
  ];

  const nodeMatches = nodes.map((node) => rules.map((rule) => matchNode(rule, node.path, node.isDirectory)));
  const localIgnored = nodes.map(() => false);
  const localFinalIndex: Array<number | null> = nodes.map(() => null);

  nodes.forEach((_, nodeIndex) => {
    rules.forEach((rule, ruleIndex) => {
      if (nodeMatches[nodeIndex]?.[ruleIndex]?.matched) {
        localIgnored[nodeIndex] = !rule.negated;
        localFinalIndex[nodeIndex] = ruleIndex;
      }
    });
  });

  let blockedBy: PathEvaluation['blockedBy'] = null;
  let blockingNodeIndex: number | null = null;
  for (let nodeIndex = 0; nodeIndex < ancestors.length; nodeIndex += 1) {
    if (localIgnored[nodeIndex]) {
      const finalIndex = localFinalIndex[nodeIndex];
      const rule = finalIndex == null ? null : rules[finalIndex];
      if (rule) {
        blockedBy = {
          path: nodes[nodeIndex]?.path ?? '',
          ruleLineNumber: rule.lineNumber,
          rulePattern: rule.pattern,
        };
        blockingNodeIndex = nodeIndex;
      }
      break;
    }
  }

  const targetNodeIndex = nodes.length - 1;
  const inheritedIgnore = blockedBy !== null;
  const ignored = inheritedIgnore || Boolean(localIgnored[targetNodeIndex]);
  const finalNodeIndex = inheritedIgnore ? blockingNodeIndex : targetNodeIndex;
  const finalRuleIndex = finalNodeIndex === null ? null : localFinalIndex[finalNodeIndex];
  const finalRuleLine = finalRuleIndex == null ? null : rules[finalRuleIndex]?.lineNumber ?? null;
  let finalMatchPath = finalNodeIndex === null ? null : nodes[finalNodeIndex]?.path ?? null;

  const chain: RuleChainItem[] = rules.map((rule, ruleIndex) => {
    const checks = nodes.map((node, nodeIndex) => nodeMatches[nodeIndex]?.[ruleIndex] ?? {
      path: node.path,
      matched: false,
      reason: 'no-match' as const,
    });
    const target = checks[targetNodeIndex] ?? {
      path,
      matched: false,
      reason: 'no-match' as const,
    };
    const ancestorChecks = checks.slice(0, ancestors.length);
    const firstAncestorMatch = ancestorChecks.find((item) => item.matched);
    const matched = target.matched || Boolean(firstAncestorMatch);
    const ineffectiveNegation = Boolean(
      blockedBy &&
        rule.negated &&
        checks.some(
          (check, nodeIndex) =>
            check.matched &&
            blockingNodeIndex !== null &&
            nodeIndex > blockingNodeIndex,
        ),
    );

    return {
      ...rule,
      matched,
      targetMatched: target.matched,
      reason: target.matched ? target.reason : firstAncestorMatch?.reason ?? target.reason,
      target,
      ancestors: ancestorChecks,
      isFinal:
        finalRuleLine === rule.lineNumber &&
        (finalNodeIndex === targetNodeIndex ||
          ancestorChecks.some(
            (check, nodeIndex) => nodeIndex === finalNodeIndex && check.matched,
          )),
      ineffectiveNegation,
    };
  });

  const directMatches = chain.filter((item) => item.targetMatched);
  let finalRule = chain.find((item) => item.isFinal) ?? null;
  if (!finalRule) {
    // 未命中目标本身时，也展示对最深祖先作出的最后一次决定；
    // 这不会把祖先忽略误报成“目标直接命中”。
    for (let nodeIndex = ancestors.length - 1; nodeIndex >= 0 && !finalRule; nodeIndex -= 1) {
      const ruleIndex = localFinalIndex[nodeIndex];
      if (ruleIndex != null) {
        finalRule = chain[ruleIndex] ?? null;
        finalMatchPath = nodes[nodeIndex]?.path ?? finalMatchPath;
      }
    }
  }

  return {
    inputLine,
    inputPath,
    path,
    displayPath: `${path}${isDirectory ? '/' : ''}`,
    isDirectory,
    valid: true,
    status: ignored ? 'ignored' : 'not-ignored',
    ignored,
    warnings,
    ancestors,
    chain,
    lastDirectMatch: directMatches.at(-1) ?? null,
    finalRule,
    finalMatchPath,
    blockedBy,
  };
}

/** 求值单条路径；规则需先由 parseGitignore 解析。 */
export function evaluateGitignorePath(
  rules: GitignoreRule[],
  inputPath: string,
  inputLine = 1,
  forceDirectory = false,
): PathEvaluation {
  try {
    const normalized = normalizeRepositoryPath(inputPath, forceDirectory);
    return evaluateValidPath(rules, inputLine, inputPath, normalized);
  } catch (caught) {
    return invalidResult(
      inputLine,
      inputPath,
      caught instanceof Error ? caught.message : '路径无法规范化。',
    );
  }
}

/** 批量逐行求值；空行跳过，非法路径单独标记，不阻断其他路径。 */
export function evaluateGitignoreBatch(
  rulesText: string,
  pathsText: string,
  options: EvaluateOptions = {},
): BatchEvaluation {
  const parsed = parseGitignore(rulesText);
  const diagnostics = [...parsed.diagnostics];
  const results: PathEvaluation[] = [];
  let truncatedPaths = false;

  if (pathsText.length > MAX_PATHS_TEXT_LENGTH) {
    diagnostics.push({
      severity: 'error',
      code: 'paths-text-too-large',
      message: `路径文本超过 ${MAX_PATHS_TEXT_LENGTH} 字符上限，已停止求值；请分批输入。`,
    });
  } else if (pathsText.trim() !== '') {
    const lines = pathsText.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const raw = lines[index] ?? '';
      if (raw.trim() === '') {
        continue;
      }
      if (results.length >= MAX_PATHS) {
        truncatedPaths = true;
        break;
      }
      const inputLine = index + 1;
      results.push(
        evaluateGitignorePath(
          parsed.rules,
          raw,
          inputLine,
          options.directoryOverrides?.[inputLine] === true,
        ),
      );
    }
    if (truncatedPaths) {
      diagnostics.push({
        severity: 'warning',
        code: 'path-limit',
        message: `有效路径超过 ${MAX_PATHS} 条，仅求值前 ${MAX_PATHS} 条；请分批查询。`,
      });
    }
  }

  const summary: PathEvaluationSummary = {
    total: results.length,
    ignored: results.filter((item) => item.valid && item.ignored).length,
    notIgnored: results.filter((item) => item.valid && !item.ignored).length,
    invalid: results.filter((item) => !item.valid).length,
  };

  return { results, rules: parsed.rules, diagnostics, summary, truncatedPaths };
}
