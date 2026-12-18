import type { LanguageEnum } from '@/lib/i18n';

const zh = {
  pureLocal: '纯本地解析 · 不上传日志 · 不发起网络请求',
  inputTitle: 'Nginx error log',
  inputHint: (maxLines: number, maxCharacters: number) =>
    `按单行处理，支持常见日期、[level]、pid#tid 与可选 connection id；空白行忽略，无法识别的行单独保留。最多分析 ${maxLines.toLocaleString()} 行或 ${maxCharacters.toLocaleString()} 字符。`,
  placeholder:
    '在此粘贴 Nginx error log，例如：\n2026/12/19 06:00:00 [error] 123#0: *456 connect() failed (111: Connection refused) …',
  loadSample: '载入样例',
  clear: '清空',
  inputAria: 'Nginx 错误日志输入',
  normalizeNumbers: '归一化独立数字',
  normalizeNumbersHint: '保留 errno、错误码、HTTP 版本及函数/标识符中的数字。',
  resultsTitle: '聚类结果',
  emptyInput: '粘贴日志后，这里会显示模板聚类、级别统计和首末时间。',
  copyJson: '复制 JSON',
  copyCsv: '复制 CSV',
  downloadJson: '下载 JSON',
  copySuccess: (format: string) => `${format} 报告已复制`,
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  downloadSuccess: 'JSON 报告已生成',
  stats: {
    logLines: '有效日志行',
    parsed: '已解析',
    clusters: '模板聚类',
    unparsed: '未识别行',
  },
  levelDistribution: '级别统计',
  levelFilter: '级别过滤',
  allLevels: (count: number) => `全部（${count}）`,
  unparsedOption: (count: number) => `未识别（${count}）`,
  levelOption: (level: string, count: number) => `${level}（${count}）`,
  filterSummary: (clusters: number, lines: number) => `当前显示 ${clusters} 个模板、${lines} 行。`,
  clustersTitle: '消息模板',
  clustersCount: (count: number) => `${count} 个模板`,
  noClusters: '当前级别下没有模板。',
  template: '归一化模板 / 代表样例',
  count: '次数',
  level: '级别',
  componentStage: '组件 / 阶段',
  firstLast: '首次 / 末次',
  lineNumbers: (first: number, last: number) => `行 ${first} / ${last}`,
  invalidTime: '无效时间',
  rawLines: (count: number) => `原始行（${count}）`,
  lineNumber: '行号',
  timestamp: '时间',
  rawLine: '原始日志行',
  unparsedTitle: '未识别行',
  unparsedDescription:
    '这些行不符合常见单行 error log 头部，可能是堆栈续行、普通文本或其他格式；未与相邻日志合并。',
  noUnparsed: '没有未识别行。',
  truncatedLines: (count: number) =>
    `达到行数上限，已忽略 ${count} 行；请缩小输入范围后再分析。`,
  truncatedCharacters: (count: number) =>
    `输入超过 ${count} 字符，仅分析截断前的内容；请缩小输入范围。`,
  scopeTitle: '解析边界',
  scopeDescription:
    '只处理常见单行 Nginx error log，不分析 access log、不还原跨行堆栈、不推断 Nginx 配置。模板会替换已知字段及动态 IP、URL、路径和独立数字，但保留固定错误短语、errno、错误码与函数名。首末时间按日志日期比较，时区不做推测；JSON 包含当前过滤结果的全部原始行，CSV 按模板及未识别行导出。',
};

const en: typeof zh = {
  pureLocal: 'Local parsing only · logs never uploaded · no network requests',
  inputTitle: 'Nginx error log',
  inputHint: (maxLines: number, maxCharacters: number) =>
    `Processes one line at a time with common dates, [level], pid#tid, and optional connection id. Blank lines are ignored; unrecognized lines are preserved separately. Analyzes at most ${maxLines.toLocaleString()} lines or ${maxCharacters.toLocaleString()} characters.`,
  placeholder:
    'Paste Nginx error log lines here, for example:\n2026/12/19 06:00:00 [error] 123#0: *456 connect() failed (111: Connection refused) …',
  loadSample: 'Load example',
  clear: 'Clear',
  inputAria: 'Nginx error log input',
  normalizeNumbers: 'Normalize standalone numbers',
  normalizeNumbersHint: 'Preserves errno, error codes, HTTP versions, and digits in identifiers/function names.',
  resultsTitle: 'Cluster results',
  emptyInput: 'Paste logs to see template clusters, level counts, and first/last timestamps.',
  copyJson: 'Copy JSON',
  copyCsv: 'Copy CSV',
  downloadJson: 'Download JSON',
  copySuccess: (format: string) => `${format} report copied`,
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  downloadSuccess: 'JSON report generated',
  stats: {
    logLines: 'Non-empty lines',
    parsed: 'Parsed',
    clusters: 'Clusters',
    unparsed: 'Unparsed',
  },
  levelDistribution: 'Levels',
  levelFilter: 'Filter by level',
  allLevels: (count: number) => `All (${count})`,
  unparsedOption: (count: number) => `Unparsed (${count})`,
  levelOption: (level: string, count: number) => `${level} (${count})`,
  filterSummary: (clusters: number, lines: number) => `Showing ${clusters} template(s), ${lines} line(s).`,
  clustersTitle: 'Message templates',
  clustersCount: (count: number) => `${count} templates`,
  noClusters: 'No templates for the selected level.',
  template: 'Normalized template / representative sample',
  count: 'Count',
  level: 'Level',
  componentStage: 'Component / stage',
  firstLast: 'First / last',
  lineNumbers: (first: number, last: number) => `lines ${first} / ${last}`,
  invalidTime: 'Invalid timestamp',
  rawLines: (count: number) => `Raw lines (${count})`,
  lineNumber: 'Line',
  timestamp: 'Timestamp',
  rawLine: 'Raw log line',
  unparsedTitle: 'Unparsed lines',
  unparsedDescription:
    'These lines do not have a common single-line error-log header. They may be stack continuations, plain text, or another format; they are never merged with adjacent entries.',
  noUnparsed: 'No unparsed lines.',
  truncatedLines: (count: number) => `Line limit reached; ${count} line(s) ignored. Reduce the input range.`,
  truncatedCharacters: (count: number) =>
    `Input exceeds ${count} characters; only the prefix was analyzed. Reduce the input range.`,
  scopeTitle: 'Scope',
  scopeDescription:
    'Handles common single-line Nginx error logs only: no access-log metrics, stack reconstruction, or Nginx configuration inference. Known fields and dynamic IPs, URLs, paths, and standalone numbers are replaced, while fixed error phrases, errno values, error codes, and function names remain. First/last timestamps are compared by their logged date without guessing a timezone. JSON contains all raw lines in the current filter; CSV exports template rows and unparsed lines.',
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}
