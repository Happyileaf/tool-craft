export type ParseStatus = 'empty' | 'invalid' | 'partial' | 'valid';

export type ParseIssueCode =
  | 'malformed-line'
  | 'invalid-number'
  | 'invalid-keyspace';

export interface InfoField {
  id: string;
  section: string | null;
  key: string;
  value: string;
  line: number;
}

export interface ParseIssue {
  line: number;
  section: string | null;
  code: ParseIssueCode;
  raw: string;
  key?: string;
}

export interface KeyspaceEntry {
  database: string;
  databaseId: number | null;
  keys: number | null;
  expires: number | null;
  avgTtl: number | null;
  extra: Record<string, string>;
  line: number;
}

export interface RedisInfoSummary {
  redis_version: string | null;
  redis_mode: string | null;
  os: string | null;
  uptime_in_days: number | null;
  uptime_in_seconds: number | null;
  connected_clients: number | null;
  blocked_clients: number | null;
  used_memory: number | null;
  used_memory_peak: number | null;
  used_memory_rss: number | null;
  mem_fragmentation_ratio: number | null;
  rdb_bgsave_in_progress: number | null;
  rdb_last_bgsave_status: string | null;
  aof_enabled: number | null;
  aof_rewrite_in_progress: number | null;
  aof_last_bgrewrite_status: string | null;
  aof_last_write_status: string | null;
  total_connections_received: number | null;
  total_commands_processed: number | null;
  keyspace_hits: number | null;
  keyspace_misses: number | null;
  expired_keys: number | null;
  evicted_keys: number | null;
}

export interface RedisDerivedMetrics {
  hitRate: number | null;
  totalKeyspaceKeys: number | null;
  totalKeyspaceExpires: number | null;
  commandsPerSecond: number | null;
  connectionsPerSecond: number | null;
}

export interface ParseStats {
  totalLines: number;
  blankLines: number;
  commentLines: number;
  fieldCount: number;
  sectionCount: number;
}

export interface ParseResult {
  status: ParseStatus;
  isEmpty: boolean;
  hasValidFields: boolean;
  fields: InfoField[];
  sections: string[];
  keyspace: KeyspaceEntry[];
  summary: RedisInfoSummary;
  derived: RedisDerivedMetrics;
  issues: ParseIssue[];
  totalIssues: number;
  issuesTruncated: boolean;
  stats: ParseStats;
}

export interface RawFieldFilters {
  query: string;
  section: string;
}

export interface WorkerRequest {
  id: number;
  input: string;
}

export interface WorkerResponse {
  id: number;
  result?: ParseResult;
  error?: string;
}
