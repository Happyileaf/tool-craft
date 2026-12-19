export type RefMode = 'branch' | 'tag' | 'full';

export type RefErrorCode =
  | 'empty'
  | 'invalid-full-prefix'
  | 'leading-slash'
  | 'trailing-slash'
  | 'consecutive-slashes'
  | 'dot-component'
  | 'lock-suffix'
  | 'double-dot'
  | 'at-brace'
  | 'trailing-dot'
  | 'whitespace-or-control'
  | 'forbidden-character'
  | 'single-at'
  | 'directory-file-conflict';

export type RefWarningCode = 'duplicate-ref';
export type RefIssueCode = RefErrorCode | RefWarningCode;

interface RefIssueBase {
  relatedLines: number[];
  relatedRef?: string;
}

export interface RefErrorIssue extends RefIssueBase {
  severity: 'error';
  code: RefErrorCode;
}

export interface RefWarningIssue extends RefIssueBase {
  severity: 'warning';
  code: RefWarningCode;
}

export type RefIssue = RefErrorIssue | RefWarningIssue;

export interface RefLineResult {
  lineNumber: number;
  input: string;
  mode: RefMode;
  /** Present when the name itself is syntactically valid, even if batch checks fail. */
  fullRef: string | null;
  issues: RefIssue[];
}

export interface RefBatchResult {
  rows: RefLineResult[];
  totalCount: number;
  /** Rows without any error; warning-only rows are included. */
  passedCount: number;
  /** Rows with neither errors nor warnings. */
  validCount: number;
  /** Rows with at least one error. */
  errorCount: number;
  /** Rows with at least one warning, including rows that also have errors. */
  warningCount: number;
  blankLineCount: number;
  errorIssueCount: number;
  warningIssueCount: number;
}

export interface RefEntry {
  input: string;
  mode: RefMode;
  lineNumber?: number;
}

export type RowStatus = 'valid' | 'warning' | 'error';
export type StatusFilter = 'all' | RowStatus;

const FORBIDDEN_CHARACTERS = /[~^:?*\[\\]/;
const WHITESPACE_OR_CONTROL = /[\x00-\x20\x7f]/;

function prefixForMode(mode: RefMode): string {
  if (mode === 'branch') return 'refs/heads/';
  if (mode === 'tag') return 'refs/tags/';
  return '';
}

function syntaxIssues(input: string, mode: RefMode): RefErrorIssue[] {
  const codes: RefErrorCode[] = [];
  const add = (code: RefErrorCode) => {
    if (!codes.includes(code)) codes.push(code);
  };

  if (input.length === 0) {
    add('empty');
    return codes.map((code) => ({ severity: 'error', code, relatedLines: [] }));
  }

  if (mode === 'full' && !input.startsWith('refs/')) add('invalid-full-prefix');
  if (input.startsWith('/')) add('leading-slash');
  if (input.endsWith('/')) add('trailing-slash');
  if (input.includes('//')) add('consecutive-slashes');
  if (input.includes('..')) add('double-dot');
  if (input.includes('@{')) add('at-brace');
  if (input.endsWith('.')) add('trailing-dot');
  if (WHITESPACE_OR_CONTROL.test(input)) add('whitespace-or-control');
  if (FORBIDDEN_CHARACTERS.test(input)) add('forbidden-character');
  if (input === '@') add('single-at');

  for (const component of input.split('/')) {
    if (component.startsWith('.')) add('dot-component');
    if (component.endsWith('.')) add('trailing-dot');
    if (component.endsWith('.lock')) add('lock-suffix');
  }

  return codes.map((code) => ({ severity: 'error', code, relatedLines: [] }));
}

export function validateOneRef(
  input: string,
  mode: RefMode = 'branch',
  lineNumber = 1,
): RefLineResult {
  const issues = syntaxIssues(input, mode);
  return {
    lineNumber,
    input,
    mode,
    fullRef: issues.length === 0 ? `${prefixForMode(mode)}${input}` : null,
    issues,
  };
}

function compareNumbers(a: number, b: number): number {
  return a - b;
}

function addBatchIssues(rows: RefLineResult[]): void {
  const groups = new Map<string, RefLineResult[]>();

  for (const row of rows) {
    const fullRef = row.fullRef;
    if (fullRef === null) continue;
    const group = groups.get(fullRef) ?? [];
    group.push(row);
    groups.set(fullRef, group);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const row of group) {
      row.issues.push({
        severity: 'warning',
        code: 'duplicate-ref',
        relatedLines: group
          .filter((other) => other !== row)
          .map((other) => other.lineNumber)
          .sort(compareNumbers),
      });
    }
  }

  for (const [descendant, descendantRows] of groups) {
    const descendantLines = descendantRows.map((row) => row.lineNumber).sort(compareNumbers);
    let slashIndex = descendant.lastIndexOf('/');

    while (slashIndex > 0) {
      const ancestor = descendant.slice(0, slashIndex);
      const ancestorRows = groups.get(ancestor);

      if (ancestorRows !== undefined) {
        const ancestorLines = ancestorRows.map((row) => row.lineNumber).sort(compareNumbers);
        for (const row of ancestorRows) {
          row.issues.push({
            severity: 'error',
            code: 'directory-file-conflict',
            relatedRef: descendant,
            relatedLines: descendantLines,
          });
        }
        for (const row of descendantRows) {
          row.issues.push({
            severity: 'error',
            code: 'directory-file-conflict',
            relatedRef: ancestor,
            relatedLines: ancestorLines,
          });
        }
      }

      slashIndex = ancestor.lastIndexOf('/');
    }
  }
}

function summarize(rows: RefLineResult[], blankLineCount: number): RefBatchResult {
  let passedCount = 0;
  let validCount = 0;
  let errorCount = 0;
  let warningCount = 0;
  let errorIssueCount = 0;
  let warningIssueCount = 0;

  for (const row of rows) {
    const errors = row.issues.filter((issue) => issue.severity === 'error').length;
    const warnings = row.issues.filter((issue) => issue.severity === 'warning').length;
    errorIssueCount += errors;
    warningIssueCount += warnings;

    if (errors === 0) passedCount += 1;
    if (errors === 0 && warnings === 0) validCount += 1;
    if (errors > 0) errorCount += 1;
    if (warnings > 0) warningCount += 1;
  }

  return {
    rows,
    totalCount: rows.length,
    passedCount,
    validCount,
    errorCount,
    warningCount,
    blankLineCount,
    errorIssueCount,
    warningIssueCount,
  };
}

/** Validate mixed-mode entries; line numbers are supplied by the caller when available. */
export function validateRefEntries(entries: RefEntry[]): RefBatchResult {
  const rows = entries.map((entry, index) =>
    validateOneRef(entry.input, entry.mode, entry.lineNumber ?? index + 1),
  );
  addBatchIssues(rows);
  return summarize(rows, 0);
}

/** Validate physical lines without trimming non-blank input or discarding line numbers. */
export function validateRefLines(input: string, mode: RefMode = 'branch'): RefBatchResult {
  if (typeof input !== 'string' || input === '') {
    return summarize([], 0);
  }

  const entries: RefEntry[] = [];
  let blankLineCount = 0;

  input.split(/\r\n|\n|\r/).forEach((line, index) => {
    if (line.trim() === '') {
      blankLineCount += 1;
      return;
    }
    entries.push({ input: line, mode, lineNumber: index + 1 });
  });

  const result = validateRefEntries(entries);
  result.blankLineCount = blankLineCount;
  return result;
}

export function getRowStatus(row: RefLineResult): RowStatus {
  if (row.issues.some((issue) => issue.severity === 'error')) return 'error';
  if (row.issues.some((issue) => issue.severity === 'warning')) return 'warning';
  return 'valid';
}

export function filterRefRows(
  rows: RefLineResult[],
  status: StatusFilter,
  query: string,
): RefLineResult[] {
  const normalizedQuery = query.trim().toLowerCase();

  return rows.filter((row) => {
    if (status !== 'all' && getRowStatus(row) !== status) return false;
    if (normalizedQuery === '') return true;

    const searchable = [
      String(row.lineNumber),
      row.input,
      row.fullRef ?? '',
      row.mode,
      ...row.issues.flatMap((issue) => [issue.code, issue.relatedRef ?? '']),
    ]
      .join('\n')
      .toLowerCase();

    return searchable.includes(normalizedQuery);
  });
}
