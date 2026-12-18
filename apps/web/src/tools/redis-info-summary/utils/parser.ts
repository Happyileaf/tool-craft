import type {
  InfoField,
  KeyspaceEntry,
  ParseIssue,
  ParseResult,
  ParseStats,
  ParseStatus,
  RawFieldFilters,
  RedisDerivedMetrics,
  RedisInfoSummary,
} from './types';

export const MAX_RETAINED_ISSUES = 100;
export const UNSECTIONED_FILTER = '\u0000unsectioned';

const STRING_FIELDS = [
  'redis_version',
  'redis_mode',
  'os',
  'rdb_last_bgsave_status',
  'aof_last_bgrewrite_status',
  'aof_last_write_status',
] as const;

const NUMERIC_FIELDS = [
  'uptime_in_days',
  'uptime_in_seconds',
  'connected_clients',
  'blocked_clients',
  'used_memory',
  'used_memory_peak',
  'used_memory_rss',
  'mem_fragmentation_ratio',
  'rdb_bgsave_in_progress',
  'aof_enabled',
  'aof_rewrite_in_progress',
  'total_connections_received',
  'total_commands_processed',
  'keyspace_hits',
  'keyspace_misses',
  'expired_keys',
  'evicted_keys',
] as const;

type NumericField = (typeof NUMERIC_FIELDS)[number];
type IssueInput = Omit<ParseIssue, 'line' | 'section'> & {
  line: number;
  section: string | null;
};

function emptySummary(): RedisInfoSummary {
  return {
    redis_version: null,
    redis_mode: null,
    os: null,
    uptime_in_days: null,
    uptime_in_seconds: null,
    connected_clients: null,
    blocked_clients: null,
    used_memory: null,
    used_memory_peak: null,
    used_memory_rss: null,
    mem_fragmentation_ratio: null,
    rdb_bgsave_in_progress: null,
    rdb_last_bgsave_status: null,
    aof_enabled: null,
    aof_rewrite_in_progress: null,
    aof_last_bgrewrite_status: null,
    aof_last_write_status: null,
    total_connections_received: null,
    total_commands_processed: null,
    keyspace_hits: null,
    keyspace_misses: null,
    expired_keys: null,
    evicted_keys: null,
  };
}

function parseNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function readString(
  values: ReadonlyMap<string, string>,
  key: (typeof STRING_FIELDS)[number],
): string | null {
  const value = values.get(key);
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function readNumber(
  values: ReadonlyMap<string, string>,
  key: NumericField,
): number | null {
  return parseNumber(values.get(key));
}

function buildSummary(values: ReadonlyMap<string, string>): RedisInfoSummary {
  const summary = emptySummary();
  for (const key of STRING_FIELDS) summary[key] = readString(values, key);
  for (const key of NUMERIC_FIELDS) summary[key] = readNumber(values, key);
  return summary;
}

function buildDerived(
  summary: RedisInfoSummary,
  keyspace: readonly KeyspaceEntry[],
): RedisDerivedMetrics {
  const hits = summary.keyspace_hits;
  const misses = summary.keyspace_misses;
  const hitAttempts =
    hits !== null && misses !== null ? hits + misses : Number.NaN;

  let hitRate: number | null = null;
  if (
    hits !== null &&
    misses !== null &&
    Number.isFinite(hitAttempts) &&
    hitAttempts > 0
  ) {
    hitRate = hits / hitAttempts;
  }

  const totalKeyspaceKeys =
    keyspace.length > 0 && keyspace.every((entry) => entry.keys !== null)
      ? keyspace.reduce((sum, entry) => sum + (entry.keys ?? 0), 0)
      : null;
  const totalKeyspaceExpires =
    keyspace.length > 0 && keyspace.every((entry) => entry.expires !== null)
      ? keyspace.reduce((sum, entry) => sum + (entry.expires ?? 0), 0)
      : null;

  const uptime = summary.uptime_in_seconds;
  const commandsPerSecond =
    uptime !== null && uptime > 0 && summary.total_commands_processed !== null
      ? summary.total_commands_processed / uptime
      : null;
  const connectionsPerSecond =
    uptime !== null &&
    uptime > 0 &&
    summary.total_connections_received !== null
      ? summary.total_connections_received / uptime
      : null;

  return {
    hitRate,
    totalKeyspaceKeys,
    totalKeyspaceExpires,
    commandsPerSecond:
      commandsPerSecond !== null && Number.isFinite(commandsPerSecond)
        ? commandsPerSecond
        : null,
    connectionsPerSecond:
      connectionsPerSecond !== null && Number.isFinite(connectionsPerSecond)
        ? connectionsPerSecond
        : null,
  };
}

function parseKeyspace(
  field: InfoField,
  addIssue: (issue: IssueInput) => void,
): KeyspaceEntry {
  const match = /^db(\d+)$/i.exec(field.key);
  const databaseIdText = match?.[1];
  const parsedId = databaseIdText === undefined ? Number.NaN : Number(databaseIdText);
  const entry: KeyspaceEntry = {
    database: field.key,
    databaseId: Number.isSafeInteger(parsedId) ? parsedId : null,
    keys: null,
    expires: null,
    avgTtl: null,
    extra: {},
    line: field.line,
  };
  let malformed = false;

  for (const segment of field.value.split(',')) {
    const assignment = segment.trim();
    const separator = assignment.indexOf('=');
    if (!assignment || separator <= 0) {
      malformed = true;
      continue;
    }

    const attribute = assignment.slice(0, separator).trim();
    const rawValue = assignment.slice(separator + 1).trim();
    if (!attribute) {
      malformed = true;
      continue;
    }

    if (attribute === 'keys' || attribute === 'expires' || attribute === 'avg_ttl') {
      const numeric = parseNumber(rawValue);
      if (numeric === null) malformed = true;
      if (attribute === 'keys') entry.keys = numeric;
      else if (attribute === 'expires') entry.expires = numeric;
      else entry.avgTtl = numeric;
    } else {
      entry.extra[attribute] = rawValue;
    }
  }

  if (malformed) {
    addIssue({
      line: field.line,
      section: field.section,
      code: 'invalid-keyspace',
      raw: field.value,
      key: field.key,
    });
  }

  return entry;
}

/**
 * Parse Redis INFO text without executing Redis or discarding unknown fields.
 * Missing or non-finite numeric values are represented by null, never zero.
 */
export function parseRedisInfo(input: string): ParseResult {
  const normalized = input.replace(/^\uFEFF/, '');
  const isEmpty = normalized.trim() === '';
  const lines = normalized.split(/\r\n|\n|\r/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

  const fields: InfoField[] = [];
  const sections: string[] = [];
  const seenSections = new Set<string>();
  const firstValues = new Map<string, string>();
  const keyspace: KeyspaceEntry[] = [];
  const issues: ParseIssue[] = [];
  const stats: ParseStats = {
    totalLines: normalized === '' ? 0 : lines.length,
    blankLines: 0,
    commentLines: 0,
    fieldCount: 0,
    sectionCount: 0,
  };

  let totalIssues = 0;
  let currentSection: string | null = null;

  const addIssue = (issue: IssueInput) => {
    totalIssues += 1;
    if (issues.length < MAX_RETAINED_ISSUES) issues.push(issue);
  };

  lines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const line = rawLine.trim();
    if (!line) {
      stats.blankLines += 1;
      return;
    }

    if (line.startsWith('#')) {
      const sectionMatch = /^#\s*([A-Za-z0-9][A-Za-z0-9_-]*)\s*$/.exec(line);
      if (sectionMatch?.[1]) {
        currentSection = sectionMatch[1];
        if (!seenSections.has(currentSection)) {
          seenSections.add(currentSection);
          sections.push(currentSection);
        }
      } else {
        stats.commentLines += 1;
      }
      return;
    }

    const keyspaceEqualsLine = /^db\d+\s*=\s*keys\s*=/i.test(line);
    const separator = keyspaceEqualsLine
      ? line.indexOf('=')
      : line.indexOf(':');
    const key = separator > 0 ? line.slice(0, separator).trim() : '';
    if (separator <= 0 || !key || /\s/.test(key)) {
      addIssue({
        line: lineNumber,
        section: currentSection,
        code: 'malformed-line',
        raw: line,
      });
      return;
    }

    const value = line.slice(separator + 1).trim();
    const field: InfoField = {
      id: `${lineNumber}`,
      section: currentSection,
      key,
      value,
      line: lineNumber,
    };
    fields.push(field);
    stats.fieldCount += 1;
    if (!firstValues.has(key)) firstValues.set(key, value);

    if (/^db\d+$/i.test(key)) {
      keyspace.push(parseKeyspace(field, addIssue));
    }
  });

  for (const key of NUMERIC_FIELDS) {
    const raw = firstValues.get(key);
    if (raw !== undefined && parseNumber(raw) === null) {
      const field = fields.find((item) => item.key === key);
      addIssue({
        line: field?.line ?? 0,
        section: field?.section ?? null,
        code: 'invalid-number',
        raw,
        key,
      });
    }
  }

  issues.sort((a, b) => a.line - b.line);
  stats.sectionCount = sections.length;

  const summary = buildSummary(firstValues);
  const derived = buildDerived(summary, keyspace);
  const hasValidFields = fields.length > 0;
  const status: ParseStatus = isEmpty
    ? 'empty'
    : !hasValidFields
      ? 'invalid'
      : totalIssues > 0
        ? 'partial'
        : 'valid';

  return {
    status,
    isEmpty,
    hasValidFields,
    fields,
    sections,
    keyspace,
    summary,
    derived,
    issues,
    totalIssues,
    issuesTruncated: totalIssues > issues.length,
    stats,
  };
}

export function filterRawFields(
  fields: readonly InfoField[],
  filters: RawFieldFilters,
): InfoField[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return fields.filter((field) => {
    if (
      filters.section === UNSECTIONED_FILTER &&
      field.section !== null
    ) {
      return false;
    }
    if (
      filters.section !== 'all' &&
      filters.section !== UNSECTIONED_FILTER &&
      field.section !== filters.section
    ) {
      return false;
    }
    if (!query) return true;
    const haystack = `${field.section ?? ''}\n${field.key}\n${field.value}`;
    return haystack.toLocaleLowerCase().includes(query);
  });
}
