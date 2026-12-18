import type { LanguageEnum } from '@/lib/i18n';
import type { AgeBucketId, BlameWarningCode } from './utils/types';

const zh = {
  pureLocal: '纯本地解析 · 不执行 git · 不访问仓库',
  intro:
    '粘贴 git blame --line-porcelain 输出，按 author-mail 汇总当前文件的留存行，并按 author-time 分析代码年龄。不会执行 Git、读取仓库或合并不同邮箱身份。',
  inputTitle: 'Blame porcelain 输入',
  inputExtra: (characters: number, charLimit: number, lineLimit: number) =>
    `${characters.toLocaleString()} 字符 · 上限 ${charLimit.toLocaleString()} 字符 / ${lineLimit.toLocaleString()} 行`,
  placeholder:
    '在此粘贴完整的 git blame --line-porcelain 输出（以 tab 开头的源码行不会展示或导出）…',
  loadSample: '载入示例',
  clear: '清空',
  inputHint:
    '每个源码行以 tab 开头；重复提交头可省略元数据，解析器会按完整 SHA 复用。支持 boundary 的 ^ 前缀和 CRLF。',
  analysisDate: '固定分析日期',
  analysisDatePlaceholder: '留空 = 当前时间',
  today: '设为今天',
  useNow: '使用当前时刻',
  dateHint: (date: string) =>
    `年龄按 epoch 秒与 UTC 日历日计算；当前分析基准日 ${date}。时区只影响时间展示，不参与年龄分桶。`,
  invalidDate: '日期无效，已临时回退到当前时间。请输入有效的 YYYY-MM-DD。',
  emptyTitle: '等待输入',
  emptyDescription: '粘贴输出后，这里会显示总行数、作者、提交、年龄分布和警告。空输入不会报错。',
  invalidTitle: '无法识别为 line-porcelain',
  invalidDescription:
    '未找到有效的 40 位十六进制提交头。请确认使用的是 git blame --line-porcelain，而不是普通 git blame 表格或其他文本。',
  tooLargeTitle: '输入超过保护限制',
  tooLargeCharacters: (limit: number) =>
    `输入超过 ${limit.toLocaleString()} 字符，请缩小文件或分段处理；当前未解析。`,
  tooLargeLines: (limit: number) =>
    `输入超过 ${limit.toLocaleString()} 行，请缩小文件或分段处理；当前未解析。`,
  noLinesTitle: '没有已归属的源码行',
  noLinesDescription:
    '找到了提交头，但尚未遇到以 tab 开头的源码行。请检查复制是否完整，或查看下方警告。',
  summaryTitle: '汇总',
  totalLines: '当前留存行',
  authorCount: '作者数',
  commitCount: '有效提交数',
  unknownAgeLines: '年龄未知行',
  knownTimeRange: (first: string, last: string) => `最早 author-time ${first} · 最晚 ${last}`,
  noKnownTime: '没有可用的 author-time',
  fileNames: (names: string) => `filename：${names}`,
  ageTitle: '代码年龄分布',
  ageDescription:
    '按提交的 author-time 计算；同一提交的所有留存行进入同一年龄桶。0–30、31–90、91–365、366–1094 天，1095 天及以上为 3 年以上；缺失或非法时间进入未知桶。',
  ageBucket: '年龄桶',
  ageRange: '天数范围',
  lines: '行数',
  share: '占比',
  commits: '提交数',
  authorsTitle: '作者统计',
  author: '作者',
  unknownAuthor: '未知作者',
  email: 'author-mail',
  commitCountColumn: '提交数',
  firstAuthorTime: '首次 author-time',
  lastAuthorTime: '最后 author-time',
  authorDetails: (count: number) => `提交明细（${count}）`,
  noCommits: '没有可展示的提交',
  copyAuthorCsv: '复制作者 CSV',
  copyCommitCsv: '复制提交 CSV',
  copySuccess: 'CSV 已复制到剪贴板',
  copyFailed: '复制失败，请检查剪贴板权限后重试。',
  warningsTitle: '解析警告',
  warningCount: (count: number) => `${count} 条`,
  warningLine: (line: number) => `输入第 ${line} 行`,
  warningCommit: (sha: string) => `提交 ${sha.slice(0, 12)}`,
  moreWarnings: (shown: number, total: number) =>
    `仅保留并展示前 ${shown} 条警告，实际共 ${total} 条；汇总仍基于已成功解析的行。`,
  warningMessages: {
    'malformed-header': () => '提交头格式无效，已跳过该行。',
    'unexpected-line': () => '当前位置出现无法识别的元数据或普通文本，已跳过。',
    'orphan-source': () => '源码行前没有待结束的提交头，未计入行数。',
    'missing-source': () => '提交头后缺少以 tab 开头的源码行，未计入行数。',
    'invalid-metadata': (fields: string[]) => `字段值无效：${fields.join(', ')}。`,
    'missing-metadata': (fields: string[]) => `提交缺少字段：${fields.join(', ')}。`,
  } satisfies Record<BlameWarningCode, (fields: string[]) => string>,
  fieldNames: {
    author: 'author',
    authorMail: 'author-mail',
    authorTime: 'author-time',
    authorTz: 'author-tz',
    committer: 'committer',
    committerMail: 'committer-mail',
    committerTime: 'committer-time',
    committerTz: 'committer-tz',
    summary: 'summary',
    filename: 'filename',
  } as Record<string, string>,
  ageBuckets: {
    '0-30': { label: '30 天内', range: '0–30 天' },
    '31-90': { label: '31–90 天', range: '31–90 天' },
    '91-365': { label: '91–365 天', range: '91–365 天' },
    '366-1095': { label: '1–3 年', range: '366–1094 天' },
    'over-1095': { label: '3 年以上', range: '≥1095 天' },
    unknown: { label: '年龄未知', range: 'author-time 缺失或无效' },
  } satisfies Record<AgeBucketId, { label: string; range: string }>,
  commit: '提交',
  summaryColumn: 'summary',
  authorTime: 'author-time',
  ageDays: '年龄（天）',
  bucket: '年龄桶',
  boundary: 'boundary',
  yes: '是',
  noData: '暂无数据',
  pageTotal: (count: number) => `共 ${count} 项`,
};

const en: typeof zh = {
  pureLocal: 'Local parsing only · no git execution · no repository access',
  intro:
    'Paste git blame --line-porcelain output to summarize surviving lines by author-mail and code age by author-time. Git is never executed, repositories are never read, and identities with different emails are not merged.',
  inputTitle: 'Blame porcelain input',
  inputExtra: (characters: number, charLimit: number, lineLimit: number) =>
    `${characters.toLocaleString()} chars · limits ${charLimit.toLocaleString()} chars / ${lineLimit.toLocaleString()} lines`,
  placeholder:
    'Paste complete git blame --line-porcelain output here (tab-prefixed source lines are neither displayed nor exported)…',
  loadSample: 'Load example',
  clear: 'Clear',
  inputHint:
    'Each source line starts with a tab. Repeated commit headers may omit metadata and reuse the full SHA record. Boundary ^ prefixes and CRLF are supported.',
  analysisDate: 'Fixed analysis date',
  analysisDatePlaceholder: 'Empty = current time',
  today: 'Set to today',
  useNow: 'Use current time',
  dateHint: (date: string) =>
    'Age uses epoch seconds and UTC calendar days; current reference date is ' +
    date +
    '. Timezones affect display only, not age buckets.',
  invalidDate: 'Invalid date; temporarily using the current time. Enter a valid YYYY-MM-DD date.',
  emptyTitle: 'Waiting for input',
  emptyDescription: 'Paste output to see lines, authors, commits, age distribution, and warnings. Empty input is not an error.',
  invalidTitle: 'Unrecognized line-porcelain input',
  invalidDescription:
    'No valid 40-hex commit header was found. Use git blame --line-porcelain rather than the regular git blame table or arbitrary text.',
  tooLargeTitle: 'Input exceeds safety limits',
  tooLargeCharacters: (limit: number) =>
    `Input exceeds ${limit.toLocaleString()} characters. Reduce the file or process it in chunks; nothing was parsed.`,
  tooLargeLines: (limit: number) =>
    `Input exceeds ${limit.toLocaleString()} lines. Reduce the file or process it in chunks; nothing was parsed.`,
  noLinesTitle: 'No attributed source lines',
  noLinesDescription:
    'Commit headers were found, but no tab-prefixed source line followed them. Check that the copy is complete and review warnings below.',
  summaryTitle: 'Summary',
  totalLines: 'Surviving lines',
  authorCount: 'Authors',
  commitCount: 'Active commits',
  unknownAgeLines: 'Lines with unknown age',
  knownTimeRange: (first: string, last: string) => `Earliest author-time ${first} · latest ${last}`,
  noKnownTime: 'No usable author-time',
  fileNames: (names: string) => `filename: ${names}`,
  ageTitle: 'Code age distribution',
  ageDescription:
    'Age comes from commit author-time. Every surviving line of a commit enters the same bucket: 0–30, 31–90, 91–365, 366–1094 days; 1095+ days is over 3 years. Missing or invalid times go to unknown.',
  ageBucket: 'Age bucket',
  ageRange: 'Day range',
  lines: 'Lines',
  share: 'Share',
  commits: 'Commits',
  authorsTitle: 'Author breakdown',
  author: 'Author',
  unknownAuthor: 'Unknown author',
  email: 'author-mail',
  commitCountColumn: 'Commits',
  firstAuthorTime: 'First author-time',
  lastAuthorTime: 'Last author-time',
  authorDetails: (count: number) => `Commit details (${count})`,
  noCommits: 'No commits to show',
  copyAuthorCsv: 'Copy author CSV',
  copyCommitCsv: 'Copy commit CSV',
  copySuccess: 'CSV copied to clipboard',
  copyFailed: 'Copy failed. Check clipboard permission and try again.',
  warningsTitle: 'Parse warnings',
  warningCount: (count: number) => `${count}`,
  warningLine: (line: number) => `Input line ${line}`,
  warningCommit: (sha: string) => `Commit ${sha.slice(0, 12)}`,
  moreWarnings: (shown: number, total: number) =>
    `Only the first ${shown} warnings are retained and displayed out of ${total}. Aggregation still uses successfully parsed lines.`,
  warningMessages: {
    'malformed-header': () => 'Invalid commit header; skipped this line.',
    'unexpected-line': () => 'Unrecognized metadata or ordinary text at this position; skipped.',
    'orphan-source': () => 'Source line has no pending commit header; not counted.',
    'missing-source': () => 'Commit header has no tab-prefixed source line; not counted.',
    'invalid-metadata': (fields: string[]) => `Invalid field value: ${fields.join(', ')}.`,
    'missing-metadata': (fields: string[]) => `Missing commit metadata: ${fields.join(', ')}.`,
  },
  fieldNames: {
    author: 'author',
    authorMail: 'author-mail',
    authorTime: 'author-time',
    authorTz: 'author-tz',
    committer: 'committer',
    committerMail: 'committer-mail',
    committerTime: 'committer-time',
    committerTz: 'committer-tz',
    summary: 'summary',
    filename: 'filename',
  },
  ageBuckets: {
    '0-30': { label: 'Within 30 days', range: '0–30 days' },
    '31-90': { label: '31–90 days', range: '31–90 days' },
    '91-365': { label: '91–365 days', range: '91–365 days' },
    '366-1095': { label: '1–3 years', range: '366–1094 days' },
    'over-1095': { label: 'Over 3 years', range: '≥1095 days' },
    unknown: { label: 'Unknown age', range: 'Missing or invalid author-time' },
  },
  commit: 'Commit',
  summaryColumn: 'summary',
  authorTime: 'author-time',
  ageDays: 'Age (days)',
  bucket: 'Bucket',
  boundary: 'boundary',
  yes: 'Yes',
  noData: 'No data',
  pageTotal: (count: number) => `${count} items`,
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}
