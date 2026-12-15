/**
 * Apache .htaccess 配置片段生成、校验与汇总纯函数集合。
 * 覆盖强制 HTTPS、www 规范化、自定义跳转、缓存、安全头、目录选项与错误页等高频场景，
 * 全部为本地字符串模板拼装，不连接任何服务器。
 */

/** 受支持的跳转状态码 */
export type RedirectStatus = 301 | 302;

/** 单条自定义跳转规则 */
export interface RedirectRule {
  /** 行内唯一标识 */
  id: string;
  /** 旧路径，如 /old */
  from: string;
  /** 新路径或 URL，如 /new 或 https://example.com/new */
  to: string;
  /** 状态码 */
  status: RedirectStatus;
}

/** 静态资源缓存条目（MIME 类型 -> 缓存时长描述） */
export interface CacheEntry {
  /** 行内唯一标识 */
  id: string;
  /** MIME 类型，如 text/css */
  mimeType: string;
  /** mod_expires 时长，如 "access plus 1 month" */
  duration: string;
}

/** 基础安全响应头开关集合 */
export interface SecurityHeaderOptions {
  /** 是否启用本片段 */
  enabled: boolean;
  /** X-Content-Type-Options: nosniff */
  contentTypeOptions: boolean;
  /** X-Frame-Options 取值，空表示不输出 */
  frameOptions: 'DENY' | 'SAMEORIGIN' | '';
  /** Referrer-Policy 取值，空表示不输出 */
  referrerPolicy: string;
}

/** 完整的 .htaccess 生成配置 */
export interface HtaccessConfig {
  /** 强制 HTTPS */
  forceHttps: boolean;
  /** www 规范化方向：none 不处理 / add 加 www / remove 去 www */
  wwwMode: 'none' | 'add' | 'remove';
  /** www 规范化使用的域名，wwwMode 非 none 时必填 */
  domain: string;
  /** 自定义跳转规则 */
  redirects: RedirectRule[];
  /** 是否启用静态资源缓存片段 */
  cacheEnabled: boolean;
  /** 缓存条目 */
  cacheEntries: CacheEntry[];
  /** 安全响应头配置 */
  securityHeaders: SecurityHeaderOptions;
  /** 是否关闭目录浏览 */
  disableDirectoryListing: boolean;
  /** 自定义错误页映射（状态码 -> 路径） */
  errorPages: { id: string; code: string; path: string }[];
}

let ruleIdSequence = 0;

/**
 * 生成短 ID
 *
 * @param prefix - ID 前缀
 * @returns 形如 `r-1` 的唯一标识
 */
export function createId(prefix: string): string {
  ruleIdSequence += 1;
  return `${prefix}-${ruleIdSequence}`;
}

/**
 * 创建默认配置（含一组常用缓存与安全头）
 *
 * @returns 带默认值的配置
 */
export function createDefaultConfig(): HtaccessConfig {
  return {
    forceHttps: true,
    wwwMode: 'none',
    domain: '',
    redirects: [
      { id: createId('r'), from: '/old-page', to: '/new-page', status: 301 },
    ],
    cacheEnabled: true,
    cacheEntries: [
      { id: createId('c'), mimeType: 'text/css', duration: 'access plus 1 month' },
      { id: createId('c'), mimeType: 'application/javascript', duration: 'access plus 1 month' },
      { id: createId('c'), mimeType: 'image/jpeg', duration: 'access plus 6 months' },
    ],
    securityHeaders: {
      enabled: true,
      contentTypeOptions: true,
      frameOptions: 'SAMEORIGIN',
      referrerPolicy: 'strict-origin-when-cross-origin',
    },
    disableDirectoryListing: false,
    errorPages: [],
  };
}

/**
 * 校验单条跳转规则
 *
 * @param rule - 跳转规则
 * @returns 错误信息，合法返回 null
 */
export function validateRedirect(rule: RedirectRule): string | null {
  if (rule.from.trim() === '' || rule.to.trim() === '') {
    return '跳转的旧路径与目标不能为空';
  }
  if (!rule.from.trim().startsWith('/')) {
    return `旧路径应以 / 开头：${rule.from}`;
  }
  if (rule.status !== 301 && rule.status !== 302) {
    return `不支持的跳转状态码：${rule.status}`;
  }
  return null;
}

/**
 * 校验完整配置，汇总所有错误
 *
 * @param config - 待校验配置
 * @returns 错误信息数组，空数组表示合法
 */
export function validateConfig(config: HtaccessConfig): string[] {
  const errors: string[] = [];

  if (config.wwwMode !== 'none' && config.domain.trim() === '') {
    errors.push('启用 www 规范化时必须填写域名');
  }
  if (config.domain.trim() !== '' && /[\s/]/.test(config.domain.trim())) {
    errors.push('域名不应包含协议、路径或空白字符');
  }

  config.redirects.forEach((rule) => {
    const error = validateRedirect(rule);
    if (error) {
      errors.push(error);
    }
  });

  if (config.cacheEnabled) {
    config.cacheEntries.forEach((entry) => {
      if (entry.mimeType.trim() === '' || entry.duration.trim() === '') {
        errors.push('缓存条目的 MIME 类型与时长不能为空');
      }
    });
  }

  config.errorPages.forEach((entry) => {
    if (entry.code.trim() === '' || entry.path.trim() === '') {
      errors.push('错误页的状态码与路径不能为空');
    } else if (!/^\d{3}$/.test(entry.code.trim())) {
      errors.push(`错误页状态码应为三位数字：${entry.code}`);
    }
  });

  return errors;
}

/**
 * 生成强制 HTTPS 片段（不含 RewriteEngine 声明，由汇总阶段统一输出）
 *
 * @returns mod_rewrite 片段文本
 */
function renderForceHttps(): string {
  return [
    '# === 强制 HTTPS ===',
    'RewriteCond %{HTTPS} off',
    'RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]',
  ].join('\n');
}

/**
 * 生成 www 规范化片段（不含 RewriteEngine 声明）
 *
 * @param mode - add 加 www / remove 去 www
 * @param domain - 裸域名
 * @returns mod_rewrite 片段文本
 */
function renderWww(mode: 'add' | 'remove', domain: string): string {
  const cleanDomain = domain.trim();
  if (mode === 'add') {
    return [
      '# === 统一到 www ===',
      `RewriteCond %{HTTP_HOST} ^${cleanDomain}$ [NC]`,
      `RewriteRule ^(.*)$ https://www.${cleanDomain}%{REQUEST_URI} [L,R=301]`,
    ].join('\n');
  }
  return [
    '# === 移除 www ===',
    `RewriteCond %{HTTP_HOST} ^www\\.${cleanDomain}$ [NC]`,
    `RewriteRule ^(.*)$ https://${cleanDomain}%{REQUEST_URI} [L,R=301]`,
  ].join('\n');
}

/**
 * 把路径转为 RewriteRule 匹配模式（去掉开头斜杠，允许可选结尾斜杠）
 *
 * @param path - 原始路径
 * @returns 正则模式字符串
 */
function toPattern(path: string): string {
  const trimmed = path.replace(/^\/+/, '').replace(/\/+$/, '');
  return trimmed === '' ? '^$' : `^${trimmed}/?$`;
}

/**
 * 生成自定义跳转片段
 *
 * @param rules - 跳转规则列表
 * @returns mod_rewrite 片段文本
 */
function renderRedirects(rules: RedirectRule[]): string {
  const valid = rules.filter((rule) => validateRedirect(rule) === null);
  if (valid.length === 0) {
    return '';
  }
  const lines = ['# === 自定义 301/302 跳转 ==='];
  valid.forEach((rule) => {
    lines.push(
      `RewriteRule ${toPattern(rule.from)} ${rule.to.trim()} [R=${rule.status},L]`,
    );
  });
  return lines.join('\n');
}

/**
 * 生成静态资源缓存片段
 *
 * @param entries - 缓存条目
 * @returns mod_expires 片段文本
 */
function renderCache(entries: CacheEntry[]): string {
  const valid = entries.filter(
    (entry) => entry.mimeType.trim() !== '' && entry.duration.trim() !== '',
  );
  if (valid.length === 0) {
    return '';
  }
  const lines = ['# === 静态资源缓存（mod_expires） ===', '<IfModule mod_expires.c>', '  ExpiresActive On'];
  valid.forEach((entry) => {
    lines.push(
      `  ExpiresByType ${entry.mimeType.trim()} "${entry.duration.trim()}"`,
    );
  });
  lines.push('</IfModule>');
  return lines.join('\n');
}

/**
 * 生成安全响应头片段
 *
 * @param options - 安全头开关
 * @returns mod_headers 片段文本
 */
function renderSecurityHeaders(options: SecurityHeaderOptions): string {
  if (!options.enabled) {
    return '';
  }
  const lines = ['# === 基础安全响应头（mod_headers） ===', '<IfModule mod_headers.c>'];
  if (options.contentTypeOptions) {
    lines.push('  Header always set X-Content-Type-Options "nosniff"');
  }
  if (options.frameOptions) {
    lines.push(`  Header always set X-Frame-Options "${options.frameOptions}"`);
  }
  if (options.referrerPolicy.trim() !== '') {
    lines.push(
      `  Header always set Referrer-Policy "${options.referrerPolicy.trim()}"`,
    );
  }
  lines.push('</IfModule>');
  return lines.length > 3 ? lines.join('\n') : '';
}

/**
 * 生成目录选项与错误页片段
 *
 * @param config - 完整配置
 * @returns 片段文本，可能含多个小区块
 */
function renderMisc(config: HtaccessConfig): string {
  const blocks: string[] = [];

  if (config.disableDirectoryListing) {
    blocks.push(['# === 关闭目录浏览 ===', 'Options -Indexes'].join('\n'));
  }

  const validErrors = config.errorPages.filter(
    (entry) => /^\d{3}$/.test(entry.code.trim()) && entry.path.trim() !== '',
  );
  if (validErrors.length > 0) {
    const lines = ['# === 自定义错误页 ==='];
    validErrors.forEach((entry) => {
      lines.push(`ErrorDocument ${entry.code.trim()} ${entry.path.trim()}`);
    });
    blocks.push(lines.join('\n'));
  }

  return blocks.join('\n\n');
}

/**
 * 汇总所有启用的片段为完整 .htaccess 文本
 *
 * @param config - 完整配置
 * @returns .htaccess 文本；无任何有效片段时返回空串
 */
export function generateHtaccess(config: HtaccessConfig): string {
  const rewriteBlocks: string[] = [];
  const otherBlocks: string[] = [];

  if (config.forceHttps) {
    rewriteBlocks.push(renderForceHttps());
  }
  if (config.wwwMode !== 'none' && config.domain.trim() !== '') {
    rewriteBlocks.push(renderWww(config.wwwMode, config.domain));
  }
  const redirectBlock = renderRedirects(config.redirects);
  if (redirectBlock) {
    rewriteBlocks.push(redirectBlock);
  }

  // 所有 mod_rewrite 片段合并为一个区块，统一只声明一次 RewriteEngine On
  const blocks: string[] = [];
  if (rewriteBlocks.length > 0) {
    blocks.push(['RewriteEngine On', ...rewriteBlocks].join('\n\n'));
  }

  if (config.cacheEnabled) {
    const cacheBlock = renderCache(config.cacheEntries);
    if (cacheBlock) {
      otherBlocks.push(cacheBlock);
    }
  }
  const securityBlock = renderSecurityHeaders(config.securityHeaders);
  if (securityBlock) {
    otherBlocks.push(securityBlock);
  }
  const miscBlock = renderMisc(config);
  if (miscBlock) {
    otherBlocks.push(miscBlock);
  }

  blocks.push(...otherBlocks);
  return blocks.length > 0 ? `${blocks.join('\n\n')}\n` : '';
}

/**
 * 统计输出中 RewriteEngine On 的出现次数（用于保证重写类只声明一次的展示校验）
 *
 * @param text - .htaccess 文本
 * @returns 出现次数
 */
export function countRewriteEngine(text: string): number {
  return text.match(/^RewriteEngine On$/gm)?.length ?? 0;
}
