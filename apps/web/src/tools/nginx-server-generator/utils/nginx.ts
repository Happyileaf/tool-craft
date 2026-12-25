/**
 * nginx server 配置生成器的纯函数逻辑：表单状态校验与配置文本拼装，不触碰 DOM / React。
 * 方向为单向生成，不做完整 nginx 语法解析。
 */

/** 反向代理配置 */
export interface ProxyConfig {
  /** 是否启用 */
  enabled: boolean;
  /** location 路径，如 /api/ */
  location: string;
  /** proxy_pass 目标，如 http://127.0.0.1:3000 */
  target: string;
  /** 透传常见代理头 */
  passHost: boolean;
  realIp: boolean;
  forwardedFor: boolean;
  forwardedProto: boolean;
}

/** 静态站点配置 */
export interface StaticConfig {
  /** 是否启用 */
  enabled: boolean;
  /** 站点根目录，如 /usr/share/nginx/html */
  root: string;
  /** 默认首页，如 index.html */
  index: string;
  /** 静态资源缓存时长（如 30d），空串表示不输出 expires */
  expires: string;
}

/** HTTPS 配置 */
export interface HttpsConfig {
  /** 是否监听 443 并配置证书 */
  enabled: boolean;
  /** 证书文件路径 */
  certificate: string;
  /** 私钥文件路径 */
  certificateKey: string;
  /** 是否同时输出 80 → 443 跳转 server 块 */
  redirectHttp: boolean;
}

/** gzip 配置 */
export interface GzipConfig {
  enabled: boolean;
  /** 压缩类型文本（空格分隔的 MIME） */
  types: string;
  /** 最小压缩长度（字节） */
  minLength: number;
}

/** nginx server 生成器完整状态 */
export interface NginxState {
  /** 监听端口（HTTP 主 server） */
  port: number;
  /** server_name 列表（空格分隔存储为字符串） */
  serverNames: string;
  https: HttpsConfig;
  proxy: ProxyConfig;
  staticSite: StaticConfig;
  gzip: GzipConfig;
}

/** 生成结果 */
export interface NginxBuildResult {
  /** 完整配置文本（可能含 HTTP 跳转块 + 主 server 块） */
  config: string;
  /** 阻断性校验错误 */
  errors: string[];
  /** 非阻断提示 */
  warnings: string[];
}

/** 端口上下限 */
export const MIN_PORT = 1;
export const MAX_PORT = 65535;

/** 合法 server_name 片段（域名 / localhost / 通配符域名 / 下划线占位） */
const SERVER_NAME_PATTERN = /^(\*\.)?[a-zA-Z0-9_]([a-zA-Z0-9_.-]*[a-zA-Z0-9_])?$/;

/** 合法 location 路径：以 / 开头 */
const LOCATION_PATTERN = /^\/\S*$/;

/** 合法 proxy_pass：http(s)://host(:port)(/path)? */
const PROXY_PASS_PATTERN = /^https?:\/\/[^\s/]+(:\d{1,5})?(\/[^\s]*)?$/;

/** 常见静态资源扩展名缓存时长允许值，如 7d / 12h / 30m / max / off */
const EXPIRES_PATTERN = /^(off|max|\d+[smhd]|\d+)$/;

/**
 * 创建默认状态：80 端口、localhost、启用反代到本地 3000、静态目录与 gzip
 *
 * @returns 默认 nginx 状态
 */
export function createDefaultState(): NginxState {
  return {
    port: 80,
    serverNames: 'example.com www.example.com',
    https: {
      enabled: false,
      certificate: '/etc/nginx/ssl/example.com.pem',
      certificateKey: '/etc/nginx/ssl/example.com.key',
      redirectHttp: true,
    },
    proxy: {
      enabled: true,
      location: '/api/',
      target: 'http://127.0.0.1:3000',
      passHost: true,
      realIp: true,
      forwardedFor: true,
      forwardedProto: true,
    },
    staticSite: {
      enabled: true,
      root: '/usr/share/nginx/html',
      index: 'index.html',
      expires: '30d',
    },
    gzip: {
      enabled: true,
      types: 'text/plain text/css application/json application/javascript text/xml application/xml image/svg+xml',
      minLength: 1024,
    },
  };
}

/**
 * 解析 server_name 字符串为去重后的合法名称列表
 *
 * @param raw 原始字符串
 * @returns 名称列表与非法 token
 */
export function parseServerNames(raw: string): { names: string[]; invalid: string[] } {
  const tokens = raw.split(/\s+/).filter(Boolean);
  const names: string[] = [];
  const invalid: string[] = [];
  tokens.forEach((token) => {
    if (SERVER_NAME_PATTERN.test(token) && !names.includes(token)) {
      names.push(token);
    } else if (!SERVER_NAME_PATTERN.test(token)) {
      invalid.push(token);
    }
  });
  return { names, invalid };
}

/**
 * 校验状态，返回错误与警告（不阻断草稿输出）
 *
 * @param state 当前状态
 * @returns 错误与警告
 */
export function validateState(state: NginxState): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isInteger(state.port) || state.port < MIN_PORT || state.port > MAX_PORT) {
    errors.push(`监听端口必须是 ${MIN_PORT}–${MAX_PORT} 之间的整数。`);
  }

  const { invalid } = parseServerNames(state.serverNames);
  if (invalid.length > 0) {
    errors.push(`server_name 中存在不合法条目：${invalid.join('、')}。`);
  }
  if (state.serverNames.trim() === '') {
    warnings.push('未填写 server_name，将以默认服务器方式响应所有 Host。');
  }

  if (state.https.enabled) {
    if (state.https.certificate.trim() === '') {
      errors.push('启用 HTTPS 时必须填写 ssl_certificate 证书路径。');
    }
    if (state.https.certificateKey.trim() === '') {
      errors.push('启用 HTTPS 时必须填写 ssl_certificate_key 私钥路径。');
    }
  }

  if (state.proxy.enabled) {
    if (!LOCATION_PATTERN.test(state.proxy.location.trim())) {
      errors.push('反向代理 location 必须是以 / 开头的路径，例如 /api/。');
    }
    if (!PROXY_PASS_PATTERN.test(state.proxy.target.trim())) {
      errors.push('proxy_pass 必须是合法的 http(s)://主机[:端口] 地址。');
    }
  }

  if (state.staticSite.enabled) {
    if (state.staticSite.root.trim() === '') {
      errors.push('启用静态站点时必须填写 root 目录。');
    }
    if (state.staticSite.index.trim() === '') {
      warnings.push('未填写 index，将不输出 index 指令。');
    }
    if (state.staticSite.expires.trim() !== '' && !EXPIRES_PATTERN.test(state.staticSite.expires.trim())) {
      errors.push('expires 仅接受 off、max 或如 30d / 12h / 3600 的时长。');
    }
  }

  if (state.gzip.enabled && state.gzip.minLength < 0) {
    errors.push('gzip_min_length 不能为负数。');
  }

  if (!state.proxy.enabled && !state.staticSite.enabled) {
    warnings.push('反向代理与静态站点均未启用，生成的 server 块可能缺少实际内容。');
  }

  return { errors, warnings };
}

/**
 * 构造 80 → 443 跳转 server 块
 *
 * @param names server_name 列表
 * @returns server 块文本
 */
function buildRedirectBlock(names: string[]): string {
  const nameLine = names.length > 0 ? `    server_name ${names.join(' ')};` : '    server_name _;';
  return [
    'server {',
    '    listen 80;',
    nameLine,
    '',
    '    # 将所有 HTTP 请求永久重定向到 HTTPS',
    '    location / {',
    '        return 301 https://$host$request_uri;',
    '    }',
    '}',
  ].join('\n');
}

/**
 * 由状态生成 nginx 配置文本
 *
 * @param state 当前状态
 * @returns 配置、错误与警告
 */
export function buildNginxConfig(state: NginxState): NginxBuildResult {
  const { errors, warnings } = validateState(state);
  const { names } = parseServerNames(state.serverNames);

  const blocks: string[] = [];

  if (state.https.enabled && state.https.redirectHttp) {
    blocks.push(buildRedirectBlock(names));
  }

  const serverLines: string[] = ['server {'];

  if (state.https.enabled) {
    serverLines.push('    listen 443 ssl;');
    serverLines.push('    http2 on;');
  } else {
    serverLines.push(`    listen ${state.port};`);
  }
  serverLines.push(names.length > 0 ? `    server_name ${names.join(' ')};` : '    server_name _;');

  if (state.https.enabled) {
    serverLines.push('');
    serverLines.push(`    ssl_certificate ${state.https.certificate.trim()};`);
    serverLines.push(`    ssl_certificate_key ${state.https.certificateKey.trim()};`);
    serverLines.push('    ssl_protocols TLSv1.2 TLSv1.3;');
  }

  if (state.gzip.enabled) {
    serverLines.push('');
    serverLines.push('    gzip on;');
    serverLines.push(`    gzip_min_length ${Math.max(0, Math.round(state.gzip.minLength))};`);
    const types = state.gzip.types.trim();
    if (types !== '') {
      serverLines.push(`    gzip_types ${types};`);
    }
  }

  if (state.staticSite.enabled) {
    serverLines.push('');
    serverLines.push(`    root ${state.staticSite.root.trim()};`);
    if (state.staticSite.index.trim() !== '') {
      serverLines.push(`    index ${state.staticSite.index.trim()};`);
    }
    const expires = state.staticSite.expires.trim();
    if (expires !== '' && EXPIRES_PATTERN.test(expires)) {
      serverLines.push('');
      serverLines.push('    # 静态资源缓存');
      serverLines.push('    location ~* \\.(?:css|js|jpg|jpeg|png|gif|ico|svg|woff2?)$ {');
      serverLines.push(`        expires ${expires};`);
      serverLines.push('        add_header Cache-Control "public";');
      serverLines.push('    }');
    }
  }

  if (state.proxy.enabled) {
    const location = state.proxy.location.trim() || '/';
    serverLines.push('');
    serverLines.push(`    location ${location} {`);
    serverLines.push(`        proxy_pass ${state.proxy.target.trim()};`);
    if (state.proxy.passHost) {
      serverLines.push('        proxy_set_header Host $host;');
    }
    if (state.proxy.realIp) {
      serverLines.push('        proxy_set_header X-Real-IP $remote_addr;');
    }
    if (state.proxy.forwardedFor) {
      serverLines.push('        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;');
    }
    if (state.proxy.forwardedProto) {
      serverLines.push('        proxy_set_header X-Forwarded-Proto $scheme;');
    }
    serverLines.push('    }');
  }

  serverLines.push('}');
  blocks.push(serverLines.join('\n'));

  return { config: blocks.join('\n\n'), errors, warnings };
}
