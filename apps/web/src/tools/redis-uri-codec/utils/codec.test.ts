import { describe, expect, it } from 'vitest';
import { buildRedisUri, encodeUserinfoComponent, parseRedisUri } from './codec';

describe('buildRedisUri', () => {
  it('构建最小 URI（仅主机）并补默认端口', () => {
    const r = buildRedisUri({ scheme: 'redis', host: 'localhost' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('redis://localhost:6379');
  });

  it('构建含用户名、密码、db 与 rediss 的完整 URI', () => {
    const r = buildRedisUri({
      scheme: 'rediss',
      username: 'default',
      password: 'secret',
      host: 'redis.example.com',
      port: 6380,
      db: 2,
    });
    if (r.ok) {
      expect(r.value).toBe('rediss://default:secret@redis.example.com:6380/2');
    } else {
      throw new Error(r.error);
    }
  });

  it('对密码中的保留字符做百分号编码', () => {
    expect(encodeUserinfoComponent('p@ss:w/d?#1')).toBe('p%40ss%3Aw%2Fd%3F%231');
    const r = buildRedisUri({ scheme: 'redis', host: 'h', password: 'p@ss:word' });
    if (r.ok) expect(r.value).toContain(':p%40ss%3Aword@');
  });

  it('无用户名仅密码时输出 :password@ 形态', () => {
    const r = buildRedisUri({ scheme: 'redis', host: 'h', password: 'pw' });
    if (r.ok) expect(r.value).toBe('redis://:pw@h:6379');
  });

  it('query 参数按 key 排序并编码', () => {
    const r = buildRedisUri({
      scheme: 'redis',
      host: 'h',
      params: { ssl: 'true', timeout: '5000', sentinelMaster: 'mymaster' },
    });
    if (r.ok) expect(r.value).toBe('redis://h:6379?sentinelMaster=mymaster&ssl=true&timeout=5000');
  });

  it('拒绝空主机、非法端口与非法 db', () => {
    expect(buildRedisUri({ scheme: 'redis', host: '  ' }).ok).toBe(false);
    expect(buildRedisUri({ scheme: 'redis', host: 'h', port: 70000 }).ok).toBe(false);
    expect(buildRedisUri({ scheme: 'redis', host: 'h', db: -1 }).ok).toBe(false);
    expect(buildRedisUri({ scheme: 'redis' as 'redis', host: 'h', port: 1.5 }).ok).toBe(false);
  });
});

describe('parseRedisUri', () => {
  it('解析完整 URI 的各字段', () => {
    const r = parseRedisUri('rediss://default:secret@redis.example.com:6380/2?ssl=true');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.scheme).toBe('rediss');
      expect(r.value.username).toBe('default');
      expect(r.value.password).toBe('secret');
      expect(r.value.host).toBe('redis.example.com');
      expect(r.value.port).toBe(6380);
      expect(r.value.db).toBe(2);
      expect(r.value.params.ssl).toBe('true');
    }
  });

  it('缺省端口回落到 6379，无 db 时为 undefined', () => {
    const r = parseRedisUri('redis://localhost');
    if (r.ok) {
      expect(r.value.port).toBe(6379);
      expect(r.value.db).toBeUndefined();
    } else {
      throw new Error(r.error);
    }
  });

  it('round-trip：含特殊字符密码构建后解析回原值', () => {
    const original = {
      scheme: 'redis' as const,
      host: 'cache.internal',
      username: 'admin',
      password: 'p@ss:w/d?#1',
      db: 3,
      params: { timeout: '2000' },
    };
    const built = buildRedisUri(original);
    expect(built.ok).toBe(true);
    if (!built.ok) throw new Error(built.error);
    const parsed = parseRedisUri(built.value);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.password).toBe(original.password);
      expect(parsed.value.username).toBe(original.username);
      expect(parsed.value.host).toBe(original.host);
      expect(parsed.value.db).toBe(original.db);
      expect(parsed.value.params.timeout).toBe('2000');
    }
  });

  it('拒绝非法 scheme、缺主机、非数字端口、未编码 @ 与非法 db', () => {
    expect(parseRedisUri('http://localhost:6379').ok).toBe(false);
    expect(parseRedisUri('redis://').ok).toBe(false);
    expect(parseRedisUri('redis://h:abc').ok).toBe(false);
    expect(parseRedisUri('redis://h:99999').ok).toBe(false);
    expect(parseRedisUri('redis://user:p@ss@h:6379').ok).toBe(false);
    expect(parseRedisUri('redis://h/xx').ok).toBe(false);
    expect(parseRedisUri('').ok).toBe(false);
  });
});
