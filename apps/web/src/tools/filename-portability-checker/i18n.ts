import type { LanguageEnum } from '@/lib/i18n';
import type { CollisionReason, IssueCode, IssueSeverity } from './utils/checker';

const zh = {
  localBadge: '纯本地文本检查 · 不访问文件系统 · 不改名',
  inputTitle: '路径输入',
  inputHint:
    '每行一个相对文件路径，支持 / 与 \\ 混合分隔符；空行不计入路径数，路径不会被 trim。',
  placeholder: 'src/README.md\ndocs/café.txt\ndocs/cafe\u0301.txt',
  loadSample: '载入示例',
  clear: '清空',
  target: '目标平台',
  windows: 'Windows 严格检查',
  posix: 'POSIX 基础检查',
  windowsHint:
    '检查非法字符、ASCII 控制字符、保留设备名、结尾点或空格、段长与完整路径长度。',
  posixHint:
    '仅检查 ASCII 控制字符和段长度；不套用 Windows 保留名、非法字符、结尾点空格及 260 字符完整路径规则。',
  detectConflicts: '检查同目录潜在重名',
  conflictsHint:
    '按目录比较文件名，覆盖大小写折叠、NFC/NFD 及组合后的冲突；不声称所有文件系统行为一致。',
  privacy:
    '结果只是基于文本和所选策略的潜在问题提示。不判断文件是否真实存在，也不执行重命名；长度按 UTF-16 代码单元估算，实际限制还可能受文件系统、编码、前缀和策略影响。',
  lineLimitWarning: (limit: number) =>
    `输入超过 ${limit} 行，已停止处理后续内容；当前统计和问题表只覆盖前 ${limit} 行，请拆分后检查。`,
  statsTitle: '检查统计',
  paths: '非空路径',
  issues: '问题总数',
  errors: '错误',
  warnings: '警告',
  duplicates: '重复行',
  conflictGroups: '冲突组',
  conflictMembers: '冲突成员',
  resultsTitle: '问题列表',
  noIssues: '当前策略下未发现问题。',
  emptyInput: '粘贴路径后，这里会显示行号、问题代码、严重级别和中文说明。',
  blankInput: '只有空行，没有可检查的路径。',
  issueCount: (count: number) => `${count} 条记录`,
  line: '行号',
  severity: '级别',
  code: '代码',
  path: '路径',
  explanation: '说明',
  conflictTitle: '冲突组',
  conflictSummary: (groups: number, members: number) =>
    `${groups} 组 · ${members} 个成员`,
  noConflicts: '未发现同目录潜在重名。',
  directory: '目录',
  reason: '冲突原因',
  members: '成员（行号 / 路径 / 文件名）',
  groupHint: '这些名称在对应归一化策略下可能指向同一个目录项，请结合目标文件系统复核。',
  showMembers: '查看成员',
  hideMembers: '收起成员',
  root: '根目录',
  reasonLabels: {
    case: '大小写折叠',
    normalization: 'Unicode NFC/NFD',
    combined: '大小写 + 归一化组合',
  } satisfies Record<CollisionReason, string>,
  severityLabels: {
    error: '错误',
    warning: '警告',
  } satisfies Record<IssueSeverity, string>,
  codeLabels: {
    'invalid-character': '非法字符',
    'control-character': '控制字符',
    'reserved-name': '保留设备名',
    'trailing-dot-or-space': '结尾点或空格',
    'segment-too-long': '路径段过长',
    'path-too-long': '完整路径较长',
    'duplicate-path': '完全重复',
    'name-collision': '潜在重名',
  } satisfies Record<IssueCode, string>,
};

const en: typeof zh = {
  localBadge: 'Local text inspection · no filesystem access · no renaming',
  inputTitle: 'Paths',
  inputHint:
    'One relative file path per line. Both / and \\ separators are accepted; blank lines are excluded and paths are not trimmed.',
  placeholder: 'src/README.md\ndocs/café.txt\ndocs/cafe\u0301.txt',
  loadSample: 'Load example',
  clear: 'Clear',
  target: 'Target platform',
  windows: 'Windows strict',
  posix: 'POSIX basic',
  windowsHint:
    'Checks invalid characters, ASCII controls, reserved device names, trailing dots/spaces, segment length, and full-path length.',
  posixHint:
    'Checks ASCII controls and segment length only. Windows reserved names, invalid characters, trailing dots/spaces, and the 260-character full-path rule are not applied.',
  detectConflicts: 'Check potential same-directory collisions',
  conflictsHint:
    'Compares names within each directory for case folding, NFC/NFD, and combined collisions. This does not claim all filesystems behave identically.',
  privacy:
    'Results are potential issues under the selected text policy. Existing files are not inspected and nothing is renamed. Lengths use UTF-16 code units; actual limits also depend on the filesystem, encoding, path prefixes, and system policy.',
  lineLimitWarning: (limit: number) =>
    `Input exceeds ${limit} lines. Processing stopped; statistics and issues cover only the first ${limit} lines. Split the input and check the rest.`,
  statsTitle: 'Summary',
  paths: 'Non-empty paths',
  issues: 'Issues',
  errors: 'Errors',
  warnings: 'Warnings',
  duplicates: 'Duplicate lines',
  conflictGroups: 'Conflict groups',
  conflictMembers: 'Members',
  resultsTitle: 'Issues',
  noIssues: 'No issues found under the current policy.',
  emptyInput: 'Paste paths to see line numbers, codes, severities, and explanations here.',
  blankInput: 'Only blank lines; there are no paths to check.',
  issueCount: (count: number) => `${count} records`,
  line: 'Line',
  severity: 'Severity',
  code: 'Code',
  path: 'Path',
  explanation: 'Explanation',
  conflictTitle: 'Collision groups',
  conflictSummary: (groups: number, members: number) =>
    `${groups} groups · ${members} members`,
  noConflicts: 'No potential same-directory name collisions found.',
  directory: 'Directory',
  reason: 'Reason',
  members: 'Members (line / path / name)',
  groupHint: 'These names may identify the same directory entry after normalization. Verify against the target filesystem.',
  showMembers: 'Show members',
  hideMembers: 'Hide members',
  root: 'Root',
  reasonLabels: {
    case: 'Case folding',
    normalization: 'Unicode NFC/NFD',
    combined: 'Case + normalization combined',
  },
  severityLabels: {
    error: 'Error',
    warning: 'Warning',
  },
  codeLabels: {
    'invalid-character': 'Invalid character',
    'control-character': 'Control character',
    'reserved-name': 'Reserved device name',
    'trailing-dot-or-space': 'Trailing dot or space',
    'segment-too-long': 'Segment too long',
    'path-too-long': 'Full path too long',
    'duplicate-path': 'Exact duplicate',
    'name-collision': 'Potential collision',
  },
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en } as Record<LanguageEnum, typeof zh>;

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}
