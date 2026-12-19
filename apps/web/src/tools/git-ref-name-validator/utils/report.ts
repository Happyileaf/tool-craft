import { getRowStatus } from './refValidator';
import type { RefBatchResult, RefIssue } from './refValidator';

export type FormatRefIssue = (issue: RefIssue) => string;

const DEFAULT_CSV_HEADERS = [
  'line',
  'input',
  'mode',
  'fullRef',
  'status',
  'errorCodes',
  'warningCodes',
  'details',
];

function csvCell(value: string | number): string {
  const raw = String(value);
  // Prevent spreadsheet formula execution when a ref starts with a formula trigger.
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildJsonReport(
  result: RefBatchResult,
  formatIssue: FormatRefIssue,
): string {
  return JSON.stringify(
    {
      summary: {
        total: result.totalCount,
        passed: result.passedCount,
        valid: result.validCount,
        errors: result.errorCount,
        warnings: result.warningCount,
        blankLines: result.blankLineCount,
        errorIssues: result.errorIssueCount,
        warningIssues: result.warningIssueCount,
      },
      rows: result.rows.map((row) => ({
        lineNumber: row.lineNumber,
        input: row.input,
        mode: row.mode,
        fullRef: row.fullRef,
        status: getRowStatus(row),
        issues: row.issues.map((issue) => ({
          ...issue,
          message: formatIssue(issue),
        })),
      })),
    },
    null,
    2,
  );
}

export function buildCsvReport(
  result: RefBatchResult,
  formatIssue: FormatRefIssue,
  headers: readonly string[] = DEFAULT_CSV_HEADERS,
): string {
  const lines = [headers.map(csvCell).join(',')];

  for (const row of result.rows) {
    const errorCodes = row.issues
      .filter((issue) => issue.severity === 'error')
      .map((issue) => issue.code);
    const warningCodes = row.issues
      .filter((issue) => issue.severity === 'warning')
      .map((issue) => issue.code);
    const details = row.issues
      .map((issue) => `[${issue.severity}] ${issue.code}: ${formatIssue(issue)}`)
      .join(' | ');

    const cells: Array<string | number> = [
      row.lineNumber,
      row.input,
      row.mode,
      row.fullRef ?? '',
      getRowStatus(row),
      errorCodes.join(' | '),
      warningCodes.join(' | '),
      details,
    ];
    lines.push(cells.map(csvCell).join(','));
  }

  return lines.join('\r\n');
}
