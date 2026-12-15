import { describe, it, expect } from 'vitest';
import {
  countRewriteEngine,
  createDefaultConfig,
  createId,
  generateHtaccess,
  validateConfig,
  validateRedirect,
  type HtaccessConfig,
  type RedirectRule,
} from './htaccess';

/** 基于默认配置覆盖字段，避免无关片段干扰单测 */
function makeConfig(overrides: Partial<HtaccessConfig> = {}): HtaccessConfig {
  return {
    ...createDefaultConfig(),
    forceHttps: false,
    wwwMode: 'none',
    redirects: [],
    cacheEnabled: false,
    securityHeaders: {
      enabled: false,
      contentTypeOptions: false,
      frameOptions: '',
      referrerPolicy: '',
    },
    disableDirectoryListing: false,
    errorPages: [],
    ...overrides,
  };
}

function makeRedirect(overrides: Partial<RedirectRule> = {}): RedirectRule {
  return { id: createId('r'), from: '/old', to: '/new', status: 301, ...overrides };
}

describe('validateRedirect / validateConfig 校验', () => {
  it('合法跳转通过', () => {
    expect(validateRedirect(makeRedirect())).toBeNull();
  });

  it('空路径与缺少斜杠报错', () => {
    expect(validateRedirect(makeRedirect({ from: '' }))).not.toBeNull();
    expect(validateRedirect(makeRedirect({ from: 'old' }))).not.toBeNull();
    expect(validateRedirect(makeRedirect({ status: 307 as 301 }))).not.toBeNull();
  });

  it('www 规范化缺域名报错', () => {
    const errors = validateConfig(makeConfig({ wwwMode: 'add', domain: '' }));
    expect(errors.some((e) => e.includes('域名'))).toBe(true);
  });

  it('域名含路径或空白报错', () => {
    const errors = validateConfig(
      makeConfig({ wwwMode: 'add', domain: 'example.com/path' }),
    );
    expect(errors.some((e) => e.includes('域名'))).toBe(true);
  });

  it('错误页状态码必须为三位数字', () => {
    const errors = validateConfig(
      makeConfig({ errorPages: [{ id: 'e1', code: '40', path: '/404.html' }] }),
    );
    expect(errors.some((e) => e.includes('三位数字'))).toBe(true);
  });
});

describe('generateHtaccess 片段生成', () => {
  it('强制 HTTPS 输出标准重写规则', () => {
    const output = generateHtaccess(makeConfig({ forceHttps: true }));
    expect(output).toContain('RewriteEngine On');
    expect(output).toContain('RewriteCond %{HTTPS} off');
    expect(output).toContain(
      'RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]',
    );
  });

  it('加 www 规范化使用填写的域名', () => {
    const output = generateHtaccess(
      makeConfig({ wwwMode: 'add', domain: 'example.com' }),
    );
    expect(output).toContain('RewriteCond %{HTTP_HOST} ^example.com$ [NC]');
    expect(output).toContain(
      'RewriteRule ^(.*)$ https://www.example.com%{REQUEST_URI} [L,R=301]',
    );
  });

  it('去 www 规范化输出反向规则', () => {
    const output = generateHtaccess(
      makeConfig({ wwwMode: 'remove', domain: 'example.com' }),
    );
    expect(output).toContain('^www\\.example.com$');
    expect(output).toContain('https://example.com%{REQUEST_URI}');
  });

  it('自定义 301 跳转规则', () => {
    const output = generateHtaccess(
      makeConfig({ redirects: [makeRedirect({ from: '/old', to: '/new', status: 301 })] }),
    );
    expect(output).toContain('RewriteRule ^old/?$ /new [R=301,L]');
  });

  it('缓存片段带 IfModule 与 ExpiresByType', () => {
    const output = generateHtaccess(
      makeConfig({
        cacheEnabled: true,
        cacheEntries: [
          { id: 'c1', mimeType: 'text/css', duration: 'access plus 1 month' },
        ],
      }),
    );
    expect(output).toContain('<IfModule mod_expires.c>');
    expect(output).toContain('ExpiresByType text/css "access plus 1 month"');
    expect(output).toContain('</IfModule>');
  });

  it('安全头片段被 mod_headers 包裹', () => {
    const output = generateHtaccess(
      makeConfig({
        securityHeaders: {
          enabled: true,
          contentTypeOptions: true,
          frameOptions: 'SAMEORIGIN',
          referrerPolicy: 'no-referrer',
        },
      }),
    );
    expect(output).toContain('<IfModule mod_headers.c>');
    expect(output).toContain('X-Content-Type-Options "nosniff"');
    expect(output).toContain('X-Frame-Options "SAMEORIGIN"');
    expect(output).toContain('Referrer-Policy "no-referrer"');
  });

  it('目录浏览与错误页', () => {
    const output = generateHtaccess(
      makeConfig({
        disableDirectoryListing: true,
        errorPages: [{ id: 'e1', code: '404', path: '/404.html' }],
      }),
    );
    expect(output).toContain('Options -Indexes');
    expect(output).toContain('ErrorDocument 404 /404.html');
  });

  it('多片段累加且重写引擎只声明一次', () => {
    const output = generateHtaccess(
      makeConfig({
        forceHttps: true,
        wwwMode: 'add',
        domain: 'example.com',
        redirects: [makeRedirect()],
      }),
    );
    expect(countRewriteEngine(output)).toBe(1);
    expect(output).toContain('# === 强制 HTTPS ===');
    expect(output).toContain('# === 统一到 www ===');
    expect(output).toContain('# === 自定义 301/302 跳转 ===');
  });

  it('无有效片段时返回空串', () => {
    expect(generateHtaccess(makeConfig())).toBe('');
  });
});
