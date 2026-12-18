import { describe, expect, it } from 'vitest';
import {
  filterRawFields,
  parseRedisInfo,
  UNSECTIONED_FILTER,
} from './parser';

function fieldValue(input: string, key: string): string | undefined {
  return parseRedisInfo(input).fields.find((field) => field.key === key)?.value;
}

describe('parseRedisInfo sections and fields', () => {
  it('parses multiple sections, comments, blank lines and values containing colons', () => {
    const input = [
      '# Server',
      'redis_version:7.2.5',
      'redis_mode:standalone',
      'os:Linux 6.8.0 x86_64',
      'unknown_server_field:keep:this:value',
      '# this is a comment, not a section',
      '',
      '# Clients',
      'connected_clients:12',
      'blocked_clients:0',
    ].join('\n');

    const result = parseRedisInfo(input);

    expect(result.status).toBe('valid');
    expect(result.sections).toEqual(['Server', 'Clients']);
    expect(result.stats.commentLines).toBe(1);
    expect(result.stats.blankLines).toBe(1);
    expect(result.stats.fieldCount).toBe(6);
    expect(result.summary.redis_version).toBe('7.2.5');
    expect(result.summary.redis_mode).toBe('standalone');
    expect(result.summary.os).toBe('Linux 6.8.0 x86_64');
    expect(result.summary.connected_clients).toBe(12);
    expect(result.summary.blocked_clients).toBe(0);
    expect(fieldValue(input, 'unknown_server_field')).toBe('keep:this:value');
    expect(result.fields[0]).toMatchObject({
      section: 'Server',
      key: 'redis_version',
      line: 2,
    });
    expect(result.fields.at(-1)?.section).toBe('Clients');
    expect(result.issues).toEqual([]);
  });

  it('keeps fields before the first section and supports CRLF input', () => {
    const result = parseRedisInfo(
      'prelude:one\r\n# Memory\r\nused_memory:2048\r\n',
    );

    expect(result.status).toBe('valid');
    expect(result.fields[0]?.section).toBeNull();
    expect(result.fields[0]?.line).toBe(1);
    expect(result.summary.used_memory).toBe(2048);
    expect(result.stats.totalLines).toBe(3);
  });

  it('retains unknown fields from every section', () => {
    const result = parseRedisInfo(
      '# Server\r\nfuture_field:abc\r\n# Custom\r\nanother:value\r\n',
    );

    expect(result.fields.map((field) => field.key)).toEqual([
      'future_field',
      'another',
    ]);
    expect(result.fields[1]?.section).toBe('Custom');
  });
});

describe('parseRedisInfo keyspace and derived values', () => {
  it('parses db entries and computes hit rate, totals and per-second values', () => {
    const input = [
      '# Stats',
      'uptime_in_seconds:100',
      'total_connections_received:50',
      'total_commands_processed:2500',
      'keyspace_hits:75',
      'keyspace_misses:25',
      'expired_keys:7',
      'evicted_keys:2',
      '# Keyspace',
      'db0=keys=1000,expires=200,avg_ttl=5000',
      'db1:keys=20,expires=4,avg_ttl=0,cursor=0',
    ].join('\n');

    const result = parseRedisInfo(input);

    expect(result.status).toBe('valid');
    expect(result.summary.keyspace_hits).toBe(75);
    expect(result.summary.expired_keys).toBe(7);
    expect(result.keyspace).toHaveLength(2);
    expect(result.keyspace[0]).toMatchObject({
      database: 'db0',
      databaseId: 0,
      keys: 1000,
      expires: 200,
      avgTtl: 5000,
    });
    expect(result.keyspace[1]?.extra).toEqual({ cursor: '0' });
    expect(result.derived.hitRate).toBe(0.75);
    expect(result.derived.totalKeyspaceKeys).toBe(1020);
    expect(result.derived.totalKeyspaceExpires).toBe(204);
    expect(result.derived.commandsPerSecond).toBe(25);
    expect(result.derived.connectionsPerSecond).toBe(0.5);
  });

  it('does not compute hit rate when there are no hits or misses', () => {
    const zero = parseRedisInfo(
      '# Stats\nkeyspace_hits:0\nkeyspace_misses:0',
    );
    const missingMisses = parseRedisInfo('# Stats\nkeyspace_hits:10');

    expect(zero.derived.hitRate).toBeNull();
    expect(missingMisses.derived.hitRate).toBeNull();
    expect(missingMisses.summary.keyspace_misses).toBeNull();
  });

  it('parses database records even when the Keyspace section header is omitted', () => {
    const colonStyle = parseRedisInfo('db0:keys=8,expires=2,avg_ttl=10');
    const equalsStyle = parseRedisInfo('db0=keys=8,expires=2,avg_ttl=10');

    for (const result of [colonStyle, equalsStyle]) {
      expect(result.status).toBe('valid');
      expect(result.keyspace[0]).toMatchObject({ keys: 8, expires: 2 });
      expect(result.derived.totalKeyspaceKeys).toBe(8);
    }
  });

  it('does not treat missing keyspace values as zero in totals', () => {
    const result = parseRedisInfo(
      '# Keyspace\ndb0=keys=10,expires=2\ndb1=keys=5,avg_ttl=100',
    );

    expect(result.keyspace[0]?.avgTtl).toBeNull();
    expect(result.keyspace[1]?.expires).toBeNull();
    expect(result.derived.totalKeyspaceKeys).toBe(15);
    expect(result.derived.totalKeyspaceExpires).toBeNull();
  });
});

describe('parseRedisInfo missing and invalid input', () => {
  it('returns null for every missing summary field instead of zero', () => {
    const result = parseRedisInfo('# Server\nredis_version:7.0');

    expect(result.summary.redis_version).toBe('7.0');
    expect(result.summary.os).toBeNull();
    expect(result.summary.uptime_in_days).toBeNull();
    expect(result.summary.uptime_in_seconds).toBeNull();
    expect(result.summary.connected_clients).toBeNull();
    expect(result.summary.blocked_clients).toBeNull();
    expect(result.summary.used_memory).toBeNull();
    expect(result.summary.used_memory_peak).toBeNull();
    expect(result.summary.used_memory_rss).toBeNull();
    expect(result.summary.mem_fragmentation_ratio).toBeNull();
    expect(result.summary.rdb_bgsave_in_progress).toBeNull();
    expect(result.summary.aof_enabled).toBeNull();
    expect(result.summary.total_connections_received).toBeNull();
    expect(result.summary.total_commands_processed).toBeNull();
    expect(result.summary.keyspace_hits).toBeNull();
    expect(result.summary.keyspace_misses).toBeNull();
    expect(result.summary.expired_keys).toBeNull();
    expect(result.summary.evicted_keys).toBeNull();
    expect(result.derived.hitRate).toBeNull();
    expect(result.derived.totalKeyspaceKeys).toBeNull();
    expect(result.derived.commandsPerSecond).toBeNull();
  });

  it('distinguishes empty and whitespace-only input', () => {
    for (const input of ['', '   \n\t\r\n']) {
      const result = parseRedisInfo(input);
      expect(result.status).toBe('empty');
      expect(result.isEmpty).toBe(true);
      expect(result.hasValidFields).toBe(false);
      expect(result.fields).toEqual([]);
      expect(result.issues).toEqual([]);
    }
  });

  it('reports malformed-only input as invalid', () => {
    const result = parseRedisInfo(
      'not redis info\n:missing-key\nkey with space:value',
    );

    expect(result.status).toBe('invalid');
    expect(result.hasValidFields).toBe(false);
    expect(result.fields).toEqual([]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'malformed-line',
      'malformed-line',
      'malformed-line',
    ]);
    expect(result.totalIssues).toBe(3);
  });

  it('keeps valid fields and reports malformed lines and invalid numbers', () => {
    const result = parseRedisInfo(
      '# Stats\nconnected_clients:many\ngood_field:a:b\nbroken-line\nuptime_in_days:-2\n',
    );

    expect(result.status).toBe('partial');
    expect(result.summary.connected_clients).toBeNull();
    expect(result.summary.uptime_in_days).toBeNull();
    expect(fieldValue('# Stats\ngood_field:a:b', 'good_field')).toBe('a:b');
    expect(result.fields).toHaveLength(3);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'invalid-number',
      'malformed-line',
      'invalid-number',
    ]);
  });

  it('reports malformed keyspace segments without discarding valid values', () => {
    const result = parseRedisInfo(
      '# Keyspace\ndb0=keys=10,expires=nope,broken,avg_ttl=20\nunknown_field:keys=3',
    );

    expect(result.status).toBe('partial');
    expect(result.keyspace).toHaveLength(1);
    expect(result.keyspace[0]).toMatchObject({
      keys: 10,
      expires: null,
      avgTtl: 20,
    });
    expect(result.issues).toEqual([
      expect.objectContaining({
        line: 2,
        code: 'invalid-keyspace',
        key: 'db0',
      }),
    ]);
    expect(
      result.fields.find((field) => field.key === 'unknown_field'),
    ).toBeDefined();
  });

  it('does not use zero uptime to invent per-second rates', () => {
    const result = parseRedisInfo(
      '# Stats\nuptime_in_seconds:0\ntotal_commands_processed:10',
    );

    expect(result.derived.commandsPerSecond).toBeNull();
  });
});

describe('filterRawFields', () => {
  const result = parseRedisInfo(
    'before:x:1\n# Server\nredis_version:7.2\nos:Linux\n# Memory\nused_memory:1024',
  );

  it('searches section, key and value case-insensitively', () => {
    expect(
      filterRawFields(result.fields, { query: 'LINUX', section: 'all' }),
    ).toHaveLength(1);
    expect(
      filterRawFields(result.fields, { query: 'memory', section: 'all' }),
    ).toHaveLength(1);
    expect(
      filterRawFields(result.fields, { query: '7.2', section: 'all' }),
    ).toHaveLength(1);
  });

  it('filters by section and supports fields before the first section', () => {
    expect(
      filterRawFields(result.fields, { query: '', section: 'Server' }),
    ).toHaveLength(2);
    expect(
      filterRawFields(result.fields, {
        query: '',
        section: UNSECTIONED_FILTER,
      }),
    ).toHaveLength(1);
    expect(
      filterRawFields(result.fields, { query: '1024', section: 'Server' }),
    ).toEqual([]);
  });
});
