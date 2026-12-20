import { getBlockHealth } from './conflictScanner';
import type { ScanReport } from './conflictScanner';

const CSV_HEADERS = [
  'recordType',
  'fileIndex',
  'filePath',
  'fileStatus',
  'blockIndex',
  'blockHealth',
  'depth',
  'nested',
  'startLine',
  'separatorLine',
  'endLine',
  'rangeEndLine',
  'startGlobalLine',
  'separatorGlobalLine',
  'endGlobalLine',
  'oursLabel',
  'theirsLabel',
  'oursLineCount',
  'theirsLineCount',
  'oursText',
  'theirsText',
  'issueLine',
  'issueGlobalLine',
  'issueCode',
  'severity',
  'issueCodes',
  'message',
  'lineCount',
  'startMarkers',
  'separatorMarkers',
  'endMarkers',
] as const;

type CsvCell = string | number | boolean | null;

function csvCell(value: CsvCell): string {
  let text = value === null ? '' : String(value);
  // Prevent spreadsheet formula execution from source lines or file paths.
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** 导出完整扫描报告；筛选条件不会裁剪 JSON 数据。 */
export function buildJsonReport(report: ScanReport): string {
  return JSON.stringify(report, null, 2);
}

/**
 * 长表包含 file / block / issue 三类记录，因此无冲突的干净文件和孤立诊断
 * 也不会在导出时丢失。
 */
export function buildCsvReport(report: ScanReport): string {
  const rows: CsvCell[][] = [[...CSV_HEADERS]];

  for (const file of report.files) {
    rows.push([
      'file', file.index, file.path, file.status, null, null, null, null,
      null, null, null, null, null, null, null, null, null, null, null, null, null,
      null, null, null, null, null, null,
      file.lineCount, file.markers.start, file.markers.separator, file.markers.end,
    ]);

    for (const block of file.blocks) {
      const issues = file.issues.filter((issue) => issue.blockId === block.id);
      rows.push([
        'block', file.index, file.path, file.status, block.blockIndex,
        getBlockHealth(block, file.issues), block.depth, block.nested,
        block.startLine, block.separatorLine, block.endLine, block.rangeEndLine,
        block.startGlobalLine, block.separatorGlobalLine, block.endGlobalLine,
        block.oursLabel, block.theirsLabel, block.ours.lineCount, block.theirs.lineCount,
        block.ours.text, block.theirs.text, null, null, null, null,
        issues.map((issue) => issue.code).join(' | '),
        issues.map((issue) => issue.message).join(' | '),
        null, null, null, null,
      ]);
    }

    for (const issue of file.issues) {
      rows.push([
        'issue', file.index, file.path, file.status, null, null, null, null,
        null, null, null, null, null, null, null, null, null, null, null, null, null,
        issue.line, issue.globalLine, issue.code, issue.severity, null, issue.message,
        null, null, null, null,
      ]);
    }
  }

  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
