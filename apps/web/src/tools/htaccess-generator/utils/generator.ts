/**
 * .htaccess 配置片段生成（纯字符串拼装，固定输入 -> 稳定输出）。
 * 仅在浏览器本地运行，不依赖任何服务端或第三方库。
 */

export interface HtaccessRedirect {
  /** 来源路径（正则或精确路径） */
  from: string;
  /** 目标 URL/路径 */
  to: string;
  /** 301 永久 / 302 临时 */
  status: 301 | 302;
}

export interface CacheRule {
  /** 扩展名列表，如 ['jpg','png','css'] */
  extensions: string[];
  /** 缓存时长（秒） */
  maxAgeSeconds: number;
}

export interface SecurityHeaders {
  hsts?: boolean;
  xFrameOptions?: 'DENY' | 'SAMEORIGIN' | '';
  xContentTypeOptions?: boolean;
  referrerPolicy?: string;
  /** Content-Security-Policy 原文，留空则不输出 */
  contentSecurityPolicy?: string;
}

export interface HtaccessConfig {
  forceHttps?: boolean;
  /** www 规范化：remove 去 www / add 加 www / off 不处理 */
  wwwMode?: 'remove' | 'add' | 'off';
  redirects?: HtaccessRedirect[];
  errorDocuments?: Array<{ code: number; path: string }>;
  gzip?: boolean;
  cacheRules?: CacheRule[];
  securityHeaders?: SecurityHeaders;
  /** 拒绝访问的文件名（glob 片段） */
  denyFiles?: string[];
}

export interface ValidationIssue {
  field: string;
  message: string;
}

const section = (title: string, body: string): string => `# ${title}\n${body}\n`;

/** 校验配置，返回问题列表（空数组表示通过） */
export function validateConfig(config: HtaccessConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const [idx, rule] of (config.redirects ?? []).entries()) {
    if (!rule.from.trim()) issues.push({ field: `redirects[${idx}].from`, message: '跳转来源不能为空' });
    if (!rule.to.trim()) issues.push({ field: `redirects[${idx}].to`, message: '跳转目标不能为空' });
  }
  for (const [idx, doc] of (config.errorDocuments ?? []).entries()) {
    if (!doc.path.trim()) issues.push({ field: `errorDocuments[${idx}].path`, message: '错误文档路径不能为空' });
    if (doc.code < 400 || doc.code > 599) {
      issues.push({ field: `errorDocuments[${idx}].code`, message: 'HTTP 错误码需在 400–599 之间' });
    }
  }
  for (const [idx, rule] of (config.cacheRules ?? []).entries()) {
    if (rule.extensions.length === 0) {
      issues.push({ field: `cacheRules[${idx}].extensions`, message: '至少配置一个扩展名' });
    }
    if (rule.maxAgeSeconds < 0) {
      issues.push({ field: `cacheRules[${idx}].maxAgeSeconds`, message: '缓存时长不能为负数' });
    }
  }
  return issues;
}

function buildHttpsAndWww(config: HtaccessConfig): string {
  const lines: string[] = ['RewriteEngine On'];
  if (config.forceHttps) {
    lines.push('RewriteCond %{HTTPS} off');
    lines.push('RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]');
  }
  if (config.wwwMode === 'remove') {
    lines.push('RewriteCond %{HTTP_HOST} ^www\\.(.+)$ [NC]');
    lines.push('RewriteRule ^(.*)$ https://%1/$1 [R=301,L]');
  } else if (config.wwwMode === 'add') {
    lines.push('RewriteCond %{HTTP_HOST} !^www\\. [NC]');
    lines.push('RewriteRule ^(.*)$ https://www.%{HTTP_HOST}/$1 [R=301,L]');
  }
  return section('HTTPS 与 www 规范化', lines.join('\n'));
}

function buildRedirects(redirects: HtaccessRedirect[]): string {
  const lines = ['RewriteEngine On'];
  for (const rule of redirects) {
    if (!rule.from.trim() || !rule.to.trim()) continue;
    const flag = rule.status === 301 ? 'R=301,L' : 'R=302,L';
    lines.push(`RewriteRule ${rule.from} ${rule.to} [${flag}]`);
  }
  return section('页面跳转规则', lines.join('\n'));
}

function buildErrorDocuments(docs: NonNullable<HtaccessConfig['errorDocuments']>): string {
  const lines = docs
    .filter((d) => d.path.trim() && d.code >= 400 && d.code <= 599)
    .map((d) => `ErrorDocument ${d.code} ${d.path}`);
  return section('自定义错误文档', lines.join('\n'));
}

function buildGzip(): string {
  const types = [
    'text/html', 'text/plain', 'text/css', 'text/javascript',
    'application/javascript', 'application/json', 'application/xml',
    'image/svg+xml', 'font/ttf', 'font/woff', 'font/woff2',
  ];
  const lines = [
    '<IfModule mod_deflate.c>',
    '  AddOutputFilterByType DEFLATE ' + types.join(' '),
    '</IfModule>',
  ];
  return section('Gzip 压缩 (mod_deflate)', lines.join('\n'));
}

function buildCache(rules: CacheRule[]): string {
  const blocks: string[] = ['<IfModule mod_expires.c>', '  ExpiresActive On'];
  for (const rule of rules) {
    const exts = rule.extensions.filter(Boolean);
    if (exts.length === 0 || rule.maxAgeSeconds < 0) continue;
    const pattern = exts.map((e) => e.replace(/^\./, '').toLowerCase()).join('|');
    blocks.push('  <FilesMatch "\\.(' + pattern + ')$">');
    blocks.push(`    Header set Cache-Control "max-age=${rule.maxAgeSeconds}, public"`);
    blocks.push('  </FilesMatch>');
  }
  blocks.push('</IfModule>');
  return section('浏览器缓存 (mod_expires)', blocks.join('\n'));
}

function buildSecurityHeaders(headers: SecurityHeaders): string {
  const lines: string[] = ['<IfModule mod_headers.c>'];
  if (headers.hsts) {
    lines.push('  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"');
  }
  if (headers.xFrameOptions) {
    lines.push(`  Header always set X-Frame-Options "${headers.xFrameOptions}"`);
  }
  if (headers.xContentTypeOptions) {
    lines.push('  Header always set X-Content-Type-Options "nosniff"');
  }
  if (headers.referrerPolicy) {
    lines.push(`  Header always set Referrer-Policy "${headers.referrerPolicy}"`);
  }
  if (headers.contentSecurityPolicy?.trim()) {
    lines.push(`  Header always set Content-Security-Policy "${headers.contentSecurityPolicy.trim()}"`);
  }
  lines.push('</IfModule>');
  return section('安全响应头 (mod_headers)', lines.join('\n'));
}

function buildDenyFiles(files: string[]): string {
  const valid = files.filter((f) => f.trim());
  const blocks = valid.map(
    (f) => `<FilesMatch "${f.trim()}">\n  Require all denied\n</FilesMatch>`,
  );
  return section('访问控制', blocks.join('\n'));
}

/** 生成完整 .htaccess 文本；空配置返回空字符串 */
export function generateHtaccess(config: HtaccessConfig): string {
  const sections: string[] = [];

  if (config.forceHttps || config.wwwMode && config.wwwMode !== 'off') {
    sections.push(buildHttpsAndWww(config));
  }
  if ((config.redirects ?? []).some((r) => r.from.trim() && r.to.trim())) {
    sections.push(buildRedirects(config.redirects ?? []));
  }
  if ((config.errorDocuments ?? []).some((d) => d.path.trim() && d.code >= 400 && d.code <= 599)) {
    sections.push(buildErrorDocuments(config.errorDocuments ?? []));
  }
  if (config.gzip) sections.push(buildGzip());
  if ((config.cacheRules ?? []).some((r) => r.extensions.length > 0 && r.maxAgeSeconds >= 0)) {
    sections.push(buildCache(config.cacheRules ?? []));
  }
  const sh = config.securityHeaders;
  if (
    sh &&
    (sh.hsts || sh.xFrameOptions || sh.xContentTypeOptions ||
      sh.referrerPolicy || sh.contentSecurityPolicy?.trim())
  ) {
    sections.push(buildSecurityHeaders(sh));
  }
  if ((config.denyFiles ?? []).some((f) => f.trim())) {
    sections.push(buildDenyFiles(config.denyFiles ?? []));
  }

  return sections.join('\n').replace(/\n+$/, '\n');
}

/** 默认配置，便于 UI 初始化 */
export const DEFAULT_CONFIG: HtaccessConfig = {
  forceHttps: true,
  wwwMode: 'off',
  redirects: [],
  errorDocuments: [{ code: 404, path: '/404.html' }],
  gzip: true,
  cacheRules: [
    { extensions: ['css', 'js'], maxAgeSeconds: 31536000 },
    { extensions: ['jpg', 'png', 'gif', 'webp'], maxAgeSeconds: 2592000 },
  ],
  securityHeaders: {
    hsts: true,
    xFrameOptions: 'SAMEORIGIN',
    xContentTypeOptions: true,
    referrerPolicy: 'strict-origin-when-cross-origin',
    contentSecurityPolicy: '',
  },
  denyFiles: ['.env', '.htaccess'],
};
