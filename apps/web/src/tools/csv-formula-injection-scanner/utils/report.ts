import type { RiskFinding } from './types';

const REPORT_HEADERS = [
  'finding_id',
  'data_row',
  'record_number',
  'physical_start_line',
  'start_offset',
  'column_index_zero_based',
  'column_number_one_based',
  'column_letter',
  'column_name',
  'risk_level',
  'reason_code',
  'reason',
  'trigger',
  'trigger_label',
  'trigger_index',
  'leading_spaces',
  'control_prefix',
  'value_preview_sanitized',
  'value_truncated',
  'raw_preview_sanitized',
  'raw_truncated',
] as const;

/**
 * 报告本身也可能被表格软件打开。所有文本（包括列名、原因与原始行预览）
 * 都先加单引号强制为文本，再执行 RFC 4180 双引号转义。
 */
export function sanitizeReportText(value: string): string {
  return value.length === 0 ? '' : `'${value}`;
}

export function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function buildRiskReportCsv(findings: RiskFinding[]): string {
  const lines = [REPORT_HEADERS.map(sanitizeReportText).map(escapeCsvField).join(',')];

  for (const finding of findings) {
    const fields: Array<string | number> = [
      finding.id,
      finding.dataRowNumber,
      finding.recordNumber,
      finding.physicalStartLine,
      finding.startOffset,
      finding.columnIndex,
      finding.columnNumber,
      sanitizeReportText(finding.columnLetter),
      sanitizeReportText(finding.columnName),
      sanitizeReportText(finding.level),
      sanitizeReportText(finding.reasonCode),
      sanitizeReportText(finding.reason),
      sanitizeReportText(finding.trigger),
      sanitizeReportText(finding.triggerLabel),
      finding.triggerIndex,
      finding.leadingSpaces,
      String(finding.controlPrefix),
      sanitizeReportText(finding.valuePreview),
      String(finding.valueTruncated),
      sanitizeReportText(finding.rawPreview),
      String(finding.rawTruncated),
    ];
    lines.push(fields.map((field) => escapeCsvField(String(field))).join(','));
  }

  return lines.join('\r\n') + '\r\n';
}

export const RISK_REPORT_BOM = '\uFEFF';
