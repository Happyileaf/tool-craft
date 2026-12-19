export const MAX_INPUT_LINES = 5000;
export const MAX_INPUT_CHARACTERS = 1_000_000;
export const MAX_SEGMENT_LENGTH = 255;
export const LONG_PATH_WARNING_LENGTH = 260;

const WINDOWS_FORBIDDEN_CHARACTERS = /[<>:"|?*]/;
const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  ...Array.from({ length: 9 }, (_, index) => `COM${index + 1}`),
  ...Array.from({ length: 9 }, (_, index) => `LPT${index + 1}`),
]);

export type IssueSeverity = 'error' | 'warning';
export type ConflictKind = 'case' | 'unicode';
export type IssueFilter = 'all' | IssueSeverity | 'conflict';
export type TruncationReason = 'lines' | 'characters' | null;

export interface PathEntry {
  line: number;
  path: string;
}

export interface ConflictMember extends PathEntry {}

export interface PathIssue {
  id: string;
  line: number;
  path: string;
  severity: IssueSeverity;
  rule: string;
  message: string;
  suggestion: string;
  locations: string[];
  /** 与同组其他问题共享同一个冲突组对象，避免大组重复复制成员。 */
  conflict?: ConflictGroup;
}

export interface ConflictGroup {
  id: string;
  kind: ConflictKind;
  canonicalKey: string;
  directory: string;
  members: ConflictMember[];
}

export interface AnalysisStats {
  /** 实际纳入分析的输入行数，包含空行。 */
  totalLines: number;
  /** 非空字符串路径数；仅含空格的行仍按路径处理。 */
  totalPaths: number;
  /** totalPaths 的简写。 */
  total: number;
  blankLines: number;
  errors: number;
  warnings: number;
  issueCount: number;
  illegalPaths: number;
  conflictGroups: number;
  caseConflictGroups: number;
  unicodeConflictGroups: number;
  /** 第二次及以后出现的完全相同路径条数，空行不参与重复检查。 */
  duplicatePaths: number;
}

export interface AnalysisResult {
  entries: PathEntry[];
  issues: PathIssue[];
  conflictGroups: ConflictGroup[];
  stats: AnalysisStats;
  truncated: boolean;
  truncationReason: TruncationReason;
  normalizationSupported: boolean;
}

interface SegmentHit {
  index: number;
  column: number;
  text: string;
}

interface HitCollector {
  count: number;
  hits: SegmentHit[];
}

interface SegmentScan {
  index: number;
  column: number;
  text: string;
}

const EMPTY_STATS: AnalysisStats = {
  totalLines: 0,
  totalPaths: 0,
  total: 0,
  blankLines: 0,
  errors: 0,
  warnings: 0,
  issueCount: 0,
  illegalPaths: 0,
  conflictGroups: 0,
  caseConflictGroups: 0,
  unicodeConflictGroups: 0,
  duplicatePaths: 0,
};

function createHitCollector(): HitCollector {
  return { count: 0, hits: [] };
}

function collectHit(collector: HitCollector, hit: SegmentHit): void {
  collector.count += 1;
  if (collector.hits.length < 8) {
    collector.hits.push(hit);
  }
}

function quoteText(value: string): string {
  return JSON.stringify(value);
}

function formatHits(collector: HitCollector, unit = '段'): string[] {
  const locations = collector.hits.map((hit) => {
    const position = `第 ${hit.index} ${unit}，列 ${hit.column}`;
    return hit.text ? `${position}，${quoteText(hit.text)}` : position;
  });

  if (collector.count > collector.hits.length) {
    locations.push(`另有 ${collector.count - collector.hits.length} 处`);
  }

  return locations;
}

function splitPathSegments(path: string): SegmentScan[] {
  const segments: SegmentScan[] = [];
  let index = 0;
  let segmentIndex = 0;
  let start = 0;

  const appendSegment = (end: number): void => {
    if (end === start) {
      return;
    }

    segmentIndex += 1;
    segments.push({
      index: segmentIndex,
      column: start + 1,
      text: path.slice(start, end),
    });
  };

  while (index < path.length) {
    const character = path[index];
    if (character === '/' || character === '\\') {
      appendSegment(index);
      start = index + 1;
    }
    index += 1;
  }

  appendSegment(path.length);
  return segments;
}

function isAbsolutePath(path: string): boolean {
  return (
    path.startsWith('/') ||
    path.startsWith('\\') ||
    /^[A-Za-z]:/.test(path)
  );
}

function getParentDirectory(canonicalPath: string): string {
  const separatorIndex = canonicalPath.lastIndexOf('/');
  return separatorIndex === -1 ? '.' : canonicalPath.slice(0, separatorIndex) || '/';
}

function normalizeSeparators(path: string): string {
  return path.replace(/[\\/]/g, '/');
}

function normalizeCaseKey(path: string): string {
  // toLowerCase 是稳定的 Unicode 小写映射，不是完整的 Unicode case folding。
  return normalizeSeparators(path).toLowerCase();
}

function parseInput(input: string): {
  entries: PathEntry[];
  totalLines: number;
  truncated: boolean;
  truncationReason: TruncationReason;
} {
  if (input.length === 0) {
    return {
      entries: [],
      totalLines: 0,
      truncated: false,
      truncationReason: null,
    };
  }

  let text = input;
  let truncationReason: TruncationReason = null;
  if (text.length > MAX_INPUT_CHARACTERS) {
    text = text.slice(0, MAX_INPUT_CHARACTERS);
    truncationReason = 'characters';
  }

  const entries: PathEntry[] = [];
  let line = 1;
  let cursor = 0;

  while (cursor <= text.length) {
    const newlineIndex = text.indexOf('\n', cursor);
    const lineEnd = newlineIndex === -1 ? text.length : newlineIndex;
    const isPhantomFinalLine =
      newlineIndex === -1 && lineEnd === cursor && cursor === text.length && cursor > 0;

    if (!isPhantomFinalLine) {
      if (entries.length >= MAX_INPUT_LINES) {
        truncationReason = 'lines';
        break;
      }

      let path = text.slice(cursor, lineEnd);
      if (path.endsWith('\r')) {
        path = path.slice(0, -1);
      }
      entries.push({ line, path });
    }

    if (newlineIndex === -1) {
      break;
    }

    cursor = newlineIndex + 1;
    line += 1;
  }

  return {
    entries,
    totalLines: entries.length,
    truncated: truncationReason !== null,
    truncationReason,
  };
}

function normalizationIsSupported(): boolean {
  try {
    return (
      '\u00e9'.normalize('NFD') === 'e\u0301' &&
      'e\u0301'.normalize('NFC') === '\u00e9'
    );
  } catch {
    return false;
  }
}

/**
 * 仅基于文本检查相对路径的跨平台风险，不访问文件系统。
 *
 * @param input - 每行一个相对路径的原始文本
 * @returns 路径条目、问题、冲突组和统计信息
 */
export function analyzeFilenamePaths(input: string): AnalysisResult {
  const parsed = parseInput(input);
  const issues: PathIssue[] = [];
  const stats: AnalysisStats = {
    ...EMPTY_STATS,
    totalLines: parsed.totalLines,
  };
  const firstOccurrences = new Map<string, PathEntry>();
  const illegalPathLines = new Set<number>();

  const addIssue = (
    entry: PathEntry,
    severity: IssueSeverity,
    rule: string,
    message: string,
    suggestion: string,
    locations: string[] = [],
  ): void => {
    issues.push({
      id: `line-${entry.line}-${rule}`,
      line: entry.line,
      path: entry.path,
      severity,
      rule,
      message,
      suggestion,
      locations,
    });
    stats[severity === 'error' ? 'errors' : 'warnings'] += 1;
    if (severity === 'error') {
      illegalPathLines.add(entry.line);
    }
  };

  for (const entry of parsed.entries) {
    const { line, path } = entry;

    if (path.length === 0) {
      stats.blankLines += 1;
      addIssue(
        entry,
        'warning',
        'empty-line',
        '输入中包含空行。',
        '删除空行，或在该行填入一个相对文件路径。',
        [`行 ${line}`],
      );
      continue;
    }

    stats.totalPaths += 1;

    if (isAbsolutePath(path)) {
      addIssue(
        entry,
        'warning',
        'absolute-or-drive-path',
        '检测到绝对路径、UNC 前缀或 Windows 盘符前缀；本工具要求逐项输入相对路径。',
        '移除开头的 /、\\、\\\\server\\share 或盘符，只保留项目内的相对路径。',
        [path.startsWith('/') || path.startsWith('\\') ? '路径开头' : '第 1 段盘符前缀'],
      );
    }

    const invalidCharacters = createHitCollector();
    const controlCharacters = createHitCollector();
    const reservedNames = createHitCollector();
    const trailingDotsOrSpaces = createHitCollector();
    const longSegments = createHitCollector();
    const specialSegments = createHitCollector();

    for (const segment of splitPathSegments(path)) {
      for (let offset = 0; offset < segment.text.length; offset += 1) {
        const character = segment.text.charAt(offset);
        const column = segment.column + offset;

        if (character.charCodeAt(0) <= 0x1f) {
          collectHit(controlCharacters, {
            index: segment.index,
            column,
            text: character,
          });
        }

        if (WINDOWS_FORBIDDEN_CHARACTERS.test(character)) {
          collectHit(invalidCharacters, {
            index: segment.index,
            column,
            text: character,
          });
        }
      }

      if (segment.text === '.' || segment.text === '..') {
        collectHit(specialSegments, segment);
      }

      const deviceCandidate = segment.text.replace(/[ .]+$/, '');
      const primaryName =
        deviceCandidate.split('.')[0]?.replace(/ +$/, '').toUpperCase() ?? '';
      if (WINDOWS_RESERVED_NAMES.has(primaryName)) {
        collectHit(reservedNames, segment);
      }

      if (
        segment.text !== '.' &&
        segment.text !== '..' &&
        /[ .]$/.test(segment.text)
      ) {
        collectHit(trailingDotsOrSpaces, segment);
      }

      if (segment.text.length > MAX_SEGMENT_LENGTH) {
        collectHit(longSegments, {
          ...segment,
          text: `${segment.text.length} UTF-16 code units`,
        });
      }
    }

    if (invalidCharacters.count > 0) {
      addIssue(
        entry,
        'error',
        'windows-invalid-character',
        `路径段包含 Windows 非法字符 < > : " | ? *，共 ${invalidCharacters.count} 处；路径分隔符 / 和 \\ 已按段拆分，不计为非法字符。`,
        '将这些字符替换为下划线、短横线或其他受支持字符；不要依赖盘符、ADS 或设备路径豁免。',
        formatHits(invalidCharacters),
      );
    }

    if (controlCharacters.count > 0) {
      addIssue(
        entry,
        'error',
        'control-character',
        `路径包含 U+0000–U+001F 控制字符，共 ${controlCharacters.count} 处。`,
        '删除控制字符并改用可打印文本；不要把换行、制表符或 NUL 隐藏在文件名中。',
        formatHits(controlCharacters),
      );
    }

    if (reservedNames.count > 0) {
      addIssue(
        entry,
        'error',
        'windows-reserved-device-name',
        `路径段的主名是 Windows 保留设备名（CON、PRN、AUX、NUL 或 COM1–COM9、LPT1–LPT9），共 ${reservedNames.count} 段。`,
        '修改主名，例如添加有意义的前缀或后缀；CON.txt 等带扩展名形式同样会保留设备名风险。',
        formatHits(reservedNames),
      );
    }

    if (trailingDotsOrSpaces.count > 0) {
      addIssue(
        entry,
        'error',
        'trailing-dot-or-space',
        `有 ${trailingDotsOrSpaces.count} 个普通路径段以空格或点结尾，Windows 可能自动去除这些字符或无法正常使用。`,
        '移除段末尾的空格或点。.env 这类以点开头、并非以点结尾的正常文件名不受影响。',
        formatHits(trailingDotsOrSpaces),
      );
    }

    if (longSegments.count > 0) {
      addIssue(
        entry,
        'error',
        'segment-too-long',
        `有 ${longSegments.count} 个路径段超过保守阈值 ${MAX_SEGMENT_LENGTH} UTF-16 code units。`,
        '缩短该文件名或目录名。实际限制取决于文件系统、编码和平台，255 不是所有环境的统一硬限制。',
        formatHits(longSegments),
      );
    }

    if (specialSegments.count > 0) {
      addIssue(
        entry,
        'warning',
        'dot-or-dotdot-segment',
        `包含 . 或 .. 特殊段，共 ${specialSegments.count} 处，可能造成路径规范化或目录穿越歧义。`,
        '删除 . 段；谨慎处理 .. 段，最好改为项目根目录内的明确相对路径。',
        formatHits(specialSegments),
      );
    }

    if (path.length > LONG_PATH_WARNING_LENGTH) {
      addIssue(
        entry,
        'warning',
        'long-full-path',
        `完整路径为 ${path.length} UTF-16 code units，超过 ${LONG_PATH_WARNING_LENGTH} 的兼容性提示阈值。`,
        '考虑缩短目录层级或文件名，并在目标 Windows 环境验证长路径策略。260 不是所有平台和配置的统一硬限制。',
        [`完整路径：${path.length} UTF-16 code units`],
      );
    }

    const first = firstOccurrences.get(path);
    if (first) {
      stats.duplicatePaths += 1;
      addIssue(
        entry,
        'warning',
        'exact-duplicate',
        `与第 ${first.line} 行的路径完全相同。`,
        '删除重复条目，避免清单、同步或校验结果重复计数。',
        [`当前行 ${line}`, `首次出现：第 ${first.line} 行`],
      );
    } else {
      firstOccurrences.set(path, entry);
    }
  }

  const conflictGroups: ConflictGroup[] = [];
  const caseBuckets = new Map<string, PathEntry[]>();
  const unicodeBuckets = new Map<string, PathEntry[]>();

  for (const entry of parsed.entries) {
    if (entry.path.length === 0) {
      continue;
    }

    const caseKey = normalizeCaseKey(entry.path);
    const caseBucket = caseBuckets.get(caseKey);
    if (caseBucket) {
      caseBucket.push(entry);
    } else {
      caseBuckets.set(caseKey, [entry]);
    }
  }

  let normalizationSupported = normalizationIsSupported();
  if (normalizationSupported) {
    try {
      for (const entry of parsed.entries) {
        if (entry.path.length === 0) {
          continue;
        }

        const unicodeKey = normalizeSeparators(entry.path).normalize('NFC');
        const unicodeBucket = unicodeBuckets.get(unicodeKey);
        if (unicodeBucket) {
          unicodeBucket.push(entry);
        } else {
          unicodeBuckets.set(unicodeKey, [entry]);
        }
      }
    } catch {
      normalizationSupported = false;
      unicodeBuckets.clear();
    }
  }

  const buildGroups = (
    buckets: Map<string, PathEntry[]>,
    kind: ConflictKind,
  ): void => {
    for (const [canonicalKey, members] of buckets) {
      const distinctPaths = new Set(
        members.map((member) => normalizeSeparators(member.path)),
      );
      if (members.length < 2 || distinctPaths.size < 2) {
        continue;
      }

      conflictGroups.push({
        id: '',
        kind,
        canonicalKey,
        directory: getParentDirectory(canonicalKey),
        members: members.map((member) => ({ ...member })),
      });
    }
  };

  buildGroups(caseBuckets, 'case');
  buildGroups(unicodeBuckets, 'unicode');

  conflictGroups.sort((left, right) => {
    const lineDifference = (left.members[0]?.line ?? 0) - (right.members[0]?.line ?? 0);
    return lineDifference === 0 ? left.kind.localeCompare(right.kind) : lineDifference;
  });

  conflictGroups.forEach((group, groupIndex) => {
    group.id = `${group.kind}-${groupIndex + 1}`;
    stats[group.kind === 'case' ? 'caseConflictGroups' : 'unicodeConflictGroups'] += 1;

    const reason =
      group.kind === 'case'
        ? '忽略大小写并统一 / 与 \\ 后，完整相对路径相同；同目录条目可能在 Windows 或默认 macOS 大小写不敏感文件系统上互相覆盖。'
        : 'NFC/NFD 规范化后完整相对路径相同（比较仍区分大小写）；macOS 等环境可能把不同 Unicode 编码视为同一文件。';

    for (const member of group.members) {
      const issue: PathIssue = {
        id: `line-${member.line}-${group.kind}-conflict-${group.id}`,
        line: member.line,
        path: member.path,
        severity: 'warning',
        rule: `${group.kind}-conflict`,
        message: reason,
        suggestion:
          '重命名其中一个路径，使同目录内的大小写或 Unicode 编码具有可稳定区分的形式，并在目标平台验证。',
        locations: [
          `同组路径数：${group.members.length}（展开本行可查看目录、规范键和全部路径）`,
        ],
        conflict: group,
      };
      issues.push(issue);
      stats.warnings += 1;
    }
  });

  stats.conflictGroups = conflictGroups.length;
  stats.illegalPaths = illegalPathLines.size;
  stats.issueCount = issues.length;
  stats.total = stats.totalPaths;

  issues.sort((left, right) => {
    if (left.line !== right.line) {
      return left.line - right.line;
    }
    if (left.severity !== right.severity) {
      return left.severity === 'error' ? -1 : 1;
    }
    return left.rule.localeCompare(right.rule);
  });

  return {
    entries: parsed.entries.map((entry) => ({ ...entry })),
    issues,
    conflictGroups,
    stats,
    truncated: parsed.truncated,
    truncationReason: parsed.truncationReason,
    normalizationSupported,
  };
}

/**
 * 按级别、冲突类型和关键字筛选问题。
 *
 * @param issues - 全部路径问题
 * @param filter - 全部、错误、警告或冲突
 * @param query - 匹配路径、规则、位置、建议或规范键的关键字
 * @returns 筛选后的问题
 */
export function filterIssues(
  issues: PathIssue[],
  filter: IssueFilter,
  query: string,
): PathIssue[] {
  const normalizedQuery = query.trim().toLowerCase();

  return issues.filter((issue) => {
    if (filter === 'error' && issue.severity !== 'error') {
      return false;
    }
    if (filter === 'warning' && issue.severity !== 'warning') {
      return false;
    }
    if (filter === 'conflict' && !issue.conflict) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const searchableText = [
      String(issue.line),
      issue.path,
      issue.rule,
      issue.message,
      issue.suggestion,
      ...issue.locations,
      issue.conflict ? '规范键 canonical key 冲突 conflict' : '',
      issue.conflict?.canonicalKey ?? '',
      issue.conflict?.directory ?? '',
    ]
      .join('\n')
      .toLowerCase();

    return searchableText.includes(normalizedQuery);
  });
}

export function formatPathForDisplay(path: string): string {
  return Array.from(path, (character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f ? `\\u${code.toString(16).padStart(4, '0')}` : character;
  }).join('');
}

/**
 * 生成可复制的纯文本报告。
 *
 * @param result - 完整分析结果
 * @param selectedIssues - 需要写入报告的问题，默认全部
 * @returns 多行报告文本
 */
export function createReportText(
  result: AnalysisResult,
  selectedIssues: PathIssue[] = result.issues,
): string {
  const { stats } = result;
  const lines = [
    '跨平台文件名可移植性检查报告',
    `已分析输入行：${stats.totalLines}；路径：${stats.totalPaths}；错误：${stats.errors}；警告：${stats.warnings}；冲突组：${stats.conflictGroups}；非法路径：${stats.illegalPaths}`,
    `报告问题：${selectedIssues.length} 条。检查仅基于文本，不访问文件系统；Windows 规则固定报告，Linux 不强制这些规则。`,
    '',
  ];

  if (result.truncated) {
    lines.push('输入达到处理上限，仅分析了前一部分。');
  }
  if (!result.normalizationSupported) {
    lines.push('当前环境不支持可靠的 Unicode NFC/NFD 规范化，未执行该类冲突检查。');
  }

  for (const issue of selectedIssues) {
    lines.push(
      `行 ${issue.line} [${issue.severity.toUpperCase()}] ${issue.rule}`,
      `路径：${formatPathForDisplay(issue.path)}`,
      `问题：${issue.message}`,
    );
    if (issue.locations.length > 0) {
      lines.push(`位置：${issue.locations.join('；')}`);
    }
    lines.push(`建议：${issue.suggestion}`, '');
  }

  const includedGroups = new Map<string, ConflictGroup>();
  for (const issue of selectedIssues) {
    if (issue.conflict) {
      includedGroups.set(issue.conflict.id, issue.conflict);
    }
  }
  if (includedGroups.size > 0) {
    lines.push('冲突组详情：');
    for (const group of includedGroups.values()) {
      lines.push(
        `[${group.kind}] ${group.id}`,
        `目录：${group.directory}`,
        `规范键：${group.canonicalKey}`,
        '冲突路径：',
        ...group.members.map(
          (member) => `  行 ${member.line}: ${formatPathForDisplay(member.path)}`,
        ),
        '',
      );
    }
  }

  if (selectedIssues.length === 0) {
    lines.push('当前筛选范围内没有问题。');
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * 将问题转换为 CSV 文本；调用方可添加 UTF-8 BOM。
 *
 * @param issues - 待导出的问题
 * @returns CSV 内容
 */
export function issuesToCsv(issues: PathIssue[]): string {
  const header = [
    'line',
    'severity',
    'rule',
    'path',
    'locations',
    'message',
    'suggestion',
    'conflict_kind',
    'conflict_group',
    'canonical_key',
    'related_lines',
  ];
  const rows = issues.map((issue) => [
    issue.line,
    issue.severity,
    issue.rule,
    formatPathForDisplay(issue.path),
    issue.locations.join(' | '),
    issue.message,
    issue.suggestion,
    issue.conflict?.kind ?? '',
    issue.conflict?.id ?? '',
    issue.conflict?.canonicalKey ?? '',
    issue.conflict?.members.map((member) => member.line).join('|') ?? '',
  ]);

  return [header, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}
