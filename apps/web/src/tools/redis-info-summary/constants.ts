export const MAX_INPUT_CHARACTERS = 2_000_000;
export const PARSE_DEBOUNCE_MS = 180;
export const MAX_KEYSPACE_ROWS = 100;
export const MAX_RAW_ROWS = 500;
export const MAX_ISSUE_ROWS = 50;
export const RAW_PAGE_SIZE = 50;
export const KEYSPACE_PAGE_SIZE = 20;

export const SAMPLE_REDIS_INFO = `# Server
redis_version:7.2.5
redis_mode:standalone
os:Linux 6.8.0-45-generic x86_64
uptime_in_seconds:864000
uptime_in_days:10
run_id:8d3c7f0d2f0a4f3d9c2b1a6e5f403210abcdefaa

# Clients
connected_clients:42
blocked_clients:3

# Memory
used_memory:134217728
used_memory_peak:201326592
used_memory_rss:154350592
mem_fragmentation_ratio:1.15
mem_allocator:jemalloc-5.3.0

# Persistence
rdb_bgsave_in_progress:0
rdb_last_bgsave_status:ok
aof_enabled:1
aof_rewrite_in_progress:0
aof_last_bgrewrite_status:ok
aof_last_write_status:ok

# Stats
total_connections_received:12500
total_commands_processed:8640000
keyspace_hits:7425000
keyspace_misses:575000
expired_keys:18342
evicted_keys:126

# Replication
role:master
connected_slaves:1

# Keyspace
db0=keys=125000,expires=18400,avg_ttl=3600000
db1=keys=3200,expires=640,avg_ttl=7200000
`;
