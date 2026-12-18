import { LanguageEnum } from "@/lib/i18n";
import type { ParseWarning } from "./utils/types";

const zh = {
  intro:
    "粘贴 tsc --pretty false 或 CI 日志，提取错误码、文件位置、严重级别与多行消息。",
  privacy: "日志仅在当前浏览器标签页内解析，不会上传、执行 tsc 或修改源码。",
  inputTitle: "1. 编译日志",
  inputExtra: "支持 .txt / .log",
  openLog: "打开日志",
  loadSample: "载入示例",
  clear: "清空",
  inputLimit: (chars: number, lines: number) =>
    `最多读取 ${chars.toLocaleString()} 字符、${lines.toLocaleString()} 行；最多保留 5,000 条诊断。`,
  inputAria: "TypeScript tsc 编译日志",
  inputPlaceholder:
    "例如：src/app.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
  parsing: "正在解析日志…",
  workerFallback:
    "Web Worker 启动或解析失败，已改用主线程解析；输入上限仍然生效。",
  parseErrorTitle: "解析失败",
  unknownParseError: "无法解析输入",
  emptyTitle: "等待 tsc 输出",
  emptyDescription:
    "粘贴编译日志或打开本地文件后，这里会显示错误码、文件分布、筛选结果和原始诊断。",
  noDiagnosticsTitle: "未识别到 tsc 诊断",
  noDiagnosticsDescription:
    "请确认日志包含 file(line,col): error TS1234: message，或 error TS1234: message 形式的全局诊断。其他构建日志会被忽略。",
  warningTitle: "已达到处理限制",
  warnings: {
    input: (limit: number) =>
      `输入超过 ${limit.toLocaleString()} 字符，仅解析开头部分；请缩小日志范围以获得完整结果。`,
    line: (limit: number) =>
      `已达到 ${limit.toLocaleString()} 行上限，后续行未处理，计数不代表完整日志。`,
    diagnostic: (limit: number) =>
      `已达到 ${limit.toLocaleString()} 条诊断上限，后续诊断未处理，计数不代表完整日志。`,
    message: (limit: number) =>
      `单条诊断及 continuation 最多保留 ${limit.toLocaleString()} 字符，超出部分已截断。`,
  },
  overviewTitle: "2. 诊断总览",
  total: "诊断总数",
  errors: "错误 errors",
  warningsCount: "警告 warnings",
  files: "涉及文件",
  ignored: "未识别行",
  parseMeta: (processed: number, total: number, recognized: number) =>
    `已处理 ${processed.toLocaleString()} / ${total.toLocaleString()} 行 · 诊断起始行 ${recognized.toLocaleString()} 条`,
  filterTitle: "3. 搜索、筛选与导出",
  resetFilters: "重置筛选",
  codeLabel: "错误码",
  fileLabel: "文件",
  severityLabel: "严重级别",
  searchLabel: "搜索",
  codeAll: "全部错误码",
  fileAll: "全部文件",
  severityAll: "全部级别",
  globalFile: "全局诊断（无文件）",
  searchPlaceholder: "搜索错误码、文件、消息或 continuation…",
  filteredSummary: (shown: number, errors: number, warnings: number) =>
    `当前筛选 ${shown.toLocaleString()} 条：${errors.toLocaleString()} errors / ${warnings.toLocaleString()} warnings。复制与 CSV 均包含全部筛选结果。`,
  copyJson: "复制筛选 JSON",
  exportCsv: "导出筛选 CSV",
  copySuccess: "已复制当前筛选结果的 JSON",
  copyFailed: "复制失败，请检查浏览器剪贴板权限后重试",
  exportSuccess: (count: number) => `已导出 ${count.toLocaleString()} 条诊断`,
  fileReadFailed: "本地文件读取失败，请重试或直接粘贴内容",
  fileTruncated: (limit: number) =>
    `文件较大，仅读取前 ${limit.toLocaleString()} 字符；其余内容未载入。`,
  codeGroupsTitle: "按错误码聚合",
  fileGroupsTitle: "按文件聚合",
  groupCount: (count: number) => `${count.toLocaleString()} 项`,
  columnCode: "错误码",
  columnFile: "文件",
  columnTotal: "合计",
  columnErrors: "错误",
  columnWarnings: "警告",
  columnAction: "筛选",
  filterBy: "只看此项",
  detailsTitle: "4. 诊断明细",
  detailsCount: (filtered: number, retained: number) =>
    `${filtered.toLocaleString()} 条 / 已保留 ${retained.toLocaleString()} 条`,
  groupTotal: (count: number) => `共 ${count.toLocaleString()} 项，表格分页显示`,
  detailTotal: (count: number) =>
    `共 ${count.toLocaleString()} 条，每页最多 100 条；复制 JSON 和 CSV 包含全部筛选结果，不受分页限制。`,
  columnSeverity: "级别",
  columnLocation: "位置",
  columnMessage: "消息",
  columnStartLine: "起始行",
  rawTitle: "原始诊断（含 continuation）",
  truncated: "消息已截断",
  noLocation: "全局诊断",
  noFiltered: "没有符合当前筛选条件的诊断，可重置筛选后查看全部。",
  unrecognizedTitle: "未识别行示例",
  unrecognizedMeta: (count: number, shown: number) =>
    `共 ${count.toLocaleString()} 行；仅展示前 ${shown} 条，空白行与已识别的 continuation 不计入。`,
  lineNumber: (line: number) => `第 ${line} 行`,
};

const en = {
  intro:
    "Paste tsc --pretty false or CI output to extract codes, file locations, severities, and multiline messages.",
  privacy:
    "Logs are parsed only in this browser tab. Nothing is uploaded, tsc is not executed, and source files are not modified.",
  inputTitle: "1. Compiler log",
  inputExtra: "Supports .txt / .log",
  openLog: "Open log",
  loadSample: "Load sample",
  clear: "Clear",
  inputLimit: (chars: number, lines: number) =>
    `Reads up to ${chars.toLocaleString()} characters and ${lines.toLocaleString()} lines; retains up to 5,000 diagnostics.`,
  inputAria: "TypeScript tsc compiler log",
  inputPlaceholder:
    "For example: src/app.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
  parsing: "Parsing log…",
  workerFallback:
    "The Web Worker could not start or failed while parsing. The main thread was used instead; input limits still apply.",
  parseErrorTitle: "Parsing failed",
  unknownParseError: "Could not parse the input",
  emptyTitle: "Waiting for tsc output",
  emptyDescription:
    "Paste a compiler log or open a local file to see code and file summaries, filters, and raw diagnostics.",
  noDiagnosticsTitle: "No tsc diagnostics recognized",
  noDiagnosticsDescription:
    "Expected file(line,col): error TS1234: message or global error TS1234: message. Other build output is ignored.",
  warningTitle: "Processing limits reached",
  warnings: {
    input: (limit: number) =>
      `Input exceeds ${limit.toLocaleString()} characters; only the beginning was parsed. Narrow the log for complete results.`,
    line: (limit: number) =>
      `Reached the ${limit.toLocaleString()}-line limit. Later lines were not processed and counts are incomplete.`,
    diagnostic: (limit: number) =>
      `Reached the ${limit.toLocaleString()}-diagnostic limit. Later diagnostics were not processed and counts are incomplete.`,
    message: (limit: number) =>
      `Each diagnostic and its continuations retain at most ${limit.toLocaleString()} characters; excess text was truncated.`,
  },
  overviewTitle: "2. Overview",
  total: "Diagnostics",
  errors: "Errors",
  warningsCount: "Warnings",
  files: "Files",
  ignored: "Ignored lines",
  parseMeta: (processed: number, total: number, recognized: number) =>
    `Processed ${processed.toLocaleString()} / ${total.toLocaleString()} lines · ${recognized.toLocaleString()} diagnostic header lines`,
  filterTitle: "3. Search, filters & export",
  resetFilters: "Reset filters",
  codeLabel: "Code",
  fileLabel: "File",
  severityLabel: "Severity",
  searchLabel: "Search",
  codeAll: "All codes",
  fileAll: "All files",
  severityAll: "All severities",
  globalFile: "Global diagnostics (no file)",
  searchPlaceholder: "Search code, file, message, or continuation…",
  filteredSummary: (shown: number, errors: number, warnings: number) =>
    `Current filter: ${shown.toLocaleString()} diagnostics: ${errors.toLocaleString()} errors / ${warnings.toLocaleString()} warnings. Copy and CSV include every filtered result.`,
  copyJson: "Copy filtered JSON",
  exportCsv: "Export filtered CSV",
  copySuccess: "Copied filtered result JSON",
  copyFailed: "Copy failed. Check browser clipboard permission and try again.",
  exportSuccess: (count: number) => `Exported ${count.toLocaleString()} diagnostics`,
  fileReadFailed: "Could not read the local file. Try again or paste the content.",
  fileTruncated: (limit: number) =>
    `File is large; only the first ${limit.toLocaleString()} characters were loaded. The rest was omitted.`,
  codeGroupsTitle: "By error code",
  fileGroupsTitle: "By file",
  groupCount: (count: number) => `${count.toLocaleString()} items`,
  columnCode: "Code",
  columnFile: "File",
  columnTotal: "Total",
  columnErrors: "Errors",
  columnWarnings: "Warnings",
  columnAction: "Filter",
  filterBy: "Filter to this value",
  detailsTitle: "4. Diagnostic details",
  detailsCount: (filtered: number, retained: number) =>
    `${filtered.toLocaleString()} filtered / ${retained.toLocaleString()} retained`,
  groupTotal: (count: number) => `${count.toLocaleString()} items, paginated`,
  detailTotal: (count: number) =>
    `${count.toLocaleString()} rows, up to 100 per page; JSON copy and CSV export include all filtered results, not just this page.`,
  columnSeverity: "Severity",
  columnLocation: "Location",
  columnMessage: "Message",
  columnStartLine: "Start line",
  rawTitle: "Raw diagnostic (including continuations)",
  truncated: "Message truncated",
  noLocation: "Global diagnostic",
  noFiltered: "No diagnostics match the current filters. Reset filters to see all.",
  unrecognizedTitle: "Unrecognized line examples",
  unrecognizedMeta: (count: number, shown: number) =>
    `${count.toLocaleString()} ignored lines; showing first ${shown}. Blank lines and recognized continuations are excluded.`,
  lineNumber: (line: number) => `Line ${line}`,
};

const messages: Record<"zh" | "en", typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum) {
  return messages[language === LanguageEnum.EN ? "en" : "zh"];
}

export function warningText(
  warning: ParseWarning,
  text: typeof zh,
): string | null {
  const limit = warning.limit ?? 0;
  switch (warning.code) {
    case "input-limit":
      return text.warnings.input(limit);
    case "line-limit":
      return text.warnings.line(limit);
    case "diagnostic-limit":
      return text.warnings.diagnostic(limit);
    case "message-limit":
      return text.warnings.message(limit);
    default:
      return null;
  }
}
