import { describe, it, expect } from 'vitest';
import {
  buildRedisUri,
  createDefaultConfig,
  createHostId,
  createQueryId,
  decodeUserinfo,
  encodeUserinfo,
  parseRedisUri,
  validateConfig,
  validateDb,
  validatePort,
  type RedisConfig,
} from './redis-uri';

function makeConfig(overrides: Partial<RedisConfig> = {}): RedisConfig {
  return { ...createDefaultConfig(), hosts: [{ id: createHostId(), host: 'localhost', port: '6379' }], ...overrides };
}

describe('encodeUserinfo / decodeUserinfo 百分号编解码', () => {
  it('编码保留字符', () => {
    const encoded = encodeUserinfo('p@ss:w/rd?#');
    expect(encoded).not.toContain('@');
    expect(encoded).not.toContain('#');
    expect(decodeUserinfo(encoded)).toBe('p@ss:w/rd?#');
  });

  it('空值往返', () => {
    expect(encodeUserinfo('')).toBe('');
    expect(decodeUserinfo('')).toBe('');
  });

  it('非法百分号序列抛错', () => {
    expect(() => decodeUserinfo('abc%zz')).toThrow(/百分号/);
  });
});

describe('validatePort / validateDb / validateConfig 校验', () => {
  it('端口边界', () => {
    expect(validatePort('65535')).toBeNull();
    expect(validatePort('')).toBeNull();
    expect(validatePort('65536')).not.toBeNull();
    expect(validatePort('-1')).not.toBeNull();
    expect(validatePort('abc')).not.toBeNull();
  });

  it('db 必须为非负整数', () => {
    expect(validateDb('0')).toBeNull();
    expect(validateDb('')).toBeNull();
    expect(validateDb('-2')).not.toBeNull();
    expect(validateDb('x')).not.toBeNull();
  });

  it('无主机报错', () => {
    const errors = validateConfig(makeConfig({ hosts: [] }));
    expect(errors.some((e) => e.includes('主机'))).toBe(true);
  });
});

describe('buildRedisUri 构建', () => {
  it('基础本地连接', () => {
    expect(buildRedisUri(makeConfig())).toBe('redis://localhost:6379/0');
  });

  it('缺省端口补 6379', () => {
    const config = makeConfig({
      hosts: [{ id: createHostId(), host: 'h1', port: '' }],
      db: '',
    });
    expect(buildRedisUri(config)).toBe('redis://h1:6379');
  });

  it('带用户名密码与特殊字符编码', () => {
    const config = makeConfig({
      username: 'default',
      password: 'p@ss:w/rd?#',
      db: '1',
    });
    const uri = buildRedisUri(config);
    expect(uri.startsWith('redis://default:')).toBe(true);
    expect(uri.endsWith('@localhost:6379/1')).toBe(true);
    // 解析回原始密码
    expect(parseRedisUri(uri).config.password).toBe('p@ss:w/rd?#');
  });

  it('rediss + 多主机 + query', () => {
    const config = makeConfig({
      scheme: 'rediss',
      hosts: [
        { id: createHostId(), host: 'h1', port: '6380' },
        { id: createHostId(), host: 'h2', port: '6381' },
      ],
      db: '2',
      query: [
        { id: createQueryId(), key: 'ssl', value: 'true' },
        { id: createQueryId(), key: 'timeout', value: '5000' },
      ],
    });
    expect(buildRedisUri(config)).toBe(
      'rediss://h1:6380,h2:6381/2?ssl=true&timeout=5000',
    );
  });

  it('非法配置抛聚合错误', () => {
    const config = makeConfig({
      hosts: [{ id: createHostId(), host: 'localhost', port: '70000' }],
    });
    expect(() => buildRedisUri(config)).toThrow(/端口/);
  });
});

describe('parseRedisUri 解析', () => {
  it('解析完整 rediss URI', () => {
    const { config, errors } = parseRedisUri(
      'rediss://user:pw@h1:6380,h2:6381/2?ssl=true&timeout=5000',
    );
    expect(errors).toEqual([]);
    expect(config.scheme).toBe('rediss');
    expect(config.username).toBe('user');
    expect(config.password).toBe('pw');
    expect(config.hosts).toHaveLength(2);
    expect(config.hosts[0]?.host).toBe('h1');
    expect(config.hosts[1]?.port).toBe('6381');
    expect(config.db).toBe('2');
    expect(config.query).toHaveLength(2);
  });

  it('无端口主机解析为空端口', () => {
    const { config } = parseRedisUri('redis://redis.example.com/0');
    expect(config.hosts[0]?.host).toBe('redis.example.com');
    expect(config.hosts[0]?.port).toBe('');
  });

  it('仅密码无用户名', () => {
    const { config } = parseRedisUri('redis://secret@localhost:6379');
    expect(config.username).toBe('');
    expect(config.password).toBe('secret');
  });

  it('错误协议抛错', () => {
    expect(() => parseRedisUri('http://localhost:6379')).toThrow(/协议/);
  });

  it('构建-解析往返一致', () => {
    const original = makeConfig({
      username: 'adm',
      password: 'a b/c?d',
      query: [{ id: createQueryId(), key: 'sentinel_master', value: 'mymaster' }],
    });
    const uri = buildRedisUri(original);
    const parsed = parseRedisUri(uri).config;
    expect(parsed.scheme).toBe(original.scheme);
    expect(parsed.username).toBe('adm');
    expect(parsed.password).toBe('a b/c?d');
    expect(parsed.hosts[0]?.host).toBe('localhost');
    expect(parsed.db).toBe('0');
    expect(parsed.query[0]?.key).toBe('sentinel_master');
  });
});
