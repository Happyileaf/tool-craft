import { describe, expect, it } from 'vitest';
import { joinBaseUrl, parseAndResolve, stripJsonComments } from './paths';

const config = `{
  // 本地开发配置
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@app/*": ["src/app/*"],
      "@/*": ["src/*", "generated/*"],
      "@components/button": ["src/legacy/button"],
      "~ui/*": ["src/ui/*"],
    },
  },
}`;

describe('stripJsonComments', () => {
  it('移除注释和尾逗号但保留字符串内容', () => {
    const input = '{"url":"https://x/*y*/","a":1,}';
    expect(JSON.parse(stripJsonComments(input))).toEqual({ url: 'https://x/*y*/', a: 1 });
  });

  it('报告未闭合块注释', () => {
    expect(() => stripJsonComments('{"a":1 /* x')).toThrow('未闭合');
  });
});

describe('joinBaseUrl', () => {
  it('规范化点和上级路径', () => {
    expect(joinBaseUrl('./src', '../components/A')).toBe('components/A');
    expect(joinBaseUrl('/srv/app', 'src/../main.ts')).toBe('/srv/app/main.ts');
    expect(joinBaseUrl('C:\\project', 'src\\index.ts')).toBe('C:/project/src/index.ts');
  });
});

describe('parseAndResolve', () => {
  it('解析 JSONC 并展示多个回退目标', () => {
    const result = parseAndResolve(config, '@/utils/date');
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.best?.pattern).toBe('@/*');
    expect(result.best?.captured).toBe('utils/date');
    expect(result.best?.candidates).toEqual([
      { target: 'src/*', substituted: 'src/utils/date', resolved: 'src/utils/date' },
      { target: 'generated/*', substituted: 'generated/utils/date', resolved: 'generated/utils/date' },
    ]);
  });

  it('精确匹配优先于通配符', () => {
    const result = parseAndResolve(config, '@components/button');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.best?.pattern).toBe('@components/button');
      expect(result.best?.captured).toBeUndefined();
      expect(result.best?.candidates[0].substituted).toBe('src/legacy/button');
    }
  });

  it('较长前缀优先，同前缀时较长后缀优先并列出其他匹配', () => {
    const custom = JSON.stringify({
      baseUrl: '/project',
      paths: {
        '@*': ['short/*'],
        '@app/*': ['app/*'],
        '@app/*.css': ['styles/*.css'],
      },
    });
    const result = parseAndResolve(custom, '@app/theme.css');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.best?.pattern).toBe('@app/*.css');
      expect(result.matches.map((match) => match.pattern)).toEqual([
        '@app/*.css',
        '@app/*',
        '@*',
      ]);
      expect(result.best?.candidates[0].resolved).toBe('/project/styles/theme.css');
    }
  });

  it('无匹配不是配置错误，只给出警告', () => {
    const result = parseAndResolve(config, 'lodash');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.matches).toHaveLength(0);
      expect(result.warnings[0]).toContain('没有 paths');
    }
  });

  it('支持顶层 baseUrl/paths 和缺省 baseUrl 警告', () => {
    const result = parseAndResolve('{"paths":{"#/*":["lib/*"]}}', '#x');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.baseUrl).toBe('.');
      expect(result.warnings.join()).toContain('未配置 baseUrl');
    }
  });

  it.each([
    ['{bad', 'JSON'],
    ['{"compilerOptions":{"paths":[]}}', 'paths 对象'],
    ['{"paths":{"a*b*":["x"]}}', '最多'],
    ['{"paths":{"a":[]}}', '非空字符串数组'],
    ['{"baseUrl":1,"paths":{}}', 'baseUrl'],
  ])('拒绝非法配置 %s', (text, message) => {
    const result = parseAndResolve(text, 'x');
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.error).toContain(message);
  });

  it('空模块说明符返回错误', () => {
    expect(parseAndResolve(config, '  ')).toEqual({ valid: false, error: '请输入待解析的模块说明符' });
  });
});
