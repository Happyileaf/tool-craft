import type { EnvDiffReport, EnvIssue } from './types';

type SafeIssue = Pick<
  EnvIssue,
  'key' | 'category' | 'status' | 'side' | 'templateLines' | 'currentLines'
>;

function toSafeIssue(issue: EnvIssue): SafeIssue {
  return {
    key: issue.key,
    category: issue.category,
    status: issue.status,
    side: issue.side,
    templateLines: issue.templateLines,
    currentLines: issue.currentLines,
  };
}

/** 仅导出键名、状态、侧别、行号与聚合计数，不包含值或原始文本。 */
export function reportToJson(report: EnvDiffReport): string {
  return JSON.stringify(
    {
      format: 'env-contract-diff',
      version: 1,
      stats: report.stats,
      issues: report.issues.map(toSafeIssue),
    },
    null,
    2,
  );
}

function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** 将安全结果平铺为 CSV；同一问题的多个行号使用分号连接。 */
export function reportToCsv(report: EnvDiffReport): string {
  const rows: Array<Array<string | number | null>> = [
    ['key', 'category', 'status', 'side', 'template_lines', 'current_lines'],
  ];

  for (const issue of report.issues) {
    const safe = toSafeIssue(issue);
    rows.push([
      safe.key,
      safe.category,
      safe.status,
      safe.side,
      safe.templateLines.join(';'),
      safe.currentLines.join(';'),
    ]);
  }

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
