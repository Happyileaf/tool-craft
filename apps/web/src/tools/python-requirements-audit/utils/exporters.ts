import type { AuditIssue, AuditReport } from './types';

export function reportToJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

export function escapeCsvCell(value: string | number | boolean | null): string {
  let text = value === null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function issueLocation(issue: AuditIssue): string {
  return issue.locations
    .map((location) =>
      location.side === 'global'
        ? 'global'
        : `${location.side}:${location.startLine}${location.endLine > location.startLine ? `-${location.endLine}` : ''}`,
    )
    .join(' | ');
}

const CSV_HEADERS = [
  'severity',
  'category',
  'code',
  'package',
  'locations',
  'constraints',
  'message',
] as const;

export function issuesToCsv(issues: AuditIssue[]): string {
  const rows = issues.map((issue) =>
    [
      issue.severity,
      issue.category,
      issue.code,
      issue.packageName ?? '',
      issueLocation(issue),
      issue.constraints.join(' | '),
      issue.message,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return `\uFEFF${CSV_HEADERS.join(',')}\n${rows.join('\n')}`;
}

export function reportToCsv(report: AuditReport): string {
  return issuesToCsv(report.issues);
}

export const auditToJson = reportToJson;
export const auditToCsv = reportToCsv;

export function downloadTextFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
