export type TargetPlatform = 'windows' | 'posix';

export type IssueCode =
  | 'invalid-character'
  | 'control-character'
  | 'reserved-name'
  | 'trailing-dot-or-space'
  | 'segment-too-long'
  | 'path-too-long'
  | 'duplicate-path'
  | 'name-collision';

export type IssueSeverity = 'error' | 'warning';
export type CollisionReason = 'case' | 'normalization' | 'combined';

export interface IssueDetails {
  segment?: string;
  characters?: string[];
  length?: number;
  limit?: number;
  firstLine?: number;
  groupId?: string;
  reasons?: CollisionReason[];
}

export interface PathIssue {
  id: string;
  line: number;
  path: string;
  code: IssueCode;
  severity: IssueSeverity;
  details?: IssueDetails;
  messageZh: string;
  messageEn: string;
}

export interface ConflictMember {
  line: number;
  path: string;
  segment: string;
}

export interface ConflictGroup {
  id: string;
  directory: string;
  nameKey: string;
  reasons: CollisionReason[];
  members: ConflictMember[];
}

export interface CheckStats {
  paths: number;
  issues: number;
  errors: number;
  warnings: number;
  duplicates: number;
  conflictGroups: number;
  conflictMembers: number;
}

export interface CheckResult {
  issues: PathIssue[];
  conflicts: ConflictGroup[];
  stats: CheckStats;
  truncated: boolean;
  lineLimit: number;
  processedLines: number;
}

export interface CheckOptions {
  target?: TargetPlatform;
  detectConflicts?: boolean;
  lineLimit?: number;
}

interface PathEntry {
  line: number;
  path: string;
  segments: string[];
  directory: string;
  directoryKey: string;
  name: string;
  nfcName: string;
  foldKey: string;
}

export const MAX_INPUT_LINES = 5000;
export const MAX_SEGMENT_LENGTH = 255;
export const WINDOWS_MAX_PATH_LENGTH = 260;

const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;
const WINDOWS_INVALID_CHARACTER = /[<>:"|?*]/g;
const ASCII_CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/g;

function uniqueCharacters(matches: RegExpMatchArray | null): string[] {
  return matches ? [...new Set(matches)] : [];
}

function controlLabel(character: string): string {
  const code = character.charCodeAt(0);
  return code <= 0x1f ? `U+${code.toString(16).toUpperCase().padStart(4, '0')}` : 'U+007F';
}

function issueMessages(
  code: IssueCode,
  details: IssueDetails,
  language: 'zh' | 'en',
): string {
  const segment = details.segment ?? '';
  const characters = details.characters?.join(language === 'zh' ? '、' : ', ') ?? '';
  const length = details.length ?? 0;
  const limit = details.limit ?? 0;

  if (language === 'en') {
    switch (code) {
      case 'invalid-character':
        return `A path segment contains Windows-invalid characters: ${characters} (path separators excluded).`;
      case 'control-character':
        return `A path segment contains ASCII control characters: ${characters}.`;
      case 'reserved-name':
        return `Path segment "${segment}" is a Windows reserved device name, including names with extensions and any letter case.`;
      case 'trailing-dot-or-space':
        return `Path segment "${segment}" ends with a dot or space; Windows may remove it or be unable to use it.`;
      case 'segment-too-long':
        return `Path segment length ${length} exceeds the suggested limit of ${limit} UTF-16 code units.`;
      case 'path-too-long':
        return `Full input path length ${length} exceeds ${limit}; some Windows environments may reject it.`;
      case 'duplicate-path':
        return `Exactly duplicates line ${details.firstLine ?? ''}; later occurrences are excluded from collision groups.`;
      case 'name-collision':
        return 'Names in the same directory may collide after case folding, Unicode normalization, or both.';
    }
  }

  switch (code) {
    case 'invalid-character':
      return `路径段包含 Windows 非法字符：${characters}；/ 与 \\ 作为分隔符不误报。`;
    case 'control-character':
      return `路径段包含 ASCII 控制字符：${characters}。`;
    case 'reserved-name':
      return `路径段“${segment}”是 Windows 保留设备名（含任意扩展名，且不区分大小写）。`;
    case 'trailing-dot-or-space':
      return `路径段“${segment}”以点或空格结尾；Windows 可能自动去除或无法使用。`;
    case 'segment-too-long':
      return `路径段长度为 ${length}，超过建议上限 ${limit} 个 UTF-16 代码单元。`;
    case 'path-too-long':
      return `输入完整路径长度为 ${length}，超过 ${limit}；部分 Windows 环境可能受限。`;
    case 'duplicate-path':
      return `与第 ${details.firstLine ?? ''} 行完全相同；后续重复项不参与重名冲突分组。`;
    case 'name-collision':
      return '同目录名称在大小写折叠、Unicode 规范化或二者组合后可能重名。';
  }
}

function collisionReason(first: PathEntry, second: PathEntry): CollisionReason | null {
  if (first.segments.join('/') === second.segments.join('/')) {
    return null;
  }

  if (first.name.toLowerCase() === second.name.toLowerCase()) return 'case';
  return first.nfcName === second.nfcName ? 'normalization' : 'combined';
}

function buildConflictGroups(entries: PathEntry[]): {
  groups: ConflictGroup[];
  issues: Array<{ entry: PathEntry; group: ConflictGroup }>;
} {
  const buckets = new Map<string, PathEntry[]>();
  for (const entry of entries) {
    const key = `${entry.directoryKey}\u0000${entry.foldKey}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(entry);
    } else {
      buckets.set(key, [entry]);
    }
  }

  const groups: ConflictGroup[] = [];
  const issues: Array<{ entry: PathEntry; group: ConflictGroup }> = [];

  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;

    const reasonSet = new Set<CollisionReason>();
    const involvedLines = new Set<number>();
    for (let i = 0; i < bucket.length; i += 1) {
      for (let j = i + 1; j < bucket.length; j += 1) {
        const first = bucket[i];
        const second = bucket[j];
        if (!first || !second) continue;
        const reason = collisionReason(first, second);
        if (reason) {
          reasonSet.add(reason);
          involvedLines.add(first.line);
          involvedLines.add(second.line);
        }
      }
    }

    if (reasonSet.size === 0) continue;

    const members = bucket
      .filter((entry) => involvedLines.has(entry.line))
      .map((entry) => ({ line: entry.line, path: entry.path, segment: entry.name }));
    const first = bucket[0];
    if (!first) continue;

    const group: ConflictGroup = {
      id: `conflict-${groups.length + 1}`,
      directory: first.directory || '.',
      nameKey: first.foldKey,
      reasons: [...reasonSet],
      members,
    };
    groups.push(group);

    for (const member of members) {
      const entry = bucket.find((item) => item.line === member.line);
      if (entry) issues.push({ entry, group });
    }
  }

  return { groups, issues };
}

export function checkPortablePaths(input: string, options: CheckOptions = {}): CheckResult {
  const target = options.target ?? 'windows';
  const detectConflicts = options.detectConflicts ?? true;
  const lineLimit = Math.max(1, Math.floor(options.lineLimit ?? MAX_INPUT_LINES));
  const windows = target === 'windows';

  const issues: PathIssue[] = [];
  const entries: PathEntry[] = [];
  const firstLines = new Map<string, number>();
  let issueSequence = 0;
  let paths = 0;
  let duplicates = 0;
  let processedLines = 0;
  let truncated = false;

  const addIssue = (
    entry: { line: number; path: string },
    code: IssueCode,
    severity: IssueSeverity,
    details: IssueDetails = {},
  ) => {
    issueSequence += 1;
    issues.push({
      id: `issue-${issueSequence}`,
      line: entry.line,
      path: entry.path,
      code,
      severity,
      details,
      messageZh: issueMessages(code, details, 'zh'),
      messageEn: issueMessages(code, details, 'en'),
    });
  };

  const processLine = (path: string, line: number) => {
    processedLines += 1;
    if (path.length === 0) return;
    paths += 1;

    const segments = path.split(/[\\/]+/).filter((segment) => segment.length > 0);
    const base = { line, path };

    for (const segment of segments) {
      if (windows) {
        const invalidCharacters = uniqueCharacters(segment.match(WINDOWS_INVALID_CHARACTER));
        if (invalidCharacters.length > 0) {
          addIssue(base, 'invalid-character', 'error', {
            segment,
            characters: invalidCharacters,
          });
        }
      }

      const controls = segment.match(ASCII_CONTROL_CHARACTER);
      if (controls && controls.length > 0) {
        addIssue(base, 'control-character', 'error', {
          segment,
          characters: [...new Set(controls)].map(controlLabel),
        });
      }

      if (windows && WINDOWS_RESERVED_NAME.test(segment)) {
        addIssue(base, 'reserved-name', 'error', { segment });
      }

      if (windows && segment !== '.' && segment !== '..' && /[. ]$/.test(segment)) {
        addIssue(base, 'trailing-dot-or-space', 'error', { segment });
      }

      if (segment.length > MAX_SEGMENT_LENGTH) {
        addIssue(base, 'segment-too-long', 'warning', {
          segment,
          length: segment.length,
          limit: MAX_SEGMENT_LENGTH,
        });
      }
    }

    if (windows) {
      const fullPathLength = path.length;
      if (fullPathLength > WINDOWS_MAX_PATH_LENGTH) {
        addIssue(base, 'path-too-long', 'warning', {
          length: fullPathLength,
          limit: WINDOWS_MAX_PATH_LENGTH,
        });
      }
    }

    const firstLine = firstLines.get(path);
    if (firstLine !== undefined) {
      duplicates += 1;
      addIssue(base, 'duplicate-path', 'warning', { firstLine });
      return;
    }
    firstLines.set(path, line);

    if (segments.length === 0) return;
    const name = segments[segments.length - 1];
    if (name === undefined) return;
    const nfcName = name.normalize('NFC');
    entries.push({
      line,
      path,
      segments,
      directory: segments.slice(0, -1).join('/'),
      directoryKey: segments
        .slice(0, -1)
        .map((segment) => segment.normalize('NFC').toLowerCase())
        .join('/'),
      name,
      nfcName,
      foldKey: nfcName.toLowerCase(),
    });
  };

  const lineBreak = /\r\n|\n|\r/g;
  let lineStart = 0;
  let lineNumber = 1;
  let match: RegExpExecArray | null;

  while ((match = lineBreak.exec(input)) !== null) {
    if (lineNumber > lineLimit) {
      truncated = true;
      break;
    }
    processLine(input.slice(lineStart, match.index), lineNumber);
    lineStart = match.index + match[0].length;
    lineNumber += 1;
  }

  if (!truncated && lineStart < input.length && lineNumber <= lineLimit) {
    processLine(input.slice(lineStart), lineNumber);
  } else if (!truncated && lineStart < input.length) {
    truncated = true;
  }

  let conflicts: ConflictGroup[] = [];
  if (detectConflicts) {
    const result = buildConflictGroups(entries);
    conflicts = result.groups;
    for (const { entry, group } of result.issues) {
      addIssue(entry, 'name-collision', 'warning', {
        groupId: group.id,
        reasons: group.reasons,
      });
    }
  }

  issues.sort((first, second) => first.line - second.line);
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  const warnings = issues.length - errors;

  return {
    issues,
    conflicts,
    stats: {
      paths,
      issues: issues.length,
      errors,
      warnings,
      duplicates,
      conflictGroups: conflicts.length,
      conflictMembers: conflicts.reduce((total, group) => total + group.members.length, 0),
    },
    truncated,
    lineLimit,
    processedLines,
  };
}
