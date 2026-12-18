import { AGE_BUCKET_ORDER } from '../constants';
import {
  AGE_BUCKET_RANGES,
  getAgeBucketId,
  getAgeDays,
  resolveReferenceDay,
} from './age';
import { parseBlame } from './parser';
import type {
  AgeBucketSummary,
  AgeBucketId,
  AuthorSummary,
  BlameAnalysis,
  BlameParseOptions,
  BlameParseResult,
  CommitSummary,
} from './types';

interface MutableAuthor {
  key: string;
  name: string | null;
  email: string | null;
  lineCount: number;
  commitShas: Set<string>;
  firstAuthorTime: number | null;
  lastAuthorTime: number | null;
  commits: CommitSummary[];
}

export function getAuthorKey(
  author: string | null,
  authorMail: string | null,
): string {
  if (authorMail) return `mail:${authorMail}`;
  if (author) return `name:${author}`;
  return 'unknown';
}

function createCommitSummary(
  parseResult: BlameParseResult,
  sha: string,
  lineCount: number,
  referenceDay: number,
): CommitSummary | null {
  const commit = parseResult.commits.find((item) => item.sha === sha);
  if (!commit) return null;
  const ageDays =
    commit.authorTime === null
      ? null
      : getAgeDays(commit.authorTime, referenceDay);
  return {
    sha,
    shortSha: sha.slice(0, 12),
    boundary: commit.boundary,
    author: commit.author,
    authorMail: commit.authorMail,
    authorTime: commit.authorTime,
    authorTz: commit.authorTz,
    committer: commit.committer,
    committerTime: commit.committerTime,
    summary: commit.summary,
    filename: commit.filename,
    lineCount,
    ageDays,
    bucketId: getAgeBucketId(ageDays),
  };
}

function compareCommits(a: CommitSummary, b: CommitSummary): number {
  if (a.authorTime !== b.authorTime) {
    if (a.authorTime === null) return 1;
    if (b.authorTime === null) return -1;
    return b.authorTime - a.authorTime;
  }
  return a.sha.localeCompare(b.sha);
}

function compareAuthors(a: AuthorSummary, b: AuthorSummary): number {
  if (b.lineCount !== a.lineCount) return b.lineCount - a.lineCount;
  const aName = a.name ?? a.email ?? a.key;
  const bName = b.name ?? b.email ?? b.key;
  return aName.localeCompare(bName);
}

export function summarizeBlame(
  parseResult: BlameParseResult,
  options: { referenceDate?: string | null; nowMs?: number } = {},
): BlameAnalysis {
  const reference = resolveReferenceDay(options.referenceDate, options.nowMs);
  const totalLines = parseResult.lines.length;
  const authorMap = new Map<string, MutableAuthor>();
  const commitLineCounts = new Map<string, number>();
  const commitAuthors = new Map<string, string>();

  for (const line of parseResult.lines) {
    const commit = line.commit;
    const key = getAuthorKey(commit.author, commit.authorMail);
    let author = authorMap.get(key);
    if (!author) {
      author = {
        key,
        name: commit.author,
        email: commit.authorMail,
        lineCount: 0,
        commitShas: new Set(),
        firstAuthorTime: null,
        lastAuthorTime: null,
        commits: [],
      };
      authorMap.set(key, author);
    }
    // 同一邮箱下出现不同显示名时，保留首次出现的名字，不做身份合并。
    if (!author.name && commit.author) author.name = commit.author;
    if (!author.email && commit.authorMail) author.email = commit.authorMail;
    author.lineCount += 1;
    author.commitShas.add(line.sha);
    if (commit.authorTime !== null) {
      author.firstAuthorTime =
        author.firstAuthorTime === null
          ? commit.authorTime
          : Math.min(author.firstAuthorTime, commit.authorTime);
      author.lastAuthorTime =
        author.lastAuthorTime === null
          ? commit.authorTime
          : Math.max(author.lastAuthorTime, commit.authorTime);
    }
    commitLineCounts.set(line.sha, (commitLineCounts.get(line.sha) ?? 0) + 1);
    commitAuthors.set(line.sha, key);
  }

  const commits: CommitSummary[] = [];
  const authorCommitLists = new Map<string, CommitSummary[]>();
  for (const [sha, lineCount] of commitLineCounts) {
    const summary = createCommitSummary(parseResult, sha, lineCount, reference.day);
    if (!summary) continue;
    commits.push(summary);
    const authorKey = commitAuthors.get(sha);
    if (authorKey) {
      const list = authorCommitLists.get(authorKey) ?? [];
      list.push(summary);
      authorCommitLists.set(authorKey, list);
    }
  }
  commits.sort(compareCommits);

  const authors: AuthorSummary[] = [...authorMap.values()].map((author) => {
    const authorCommits = authorCommitLists.get(author.key) ?? [];
    authorCommits.sort(compareCommits);
    return {
      key: author.key,
      name: author.name,
      email: author.email,
      lineCount: author.lineCount,
      share: totalLines === 0 ? 0 : author.lineCount / totalLines,
      percent: totalLines === 0 ? 0 : (author.lineCount / totalLines) * 100,
      commitCount: author.commitShas.size,
      firstAuthorTime: author.firstAuthorTime,
      lastAuthorTime: author.lastAuthorTime,
      commits: authorCommits,
    };
  });
  authors.sort(compareAuthors);

  const bucketMap = new Map<AgeBucketId, AgeBucketSummary>();
  for (const id of AGE_BUCKET_ORDER) {
    const range = id === 'unknown' ? null : AGE_BUCKET_RANGES[id];
    bucketMap.set(id, {
      id,
      minDays: range?.minDays ?? null,
      maxDays: range?.maxDays ?? null,
      lineCount: 0,
      commitCount: 0,
      share: 0,
      percent: 0,
    });
  }

  let knownAgeLines = 0;
  let unknownAgeLines = 0;
  let knownAgeCommits = 0;
  let unknownAgeCommits = 0;
  let firstAuthorTime: number | null = null;
  let lastAuthorTime: number | null = null;

  for (const commit of commits) {
    const bucket = bucketMap.get(commit.bucketId)!;
    bucket.lineCount += commit.lineCount;
    bucket.commitCount += 1;
    if (commit.authorTime === null) {
      unknownAgeLines += commit.lineCount;
      unknownAgeCommits += 1;
    } else {
      knownAgeLines += commit.lineCount;
      knownAgeCommits += 1;
      firstAuthorTime =
        firstAuthorTime === null
          ? commit.authorTime
          : Math.min(firstAuthorTime, commit.authorTime);
      lastAuthorTime =
        lastAuthorTime === null
          ? commit.authorTime
          : Math.max(lastAuthorTime, commit.authorTime);
    }
  }

  const ageBuckets = AGE_BUCKET_ORDER.map((id) => {
    const bucket = bucketMap.get(id)!;
    return {
      ...bucket,
      share: totalLines === 0 ? 0 : bucket.lineCount / totalLines,
      percent: totalLines === 0 ? 0 : (bucket.lineCount / totalLines) * 100,
    };
  });

  return {
    totalLines,
    authorCount: authors.length,
    commitCount: commits.length,
    authors,
    commits,
    ageBuckets,
    knownAgeLines,
    unknownAgeLines,
    knownAgeCommits,
    unknownAgeCommits,
    firstAuthorTime,
    lastAuthorTime,
    filenames: [...new Set(commits.map((commit) => commit.filename).filter(
      (filename): filename is string => filename !== null,
    ))],
    referenceDay: reference.day,
    referenceDate: reference.date,
    invalidReferenceDate: reference.invalid,
  };
}

export function summarizeBlameInput(
  input: string,
  options: BlameParseOptions & {
    referenceDate?: string | null;
    nowMs?: number;
  } = {},
): { parse: BlameParseResult; analysis: BlameAnalysis } {
  const parse = parseBlame(input, options);
  return { parse, analysis: summarizeBlame(parse, options) };
}

export const aggregateBlame = summarizeBlame;
