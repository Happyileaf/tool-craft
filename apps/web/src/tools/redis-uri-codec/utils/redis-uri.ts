/**
 * Redis 连接 URI（redis:// / rediss://）构建、解析与校验纯函数集合。
 * 依据 IANA Redis URI 常见约定实现，全部为本地字符串处理，不发起任何网络连接。
 */

/** Redis 默认端口 */
export const REDIS_DEFAULT_PORT = 6379;

/** 受支持的连接协议 */
export type RedisScheme = 'redis' | 'rediss';

/** 单个主机节点 */
export interface RedisHost {
  /** 行内唯一标识，便于 UI 增删 */
  id: string;
  /** 主机名或 IP */
  host: string;
  /** 端口，留空时构建阶段补默认端口 */
  port: string;
}

/** 结构化 Redis 连接配置 */
export interface RedisConfig {
  /** 协议：redis 明文 / rediss TLS */
  scheme: RedisScheme;
  /** 用户名（Redis 6 ACL），可空 */
  username: string;
  /** 密码，可空 */
  password: string;
  /** 主机节点列表，支持多节点（哨兵 / 集群） */
  hosts: RedisHost[];
  /** 逻辑数据库序号，可空 */
  db: string;
  /** query 参数键值对 */
  query: { id: string; key: string; value: string }[];
}

/** 解析结果，含结构化配置与校验错误 */
export interface ParseResult {
  /** 解析出的配置 */
  config: RedisConfig;
  /** 校验错误信息，空数组表示合法 */
  errors: string[];
}

let hostIdSequence = 0;

/**
 * 生成主机节点短 ID
 *
 * @returns 形如 `h-1` 的唯一标识
 */
export function createHostId(): string {
  hostIdSequence += 1;
  return `h-${hostIdSequence}`;
}

let queryIdSequence = 0;

/**
 * 生成 query 参数短 ID
 *
 * @returns 形如 `q-1` 的唯一标识
 */
export function createQueryId(): string {
  queryIdSequence += 1;
  return `q-${queryIdSequence}`;
}

/**
 * 创建默认配置（单节点 localhost:6379、db 0）
 *
 * @returns 带默认值的连接配置
 */
export function createDefaultConfig(): RedisConfig {
  return {
    scheme: 'redis',
    username: '',
    password: '',
    hosts: [{ id: createHostId(), host: 'localhost', port: String(REDIS_DEFAULT_PORT) }],
    db: '0',
    query: [],
  };
}

/**
 * 对 userinfo（用户名 / 密码）做 RFC 3986 百分号编码
 *
 * @param value - 原始文本
 * @returns 编码后文本，空值返回空串
 */
export function encodeUserinfo(value: string): string {
  if (value === '') {
    return '';
  }
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * 百分号解码，遇到非法序列抛出错误
 *
 * @param value - 编码文本
 * @returns 解码后原始文本
 * @throws 含非法百分号序列时抛出错误
 */
export function decodeUserinfo(value: string): string {
  if (value === '') {
    return '';
  }
  if (/%(?![0-9A-Fa-f]{2})/.test(value)) {
    throw new Error('userinfo 含非法百分号编码序列');
  }
  return decodeURIComponent(value);
}

/**
 * 校验端口字符串
 *
 * @param raw - 端口原始文本
 * @returns 错误信息，合法返回 null
 */
export function validatePort(raw: string): string | null {
  if (raw.trim() === '') {
    return null;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    return `端口必须为 0-65535 的整数：${raw}`;
  }
  return null;
}

/**
 * 校验 db 序号
 *
 * @param raw - db 原始文本
 * @returns 错误信息，合法或留空返回 null
 */
export function validateDb(raw: string): string | null {
  if (raw.trim() === '') {
    return null;
  }
  const db = Number(raw);
  if (!Number.isInteger(db) || db < 0) {
    return `数据库序号必须为非负整数：${raw}`;
  }
  return null;
}

/**
 * 校验完整配置，汇总所有错误
 *
 * @param config - 待校验配置
 * @returns 错误信息数组，空数组表示合法
 */
export function validateConfig(config: RedisConfig): string[] {
  const errors: string[] = [];

  if (config.scheme !== 'redis' && config.scheme !== 'rediss') {
    errors.push(`不支持的协议：${config.scheme}`);
  }

  const validHosts = config.hosts.filter((item) => item.host.trim() !== '');
  if (validHosts.length === 0) {
    errors.push('至少需要一个主机节点');
  }
  config.hosts.forEach((item) => {
    if (item.host.trim() === '' && item.port.trim() !== '') {
      errors.push('存在未填写主机名但填写了端口的节点');
    }
    const portError = validatePort(item.port);
    if (portError) {
      errors.push(portError);
    }
  });

  const dbError = validateDb(config.db);
  if (dbError) {
    errors.push(dbError);
  }

  config.query.forEach((item) => {
    if (item.key.trim() === '' && item.value.trim() !== '') {
      errors.push('存在未填写参数名但填写了值的 query 参数');
    }
  });

  return errors;
}

/**
 * 由结构化配置构建规范 Redis 连接 URI
 *
 * @param config - 连接配置
 * @returns 规范 URI 字符串
 * @throws 配置非法时抛出聚合错误
 */
export function buildRedisUri(config: RedisConfig): string {
  const errors = validateConfig(config);
  if (errors.length > 0) {
    throw new Error(errors.join('；'));
  }

  let uri = `${config.scheme}://`;

  const userinfo = [encodeUserinfo(config.username), encodeUserinfo(config.password)];
  if (userinfo.some((part) => part !== '')) {
    uri += `${userinfo[0]}:${userinfo[1]}@`;
  }

  const hostPart = config.hosts
    .filter((item) => item.host.trim() !== '')
    .map((item) => {
      const port = item.port.trim() === '' ? REDIS_DEFAULT_PORT : Number(item.port);
      return `${item.host.trim()}:${port}`;
    })
    .join(',');
  uri += hostPart;

  if (config.db.trim() !== '') {
    uri += `/${Number(config.db)}`;
  }

  const validQuery = config.query.filter((item) => item.key.trim() !== '');
  if (validQuery.length > 0) {
    const queryString = validQuery
      .map(
        (item) =>
          `${encodeURIComponent(item.key.trim())}=${encodeURIComponent(item.value)}`,
      )
      .join('&');
    uri += `?${queryString}`;
  }

  return uri;
}

/**
 * 解析 Redis 连接 URI 为结构化配置并校验
 *
 * @param uri - 连接 URI 文本
 * @returns 解析结果（含配置与错误列表）
 * @throws 整体结构无法识别时抛出错误
 */
export function parseRedisUri(uri: string): ParseResult {
  const trimmed = uri.trim();
  const schemeMatch = trimmed.match(/^(rediss?):\/\//);
  if (!schemeMatch) {
    throw new Error('仅支持 redis:// 或 rediss:// 协议');
  }
  const scheme = schemeMatch[1] as RedisScheme;

  let rest = trimmed.slice(schemeMatch[0].length);

  // 分离 query
  let queryString = '';
  const queryIndex = rest.indexOf('?');
  if (queryIndex >= 0) {
    queryString = rest.slice(queryIndex + 1);
    rest = rest.slice(0, queryIndex);
  }

  // 分离 db（路径段）
  let db = '';
  const slashIndex = rest.indexOf('/');
  if (slashIndex >= 0) {
    db = rest.slice(slashIndex + 1);
    rest = rest.slice(0, slashIndex);
  }

  // 分离 userinfo 与主机段
  let userinfo = '';
  let hostSegment = rest;
  const atIndex = rest.lastIndexOf('@');
  if (atIndex >= 0) {
    userinfo = rest.slice(0, atIndex);
    hostSegment = rest.slice(atIndex + 1);
  }

  let username = '';
  let password = '';
  if (userinfo !== '') {
    const colonIndex = userinfo.indexOf(':');
    if (colonIndex >= 0) {
      username = decodeUserinfo(userinfo.slice(0, colonIndex));
      password = decodeUserinfo(userinfo.slice(colonIndex + 1));
    } else {
      password = decodeUserinfo(userinfo);
    }
  }

  const hosts: RedisHost[] = hostSegment
    .split(',')
    .filter((part) => part !== '')
    .map((part) => {
      const colonIndex = part.lastIndexOf(':');
      if (colonIndex >= 0) {
        return {
          id: createHostId(),
          host: part.slice(0, colonIndex),
          port: part.slice(colonIndex + 1),
        };
      }
      return { id: createHostId(), host: part, port: '' };
    });

  const query = queryString
    .split('&')
    .filter((part) => part !== '')
    .map((pair) => {
      const eqIndex = pair.indexOf('=');
      const key = eqIndex >= 0 ? pair.slice(0, eqIndex) : pair;
      const value = eqIndex >= 0 ? pair.slice(eqIndex + 1) : '';
      return {
        id: createQueryId(),
        key: decodeURIComponent(key),
        value: decodeURIComponent(value),
      };
    });

  const config: RedisConfig = { scheme, username, password, hosts, db, query };
  return { config, errors: validateConfig(config) };
}
