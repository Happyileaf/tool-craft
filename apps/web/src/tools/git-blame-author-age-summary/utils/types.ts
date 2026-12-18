export type BlameWarningCode =
  | 'malformed-header'
  | 'unexpected-line'
  | 'orphan-source'
  | 'missing-source'
  | 'invalid-metadata'
  | 'missing-metadata';

export interface BlameWarning {
  line: number;
  code: BlameWarningCode;
  commit: string | null;
  fields: string[];
}

export type BlameParseErrorCode = 'invalid-format' | 'input-too-large' | 'too-many-lines';

export type BlameParseStatus = 'empty' | 'invalid' | 'too-large' | 'ok';

export interface CommitMetadata {
  sha: string;
  boundary: boolean;
  author: string | null;
  authorMail: string | null;
  authorTime: number | null;
  authorTz: string | null;
  committer: string | null;
  committerMail: string | null;
  committerTime: number | null;
  committerTz: string | null;
  summary: string | null;
  filename: string | null;
}

export interface BlameLine {
  sha: string;
  originalLine: number;
  finalLine: number;
  inputLine: number;
  commit: CommitMetadata;
}

export interface BlameParseResult {
  status: BlameParseStatus;
  error: BlameParseErrorCode | null;
  lines: BlameLine[];
  commits: CommitMetadata[];
  warnings: BlameWarning[];
  totalWarnings: number;
  warningsTruncated: boolean;
  headerCount: number;
  filenames: string[];
}

export interface BlameParseOptions {
  maxInputCharacters?: number;
  maxInputLines?: number;
  maxWarnings?: number;
}

export type ParseBlameOptions = BlameParseOptions;

export type AgeBucketId =
  | '0-30'
  | '31-90'
  | '91-365'
  | '366-1095'
  | 'over-1095'
  | 'unknown';

export interface CommitSummary {
  sha: string;
  shortSha: string;
  boundary: boolean;
  author: string | null;
  authorMail: string | null;
  authorTime: number | null;
  authorTz: string | null;
  committer: string | null;
  committerTime: number | null;
  summary: string | null;
  filename: string | null;
  lineCount: number;
  ageDays: number | null;
  bucketId: AgeBucketId;
}

export interface AuthorSummary {
  key: string;
  name: string | null;
  email: string | null;
  lineCount: number;
  share: number;
  percent: number;
  commitCount: number;
  firstAuthorTime: number | null;
  lastAuthorTime: number | null;
  commits: CommitSummary[];
}

export interface AgeBucketSummary {
  id: AgeBucketId;
  minDays: number | null;
  maxDays: number | null;
  lineCount: number;
  commitCount: number;
  share: number;
  percent: number;
}

export interface BlameAnalysis {
  totalLines: number;
  authorCount: number;
  commitCount: number;
  authors: AuthorSummary[];
  commits: CommitSummary[];
  ageBuckets: AgeBucketSummary[];
  knownAgeLines: number;
  unknownAgeLines: number;
  knownAgeCommits: number;
  unknownAgeCommits: number;
  firstAuthorTime: number | null;
  lastAuthorTime: number | null;
  filenames: string[];
  referenceDay: number;
  referenceDate: string;
  invalidReferenceDate: boolean;
}

export interface AnalyzeBlameOptions {
  /** YYYY-MM-DD；按 UTC 日历日计算，非法值回退到 nowMs。 */
  referenceDate?: string | null;
  /** 未提供有效 referenceDate 时使用，默认 Date.now()。 */
  nowMs?: number;
}
