import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, generateHtaccess, validateConfig, type HtaccessConfig } from './generator';

describe('generateHtaccess', () => {
  it('空配置输出空字符串', () => {
    expect(generateHtaccess({})).toBe('');
  });

  it('默认配置生成包含各模块指令与注释分区', () => {
    const out = generateHtaccess(DEFAULT_CONFIG);
    expect(out).toContain('# HTTPS 与 www 规范化');
    expect(out).toContain('RewriteCond %{HTTPS} off');
    expect(out).toContain('ErrorDocument 404 /404.html');
    expect(out).toContain('<IfModule mod_deflate.c>');
    expect(out).toContain('AddOutputFilterByType DEFLATE');
    expect(out).toContain('max-age=31536000');
    expect(out).toContain('Strict-Transport-Security');
    expect(out).toContain('X-Frame-Options "SAMEORIGIN"');
    expect(out).toContain('X-Content-Type-Options "nosniff"');
    expect(out).toContain('Require all denied');
  });

  it('HTTPS 强制与 www 规范化输出正确规则', () => {
    const remove = generateHtaccess({ forceHttps: true, wwwMode: 'remove' });
    expect(remove).toContain('RewriteCond %{HTTP_HOST} ^www\\.(.+)$ [NC]');
    const add = generateHtaccess({ wwwMode: 'add' });
    expect(add).toContain('RewriteCond %{HTTP_HOST} !^www\\. [NC]');
    // off 时不输出 www 规则
    const off = generateHtaccess({ wwwMode: 'off' });
    expect(off).toBe('');
  });

  it('跳转规则区分 301/302 并跳过空白条目', () => {
    const out = generateHtaccess({
      redirects: [
        { from: '^/old$', to: '/new', status: 301 },
        { from: '^/tmp$', to: '/landing', status: 302 },
        { from: '  ', to: '/skip', status: 301 },
      ],
    });
    expect(out).toContain('RewriteRule ^/old$ /new [R=301,L]');
    expect(out).toContain('RewriteRule ^/tmp$ /landing [R=302,L]');
    expect(out).not.toContain('/skip');
  });

  it('缓存规则按扩展名拼装 FilesMatch 且忽略非法规则', () => {
    const out = generateHtaccess({
      cacheRules: [
        { extensions: ['css', 'js'], maxAgeSeconds: 600 },
        { extensions: [], maxAgeSeconds: 10 },
      ],
    });
    expect(out).toContain('\\.(css|js)$');
    expect(out).toContain('max-age=600, public');
  });

  it('安全头仅输出已启用项，CSP 留空不输出', () => {
    const out = generateHtaccess({
      securityHeaders: { hsts: true, xContentTypeOptions: true, contentSecurityPolicy: '   ' },
    });
    expect(out).toContain('Strict-Transport-Security');
    expect(out).toContain('nosniff');
    expect(out).not.toContain('Content-Security-Policy');
    expect(out).not.toContain('X-Frame-Options');
  });
});

describe('validateConfig', () => {
  it('合法配置无问题', () => {
    expect(validateConfig(DEFAULT_CONFIG)).toEqual([]);
  });

  it('报告空跳转、越界错误码与负缓存时长', () => {
    const bad: HtaccessConfig = {
      redirects: [{ from: '', to: '', status: 301 }],
      errorDocuments: [{ code: 300, path: '' }],
      cacheRules: [{ extensions: [], maxAgeSeconds: -1 }],
    };
    const issues = validateConfig(bad);
    const fields = issues.map((i) => i.field);
    expect(fields).toContain('redirects[0].from');
    expect(fields).toContain('errorDocuments[0].code');
    expect(fields).toContain('cacheRules[0].maxAgeSeconds');
  });
});
