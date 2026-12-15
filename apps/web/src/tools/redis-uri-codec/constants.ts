import type { RedisUriInput } from './utils/codec';

export const SAMPLE_REDIS_INPUT: RedisUriInput = {
  scheme: 'redis',
  username: 'default',
  password: 's3cr@et',
  host: 'redis.example.com',
  port: 6379,
  db: 0,
  params: { timeout: '5000' },
};

export const SAMPLE_REDIS_URI =
  'rediss://default:s3cr%40et@redis.example.com:6380/1?ssl=true&timeout=5000';

export const SCHEME_OPTIONS = [
  { label: 'redis://（明文，默认 6379）', value: 'redis' },
  { label: 'rediss://（TLS 加密）', value: 'rediss' },
] as const;

export const COMMON_PARAMS = ['ssl', 'timeout', 'sentinelMaster', 'database'] as const;
