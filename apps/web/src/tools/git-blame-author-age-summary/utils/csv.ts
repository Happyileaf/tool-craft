import type { AuthorSummary, CommitSummary } from './types';

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // 防止电子表格把用户提交中的元数据当作公式执行。
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(headers: string[], rows: Array<Array<string | number | null>>): string {
  return [headers, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}

export function authorsToCsv(authors: AuthorSummary[]): string {
  return toCsv(
    [
      'author',
      'author_mail',
      'lines',
      'percent',
      'commits',
      'first_author_time',
      'last_author_time',
    ],
    authors.map((author) => [
      author.name,
      author.email,
      author.lineCount,
      author.percent.toFixed(4),
      author.commitCount,
      author.firstAuthorTime,
      author.lastAuthorTime,
    ]),
  );
}

export function commitsToCsv(commits: CommitSummary[]): string {
  return toCsv(
    [
      'commit',
      'boundary',
      'author',
      'author_mail',
      'author_time',
      'author_tz',
      'summary',
      'filename',
      'lines',
      'age_days',
      'age_bucket',
    ],
    commits.map((commit) => [
      commit.sha,
      commit.boundary ? 1 : 0,
      commit.author,
      commit.authorMail,
      commit.authorTime,
      commit.authorTz,
      commit.summary,
      commit.filename,
      commit.lineCount,
      commit.ageDays,
      commit.bucketId,
    ]),
  );
}
