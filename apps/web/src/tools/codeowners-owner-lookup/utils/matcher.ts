export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface CodeownersDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  message: string;
  lineNumber?: number;
  raw?: string;
}

export interface CodeownersRule {
  lineNumber: number;
  pattern: string;
  rawPattern: string;
  owners: string[];
  raw: string;
  anchored: boolean;
  directoryOnly: boolean;
}

export interface ParsedCodeowners {
  rules: CodeownersRule[];
  diagnostics: CodeownersDiagnostic[];
}

export type OwnerLookupStatus = 'owners' | 'no-owners' | 'no-match' | 'invalid-path';

export interface MatchedCodeownersRule extends CodeownersRule {
  /** 最后一条命中规则为 active，其余为 overridden。 */
  status: 'active' | 'overridden';
  isFinal: boolean;
}

export interface OwnerLookupResult {
  inputPath: string;
  path: string;
  lineNumber: number;
  valid: boolean;
  status: OwnerLookupStatus;
  /** 最终 Owner；最后命中无 Owner 规则或完全未命中时为空数组。 */
  owners: string[];
  finalOwners: string[];
  /** 最后一条命中规则，包括无 Owner 的清除规则。 */
  matchedRule: MatchedCodeownersRule | null;
  /** 按 CODEOWNERS 文件顺序排列的全部命中规则。 */
  matchedRules: MatchedCodeownersRule[];
  matchChain: MatchedCodeownersRule[];
  diagnostics: CodeownersDiagnostic[];
}

export interface OwnerLookupSummary {
  total: number;
  valid: number;
  withOwners: number;
  withoutOwners: number;
  unmatched: number;
  invalidPaths: number;
}

export interface CodeownersLookupOutput {
  results: OwnerLookupResult[];
  rules: CodeownersRule[];
  diagnostics: CodeownersDiagnostic[];
  summary: OwnerLookupSummary;
}

interface Token {
  value: string;
}

interface NormalizedPath {
  path: string;
  warnings: string[];
}

interface CompiledPattern {
  regex: RegExp;
  anchored: boolean;
  directoryOnly: boolean;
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
  '-',
]);

/**
 * 将仓库路径统一为 / 分隔的相对路径，并清理可确定的 ./ 与重复斜杠。
 * 不访问文件系统，也不解析远程仓库。
 */
function normalizePathWithWarnings(input: string): NormalizedPath {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('路径为空，请输入仓库内的文件或目录路径。');
  }

  const warnings: string[] = [];
  let value = trimmed.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(value)) {
    warnings.push('检测到 Windows 盘符；盘符会作为普通路径段参与匹配，请确认输入的是仓库相对路径。');
  }
  if (value.startsWith('/')) {
    warnings.push('已移除路径开头的 /；查询路径应相对于仓库根目录。');
  }
  if (value.includes('//')) {
    warnings.push('路径中的重复 / 已合并。');
  }

  value = value.replace(/^\/+/, '');
  const stack: string[] = [];
  let resolvedParent = false;

  for (const segment of value.split('/')) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (stack.length === 0) {
        throw new Error('路径包含越过仓库根目录的 ..，无法进行仓库内匹配。');
      }
      stack.pop();
      resolvedParent = true;
      continue;
    }
    stack.push(segment);
  }

  if (resolvedParent) {
    warnings.push('路径中的 .. 已按仓库根目录边界化简，请确认这是你想查询的路径。');
  }
  if (stack.length === 0) {
    throw new Error('该路径没有有效的仓库内路径段；查询仓库根目录之外的位置没有意义。');
  }

  return { path: stack.join('/'), warnings };
}

/** 规范化单个查询路径；非法路径会抛出带中文原因的 Error。 */
export function normalizeRepositoryPath(input: string): string {
  return normalizePathWithWarnings(input).path;
}

function isEscaped(raw: string, index: number): boolean {
  let backslashCount = 0;
  for (let cursor = index - 1; cursor >= 0 && raw[cursor] === '\\'; cursor -= 1) {
    backslashCount += 1;
  }
  return backslashCount % 2 === 1;
}

function hasUnescapedCharacter(raw: string, character: string): boolean {
  for (let index = 0; index < raw.length; index += 1) {
    if (raw[index] === character && !isEscaped(raw, index)) {
      return true;
    }
  }
  return false;
}

function splitUnescapedSlashes(raw: string): string[] {
  const parts: string[] = [];
  let current = '';

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '\\' && index + 1 < raw.length) {
      current += char + raw[index + 1];
      index += 1;
    } else if (char === '/') {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

function decodeToken(raw: string): string {
  let decoded = '';
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '\\' && index + 1 < raw.length) {
      decoded += raw[index + 1];
      index += 1;
    } else {
      decoded += char;
    }
  }
  return decoded;
}

/**
 * 切分规则。未转义的 # 会开始注释；文件名中的 # 可用 \# 明确转义。
 */
function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < line.length) {
    while (index < line.length && /\s/.test(line[index] ?? '')) {
      index += 1;
    }
    if (index >= line.length || line[index] === '#') {
      break;
    }

    let value = '';
    while (index < line.length) {
      const char = line[index] ?? '';
      if (char === '\\' && index + 1 < line.length) {
        value += char + (line[index + 1] ?? '');
        index += 2;
        continue;
      }
      if (/\s/.test(char)) {
        break;
      }
      if (char === '#') {
        index = line.length;
        break;
      }
      value += char;
      index += 1;
    }

    if (value) {
      tokens.push({ value });
    }
  }

  return tokens;
}

function inspectInlineComment(raw: string, lineNumber: number): CodeownersDiagnostic[] {
  if (raw.trimStart().startsWith('#')) {
    return [];
  }

  for (let index = 0; index < raw.length; index += 1) {
    if (raw[index] === '#' && !isEscaped(raw, index)) {
      if (index > 0 && !/\s/.test(raw[index - 1] ?? '')) {
        return [
          {
            severity: 'warning',
            code: 'comment-without-space',
            message:
              '检测到紧贴 Token 的 #；其后的内容已按注释处理。若 # 属于文件名或 Owner，请写成 \\#。',
            lineNumber,
            raw,
          },
        ];
      }
      return [];
    }
  }
  return [];
}

function isValidOwner(owner: string): boolean {
  if (!owner || /\s/.test(owner) || owner.includes('\\')) {
    return false;
  }

  if (owner.startsWith('@')) {
    const reference = owner.slice(1);
    if (!reference || reference.includes('@')) {
      return false;
    }

    if (reference.includes('/')) {
      const [organization, team, extra] = reference.split('/');
      return (
        Boolean(organization) &&
        Boolean(team) &&
        extra === undefined &&
        /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/.test(organization ?? '') &&
        /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/.test(team ?? '')
      );
    }

    return /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/.test(reference);
  }

  // 邮箱只做实用的结构校验，不验证域名是否真实存在，也不要求域名带点。
  return /^[^\s@]+@[^\s@]+$/.test(owner);
}

function inspectPattern(rawPattern: string, lineNumber: number): CodeownersDiagnostic[] {
  const diagnostics: CodeownersDiagnostic[] = [];
  const warn = (code: string, message: string): void => {
    diagnostics.push({ severity: 'warning', code, message, lineNumber });
  };

  if (rawPattern.startsWith('./')) {
    warn('redundant-dot-prefix', 'pattern 以 ./ 开头；这里不会自动去掉它，建议改为仓库根相对写法。');
  }
  if (rawPattern.includes('//')) {
    warn('repeated-slash', 'pattern 含连续 /；匹配时不会自动合并 pattern 中的重复斜杠。');
  }
  if (hasUnescapedCharacter(rawPattern, '[')) {
    warn(
      'unsupported-character-class',
      '本工具不把 [] 当作字符区间；未转义的 [ / ] 按普通字符匹配。可用 \\[ 明确表示字面量。',
    );
  }
  if (/[{}]/.test(rawPattern) && /[{}]/.test(rawPattern.replace(/\\./g, ''))) {
    warn('unsupported-braces', '本工具不展开 {} 或 {a,b}；花括号按普通字符匹配。');
  }
  if (rawPattern.startsWith('!')) {
    warn(
      'unsupported-negation',
      '本工具不支持 ! 取反规则；开头的 ! 会按普通字符处理，不会取消先前命中。',
    );
  }

  for (let index = 0; index < rawPattern.length - 1; index += 1) {
    if (rawPattern[index] === '\\') {
      const escaped = rawPattern[index + 1] ?? '';
      if (!/[*?[\]{}!#\\ ]/.test(escaped)) {
        warn(
          'unknown-escape',
          `反斜杠后的「${escaped}」不是本工具明确支持的转义；它会按字面字符处理。若要表示目录分隔，请使用 /。`,
        );
        break;
      }
      index += 1;
    }
  }

  const parts = splitUnescapedSlashes(rawPattern);
  for (const part of parts) {
    const decoded = decodeToken(part);
    if (decoded === '.' || decoded === '..') {
      warn(
        'ambiguous-path-segment',
        'pattern 含 . 或 .. 路径段；本工具不化简 pattern，请确认它是否符合 GitHub 的实际行为。',
      );
    }
    if (part.includes('**') && part !== '**') {
      warn(
        'unsupported-globstar-placement',
        '只有完整路径段 ** 按跨目录通配处理；此处连续星号会按普通 * 通配（不跨 /），其他位置的特殊语义未完整模拟。',
      );
    }
  }

  return diagnostics;
}

function escapeRegexCharacter(char: string): string {
  return REGEX_SPECIAL_CHARACTERS.has(char) ? `\\${char}` : char;
}

function compileLiteralSegment(segment: string): string {
  let source = '';
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index] ?? '';
    if (char === '\\' && index + 1 < segment.length) {
      source += escapeRegexCharacter(segment[index + 1] ?? '');
      index += 1;
    } else if (char === '*') {
      source += '[^/]*';
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += escapeRegexCharacter(char);
    }
  }
  return source;
}

function isLiteralSegment(segment: string): boolean {
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index];
    if (char === '\\' && index + 1 < segment.length) {
      index += 1;
    } else if (char === '*' || char === '?') {
      return false;
    }
  }
  return true;
}

function compilePattern(rawPattern: string): CompiledPattern | null {
  if (rawPattern === '/') {
    return null;
  }

  const leadingSlash = rawPattern.startsWith('/');
  const trailingSlash =
    rawPattern.length > 1 &&
    rawPattern.endsWith('/') &&
    !isEscaped(rawPattern, rawPattern.length - 1);
  const parts = splitUnescapedSlashes(rawPattern);

  if (leadingSlash) {
    parts.shift();
  }
  if (trailingSlash) {
    parts.pop();
  }
  if (parts.length === 0 || parts.some((part) => part === '' && parts.length === 1)) {
    return null;
  }

  const hasSlash = leadingSlash || parts.length > 1;
  const specialGlobstarPrefix = !leadingSlash && parts[0] === '**' && parts.length > 1;
  const anchored = hasSlash && !specialGlobstarPrefix;

  if (specialGlobstarPrefix) {
    parts.shift();
  }

  let source = '^';
  if (!anchored) {
    source += '(?:.*/)?';
  }

  let previousWasInternalGlobstar = false;
  parts.forEach((part, index) => {
    const isLast = index === parts.length - 1;
    const isGlobstar = part === '**';

    if (isGlobstar && !isLast) {
      if (index > 0) {
        source += '/';
      }
      source += '(?:[^/]+/)*';
      previousWasInternalGlobstar = true;
      return;
    }

    if (isGlobstar && isLast) {
      source += parts.length === 1 ? '.*' : '(?:/.*)?';
      previousWasInternalGlobstar = false;
      return;
    }

    if (index > 0 && !previousWasInternalGlobstar) {
      source += '/';
    }
    source += compileLiteralSegment(part);
    previousWasInternalGlobstar = false;
  });

  const lastPart = parts[parts.length - 1] ?? '';
  const lastIsGlobstar = lastPart === '**';
  if (!lastIsGlobstar && (trailingSlash || isLiteralSegment(lastPart))) {
    source += '(?:/.*)?';
  }
  source += '$';

  return {
    regex: new RegExp(source),
    anchored,
    directoryOnly: trailingSlash,
  };
}

/** 测试或单独调试一个 CODEOWNERS pattern；查询路径非法时返回 false。 */
export function matchCodeownersPattern(rawPattern: string, filePath: string): boolean {
  try {
    const normalized = normalizeRepositoryPath(filePath);
    return compilePattern(rawPattern)?.regex.test(normalized) ?? false;
  } catch {
    return false;
  }
}

/** 解析 CODEOWNERS 文本。非法 Owner 或非法 pattern 的整行不会进入有效规则。 */
export function parseCodeowners(text: string): ParsedCodeowners {
  const rules: CodeownersRule[] = [];
  const diagnostics: CodeownersDiagnostic[] = [];
  const source = text.replace(/^\uFEFF/, '');
  const lines = source.split(/\r\n|\n|\r/);

  lines.forEach((raw, zeroBasedIndex) => {
    const lineNumber = zeroBasedIndex + 1;
    const tokens = tokenizeLine(raw);
    if (tokens.length === 0) {
      return;
    }

    const rawPattern = tokens[0]?.value ?? '';
    const owners = tokens.slice(1).map((token) => decodeToken(token.value));
    diagnostics.push(...inspectInlineComment(raw, lineNumber));

    if (
      rawPattern === '/' ||
      rawPattern.includes('\0') ||
      /[\u0001-\u0008\u000B\u000C\u000E-\u001F]/.test(rawPattern)
    ) {
      diagnostics.push({
        severity: 'error',
        code: 'invalid-pattern',
        message: 'pattern 为空、仅为根斜杠或含非法控制字符，该行已忽略。',
        lineNumber,
        raw,
      });
      return;
    }

    if (rawPattern.endsWith('\\') && !isEscaped(rawPattern, rawPattern.length - 1)) {
      diagnostics.push({
        severity: 'error',
        code: 'trailing-escape',
        message: 'pattern 末尾有未完成的反斜杠转义，该行已忽略。',
        lineNumber,
        raw,
      });
      return;
    }

    const invalidOwner = owners.find((owner) => !isValidOwner(owner));
    if (invalidOwner !== undefined) {
      diagnostics.push({
        severity: 'error',
        code: 'invalid-owner',
        message: `Owner「${invalidOwner}」无效，该行已忽略。请使用 @user、@org/team 或 email；pattern 中的空格需写成 \\ 。`,
        lineNumber,
        raw,
      });
      return;
    }

    const compiled = compilePattern(rawPattern);
    if (!compiled) {
      diagnostics.push({
        severity: 'error',
        code: 'invalid-pattern',
        message: '无法解析该 pattern，该行已忽略。',
        lineNumber,
        raw,
      });
      return;
    }

    diagnostics.push(...inspectPattern(rawPattern, lineNumber));
    if (owners.length === 0) {
      diagnostics.push({
        severity: 'info',
        code: 'no-owners',
        message: '无 Owner 规则有效；若它最后命中，将清空此前规则设置的 Owner。',
        lineNumber,
        raw,
      });
    }

    rules.push({
      lineNumber,
      pattern: decodeToken(rawPattern),
      rawPattern,
      owners,
      raw,
      anchored: compiled.anchored,
      directoryOnly: compiled.directoryOnly,
    });
  });

  return { rules, diagnostics };
}

function toPathEntries(paths: string | readonly string[]): Array<{ value: string; lineNumber: number }> {
  if (typeof paths !== 'string') {
    return paths.map((value, index) => ({ value, lineNumber: index + 1 }));
  }

  return paths
    .split(/\r\n|\n|\r/)
    .map((value, index) => ({ value, lineNumber: index + 1 }))
    .filter((entry) => entry.value.trim() !== '');
}

function uniqueOwners(rule: CodeownersRule | undefined): string[] {
  if (!rule) {
    return [];
  }
  return Array.from(new Set(rule.owners));
}

/** 批量查询路径。规则只按文件顺序决策，最后一条命中（包括无 Owner 规则）生效。 */
export function lookupCodeowners(
  codeownersText: string,
  paths: string | readonly string[],
): CodeownersLookupOutput {
  const parsed = parseCodeowners(codeownersText);
  const compiledRules = parsed.rules.map((rule) => ({
    rule,
    regex: compilePattern(rule.rawPattern)?.regex,
  }));

  const results: OwnerLookupResult[] = toPathEntries(paths).map((entry) => {
    let normalized: NormalizedPath;
    try {
      normalized = normalizePathWithWarnings(entry.value);
    } catch (error) {
      const message = error instanceof Error ? error.message : '无法解析该路径。';
      return {
        inputPath: entry.value,
        path: '',
        lineNumber: entry.lineNumber,
        valid: false,
        status: 'invalid-path',
        owners: [],
        finalOwners: [],
        matchedRule: null,
        matchedRules: [],
        matchChain: [],
        diagnostics: [{ severity: 'error', code: 'invalid-path', message }],
      };
    }

    const matches: MatchedCodeownersRule[] = [];
    compiledRules.forEach(({ rule, regex }) => {
      if (regex?.test(normalized.path)) {
        matches.push({
          ...rule,
          status: 'overridden',
          isFinal: false,
        });
      }
    });

    const finalIndex = matches.length - 1;
    const matchedRules = matches.map((match, index) => ({
      ...match,
      status: index === finalIndex ? 'active' : 'overridden',
      isFinal: index === finalIndex,
    })) as MatchedCodeownersRule[];
    const matchedRule = matchedRules[finalIndex] ?? null;
    const owners = uniqueOwners(matchedRule ?? undefined);
    const status: OwnerLookupStatus = !matchedRule
      ? 'no-match'
      : owners.length === 0
        ? 'no-owners'
        : 'owners';
    const pathDiagnostics: CodeownersDiagnostic[] = normalized.warnings.map((message) => ({
      severity: 'warning',
      code: 'normalized-path',
      message,
      lineNumber: entry.lineNumber,
    }));

    return {
      inputPath: entry.value,
      path: normalized.path,
      lineNumber: entry.lineNumber,
      valid: true,
      status,
      owners,
      finalOwners: owners,
      matchedRule,
      matchedRules,
      matchChain: matchedRules,
      diagnostics: pathDiagnostics,
    };
  });

  const summary: OwnerLookupSummary = {
    total: results.length,
    valid: results.filter((result) => result.valid).length,
    withOwners: results.filter((result) => result.status === 'owners').length,
    withoutOwners: results.filter((result) => result.status === 'no-owners').length,
    unmatched: results.filter((result) => result.status === 'no-match').length,
    invalidPaths: results.filter((result) => result.status === 'invalid-path').length,
  };

  return { results, rules: parsed.rules, diagnostics: parsed.diagnostics, summary };
}

function escapeCsvCell(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** 生成不含 BOM 的 CSV 文本；每行保留最终结果与完整命中链。 */
export function resultsToCsv(results: readonly OwnerLookupResult[]): string {
  const header = [
    'path_line',
    'input_path',
    'normalized_path',
    'status',
    'final_owners',
    'matched_rule_line',
    'matched_rule',
    'matched_chain',
    'path_diagnostics',
  ];

  const rows = results.map((result) => [
    result.lineNumber,
    result.inputPath,
    result.path,
    result.status,
    result.owners.join('; '),
    result.matchedRule?.lineNumber ?? '',
    result.matchedRule?.rawPattern ?? '',
    result.matchedRules
      .map((rule) => `L${rule.lineNumber} ${rule.rawPattern} [${rule.owners.join(' ')}]`)
      .join(' | '),
    result.diagnostics.map((diagnostic) => diagnostic.message).join(' '),
  ]);

  return [header, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}
