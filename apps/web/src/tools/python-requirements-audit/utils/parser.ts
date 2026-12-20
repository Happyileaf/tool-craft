import type {
  AuditIssue,
  EntryKind,
  FileSide,
  FileStats,
  IssueCode,
  IssueCategory,
  RequirementEntry,
  SourceLocation,
  VersionSpecifier,
} from './types';
import {
  hasUnsafeRangeMetadata,
  isRangeStable,
  parsePep440,
} from './versions';

export interface IssueDraft extends Omit<AuditIssue, 'id'> {}

export interface ParsedSource {
  entries: RequirementEntry[];
  issues: IssueDraft[];
  fileStats: FileStats;
}

interface LogicalLine {
  startLine: number;
  endLine: number;
  text: string;
  dangling: boolean;
}

const PACKAGE_NAME = '[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?';
const NAME_PATTERN = new RegExp(`^(${PACKAGE_NAME})`);
const EXTRA_PATTERN = /^\s*\[([\s\S]*?)\]/;
const OPERATORS = ['===', '==', '!=', '<=', '>=', '~=', '<', '>'] as const;
const INCLUDE_OPTIONS = new Set([
  '-r',
  '--requirement',
  '-c',
  '--constraint',
]);
const KNOWN_OPTIONS = new Set([
  '--index-url',
  '-i',
  '--extra-index-url',
  '--no-index',
  '--find-links',
  '-f',
  '--trusted-host',
  '--pre',
  '--no-pre',
  '--prefer-binary',
  '--require-hashes',
  '--no-deps',
  '--no-binary',
  '--only-binary',
  '--use-feature',
  '--config-settings',
  '-C',
  '--global-option',
  '--install-option',
  '--root',
  '--prefix',
  '--target',
  '-t',
  '--user',
  '--src',
  '--upgrade',
  '-U',
  '--upgrade-strategy',
  '--exists-action',
  '--no-cache-dir',
  '--cache-dir',
  '--disable-pip-version-check',
  '--timeout',
  '--retries',
  '--cert',
  '--client-cert',
  '--proxy',
  '--progress-bar',
  '--quiet',
  '-q',
  '--verbose',
  '-v',
  '-vv',
  '-vvv',
]);

/** PEP 503 规范化：连续的 - _ . 合并为 -，并转为小写。 */
export function normalizeName(name: string): string {
  return name.trim().replace(/[-_.]+/g, '-').toLowerCase();
}

function stripInlineComment(line: string): string {
  let quote: '"' | "'" | null = null;
  let escaped = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\' && quote !== null) {
      escaped = true;
      continue;
    }
    if ((character === '"' || character === "'") && (!quote || quote === character)) {
      quote = quote ? null : character;
      continue;
    }
    if (
      !quote &&
      character === '#' &&
      (index === 0 || /\s/.test(line[index - 1] ?? ''))
    ) {
      return line.slice(0, index);
    }
  }
  return line;
}

function splitLogicalLines(input: string): {
  lines: LogicalLine[];
  physicalLines: number;
} {
  const withoutBom = input.replace(/^\uFEFF/, '');
  const physical = withoutBom === '' ? [] : withoutBom.split(/\r\n|\n|\r/);
  if (physical.length > 1 && physical.at(-1) === '') physical.pop();
  const logical: LogicalLine[] = [];
  let current: LogicalLine | null = null;
  let continuing = false;

  for (let index = 0; index < physical.length; index += 1) {
    const cleaned = stripInlineComment(physical[index] ?? '').trim();
    const lineNumber = index + 1;

    if (!current) {
      if (!cleaned) continue;
      current = { startLine: lineNumber, endLine: lineNumber, text: '', dangling: false };
    } else if (continuing && !cleaned) {
      current.endLine = lineNumber;
      continue;
    } else {
      current.text = `${current.text} `;
      current.endLine = lineNumber;
    }

    if (cleaned.endsWith('\\')) {
      current.text += cleaned.slice(0, -1).trimEnd();
      continuing = true;
    } else {
      current.text += cleaned;
      continuing = false;
    }

    if (!continuing) {
      logical.push(current);
      current = null;
    }
  }

  if (current) {
    current.dangling = continuing;
    logical.push(current);
  }

  return { lines: logical, physicalLines: physical.length };
}

function issueCategory(code: IssueCode): IssueCategory {
  if (code === 'duplicate-package' || code === 'duplicate-exact-pin') return 'duplicate';
  if (
    code.includes('conflict') ||
    code === 'conflicting-pins' ||
    code === 'unsatisfiable-constraints'
  ) {
    return 'conflict';
  }
  if (
    code === 'invalid-line' ||
    code === 'invalid-name' ||
    code === 'invalid-extras' ||
    code === 'invalid-specifier' ||
    code === 'missing-version' ||
    code === 'dangling-continuation' ||
    code === 'empty-input' ||
    code === 'empty-file'
  ) {
    return 'invalid';
  }
  if (code === 'option-registered') return 'information';
  return 'unsupported';
}

function severityFor(code: IssueCode): AuditIssue['severity'] {
  if (issueCategory(code) === 'invalid' || issueCategory(code) === 'conflict') return 'error';
  if (code === 'option-registered') return 'info';
  return 'warning';
}

interface EntryContext {
  side: FileSide;
  logicalLine: LogicalLine;
  sequence: number;
}

class EntryBuilder {
  entry: RequirementEntry;
  drafts: IssueDraft[] = [];

  constructor(context: EntryContext, kind: EntryKind = 'requirement') {
    this.entry = {
      id: `${context.side}:${context.logicalLine.startLine}:${context.sequence}`,
      side: context.side,
      startLine: context.logicalLine.startLine,
      endLine: context.logicalLine.endLine,
      raw: context.logicalLine.text.trim(),
      kind,
      status: 'supported',
      originalName: null,
      name: null,
      extras: [],
      specifiers: [],
      marker: null,
      hashes: [],
      reference: null,
      analyzable: false,
      issueCodes: [],
    };
  }

  setName(originalName: string | null, extras: string[] = []): void {
    this.entry.originalName = originalName;
    this.entry.name = originalName === null ? null : normalizeName(originalName);
    this.entry.extras = extras;
  }

  addIssue(code: IssueCode, message: string, constraints: string[] = []): void {
    if (!this.entry.issueCodes.includes(code)) this.entry.issueCodes.push(code);
    this.drafts.push({
      code,
      category: issueCategory(code),
      severity: severityFor(code),
      packageName: this.entry.name,
      message,
      locations: [this.location()],
      constraints,
    });
  }

  location(): SourceLocation {
    return {
      side: this.entry.side,
      startLine: this.entry.startLine,
      endLine: this.entry.endLine,
    };
  }
}

function splitMarker(text: string): { before: string; marker: string | null; invalid: boolean } {
  const index = text.indexOf(';');
  if (index < 0) return { before: text, marker: null, invalid: false };
  const marker = text.slice(index + 1).trim();
  return {
    before: text.slice(0, index).trim(),
    marker: marker || null,
    invalid: !marker,
  };
}

function parseExtras(
  builder: EntryBuilder,
  rest: string,
): { extras: string[]; rest: string; valid: boolean } {
  if (!rest.trimStart().startsWith('[')) return { extras: [], rest, valid: true };
  const match = rest.match(EXTRA_PATTERN);
  if (!match) {
    builder.addIssue('invalid-extras', 'extras 缺少收尾方括号或内容不完整。');
    return { extras: [], rest: '', valid: false };
  }

  const content = match[1] ?? '';
  const parts = content.split(',').map((part) => part.trim());
  if (parts.some((part) => !new RegExp(`^${PACKAGE_NAME}$`).test(part))) {
    builder.addIssue('invalid-extras', 'extras 必须是由逗号分隔的合法名称，且不能包含空项。');
    return { extras: [], rest: '', valid: false };
  }

  return {
    extras: parts.map(normalizeName),
    rest: rest.slice(match[0].length),
    valid: true,
  };
}

function parseVersionSpecifier(
  operator: string,
  rawVersion: string,
): { specifier: VersionSpecifier | null; error?: IssueCode; message?: string } {
  const version = rawVersion.trim();
  if (!version) {
    return {
      specifier: null,
      error: 'missing-version',
      message: `操作符 ${operator} 后缺少版本操作数。`,
    };
  }

  if (operator === '===') {
    if (/\s/.test(version)) {
      return {
        specifier: null,
        error: 'invalid-specifier',
        message: `任意相等操作符 === 的版本无效：${version}`,
      };
    }
    return {
      specifier: {
        operator,
        version,
        normalizedVersion: version,
        core: null,
        wildcard: false,
        exact: true,
        arbitrary: true,
        stableForRange: false,
      },
    };
  }

  const wildcard = (operator === '==' || operator === '!=') && version.endsWith('.*');
  const parseInput = wildcard ? version.slice(0, -2) : version;
  const core = parsePep440(parseInput);
  if (!core) {
    return {
      specifier: null,
      error: 'invalid-specifier',
      message: `无法识别版本操作数“${version}”；请检查拼写，或改用本工具覆盖的常见 PEP 440 形式。`,
    };
  }

  if (wildcard) {
    if (
      core.preKind !== null ||
      core.dev !== null ||
      core.post !== null ||
      core.local !== null
    ) {
      return {
        specifier: null,
        error: 'invalid-specifier',
        message: `通配符版本只能由 release 数字段组成：${version}`,
      };
    }
  }

  if (operator === '~=' && core.release.length < 2) {
    return {
      specifier: null,
      error: 'invalid-specifier',
      message: `兼容操作符 ~= 至少需要两段 release，例如 ~=1.4：${version}`,
    };
  }

  return {
    specifier: {
      operator,
      version,
      normalizedVersion: wildcard
        ? `${core.release.join('.')}.*`
        : version,
      core,
      wildcard,
      exact: (operator === '==' && !wildcard) || operator === '===',
      arbitrary: false,
      stableForRange: !wildcard && isRangeStable(core),
    },
  };
}

function parseStandardRequirement(
  builder: EntryBuilder,
  text: string,
): void {
  const nameMatch = text.match(NAME_PATTERN);
  if (!nameMatch?.[1]) {
    builder.addIssue(
      'invalid-name',
      '无法识别合法包名；包名须以字母或数字开头和结尾，中间可包含 - _ .。',
    );
    return;
  }

  const originalName = nameMatch[1];
  builder.setName(originalName);
  let rest = text.slice(nameMatch[0].length);
  if (/^[A-Za-z0-9]/.test(rest.trimStart())) {
    builder.addIssue('invalid-name', '包名后存在无法识别的文本；名称与版本约束之间请使用操作符或 extras。');
    return;
  }
  const extrasResult = parseExtras(builder, rest);
  if (!extrasResult.valid) return;
  builder.entry.extras = extrasResult.extras;
  rest = extrasResult.rest.trim();

  if (rest.startsWith('@')) {
    const reference = rest.slice(1).trim();
    if (!reference || /\s/.test(reference)) {
      builder.addIssue('invalid-line', '直接 URL 引用必须在 @ 后包含一个非空地址。');
      return;
    }
    builder.entry.kind = 'direct-url';
    builder.entry.status = 'registered';
    builder.entry.reference = reference;
    builder.addIssue(
      'url-not-fetched',
      '直接 URL 需求仅登记名称与地址；不获取内容，也不与版本约束合并判冲突。',
    );
    return;
  }

  if (rest.startsWith('(')) {
    if (!rest.endsWith(')')) {
      builder.addIssue('invalid-specifier', '版本约束括号缺少收尾的 )。');
      return;
    }
    rest = rest.slice(1, -1).trim();
  }

  if (!rest) {
    builder.entry.analyzable = true;
    return;
  }

  const atoms = rest.split(',').map((part) => part.trim());
  const specifiers: VersionSpecifier[] = [];
  for (const atom of atoms) {
    if (!atom) {
      builder.addIssue('invalid-specifier', '版本约束中存在空项或多余逗号。', [rest]);
      return;
    }
    const operator = OPERATORS.find((candidate) => atom.startsWith(candidate));
    if (!operator) {
      builder.addIssue(
        'invalid-specifier',
        `无法解析约束片段“${atom}”；支持常见 PEP 440 操作符及逗号组合。`,
        [rest],
      );
      return;
    }
    const operand = atom.slice(operator.length).trim();
    const parsed = parseVersionSpecifier(operator, operand);
    if (!parsed.specifier) {
      builder.addIssue(parsed.error ?? 'invalid-specifier', parsed.message ?? '无效版本约束。', [
        rest,
      ]);
      return;
    }
    specifiers.push(parsed.specifier);
  }

  builder.entry.specifiers = specifiers;
  builder.entry.analyzable = true;

  for (const specifier of specifiers) {
    if (specifier.arbitrary) {
      builder.addIssue(
        'arbitrary-equality-uncertain',
        '=== 任意相等仅保留原文，不做区间求解或跨操作符冲突判断。',
        [`${specifier.operator}${specifier.version}`],
      );
    }
    if (specifier.core && !specifier.wildcard) {
      const unsafe = hasUnsafeRangeMetadata(specifier.core);
      if (unsafe.prerelease) {
        builder.addIssue(
          'prerelease-range-uncertain',
          '预发布或开发版本的区间关系不参与自动冲突判定；精确 pin 仍可比较。',
          [`${specifier.operator}${specifier.version}`],
        );
      }
      if (unsafe.local) {
        builder.addIssue(
          'local-version-range-uncertain',
          '本地版本（+local）的区间关系不参与自动冲突判定；仅保守比较明确的精确 pin。',
          [`${specifier.operator}${specifier.version}`],
        );
      }
    }
  }
}

function parseEggName(reference: string): { name: string; extras: string[] } | null {
  const hashIndex = reference.indexOf('#');
  if (hashIndex < 0) return null;
  const fragment = reference.slice(hashIndex + 1);
  const match = fragment.match(/(?:^|&)egg=([^&]+)/);
  if (!match?.[1]) return null;
  let decoded = match[1];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // 保留原始片段，不因为非法 percent encoding 抛错。
  }
  const parsed = decoded.match(new RegExp(`^(${PACKAGE_NAME})(?:\\[([^\\]]*)\\])?`));
  if (!parsed?.[1]) return null;
  const extras = parsed[2]
    ? parsed[2].split(',').map((extra) => normalizeName(extra.trim()))
    : [];
  return { name: parsed[1], extras };
}

function parseUnnamedReference(
  builder: EntryBuilder,
  reference: string,
  kind: EntryKind,
  code: IssueCode,
  message: string,
): void {
  builder.entry.kind = kind;
  builder.entry.status = 'registered';
  builder.entry.reference = reference;
  const egg = parseEggName(reference);
  if (egg) builder.setName(egg.name, egg.extras);
  builder.addIssue(code, message);
}

function firstToken(text: string): string {
  return text.split(/\s+/, 1)[0] ?? '';
}

export function parseSource(side: FileSide, input: string): ParsedSource {
  const { lines, physicalLines } = splitLogicalLines(input);
  const entries: RequirementEntry[] = [];
  const issues: IssueDraft[] = [];
  const fileStats: FileStats = {
    physicalLines,
    logicalLines: lines.length,
    validEntries: 0,
    invalidEntries: 0,
    skippedDirectives: 0,
    registeredEntries: 0,
  };

  lines.forEach((logicalLine, sequence) => {
    const builder = new EntryBuilder({ side, logicalLine, sequence });
    let text = logicalLine.text;

    if (logicalLine.dangling) {
      builder.addIssue(
        'dangling-continuation',
        '文件在反斜杠续行后结束；已保留该逻辑条目，但请检查缺失的后续内容。',
      );
    }

    const hashes: string[] = [];
    text = text.replace(
      /(?:^|\s)--hash(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))/g,
      (_match, doubleQuoted: string | undefined, singleQuoted: string | undefined, bare: string | undefined) => {
        const hash = doubleQuoted ?? singleQuoted ?? bare ?? '';
        hashes.push(hash);
        return ' ';
      },
    );
    text = text.trim();
    builder.entry.hashes = hashes;

    const finish = (invalid = false): void => {
      if (logicalLine.dangling) invalid = true;
      if (builder.entry.status === 'invalid' || invalid) {
        builder.entry.status = 'invalid';
        fileStats.invalidEntries += 1;
      } else if (builder.entry.kind === 'option' || builder.entry.kind === 'include') {
        fileStats.skippedDirectives += 1;
        if (builder.entry.status !== 'supported') fileStats.registeredEntries += 1;
      } else {
        fileStats.validEntries += 1;
        if (builder.entry.status !== 'supported') fileStats.registeredEntries += 1;
      }
      entries.push(builder.entry);
      issues.push(...builder.drafts);
    };

    if (!text) {
      builder.entry.kind = 'invalid';
      builder.entry.status = 'invalid';
      builder.addIssue('invalid-line', '该行只有 hash 或空白，缺少可依附的需求条目。');
      finish(true);
      return;
    }

    const token = firstToken(text);
    if (INCLUDE_OPTIONS.has(token)) {
      const argument = text.slice(token.length).trim();
      builder.entry.kind = 'include';
      builder.entry.status = 'registered';
      if (!argument || argument.startsWith('-')) {
        builder.addIssue('invalid-line', `${token} 后缺少要引入的文件路径。`);
        finish(true);
        return;
      }
      builder.entry.reference = argument;
      builder.addIssue(
        'include-not-resolved',
        'include / constraint 文件不会在浏览器中读取或递归展开；仅登记该指令。',
      );
      finish();
      return;
    }

    const editableMatch = text.match(/^(?:-e|--editable)(?:=(.*)|(?:\s+([\s\S]*))?)$/);
    if (editableMatch) {
      const reference = (editableMatch[1] ?? editableMatch[2] ?? '').trim();
      if (!reference || reference.startsWith('-')) {
        builder.addIssue('invalid-line', `${token} 后缺少可编辑安装路径或 VCS 地址。`);
        finish(true);
        return;
      }
      parseUnnamedReference(
        builder,
        reference,
        'editable',
        'editable-not-audited',
        '可编辑安装项仅登记；不读取本地项目、不解析其元数据，也不推测版本。',
      );
      finish();
      return;
    }

    if (/^--hash(?:=|\s|$)/.test(text)) {
      builder.entry.kind = 'option';
      builder.addIssue('invalid-line', '--hash 必须依附于一个需求条目，或缺少有效哈希值。');
      finish(true);
      return;
    }

    if (/^-/.test(token)) {
      builder.entry.kind = 'option';
      if (KNOWN_OPTIONS.has(token) || /^--[a-z][a-z0-9-]*(?:=.*)?$/i.test(token)) {
        builder.entry.status = 'supported';
        builder.addIssue(
          'option-registered',
          '安装选项已跳过；工具不执行 pip，因此不会应用该选项或读取其指向的文件。',
        );
      } else {
        builder.entry.status = 'unsupported';
        builder.addIssue(
          'unsupported-option',
          '无法确认该选项的语义，已作为未支持指令保留；不会静默丢弃。',
        );
      }
      finish();
      return;
    }

    if (/^(?:git\+|hg\+|svn\+|bzr\+)/i.test(text)) {
      parseUnnamedReference(
        builder,
        text,
        'vcs',
        'url-not-fetched',
        'VCS 需求仅登记；不访问仓库，也不根据提交或 egg 片段推断已发布版本。',
      );
      finish();
      return;
    }

    if (/^(?:https?|file):\/\//i.test(text)) {
      parseUnnamedReference(
        builder,
        text,
        'direct-url',
        'url-not-fetched',
        '裸 URL 需求仅登记；不下载或解析包元数据，也不伪造版本。',
      );
      finish();
      return;
    }

    if (/\.(?:whl|zip|tar\.gz|tgz|tar\.bz2|tar\.xz)$/i.test(text.split(/\s+/, 1)[0] ?? '')) {
      parseUnnamedReference(
        builder,
        text,
        'local-path',
        'url-not-fetched',
        '本地分发包文件仅登记；不读取归档或包元数据，也不推测版本。',
      );
      finish();
      return;
    }

    if (/^(?:\.{1,2}\/|\/|~\/|[a-z]:[\\/]|[^/\s]+\/)/i.test(text)) {
      parseUnnamedReference(
        builder,
        text,
        'local-path',
        'url-not-fetched',
        '本地路径需求仅登记；不读取目录或项目元数据，也不推测版本。',
      );
      finish();
      return;
    }

    const markerResult = splitMarker(text);
    if (markerResult.invalid) {
      builder.setName(text.match(NAME_PATTERN)?.[1] ?? null);
      builder.addIssue('invalid-line', '环境标记分号后缺少标记表达式。');
      finish(true);
      return;
    }

    parseStandardRequirement(builder, markerResult.before);
    builder.entry.marker = markerResult.marker;
    if (markerResult.marker) {
      builder.entry.analyzable = false;
      builder.addIssue(
        'marker-not-evaluated',
        '环境标记仅原样保留，未求值；该条目会显示，但不参与重复版本冲突和区间判定。',
      );
    }
    if (hashes.length > 0) {
      builder.addIssue(
        'hash-not-verified',
        'hash 仅登记，不校验摘要、哈希算法或其与下载文件的匹配关系。',
      );
    }

    if (builder.entry.status === 'supported' && builder.drafts.some((draft) => draft.severity === 'warning')) {
      builder.entry.status = 'unsupported';
    }
    finish(builder.entry.issueCodes.some((code) =>
      ['invalid-line', 'invalid-name', 'invalid-extras', 'invalid-specifier', 'missing-version'].includes(code),
    ));
  });

  return { entries, issues, fileStats };
}
