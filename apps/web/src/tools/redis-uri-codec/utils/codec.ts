/**
 * Redis 连接 URI 构建与解析（纯字符串 / URL 编码规则，不发起任何网络连接）。
 * 形态：redis(s)://[user:password@]host[:port][/db][?k=v&k=v]
 */

export type RedisScheme = 'redis' | 'rediss';

export interface RedisUriInput {
  scheme: RedisScheme;
  username?: string;
  password?: string;
  host: string;
  port?: number;
  db?: number;
  /** 额外 query 参数，输出时按 key 排序 */
  params?: Record<string, string>;
}

export interface ParsedRedisUri {
  scheme: RedisScheme;
  username: string;
  password: string;
  host: string;
  port: number;
  db?: number;
  params: Record<string, string>;
}

export type CodecResult<T> = { ok: true; value: T } | { ok: false; error: string };

const DEFAULT_PORT = 6379;
/** userinfo 中必须百分号编码的保留字符 */
const USERINFO_RESERVED = /[:/@?#[\]%!$&'()*+,;= "]/;

function fail<T>(error: string): CodecResult<T> {
  return { ok: false, error };
}

/** 对 userinfo（用户名/密码）做必要的百分号编码 */
export function encodeUserinfoComponent(value: string): string {
  let out = '';
  for (const ch of value) {
    out += USERINFO_RESERVED.test(ch) ? encodeURIComponent(ch) : ch;
  }
  return out;
}

/** 构建 Redis URI */
export function buildRedisUri(input: RedisUriInput): CodecResult<string> {
  if (!input.host?.trim()) return fail('主机（host）不能为空');
  if (input.scheme !== 'redis' && input.scheme !== 'rediss') {
    return fail('scheme 只能是 redis 或 rediss');
  }
  if (input.port !== undefined && (input.port < 1 || input.port > 65535 || !Number.isInteger(input.port))) {
    return fail('端口必须是 1–65535 之间的整数');
  }
  if (input.db !== undefined && (input.db < 0 || !Number.isInteger(input.db))) {
    return fail('db 必须是非负整数');
  }

  let userinfo = '';
  if (input.username || input.password) {
    const user = encodeUserinfoComponent(input.username ?? '');
    const pass = encodeUserinfoComponent(input.password ?? '');
    // 无用户名但有密码：redis://:password@host
    userinfo = input.username ? `${user}:${pass}@` : `:${pass}@`;
  }

  const port = input.port ?? DEFAULT_PORT;
  const authority = `${input.scheme}://${userinfo}${input.host}:${port}`;
  const dbSegment = input.db !== undefined ? `/${input.db}` : '';

  const entries = Object.entries(input.params ?? {})
    .filter(([, v]) => v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  const query = entries.length
    ? `?${entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
    : '';

  return { ok: true, value: `${authority}${dbSegment}${query}` };
}

/**
 * 解析 Redis URI。手动切分以区分 userinfo、host、db 与 query，
 * 并对未编码的保留字符给出明确错误。
 */
export function parseRedisUri(uri: string): CodecResult<ParsedRedisUri> {
  const raw = uri.trim();
  if (!raw) return fail('请输入 Redis URI');

  const schemeMatch = /^(rediss?):\/\//.exec(raw);
  if (!schemeMatch || !schemeMatch[1]) return fail('URI 必须以 redis:// 或 rediss:// 开头');
  const scheme = schemeMatch[1] as RedisScheme;

  const rest = raw.slice(schemeMatch[0].length);
  if (!rest) return fail('URI 缺少主机部分');

  // 分离 query
  const queryIndex = rest.indexOf('?');
  const mainPart = queryIndex === -1 ? rest : rest.slice(0, queryIndex);
  const queryPart = queryIndex === -1 ? '' : rest.slice(queryIndex + 1);

  // 分离 db
  const slashIndex = mainPart.indexOf('/');
  const authority = slashIndex === -1 ? mainPart : mainPart.slice(0, slashIndex);
  const dbRaw = slashIndex === -1 ? '' : mainPart.slice(slashIndex + 1);

  if (!authority) return fail('URI 缺少主机（host）');

  // userinfo
  let userinfo = '';
  let hostPort = authority;
  const atIndex = authority.lastIndexOf('@');
  if (atIndex !== -1) {
    userinfo = authority.slice(0, atIndex);
    hostPort = authority.slice(atIndex + 1);
    if (userinfo.includes('@')) return fail('userinfo 中存在未编码的 @，请对密码做百分号编码');
  }

  // 校验未编码保留字符
  if (userinfo && /[?#[\] "]/.test(userinfo)) {
    return fail('用户名/密码包含未编码的保留字符（? # [ ] 空格等），请先做百分号编码');
  }

  let username = '';
  let password = '';
  if (userinfo) {
    const colon = userinfo.indexOf(':');
    if (colon === -1) {
      username = safeDecode(userinfo);
    } else {
      username = safeDecode(userinfo.slice(0, colon));
      password = safeDecode(userinfo.slice(colon + 1));
    }
  }

  // host:port
  let host = hostPort;
  let port = DEFAULT_PORT;
  const lastColon = hostPort.lastIndexOf(':');
  if (lastColon !== -1 && !hostPort.startsWith('[')) {
    host = hostPort.slice(0, lastColon);
    const portRaw = hostPort.slice(lastColon + 1);
    if (!/^\d+$/.test(portRaw)) return fail(`端口必须是数字，收到：${portRaw}`);
    port = parseInt(portRaw, 10);
    if (port < 1 || port > 65535) return fail('端口必须在 1–65535 之间');
  }
  if (!host) return fail('主机（host）不能为空');

  let db: number | undefined;
  if (dbRaw) {
    if (!/^\d+$/.test(dbRaw)) return fail(`db 必须是非负整数，收到：${dbRaw}`);
    db = parseInt(dbRaw, 10);
  }

  const params: Record<string, string> = {};
  if (queryPart) {
    for (const pair of queryPart.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      const key = eq === -1 ? pair : pair.slice(0, eq);
      const value = eq === -1 ? '' : pair.slice(eq + 1);
      params[safeDecode(key)] = safeDecode(value);
    }
  }

  return {
    ok: true,
    value: { scheme, username, password, host, port, db, params },
  };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
