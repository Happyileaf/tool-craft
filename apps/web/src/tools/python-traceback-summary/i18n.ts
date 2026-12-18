import { LanguageEnum } from '@/lib/i18n';
import type { ChainRelation, ParseWarning } from './utils/types';

const zh = {
  intro: '粘贴或上传 Python traceback，按异常链查看调用帧、源码位置、SyntaxError 列与最终失败点。',
  privacy: '全部解析和复制均在当前浏览器完成；不会执行 Python、读取本地源码或上传日志。',
  inputTitle: '1. Traceback 输入',
  inputExtra: '支持 .txt / .log / 任意纯文本',
  openFile: '上传文本',
  loadSample: '载入真实示例',
  clear: '清空',
  inputAria: 'Python traceback 文本',
  fileInputAria: '选择 Python traceback 文本文件',
  placeholder:
    '在此粘贴 Traceback (most recent call last) 及其后的 File、异常类型和消息…',
  inputHint: (chars: number, lines: number) =>
    `上限 ${chars.toLocaleString()} 字符、${lines.toLocaleString()} 行；最多保留 200 个异常，每异常 200 帧。`,
  emptyTitle: '等待 Python traceback',
  emptyDescription: '粘贴日志或上传文本后，这里会生成异常链摘要。示例包含 context、cause、多行消息和无关日志。',
  errorTitle: '无法生成摘要',
  errors: {
    'empty-input': '输入为空，请粘贴 traceback 或上传文本文件。',
    'no-traceback': '未识别到完整的 Python 异常。请确认包含 Traceback 头、File 帧以及最后的异常类型与消息。',
  },
  warningTitle: '部分内容未识别或已截断',
  warnings: {
    'input-limit': (limit: number) => `输入超过 ${limit.toLocaleString()} 字符，仅解析开头部分。`,
    'line-limit': (limit: number) => `输入或解析达到 ${limit.toLocaleString()} 行上限，后续内容未完整处理。`,
    'exception-limit': (limit: number) => `最多保留 ${limit.toLocaleString()} 个异常，后续异常未处理。`,
    'frame-limit': (limit: number) => `单个异常最多保留 ${limit.toLocaleString()} 帧，后续帧未展开。`,
    'text-truncated': (limit: number) => `单条消息或单行源码最多保留 ${limit.toLocaleString()} 字符，超出部分已截断。`,
    'group-best-effort': '异常组按缩进、分隔线和文本帧尽力展示；未构建完整异常组语法树，嵌套关系可能被扁平化。',
  },
  unrecognizedTitle: '无关日志或无法识别的行',
  unrecognizedMeta: (count: number, shown: number) =>
    `共 ${count.toLocaleString()} 行未归入帧或异常消息；下面仅展示前 ${shown} 条示例，其余可解析内容仍会保留。`,
  lineNumber: (line: number) => `第 ${line} 行`,
  overviewTitle: '2. 异常链总览',
  exceptions: '异常',
  frames: '调用帧',
  files: '文件',
  unrecognized: '未识别行',
  lines: (processed: number, total: number) => `已处理 ${processed.toLocaleString()} / ${total.toLocaleString()} 行`,
  finalException: '最终异常',
  finalLocation: (location: string) => `最末失败帧：${location}`,
  noFrames: '该异常没有可识别的 File 帧',
  filterTitle: '3. 搜索、筛选与复制',
  searchPlaceholder: '搜索异常类型、消息、文件、函数、源码或行号…',
  onlyWithFrames: '只看有帧异常',
  resetFilters: '重置筛选',
  shownSummary: (shown: number, total: number) =>
    `显示 ${shown.toLocaleString()} / ${total.toLocaleString()} 个异常；JSON 与 Markdown 均包含全部筛选结果，不受渲染上限影响。`,
  copyJson: '复制 JSON',
  copyMarkdown: '复制 Markdown',
  copySuccess: (format: string) => `已复制筛选结果 ${format}`,
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  fileReadFailed: '文件读取失败，请重试或直接粘贴文本。',
  fileTruncated: (limit: number) => `文件较大，仅载入前 ${limit.toLocaleString()} 字符。`,
  noFiltered: '没有匹配的异常，请调整搜索或关闭“只看有帧异常”。',
  detailsTitle: '4. 异常链明细',
  detailsMeta: (shown: number, total: number) =>
    `当前渲染 ${shown.toLocaleString()} / ${total.toLocaleString()} 个异常；每个异常最多显示 60 帧，搜索与导出仍覆盖保留的全部数据。`,
  renderExceptionLimit: (count: number) => `为避免页面卡顿，仅渲染前 ${count.toLocaleString()} 个匹配异常；请用搜索缩小范围。`,
  relation: {
    root: '起点异常',
    context: 'During handling · 上下文',
    cause: 'Direct cause · 直接原因',
    group: '异常组嵌套',
  } satisfies Record<ChainRelation, string>,
  exceptionNumber: (index: number) => `异常 #${index + 1}`,
  incompleteType: '未写完的异常（缺少异常头）',
  groupLabel: (label: string, depth: number) => `${label} · 嵌套层级 ${depth}`,
  finalBadge: '最终异常',
  lastFrameBadge: '最末失败帧',
  frameTitle: (index: number) => `帧 ${index + 1}`,
  line: (line: number) => `第 ${line} 行`,
  column: (column: number) => `第 ${column} 列`,
  unknownFunction: '未知函数',
  showSource: '展开源码与定位',
  hideSource: '收起源码与定位',
  sourceCode: '源码行（traceback 原文）',
  caret: '插入符 / 位置标记',
  messageTruncated: '消息或帧内容已达到保留上限',
  emptyMessage: '（没有异常消息）',
};

const en: typeof zh = {
  intro: 'Paste or upload a Python traceback to inspect exception chains, call frames, source locations, SyntaxError columns, and the final failure.',
  privacy: 'Parsing and copying stay in this browser. Python is never executed, local source files are never read, and logs are not uploaded.',
  inputTitle: '1. Traceback input',
  inputExtra: '.txt / .log / plain text',
  openFile: 'Upload text',
  loadSample: 'Load realistic sample',
  clear: 'Clear',
  inputAria: 'Python traceback text',
  fileInputAria: 'Choose a Python traceback text file',
  placeholder: 'Paste Traceback (most recent call last), its File frames, then the exception type and message…',
  inputHint: (chars: number, lines: number) =>
    `Limits: ${chars.toLocaleString()} characters and ${lines.toLocaleString()} lines; up to 200 exceptions and 200 frames per exception.`,
  emptyTitle: 'Waiting for a Python traceback',
  emptyDescription: 'Paste a log or upload text to build a chain summary. The sample includes context, cause, a multiline message, and unrelated logs.',
  errorTitle: 'Could not build a summary',
  errors: {
    'empty-input': 'Input is empty. Paste a traceback or upload a text file.',
    'no-traceback': 'No complete Python exception was recognized. Include the Traceback header, File frames, and a final exception type and message.',
  },
  warningTitle: 'Some content was unrecognized or truncated',
  warnings: {
    'input-limit': (limit: number) => `Input exceeds ${limit.toLocaleString()} characters; only the beginning was parsed.`,
    'line-limit': (limit: number) => `Input or parsing reached the ${limit.toLocaleString()}-line limit; later content is incomplete.`,
    'exception-limit': (limit: number) => `Up to ${limit.toLocaleString()} exceptions are retained; later exceptions were skipped.`,
    'frame-limit': (limit: number) => `Up to ${limit.toLocaleString()} frames are retained per exception; later frames were not expanded.`,
    'text-truncated': (limit: number) => `A message or source line is limited to ${limit.toLocaleString()} characters; the rest was truncated.`,
    'group-best-effort': 'Exception groups are best-effort text frames based on indentation, dividers, and nesting labels. No complete group syntax tree is built and relationships may be flattened.',
  },
  unrecognizedTitle: 'Unrelated logs or unrecognized lines',
  unrecognizedMeta: (count: number, shown: number) =>
    `${count.toLocaleString()} lines were not assigned to a frame or exception message. Only the first ${shown} examples are shown; other parseable content is retained.`,
  lineNumber: (line: number) => `Line ${line}`,
  overviewTitle: '2. Chain overview',
  exceptions: 'Exceptions',
  frames: 'Frames',
  files: 'Files',
  unrecognized: 'Unrecognized',
  lines: (processed: number, total: number) => `${processed.toLocaleString()} / ${total.toLocaleString()} lines processed`,
  finalException: 'Final exception',
  finalLocation: (location: string) => `Last failure frame: ${location}`,
  noFrames: 'This exception has no recognized File frame',
  filterTitle: '3. Search, filter, and copy',
  searchPlaceholder: 'Search type, message, file, function, source, or line number…',
  onlyWithFrames: 'Only exceptions with frames',
  resetFilters: 'Reset filters',
  shownSummary: (shown: number, total: number) =>
    `Showing ${shown.toLocaleString()} / ${total.toLocaleString()} exceptions. JSON and Markdown include every filtered result, beyond render limits.`,
  copyJson: 'Copy JSON',
  copyMarkdown: 'Copy Markdown',
  copySuccess: (format: string) => `Copied filtered ${format}`,
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  fileReadFailed: 'Could not read the file. Try again or paste the text.',
  fileTruncated: (limit: number) => `File is large; only the first ${limit.toLocaleString()} characters were loaded.`,
  noFiltered: 'No exceptions match. Change the search or disable “Only exceptions with frames”.',
  detailsTitle: '4. Chain details',
  detailsMeta: (shown: number, total: number) =>
    `Rendering ${shown.toLocaleString()} / ${total.toLocaleString()} exceptions; up to 60 frames each. Search and export still cover all retained data.`,
  renderExceptionLimit: (count: number) => `Only the first ${count.toLocaleString()} matching exceptions are rendered to keep the page responsive. Search to narrow the result.`,
  relation: {
    root: 'Root exception',
    context: 'During handling · Context',
    cause: 'Direct cause',
    group: 'Nested group',
  },
  exceptionNumber: (index: number) => `Exception #${index + 1}`,
  incompleteType: 'Incomplete traceback (missing final exception header)',
  groupLabel: (label: string, depth: number) => `${label} · depth ${depth}`,
  finalBadge: 'Final exception',
  lastFrameBadge: 'Last failure frame',
  frameTitle: (index: number) => `Frame ${index + 1}`,
  line: (line: number) => `Line ${line}`,
  column: (column: number) => `Column ${column}`,
  unknownFunction: 'Unknown function',
  showSource: 'Expand source and location',
  hideSource: 'Collapse source and location',
  sourceCode: 'Source line (traceback text)',
  caret: 'Caret / position marker',
  messageTruncated: 'Message or frame content reached its retention limit',
  emptyMessage: '(no exception message)',
};

const messages: Record<LanguageEnum, typeof zh> = {
  [LanguageEnum.ZH]: zh,
  [LanguageEnum.EN]: en,
};

export function getToolMessages(language: LanguageEnum) {
  return messages[language] ?? zh;
}

export function warningText(warning: ParseWarning, text: typeof zh): string {
  const limit = warning.limit ?? 0;
  switch (warning.code) {
    case 'input-limit':
      return text.warnings['input-limit'](limit);
    case 'line-limit':
      return text.warnings['line-limit'](limit);
    case 'exception-limit':
      return text.warnings['exception-limit'](limit);
    case 'frame-limit':
      return text.warnings['frame-limit'](limit);
    case 'text-truncated':
      return text.warnings['text-truncated'](limit);
    case 'group-best-effort':
      return text.warnings['group-best-effort'];
  }
}
