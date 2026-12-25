import { describe, expect, it } from 'vitest';
import {
  buildNginxConfig,
  createDefaultState,
  parseServerNames,
  validateState,
} from './nginx';

describe('parseServerNames', () => {
  it('拆分、去重合法名称', () => {
    const result = parseServerNames('example.com www.example.com example.com');
    expect(result.names).toEqual(['example.com', 'www.example.com']);
    expect(result.invalid).toEqual([]);
  });

  it('支持通配符与下划线占位并报告非法条目', () => {
    const result = parseServerNames('*.example.com _ bad! -bad');
    expect(result.names).toEqual(['*.example.com', '_']);
    expect(result.invalid).toEqual(['bad!', '-bad']);
  });
});

describe('validateState', () => {
  it('默认状态无错误', () => {
    const { errors } = validateState(createDefaultState());
    expect(errors).toEqual([]);
  });

  it('端口越界报错', () => {
    const state = createDefaultState();
    state.port = 70000;
    expect(validateState(state).errors.some((e) => e.includes('端口'))).toBe(true);
  });

  it('HTTPS 开启但缺证书时报错', () => {
    const state = createDefaultState();
    state.https.enabled = true;
    state.https.certificate = '  ';
    state.https.certificateKey = '';
    const errors = validateState(state).errors;
    expect(errors.some((e) => e.includes('ssl_certificate '))).toBe(true);
    expect(errors.some((e) => e.includes('ssl_certificate_key'))).toBe(true);
  });

  it('非法代理地址与 location 报错', () => {
    const state = createDefaultState();
    state.proxy.location = 'api';
    state.proxy.target = 'ftp://x';
    const errors = validateState(state).errors;
    expect(errors.some((e) => e.includes('location'))).toBe(true);
    expect(errors.some((e) => e.includes('proxy_pass'))).toBe(true);
  });

  it('非法 expires 报错而合法值通过', () => {
    const state = createDefaultState();
    state.staticSite.expires = 'abc';
    expect(validateState(state).errors.some((e) => e.includes('expires'))).toBe(true);
    state.staticSite.expires = '12h';
    expect(validateState(state).errors).toEqual([]);
  });
});

describe('buildNginxConfig', () => {
  it('默认状态生成结构完整的 server 块', () => {
    const { config, errors } = buildNginxConfig(createDefaultState());
    expect(errors).toEqual([]);
    expect(config.startsWith('server {')).toBe(true);
    expect(config).toContain('    listen 80;');
    expect(config).toContain('    server_name example.com www.example.com;');
    expect(config).toContain('    root /usr/share/nginx/html;');
    expect(config).toContain('    index index.html;');
    expect(config).toContain('    location /api/ {');
    expect(config).toContain('        proxy_pass http://127.0.0.1:3000;');
    expect(config).toContain('        proxy_set_header Host $host;');
    expect(config).toContain('        proxy_set_header X-Real-IP $remote_addr;');
    expect(config).toContain('        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;');
    expect(config).toContain('        proxy_set_header X-Forwarded-Proto $scheme;');
    expect(config).toContain('    gzip on;');
    expect(config).toMatch(/\n}\s*$/);
  });

  it('关闭的能力不输出对应块', () => {
    const state = createDefaultState();
    state.proxy.enabled = false;
    state.staticSite.enabled = false;
    state.gzip.enabled = false;
    const { config } = buildNginxConfig(state);
    expect(config).not.toContain('location /api/');
    expect(config).not.toContain('root ');
    expect(config).not.toContain('gzip on');
    expect(config).toContain('listen 80;');
  });

  it('HTTPS 模式输出 443/ssl 与 80 跳转块', () => {
    const state = createDefaultState();
    state.https.enabled = true;
    const { config } = buildNginxConfig(state);
    expect(config).toContain('listen 443 ssl;');
    expect(config).toContain('http2 on;');
    expect(config).toContain('ssl_certificate /etc/nginx/ssl/example.com.pem;');
    expect(config).toContain('ssl_protocols TLSv1.2 TLSv1.3;');
    expect(config).toContain('return 301 https://$host$request_uri;');
    // 跳转块在前，主块在后
    expect(config.indexOf('return 301')).toBeLessThan(config.indexOf('listen 443 ssl'));
  });

  it('可关闭 HTTP→HTTPS 跳转块', () => {
    const state = createDefaultState();
    state.https.enabled = true;
    state.https.redirectHttp = false;
    const { config } = buildNginxConfig(state);
    expect(config).not.toContain('return 301');
    expect(config).not.toContain('listen 80;');
  });

  it('静态缓存输出资源正则 location 与 expires', () => {
    const { config } = buildNginxConfig(createDefaultState());
    expect(config).toContain('location ~* \\.(?:css|js');
    expect(config).toContain('expires 30d;');
    expect(config).toContain('add_header Cache-Control "public";');
  });
});
