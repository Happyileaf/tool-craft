import { INPUT_LIMITS } from '../constants';
import type {
  BlameLine,
  BlameParseOptions,
  BlameParseResult,
  BlameWarning,
  CommitMetadata,
} from './types';

interface HeaderMatch {
  sha: string;
  boundary: boolean;
  originalLine: number;
  finalLine: number;
}

interface CommitEntry {
  commit: CommitMetadata;
  firstLine: number;
  invalidFields: Set<string>;
}

interface PendingRecord {
  sha: string;
  originalLine: number;
  finalLine: number;
  inputLine: number;
}

const HEADER_PATTERN =
  /^(\^?)([0-9a-fA-F]{40}) (\d+) (\d+)(?: (\d+))?$/;
const METADATA_PATTERN = /^([A-Za-z0-9-]+)(?: (.*))?$/;
const REQUIRED_FIELDS = ['author', 'authorMail', 'authorTime'] as const;

const EMPTY_RESULT: BlameParseResult = {
  status: 'empty',
  error: null,
  lines: [],
  commits: [],
  warnings: [],
  totalWarnings: 0,
  warningsTruncated: false,
  headerCount: 0,
  filenames: [],
};

function parseHeader(line: string): HeaderMatch | null {
  const match = HEADER_PATTERN.exec(line);
  if (!match) return null;
  const originalLine = Number(match[3]);
  const finalLine = Number(match[4]);
  if (!Number.isSafeInteger(originalLine) || !Number.isSafeInteger(finalLine)) {
    return null;
  }
  return {
    sha: match[2]!.toLowerCase(),
    boundary: match[1] === '^',
    originalLine,
    finalLine,
  };
}

function looksLikeMalformedHeader(line: string): boolean {
  if (/^\^?[0-9a-fA-F]{40}(?:\s|$)/.test(line)) return true;
  const parts = line.split(' ');
  if (parts.length < 3) return false;
  const sha = parts[0] ?? '';
  return (
    /^\^?[0-9a-fA-F]{4,40}$/.test(sha) &&
    /^\d+$/.test(parts[1] ?? '') &&
    /^\d+$/.test(parts[2] ?? '')
  );
}

function parseTimestamp(value: string | undefined): number | null {
  if (value === undefined || !/^-?\d+$/.test(value)) return null;
  const timestamp = Number(value);
  return Number.isSafeInteger(timestamp) ? timestamp : null;
}

function parseMail(value: string | undefined): string | null {
  if (value === undefined) return null;
  const match = /^<(.*)>$/.exec(value);
  const mail = (match?.[1] ?? value).trim();
  return mail === '' ? null : mail;
}

function parseTimezone(value: string | undefined): string | null {
  if (value === undefined || !/^[+-]\d{4}$/.test(value)) return null;
  return value;
}

function parseText(value: string | undefined): string | null {
  if (value === undefined || value === '') return null;
  return value;
}

function isKnownMetadataKey(key: string): boolean {
  return [
    'author',
    'author-mail',
    'author-time',
    'author-tz',
    'committer',
    'committer-mail',
    'committer-time',
    'committer-tz',
    'summary',
    'filename',
    'boundary',
    'previous',
    'encoding',
  ].includes(key);
}

export function parseBlame(
  input: string,
  options: BlameParseOptions = {},
): BlameParseResult {
  const maxInputCharacters =
    options.maxInputCharacters ?? INPUT_LIMITS.maxCharacters;
  const maxInputLines = options.maxInputLines ?? INPUT_LIMITS.maxLines;
  const maxWarnings = options.maxWarnings ?? INPUT_LIMITS.maxWarnings;

  if (input === '') return { ...EMPTY_RESULT };
  if (input.length > maxInputCharacters) {
    return {
      ...EMPTY_RESULT,
      status: 'too-large',
      error: 'input-too-large',
    };
  }

  const sourceLines = input.split('\n');
  if (sourceLines[sourceLines.length - 1] === '') sourceLines.pop();
  if (sourceLines.length > maxInputLines) {
    return {
      ...EMPTY_RESULT,
      status: 'too-large',
      error: 'too-many-lines',
    };
  }
  if (input.trim() === '') return { ...EMPTY_RESULT };

  const lines: BlameLine[] = [];
  const lineCommitShas = new Set<string>();
  const commitEntries = new Map<string, CommitEntry>();
  const warnings: BlameWarning[] = [];
  let totalWarnings = 0;
  let headerCount = 0;
  let current: PendingRecord | null = null;

  const warn = (
    line: number,
    code: BlameWarning['code'],
    commit: string | null = null,
    fields: string[] = [],
  ) => {
    totalWarnings += 1;
    if (warnings.length < maxWarnings) {
      warnings.push({ line, code, commit, fields });
    }
  };

  for (let index = 0; index < sourceLines.length; index += 1) {
    let line = sourceLines[index]!;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    const inputLine = index + 1;

    // 只有以 tab 开头的行才是源码；源码内容里的额外 tab 不影响记录边界。
    if (line.startsWith('\t')) {
      if (!current) {
        warn(inputLine, 'orphan-source');
        continue;
      }
      const entry = commitEntries.get(current.sha)!;
      lines.push({
        sha: current.sha,
        originalLine: current.originalLine,
        finalLine: current.finalLine,
        inputLine,
        commit: entry.commit,
      });
      lineCommitShas.add(current.sha);
      current = null;
      continue;
    }

    if (line.trim() === '') continue;

    const header = parseHeader(line);
    if (header) {
      headerCount += 1;
      if (current && current.sha !== header.sha) {
        warn(current.inputLine, 'missing-source', current.sha);
      }

      let entry = commitEntries.get(header.sha);
      if (!entry) {
        const commit: CommitMetadata = {
          sha: header.sha,
          boundary: header.boundary,
          author: null,
          authorMail: null,
          authorTime: null,
          authorTz: null,
          committer: null,
          committerMail: null,
          committerTime: null,
          committerTz: null,
          summary: null,
          filename: null,
        };
        entry = { commit, firstLine: inputLine, invalidFields: new Set() };
        commitEntries.set(header.sha, entry);
      }
      if (header.boundary) entry.commit.boundary = true;

      current = {
        sha: header.sha,
        originalLine: header.originalLine,
        finalLine: header.finalLine,
        inputLine,
      };
      continue;
    }

    if (looksLikeMalformedHeader(line)) {
      warn(inputLine, 'malformed-header', current?.sha ?? null);
      current = null;
      continue;
    }

    const metadataMatch = METADATA_PATTERN.exec(line);
    const key = metadataMatch?.[1] ?? null;
    const rawValue = metadataMatch?.[2];

    if (!current || !key || !isKnownMetadataKey(key)) {
      warn(inputLine, 'unexpected-line', current?.sha ?? null);
      continue;
    }

    const entry = commitEntries.get(current.sha)!;
    const commit = entry.commit;
    let field: string | null = null;
    let valid = true;

    switch (key) {
      case 'author':
        field = 'author';
        valid = rawValue !== undefined && rawValue !== '';
        commit.author = parseText(rawValue) ?? commit.author;
        break;
      case 'author-mail':
        field = 'authorMail';
        commit.authorMail = parseMail(rawValue) ?? commit.authorMail;
        valid = parseMail(rawValue) !== null;
        break;
      case 'author-time': {
        field = 'authorTime';
        const value = parseTimestamp(rawValue);
        valid = value !== null;
        if (value !== null) commit.authorTime = value;
        break;
      }
      case 'author-tz': {
        field = 'authorTz';
        const value = parseTimezone(rawValue);
        valid = value !== null;
        if (value !== null) commit.authorTz = value;
        break;
      }
      case 'committer':
        field = 'committer';
        valid = rawValue !== undefined && rawValue !== '';
        commit.committer = parseText(rawValue) ?? commit.committer;
        break;
      case 'committer-mail': {
        field = 'committerMail';
        const value = parseMail(rawValue);
        valid = value !== null;
        if (value !== null) commit.committerMail = value;
        break;
      }
      case 'committer-time': {
        field = 'committerTime';
        const value = parseTimestamp(rawValue);
        valid = value !== null;
        if (value !== null) commit.committerTime = value;
        break;
      }
      case 'committer-tz': {
        field = 'committerTz';
        const value = parseTimezone(rawValue);
        valid = value !== null;
        if (value !== null) commit.committerTz = value;
        break;
      }
      case 'summary':
        commit.summary = parseText(rawValue) ?? commit.summary;
        valid = rawValue !== undefined && rawValue !== '';
        break;
      case 'filename':
        commit.filename = parseText(rawValue) ?? commit.filename;
        valid = rawValue !== undefined && rawValue !== '';
        break;
      case 'boundary':
        commit.boundary = true;
        break;
      default:
        // previous / encoding 等扩展字段不参与汇总。
        break;
    }

    if (field && !valid) {
      entry.invalidFields.add(field);
      const warningKey = `${current.sha}:${field}`;
      if (!entry.invalidFields.has(`reported:${warningKey}`)) {
        entry.invalidFields.add(`reported:${warningKey}`);
        warn(inputLine, 'invalid-metadata', current.sha, [field]);
      }
    }
  }

  if (current) {
    warn(current.inputLine, 'missing-source', current.sha);
  }

  // 元数据可由同一 SHA 的后续重复头补全；最终仍缺失时每个提交只警告一次。
  for (const [sha, entry] of commitEntries) {
    if (!lines.some((line) => line.sha === sha)) continue;
    const missing = REQUIRED_FIELDS.filter(
      (field) =>
        entry.commit[field] === null && !entry.invalidFields.has(field),
    );
    if (missing.length > 0) {
      warn(entry.firstLine, 'missing-metadata', sha, [...missing]);
    }
  }

  const commits = [...commitEntries.values()].map((entry) => entry.commit);
  const filenames = [...new Set(commits.map((commit) => commit.filename).filter(
    (filename): filename is string => filename !== null,
  ))];

  if (headerCount === 0) {
    return {
      ...EMPTY_RESULT,
      status: 'invalid',
      error: 'invalid-format',
      warnings,
      totalWarnings,
      warningsTruncated: warnings.length < totalWarnings,
    };
  }

  return {
    status: 'ok',
    error: null,
    lines,
    commits,
    warnings,
    totalWarnings,
    warningsTruncated: warnings.length < totalWarnings,
    headerCount,
    filenames,
  };
}
