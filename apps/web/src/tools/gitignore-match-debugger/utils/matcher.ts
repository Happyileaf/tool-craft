/**
 * 单一 .gitignore 文件的路径匹配与判定。
 * 路径统一使用 / 分隔；不读取仓库、Git index 或其他层级的忽略文件。
 */

export type GitignoreEntryKind = 'file' | 'directory';
export type RuleEffect =
  | 'none'
  | 'ignore'
  | 'unignore'
  | 'overridden'
  | 'blocked'
  | 'redundant';

export interface GitignoreRule {
  lineNumber: number;
  raw: string;
  /** 去掉前导 ! 的规则正文，保留转义与前导斜杠 */
  pattern: string;
  negated: boolean;
  directoryOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

export interface RuleEvaluation {
  rule: GitignoreRule;
  matched: boolean;
  /** 规则实际比较的阶段路径；未命中时为 null */
  matchedPath: string | null;
  effect: RuleEffect;
  reason: string;
}

export interface StageEvaluation {
  /** 相对于当前 .gitignore 所在目录的路径 */
  path: string;
  /** 相对于仓库根目录的路径 */
  repoPath: string;
  kind: GitignoreEntryKind;
  parentIgnored: boolean;
  ignored: boolean;
  /** 当前阶段最后一条匹配规则；父目录已排除时它可能无法改变结果 */
  lastMatchingRule: GitignoreRule | null;
  /** 实际决定当前阶段状态的规则；继承父目录排除时为造成排除的祖先规则 */
  decisiveRule: GitignoreRule | null;
  blockingRule: GitignoreRule | null;
  rules: RuleEvaluation[];
}

export interface PathEvaluation {
  input: string;
  inputLine: number;
  path: string;
  repoPath: string;
  kind: GitignoreEntryKind;
  ignored: boolean;
  blockedByParent: boolean;
  /** 最终生效的规则；完全没有命中时为 null */
  decisiveRule: GitignoreRule | null;
  stages: StageEvaluation[];
  matchedRules: RuleEvaluation[];
  error: null;
}

export interface InvalidPathEvaluation {
  input: string;
  inputLine: number;
  error: string;
}

export type PathResult = PathEvaluation | InvalidPathEvaluation;

export interface GitignoreBatchResult {
  rules: GitignoreRule[];
  /** 规范化后的 .gitignore 所在目录；仓库根目录为空字符串 */
  baseDir: string;
  entries: PathResult[];
}

export interface EvaluateOptions {
  /** 当前规则文件所在目录，相对于仓库根目录 */
  baseDir?: string;
  /** 输入路径未以 / 结尾时按文件还是目录测试 */
  kind?: GitignoreEntryKind;
  /** 路径输入基准；默认相对规则目录，UI 可显式使用仓库根相对路径 */
  pathBase?: 'rule-dir' | 'repo-root';
}

interface NormalizedPath {
  /** 相对于规则目录的路径，不含结尾斜杠 */
  path: string;
  /** 相对于仓库根目录的路径 */
  repoPath: string;
  segments: string[];
  repoSegments: string[];
  kind: GitignoreEntryKind;
}

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function escapeRegExpCharacter(character: string): string {
  return /[.*+?^${}()|[\]\\]/.test(character) ? `\\${character}` : character;
}

interface CharacterClass {
  source: string;
  nextIndex: number;
}

/** 解析普通字符类；遇到未闭合的 [ 时返回 null，由调用方按字面量处理。 */
function parseCharacterClass(characters: string[], start: number): CharacterClass | null {
  let cursor = start + 1;
  let negated = false;
  if (characters[cursor] === '!' || characters[cursor] === '^') {
    negated = true;
    cursor += 1;
  }

  // ] 紧跟在 [ 或 [! 后面时是类中的字面量，并纳入类内容。
  const contentStart = cursor;
  if (characters[cursor] === ']') {
    cursor += 1;
  }

  let closedIndex = -1;
  while (cursor < characters.length) {
    const character = characters[cursor];
    if (character === '\\' && cursor + 1 < characters.length) {
      cursor += 2;
      continue;
    }
    if (character === ']') {
      closedIndex = cursor;
      break;
    }
    cursor += 1;
  }

  if (closedIndex === -1) {
    return null;
  }

  let content = '';
  for (let index = contentStart; index < closedIndex; index += 1) {
    const character = characters[index];
    if (character === undefined) {
      continue;
    }
    if (character === '\\' && index + 1 < closedIndex) {
      const escaped = characters[index + 1] ?? '';
      if (escaped === '\\') {
        content += '\\\\';
      } else if (escaped === ']' || escaped === '-' || escaped === '^') {
        content += `\\${escaped}`;
      } else {
        content += escapeRegExpCharacter(escaped);
      }
      index += 1;
      continue;
    }
    content += escapeRegExpCharacter(character);
  }

  if (negated) {
    return {
      // 路径匹配不应让字符类吞掉目录分隔符。
      source: `[^${content}/]`,
      nextIndex: closedIndex + 1,
    };
  }

  return {
    source: `(?:(?!/)[${content}])`,
    nextIndex: closedIndex + 1,
  };
}

function globSource(pattern: string, allowClasses: boolean): string {
  const characters = Array.from(pattern);
  let source = '';

  for (let index = 0; index < characters.length; ) {
    const character = characters[index];
    if (character === undefined) {
      index += 1;
      continue;
    }

    if (character === '\\') {
      const next = characters[index + 1];
      if (next === undefined) {
        source += '\\\\';
        index += 1;
      } else {
        source += escapeRegExpCharacter(next);
        index += 2;
      }
      continue;
    }

    if (allowClasses && character === '[') {
      const characterClass = parseCharacterClass(characters, index);
      if (characterClass) {
        source += characterClass.source;
        index = characterClass.nextIndex;
        continue;
      }
    }

    if (character === '*') {
      let end = index + 1;
      while (characters[end] === '*') {
        end += 1;
      }
      const starCount = end - index;
      const previous = characters[index - 1];
      const next = characters[end];
      const wholeSegment =
        (index === 0 || previous === '/') && (next === undefined || next === '/');

      if (starCount === 2 && wholeSegment) {
        if (index === 0 && next === '/') {
          // **/ 可以跨越零个或多个目录。
          source += '(?:.*/)?';
          index = end + 1;
          continue;
        }
        if (previous === '/' && next === undefined) {
          // abc/** 匹配 abc 内的所有内容，但不匹配 abc 目录本身。
          source += '.*';
          index = end;
          continue;
        }
        if (previous === '/' && next === '/') {
          source += '(?:.*/)?';
          index = end + 1;
          continue;
        }
        source += '.*';
      } else {
        source += '[^/]*';
      }
      index = end;
      continue;
    }

    if (character === '?') {
      source += '[^/]';
      index += 1;
      continue;
    }

    source += escapeRegExpCharacter(character);
    index += 1;
  }

  return source;
}

function compileRule(pattern: string, anchored: boolean, allowClasses = true): RegExp {
  const source = globSource(pattern, allowClasses);
  const prefix = anchored ? '^' : '(?:^|.*/)';
  // 只判断当前阶段自身；目录命中后的后代排除由祖先状态继承，避免在每个后代重复覆盖规则顺序。
  return new RegExp(`${prefix}${source}$`);
}

interface ParsedPattern {
  pattern: string;
  negated: boolean;
  directoryOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

function parsePatternLine(line: string): ParsedPattern | null {
  let source = line;
  let negated = false;
  if (source.startsWith('!')) {
    negated = true;
    source = source.slice(1);
  }

  const directoryOnly = source.endsWith('/') && !isEscaped(source, source.length - 1);
  if (directoryOnly) {
    source = source.slice(0, -1);
  }

  const hasLeadingSlash = source.startsWith('/');
  if (hasLeadingSlash) {
    source = source.slice(1);
  }
  if (source === '') {
    return null;
  }

  const anchored = hasLeadingSlash || source.includes('/');
  // 前导 **/ 可跨越任意目录，仍可从任意层级开始。
  const effectivelyAnchored = anchored && !source.startsWith('**/');
  let regex: RegExp;
  try {
    regex = compileRule(source, effectivelyAnchored);
  } catch {
    // 无效范围（如 [z-a]）不应让整个调试器崩溃；退化为逐字匹配。
    regex = compileRule(source, effectivelyAnchored, false);
  }

  return {
    pattern: source,
    negated,
    directoryOnly,
    anchored: effectivelyAnchored,
    regex,
  };
}

/** 解析非空、非注释规则；保留原始行文本和从 1 开始的行号。 */
export function parseGitignore(text: string): GitignoreRule[] {
  const rules: GitignoreRule[] = [];
  text.split(/\r?\n/).forEach((rawLine, index) => {
    const lineNumber = index + 1;
    let line = rawLine;
    let end = line.length;
    while (end > 0 && line[end - 1] === ' ' && !isEscaped(line, end - 1)) {
      end -= 1;
    }
    line = line.slice(0, end);

    if (line === '' || line.startsWith('#')) {
      return;
    }

    const parsed = parsePatternLine(line);
    if (!parsed) {
      return;
    }
    rules.push({ lineNumber, raw: rawLine, ...parsed });
  });
  return rules;
}

function normalizeSegments(input: string, label: string): string[] {
  const trimmed = input.trim();
  if (trimmed === '') {
    return [];
  }
  if (trimmed.startsWith('/') || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    throw new Error(`${label}必须是相对于仓库根目录的路径，不能使用绝对路径。`);
  }
  if (trimmed.includes('\\')) {
    throw new Error(`${label}请使用 / 作为目录分隔符，不要使用反斜杠。`);
  }
  if (trimmed.includes('\0')) {
    throw new Error(`${label}包含空字符，无法处理。`);
  }

  const segments: string[] = [];
  for (const segment of trimmed.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (segments.length === 0) {
        throw new Error(`${label}中的 .. 越出仓库根目录。`);
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments;
}

function normalizeBaseDir(baseDir: string): string[] {
  return normalizeSegments(baseDir, '规则目录 ');
}

function normalizeTarget(
  input: string,
  baseSegments: string[],
  requestedKind: GitignoreEntryKind,
  pathBase: 'rule-dir' | 'repo-root',
): NormalizedPath {
  if (input === '') {
    throw new Error('目标路径不能为空。');
  }
  if (input.startsWith('/') || /^[A-Za-z]:[\\/]/.test(input)) {
    throw new Error('目标路径必须是仓库相对路径，不能使用绝对路径。');
  }
  if (input.includes('\\')) {
    throw new Error('目标路径请使用 / 作为目录分隔符，不要使用 Windows 反斜杠。');
  }

  const kind: GitignoreEntryKind =
    requestedKind === 'directory' || input.endsWith('/') ? 'directory' : 'file';
  const inputSegments: string[] = [];
  const boundaryName = pathBase === 'repo-root' ? '仓库根目录' : '当前 .gitignore 所在目录';

  for (const rawSegment of input.split('/')) {
    if (rawSegment === '' || rawSegment === '.') {
      continue;
    }
    if (rawSegment === '..') {
      if (inputSegments.length === 0) {
        throw new Error(`目标路径通过 .. 越出${boundaryName}。`);
      }
      inputSegments.pop();
      continue;
    }
    inputSegments.push(rawSegment);
  }

  let relativeSegments = inputSegments;
  let repoSegments = [...baseSegments, ...inputSegments];

  if (pathBase === 'repo-root') {
    if (inputSegments.length <= baseSegments.length) {
      throw new Error(
        baseSegments.length === 0
          ? '目标路径不能停留在仓库根目录，请输入具体文件或子目录。'
          : `目标必须位于规则目录 ${baseSegments.join('/')}/ 内，且不能停留在目录本身。`,
      );
    }
    for (let index = 0; index < baseSegments.length; index += 1) {
      if (inputSegments[index] !== baseSegments[index]) {
        throw new Error(
          `该路径不在规则目录 ${baseSegments.join('/')}/ 内；请修改路径或规则目录。`,
        );
      }
    }
    relativeSegments = inputSegments.slice(baseSegments.length);
    repoSegments = inputSegments;
  }

  if (relativeSegments.length === 0) {
    throw new Error('目标路径不能停留在规则目录本身，请输入其下的文件或子目录。');
  }

  return {
    path: relativeSegments.join('/'),
    repoPath: repoSegments.join('/'),
    segments: relativeSegments,
    repoSegments,
    kind,
  };
}

/** 规范化并校验相对于规则目录的目标路径；.. 不得离开该目录。 */
export function normalizeTargetPath(
  input: string,
  baseDir = '',
  kind: GitignoreEntryKind = 'file',
): NormalizedPath {
  const baseSegments = normalizeBaseDir(baseDir);
  return normalizeTarget(input, baseSegments, kind, 'rule-dir');
}

/** 规范化并校验仓库根相对目标路径，且目标必须位于规则目录内。 */
export function normalizeRepoTargetPath(
  input: string,
  baseDir = '',
  kind: GitignoreEntryKind = 'file',
): NormalizedPath {
  const baseSegments = normalizeBaseDir(baseDir);
  return normalizeTarget(input, baseSegments, kind, 'repo-root');
}

/** 判断规则是否命中某个已规范化的目录或文件阶段。 */
export function ruleMatchesPath(
  rule: GitignoreRule,
  path: string,
  kind: GitignoreEntryKind,
): boolean {
  if (rule.directoryOnly && kind !== 'directory') {
    return false;
  }
  return rule.regex.test(path);
}

function evaluateStages(
  rules: GitignoreRule[],
  target: NormalizedPath,
): { stages: StageEvaluation[]; blockedByParent: boolean } {
  const stages: StageEvaluation[] = [];
  let parentIgnored = false;
  let inheritedBlockingRule: GitignoreRule | null = null;

  target.segments.forEach((segment, index) => {
    const path = target.segments.slice(0, index + 1).join('/');
    const repoPath = target.repoSegments
      .slice(0, target.repoSegments.length - target.segments.length + index + 1)
      .join('/');
    const kind: GitignoreEntryKind =
      index === target.segments.length - 1 ? target.kind : 'directory';
    const ruleResults: RuleEvaluation[] = [];
    const matched: Array<{ rule: GitignoreRule; matchedPath: string }> = [];

    for (const rule of rules) {
      const isMatched = ruleMatchesPath(rule, path, kind);
      if (isMatched) {
        matched.push({ rule, matchedPath: path });
      }
      ruleResults.push({
        rule,
        matched: isMatched,
        matchedPath: isMatched ? path : null,
        effect: 'none',
        reason:
          rule.directoryOnly && kind !== 'directory'
            ? '规则以 / 结尾，只匹配目录；当前阶段是文件。'
            : '模式与当前阶段路径不匹配。',
      });
    }

    const lastMatching = matched.at(-1)?.rule ?? null;
    const blocked = parentIgnored;
    let ignored = parentIgnored;
    let blockingRule = inheritedBlockingRule;

    if (!blocked && lastMatching) {
      ignored = !lastMatching.negated;
      blockingRule = ignored ? lastMatching : null;
    }

    for (const result of ruleResults) {
      if (!result.matched) {
        continue;
      }
      if (blocked) {
        if (result.rule.negated) {
          result.effect = 'blocked';
          result.reason = '取反语法命中，但某个祖先目录已被排除；Git 不会遍历该目录，因此不能恢复此路径。';
        } else {
          result.effect = 'redundant';
          result.reason = '规则命中，但当前路径已经继承祖先目录的排除状态。';
        }
      } else if (result.rule.lineNumber !== lastMatching?.lineNumber) {
        result.effect = 'overridden';
        result.reason = '规则命中，但同层存在书写顺序更靠后的匹配规则，本规则未成为最终决定。';
      } else {
        result.effect = result.rule.negated ? 'unignore' : 'ignore';
        result.reason = result.rule.negated
          ? '这是当前层最后一条匹配规则，取反后当前阶段未忽略。'
          : '这是当前层最后一条匹配规则，当前阶段被忽略。';
      }
    }

    const decisiveRule = blocked ? inheritedBlockingRule : lastMatching;
    stages.push({
      path,
      repoPath,
      kind,
      parentIgnored: blocked,
      ignored,
      lastMatchingRule: lastMatching,
      decisiveRule,
      blockingRule,
      rules: ruleResults,
    });

    parentIgnored = ignored;
    inheritedBlockingRule = blockingRule;
  });

  return {
    stages,
    blockedByParent: stages.at(-1)?.parentIgnored ?? false,
  };
}

/**
 * 批量评估多行路径。每一行独立报错，不影响其他有效路径。
 * 空行会被忽略，并保留原始行号。
 */
export function evaluateGitignore(
  rulesText: string,
  pathsText: string,
  options: EvaluateOptions = {},
): GitignoreBatchResult {
  const rules = parseGitignore(rulesText);
  const baseSegments = normalizeBaseDir(options.baseDir ?? '');
  const entries: PathResult[] = [];

  pathsText.split(/\r?\n/).forEach((input, index) => {
    if (input === '') {
      return;
    }
    const inputLine = index + 1;
    try {
      const target = normalizeTarget(
        input,
        baseSegments,
        options.kind ?? 'file',
        options.pathBase ?? 'rule-dir',
      );
      const { stages, blockedByParent } = evaluateStages(rules, target);
      const finalStage = stages.at(-1);
      if (!finalStage) {
        throw new Error('没有可评估的路径阶段。');
      }
      const matchedRules = stages.flatMap((stage) =>
        stage.rules.filter((ruleResult) => ruleResult.matched),
      );
      entries.push({
        input,
        inputLine,
        path: target.path,
        repoPath: target.repoPath,
        kind: target.kind,
        ignored: finalStage.ignored,
        blockedByParent,
        decisiveRule: finalStage.decisiveRule,
        stages,
        matchedRules,
        error: null,
      });
    } catch (caught) {
      entries.push({
        input,
        inputLine,
        error: caught instanceof Error ? caught.message : '无法处理该路径。',
      });
    }
  });

  return {
    rules,
    baseDir: baseSegments.join('/'),
    entries,
  };
}
