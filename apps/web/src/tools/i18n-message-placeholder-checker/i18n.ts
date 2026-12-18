import type { LanguageEnum } from '@/lib/i18n';
import type { Issue, IssueCategory, IssueCode } from './utils/types';

function list(values: string[] | undefined, empty: string): string {
  return values && values.length > 0 ? values.join(', ') : empty;
}

const zh = {
  pureLocal: '纯本地处理 · 不上传消息 · 不请求翻译服务 · 不访问网络',
  inputTitle: '语言消息表',
  inputHint:
    '每组粘贴一个扁平 JSON 对象。语言标签需唯一；空白编辑器会被忽略，全部空白不报错。至少填写两组即可比较。',
  supportedFormats:
    '支持 {name}、{{name}}、%s、%d、%1$s 等基础形式；{name} 与 {{name}}、%s 与 %d、%s 与 %1$s 分别比较。重复出现不影响集合一致性。',
  unsupportedFormats:
    '不递归检查嵌套对象/数组，不解析 ICU plural/select 分支、复数规则或完整翻译语义；JSON 示例与转义花括号会尽量排除。',
  limits: (bytes: number, keys: number, languages: number) =>
    `保护上限：单语言 ${bytes.toLocaleString()} 字节、${keys.toLocaleString()} 个顶层键、${languages} 个非空语言。`,
  languageLabel: '语言标签',
  languagePlaceholder: '例如 zh-CN / en',
  baseLanguage: '基准语言',
  baseLanguageHelp: '缺失键、额外键与占位符均以该语言为参照。',
  addLanguage: '添加语言',
  removeLanguage: (language: string) => `移除语言 ${language || '未命名'}`,
  jsonInput: (language: string) => `${language || '未命名语言'} JSON 消息`,
  jsonPlaceholder: '{\n  "welcome": "欢迎 {name}",\n  "items": "共 %d 项"\n}',
  loadSample: '载入示例',
  clear: '清空',
  copyReport: '复制 JSON 报告',
  copySuccess: '检查报告已复制',
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  resultsTitle: '检查结果',
  resultEmpty: '在左侧或上方填入语言 JSON 后，这里会显示统计、定位与问题表。',
  status: {
    empty: '等待输入',
    valid: '未发现问题',
    warning: '仅有警告',
    invalid: '存在错误',
  },
  invalidAlert: (errors: number, warnings: number) =>
    `发现 ${errors} 个错误、${warnings} 个警告。请按语言、键和 JSON Pointer 定位。`,
  warningAlert: (warnings: number) => `跨语言结构与占位符检查通过；另有 ${warnings} 个警告。`,
  validAlert: '键集合、空值与基础占位符检查均未发现问题。',
  stats: {
    activeLanguages: '非空语言',
    baseKeys: '基准键',
    unionKeys: '键并集',
    missingKeys: '缺失键',
    extraKeys: '额外键',
    emptyValues: '空值',
    placeholderMismatches: '占位符不一致',
    errors: '错误',
    warnings: '警告',
  },
  filterLabel: '问题分类',
  filter: {
    all: '全部',
    keys: '缺失 / 额外键',
    empty: '空值',
    placeholders: '占位符',
    structure: 'JSON / 非扁平',
    languages: '语言设置',
  } satisfies Record<'all' | IssueCategory, string>,
  searchPlaceholder: '搜索语言、key、Pointer 或占位符',
  searchAria: '过滤问题',
  issuesTitle: (shown: number, total: number) => `问题清单（${shown} / ${total}）`,
  noIssues: '当前过滤条件下没有问题。',
  noIssuesAtAll: '没有错误或警告。',
  table: {
    severity: '级别',
    language: '语言',
    key: '消息键',
    location: '位置',
    description: '问题与各语言占位符',
    base: '基准',
    target: '目标',
    root: '文档根节点',
    lineColumn: (line: number, column: number) => `第 ${line} 行，第 ${column} 列`,
    missing: '缺少',
    extra: '多出',
    none: '无',
    noKey: '—',
    parseLocation: (line?: number, column?: number) =>
      line === undefined ? '解析错误位置由运行环境提供' : `第 ${line} 行，第 ${column ?? 1} 列`,
  },
  severity: {
    error: '错误',
    warning: '警告',
  },
  languageStatus: {
    empty: '空白（忽略）',
    valid: '已解析',
    invalid: '不可比较',
  },
  issue: {
    'input-too-large': (issue: Issue) =>
      `输入超过 ${issue.limit ?? 0} 字节上限；请拆分或精简该语言的消息表后重试。`,
    'too-many-keys': (issue: Issue) =>
      `顶层键数 ${issue.count ?? 0} 超过 ${issue.limit ?? 0} 的保护上限；未继续比较，以免产生过量结果。`,
    'too-many-languages': (issue: Issue) =>
      `最多支持 ${issue.limit ?? 0} 个非空语言；当前为 ${issue.count ?? 0} 个，未继续比较。`,
    'json-parse': (issue: Issue) =>
      `JSON 解析失败：请检查引号、逗号、冒号及括号。${issue.detail ?? ''}`,
    'root-type': () => '顶层必须是语言标签到消息值的扁平 JSON 对象；数组、null、字符串和数字均不支持。',
    'unsupported-value': (issue: Issue) =>
      `键 ${JSON.stringify(issue.key ?? '')} 的值是${issue.valueType === 'array' ? '数组' : '对象'}；仅支持一层扁平消息，不递归展开或比较嵌套资源。该键仍参与顶层键集合检查，但跳过占位符比较。`,
    'empty-value': (issue: Issue) =>
      `语言 ${JSON.stringify(issue.language ?? '')} 的键 ${JSON.stringify(issue.key ?? '')} 为空字符串、纯空白或 null。`,
    'missing-key': (issue: Issue) =>
      `语言 ${JSON.stringify(issue.targetLanguage ?? issue.language ?? '')} 缺少基准键 ${JSON.stringify(issue.key ?? '')}。`,
    'extra-key': (issue: Issue) =>
      `语言 ${JSON.stringify(issue.targetLanguage ?? issue.language ?? '')} 包含基准语言没有的额外键 ${JSON.stringify(issue.key ?? '')}。`,
    'placeholder-mismatch': (issue: Issue) =>
      `键 ${JSON.stringify(issue.key ?? '')} 在语言 ${JSON.stringify(issue.targetLanguage ?? issue.language ?? '')} 中的基础占位符集合不一致；缺少：${list(issue.missingPlaceholders, '无')}；多出：${list(issue.extraPlaceholders, '无')}。不同格式（如 %s 与 %d、{name} 与 {{name}}）分别比较。`,
    'language-label-required': (issue: Issue) =>
      `第 ${issue.count ?? 0} 个非空语言输入缺少语言标签。`,
    'duplicate-language': (issue: Issue) =>
      `语言标签 ${JSON.stringify(issue.language ?? '')} 重复 ${issue.count ?? 0} 次；请使用唯一标签，避免报告无法对应编辑器。`,
    'language-required': (issue: Issue) =>
      `至少需要两个非空语言 JSON 才能比较；当前为 ${issue.count ?? 0} 个。已完成单语言结构检查。`,
    'base-unavailable': (issue: Issue) =>
      `基准语言 ${JSON.stringify(issue.language ?? '')} 不存在、为空白或顶层结构不可用；未执行跨语言键与占位符比较。`,
  } satisfies Record<IssueCode, (issue: Issue) => string>,
};

const en: typeof zh = {
  pureLocal: 'Local processing only · no message upload · no translation service · no network requests',
  inputTitle: 'Language message tables',
  inputHint:
    'Paste one flat JSON object per language. Labels must be unique; blank editors are ignored and all-blank input is not an error. Fill at least two tables to compare.',
  supportedFormats:
    'Supports {name}, {{name}}, %s, %d, %1$s and similar basic forms. {name} vs {{name}}, %s vs %d, and %s vs %1$s are compared separately. Repeated occurrences do not change set equality.',
  unsupportedFormats:
    'Nested objects/arrays are not recursively checked. ICU plural/select branches, plural rules and full translation semantics are not parsed. JSON examples and escaped braces are excluded on a best-effort basis.',
  limits: (bytes, keys, languages) =>
    `Safety limits: ${bytes.toLocaleString()} bytes, ${keys.toLocaleString()} top-level keys, and ${languages} non-empty languages per input.`,
  languageLabel: 'Language label',
  languagePlaceholder: 'e.g. zh-CN / en',
  baseLanguage: 'Base language',
  baseLanguageHelp: 'Missing keys, extra keys and placeholders are compared against this language.',
  addLanguage: 'Add language',
  removeLanguage: (language) => `Remove language ${language || 'unnamed'}`,
  jsonInput: (language) => `${language || 'Unnamed language'} JSON messages`,
  jsonPlaceholder: '{\n  "welcome": "Welcome {name}",\n  "items": "%d items"\n}',
  loadSample: 'Load example',
  clear: 'Clear',
  copyReport: 'Copy JSON report',
  copySuccess: 'Check report copied',
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  resultsTitle: 'Check results',
  resultEmpty: 'Enter language JSON to see statistics, source locations and issues here.',
  status: {
    empty: 'Waiting for input',
    valid: 'No issues found',
    warning: 'Warnings only',
    invalid: 'Errors found',
  },
  invalidAlert: (errors, warnings) =>
    `${errors} error(s) and ${warnings} warning(s). Use language, key and JSON Pointer to locate each issue.`,
  warningAlert: (warnings) =>
    'Cross-language structure and placeholder checks passed, with ' + warnings + ' warning(s).',
  validAlert: 'No key-set, empty-value or basic placeholder issues found.',
  stats: {
    activeLanguages: 'Active languages',
    baseKeys: 'Base keys',
    unionKeys: 'Key union',
    missingKeys: 'Missing keys',
    extraKeys: 'Extra keys',
    emptyValues: 'Empty values',
    placeholderMismatches: 'Placeholder mismatches',
    errors: 'Errors',
    warnings: 'Warnings',
  },
  filterLabel: 'Issue category',
  filter: {
    all: 'All',
    keys: 'Missing / extra keys',
    empty: 'Empty values',
    placeholders: 'Placeholders',
    structure: 'JSON / non-flat',
    languages: 'Language setup',
  },
  searchPlaceholder: 'Search language, key, Pointer or placeholder',
  searchAria: 'Filter issues',
  issuesTitle: (shown, total) => `Issues (${shown} / ${total})`,
  noIssues: 'No issues match the current filters.',
  noIssuesAtAll: 'No errors or warnings.',
  table: {
    severity: 'Severity',
    language: 'Language',
    key: 'Message key',
    location: 'Location',
    description: 'Description and placeholders by language',
    base: 'Base',
    target: 'Target',
    root: 'Document root',
    lineColumn: (line, column) => `Line ${line}, column ${column}`,
    missing: 'Missing',
    extra: 'Extra',
    none: 'none',
    noKey: '—',
    parseLocation: (line, column) =>
      line === undefined
        ? 'Parse-error position was not provided by the runtime'
        : `Line ${line}, column ${column ?? 1}`,
  },
  severity: {
    error: 'Error',
    warning: 'Warning',
  },
  languageStatus: {
    empty: 'Blank (ignored)',
    valid: 'Parsed',
    invalid: 'Not comparable',
  },
  issue: {
    'input-too-large': (issue) =>
      `Input exceeds the ${issue.limit ?? 0}-byte safety limit. Split or reduce this language table and try again.`,
    'too-many-keys': (issue) =>
      `Top-level key count ${issue.count ?? 0} exceeds the safety limit of ${issue.limit ?? 0}. Comparison stopped to avoid excessive results.`,
    'too-many-languages': (issue) =>
      `At most ${issue.limit ?? 0} non-empty languages are supported; received ${issue.count ?? 0}. Comparison stopped.`,
    'json-parse': (issue) =>
      `JSON parsing failed. Check quotes, commas, colons and brackets. ${issue.detail ?? ''}`,
    'root-type': () =>
      'The root must be a flat JSON object mapping message keys to values. Arrays, null, strings and numbers are not supported.',
    'unsupported-value': (issue) =>
      `The value of key ${JSON.stringify(issue.key ?? '')} is ${issue.valueType === 'array' ? 'an array' : 'an object'}. Only one flat message level is supported; nested resources are not recursively expanded or compared. This key still participates in top-level key-set checks, but placeholder comparison is skipped.`,
    'empty-value': (issue) =>
      `Key ${JSON.stringify(issue.key ?? '')} in language ${JSON.stringify(issue.language ?? '')} is an empty string, whitespace-only string or null.`,
    'missing-key': (issue) =>
      `Language ${JSON.stringify(issue.targetLanguage ?? issue.language ?? '')} is missing base key ${JSON.stringify(issue.key ?? '')}.`,
    'extra-key': (issue) =>
      `Language ${JSON.stringify(issue.targetLanguage ?? issue.language ?? '')} contains extra key ${JSON.stringify(issue.key ?? '')}, which is absent from the base language.`,
    'placeholder-mismatch': (issue) =>
      `Key ${JSON.stringify(issue.key ?? '')} in language ${JSON.stringify(issue.targetLanguage ?? issue.language ?? '')} has a different basic placeholder set; missing: ${list(issue.missingPlaceholders, 'none')}; extra: ${list(issue.extraPlaceholders, 'none')}. Forms such as %s vs %d and {name} vs {{name}} are compared separately.`,
    'language-label-required': (issue) =>
      `Non-empty language input #${issue.count ?? 0} has no language label.`,
    'duplicate-language': (issue) =>
      `Language label ${JSON.stringify(issue.language ?? '')} is duplicated ${issue.count ?? 0} times. Use unique labels so reports map to the correct editors.`,
    'language-required': (issue) =>
      `At least two non-empty language JSON tables are required for comparison; received ${issue.count ?? 0}. Single-language structural checks completed.`,
    'base-unavailable': (issue) =>
      `Base language ${JSON.stringify(issue.language ?? '')} does not exist, is blank, or has an unusable root document. Cross-language key and placeholder comparison was skipped.`,
  },
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}

export type ToolMessages = typeof zh;
export type IssueFilter = 'all' | IssueCategory;
export type { IssueCode };
