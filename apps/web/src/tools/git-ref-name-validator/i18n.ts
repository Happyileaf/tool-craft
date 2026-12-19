import type { LanguageEnum } from '@/lib/i18n';
import type { RefErrorCode, RefMode, RefWarningCode, RowStatus } from './utils/refValidator';

const zh = {
  pureLocal: '纯本地校验 · 不执行 git · 不连接远端 · 不验证引用是否存在',
  inputTitle: '批量 Git ref 名称',
  inputHint:
    '每行输入一个 branch、tag 或完整 ref；空行忽略但保留原始行号。非空行不会自动去除首尾空格。',
  placeholder: 'feature/checkout\nrelease/2026.12\nrefs/heads/main（仅 full 模式）',
  loadSample: '载入示例',
  clear: '清空',
  modeLabel: '输入模式',
  modes: {
    branch: 'Branch · 短名',
    tag: 'Tag · 短名',
    full: 'Full ref · refs/...',
  } satisfies Record<RefMode, string>,
  modeHints: {
    branch: '按 refs/heads/<输入> 校验，报告中保留你输入的 branch 短名。',
    tag: '按 refs/tags/<输入> 校验，报告中保留你输入的 tag 短名。',
    full: '输入必须以 refs/ 开头，原样作为完整 ref 校验。',
  } satisfies Record<RefMode, string>,
  resultsTitle: '逐行校验结果',
  summary: (passed: number, errors: number, warnings: number) =>
    `${passed} 行通过（含警告） · ${errors} 行有错误 · ${warnings} 行含警告`,
  searchPlaceholder: '搜索输入、完整 ref、错误码或行号',
  filterLabel: '状态筛选',
  filters: {
    all: '全部状态',
    valid: '无问题',
    warning: '仅警告',
    error: '有错误',
  } satisfies Record<'all' | RowStatus, string>,
  copyJson: '复制 JSON 报告',
  copyCsv: '复制 CSV 报告',
  copySuccess: (target: string) => `已复制${target}`,
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  emptyInput: '粘贴 ref 名称后，这里会显示行号、规范化完整 ref、错误和警告。',
  blankInput: '只有空行，没有可校验的 ref。',
  noFilteredRows: '没有符合当前筛选和搜索条件的记录。',
  line: '行号',
  status: '状态',
  input: '用户输入',
  fullRef: '规范化 full ref',
  issues: '问题与错误码',
  noIssues: '未发现问题',
  statuses: {
    valid: '通过',
    warning: '警告',
    error: '错误',
  } satisfies Record<RowStatus, string>,
  statistics: {
    total: '非空行',
    passed: '通过（含警告）',
    errors: '错误行',
    warnings: '含警告行',
    blank: '忽略空行',
  },
  scopeNote:
    '批次检查会识别重复完整 ref，以及同一命名空间内 foo 与 foo/bar 的文件/目录前缀冲突；跨 branch/tag 命名空间不冲突。通过不代表远端已存在或可创建该引用。',
  csvHeaders: [
    'line',
    'input',
    'mode',
    'fullRef',
    'status',
    'errorCodes',
    'warningCodes',
    'details',
  ],
  errors: {
    empty: 'ref 名称不能为空',
    'invalid-full-prefix': '完整 ref 必须以 refs/ 开头',
    'leading-slash': '不能以 / 开头',
    'trailing-slash': '不能以 / 结尾',
    'consecutive-slashes': '不能包含连续的 //',
    'dot-component': '每个 / 分隔的组件都不能以 . 开头',
    'lock-suffix': '每个 / 分隔的组件都不能以 .lock 结尾（区分大小写）',
    'double-dot': '不能包含连续的 ..',
    'at-brace': '不能包含 @{；不支持 @{-1} 等扩展语法',
    'trailing-dot': '每个路径组件及完整名称都不能以 . 结尾',
    'whitespace-or-control': '不能包含空格、制表符等 ASCII 空白或控制字符',
    'forbidden-character': '不能包含 ~ ^ : ? * [ \\',
    'single-at': '名称不能恰好是单个 @',
    'directory-file-conflict':
      '与第 {lines} 行的 {ref} 构成文件/目录前缀冲突；同一 ref 不能既是文件又是目录',
  } satisfies Record<RefErrorCode, string>,
  warnings: {
    'duplicate-ref': '与第 {lines} 行解析为同一个完整 ref；重复引用可能造成歧义',
  } satisfies Record<RefWarningCode, string>,
};

const en: typeof zh = {
  pureLocal: 'Local validation only · no git execution · no remote connection · no existence checks',
  inputTitle: 'Bulk Git ref names',
  inputHint:
    'Enter one branch, tag, or full ref per line. Blank lines are ignored while original line numbers are retained. Leading and trailing spaces on non-blank lines are not trimmed.',
  placeholder: 'feature/checkout\nrelease/2026.12\nrefs/heads/main (full mode only)',
  loadSample: 'Load example',
  clear: 'Clear',
  modeLabel: 'Input mode',
  modes: {
    branch: 'Branch · short name',
    tag: 'Tag · short name',
    full: 'Full ref · refs/...',
  },
  modeHints: {
    branch: 'Validated as refs/heads/<input>; the report keeps your short branch name.',
    tag: 'Validated as refs/tags/<input>; the report keeps your short tag name.',
    full: 'The input must start with refs/ and is validated verbatim as a full ref.',
  },
  resultsTitle: 'Line-by-line results',
  summary: (passed: number, errors: number, warnings: number) =>
    `${passed} passed (warnings included) · ${errors} with errors · ${warnings} with warnings`,
  searchPlaceholder: 'Search input, full ref, code, or line number',
  filterLabel: 'Status filter',
  filters: {
    all: 'All statuses',
    valid: 'No issues',
    warning: 'Warnings only',
    error: 'Errors',
  },
  copyJson: 'Copy JSON report',
  copyCsv: 'Copy CSV report',
  copySuccess: (target: string) => `Copied ${target}`,
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  emptyInput: 'Paste ref names to see line numbers, normalized full refs, errors, and warnings.',
  blankInput: 'Only blank lines; there are no refs to validate.',
  noFilteredRows: 'No rows match the current filter and search query.',
  line: 'Line',
  status: 'Status',
  input: 'User input',
  fullRef: 'Normalized full ref',
  issues: 'Issues and stable codes',
  noIssues: 'No issues found',
  statuses: {
    valid: 'Pass',
    warning: 'Warning',
    error: 'Error',
  },
  statistics: {
    total: 'Non-blank lines',
    passed: 'Passed (warnings included)',
    errors: 'Error rows',
    warnings: 'Rows with warnings',
    blank: 'Ignored blank lines',
  },
  scopeNote:
    'Batch checks also detect duplicate full refs and foo vs foo/bar file/directory prefix conflicts in the same namespace. Different branch/tag namespaces do not conflict. Passing does not prove that the ref exists or can be created on a remote.',
  csvHeaders: [
    'line',
    'input',
    'mode',
    'fullRef',
    'status',
    'errorCodes',
    'warningCodes',
    'details',
  ],
  errors: {
    empty: 'Ref name cannot be empty',
    'invalid-full-prefix': 'A full ref must start with refs/',
    'leading-slash': 'Cannot start with /',
    'trailing-slash': 'Cannot end with /',
    'consecutive-slashes': 'Cannot contain consecutive slashes (//)',
    'dot-component': 'Every slash-separated component must not start with .',
    'lock-suffix': 'Every slash-separated component must not end with .lock (case-sensitive)',
    'double-dot': 'Cannot contain consecutive dots (..)',
    'at-brace': 'Cannot contain @{; extensions such as @{-1} are not supported',
    'trailing-dot': 'Each path component and the complete name cannot end with .',
    'whitespace-or-control': 'Cannot contain ASCII whitespace or control characters such as spaces and tabs',
    'forbidden-character': 'Cannot contain ~ ^ : ? * [ \\',
    'single-at': 'The name cannot be a single @',
    'directory-file-conflict':
      'File/directory prefix conflict with {ref} on line(s) {lines}; a ref cannot be both a file and a directory',
  },
  warnings: {
    'duplicate-ref': 'Resolves to the same full ref as line(s) {lines}; duplicates may be ambiguous',
  },
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}
