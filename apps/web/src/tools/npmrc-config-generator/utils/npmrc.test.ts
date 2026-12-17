import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY } from '../constants';
import {
  DEFAULT_CONFIG,
  NpmrcValidationError,
  generateNpmrc,
  normalizeScope,
  validateNpmrcConfig,
  validateRegistryUrl,
  validateScope,
  type NpmrcConfig,
} from './npmrc';

const createConfig = (overrides: Partial<NpmrcConfig> = {}): NpmrcConfig => ({
  ...DEFAULT_CONFIG,
  scopes: [],
  ...overrides,
});

const issuesFor = (config: NpmrcConfig) => validateNpmrcConfig(config).map((issue) => issue.field);

describe('generateNpmrc 基础 registry 与布尔值', () => {
  it('默认配置生成公共 registry 和三个明确的布尔键', () => {
    const output = generateNpmrc(DEFAULT_CONFIG);

    expect(output).toBe(
      [
        'registry=https://registry.npmjs.org/',
        'save-exact=true',
        'package-lock=true',
        'engine-strict=false',
        '',
      ].join('\n'),
    );
    expect(validateNpmrcConfig(DEFAULT_CONFIG)).toEqual([]);
  });

  it('省略可选字段时使用建议默认值', () => {
    expect(generateNpmrc({})).toContain(`registry=${DEFAULT_REGISTRY}`);
    expect(generateNpmrc({})).toContain('save-exact=true');
    expect(generateNpmrc({})).toContain('package-lock=true');
    expect(generateNpmrc({})).toContain('engine-strict=false');
  });

  it('三个布尔开关均显式输出 true/false，包括 false', () => {
    const output = generateNpmrc(
      createConfig({ saveExact: false, packageLock: false, engineStrict: true }),
    );

    expect(output).toContain('save-exact=false');
    expect(output).toContain('package-lock=false');
    expect(output).toContain('engine-strict=true');
    expect(output).not.toContain('save-exact=true');
    expect(output).not.toContain('package-lock=true');
    expect(output).not.toContain('engine-strict=false');
  });

  it('公共 registry 支持 http、https、端口与路径，并去除首尾空白', () => {
    expect(generateNpmrc(createConfig({ registry: ' https://npm.example.com/ ' }))).toContain(
      'registry=https://npm.example.com/',
    );
    expect(
      generateNpmrc(createConfig({ registry: 'http://127.0.0.1:4873/repository/npm/' })),
    ).toContain('registry=http://127.0.0.1:4873/repository/npm/');
  });
});

describe('generateNpmrc scope registry', () => {
  it('支持多个 scope，自动补 @ 并保持稳定顺序', () => {
    const output = generateNpmrc(
      createConfig({
        scopes: [
          { scope: 'acme', registry: 'https://npm.acme.test/' },
          { scope: '@team-tools', registry: 'https://registry.example.com/team/' },
        ],
      }),
    );
    const lines = output.trimEnd().split('\n');

    expect(lines).toEqual([
      `registry=${DEFAULT_REGISTRY}`,
      '@acme:registry=https://npm.acme.test/',
      '@team-tools:registry=https://registry.example.com/team/',
      'save-exact=true',
      'package-lock=true',
      'engine-strict=false',
    ]);
    expect(normalizeScope('acme')).toBe('@acme');
    expect(normalizeScope('@acme')).toBe('@acme');
  });

  it('scope registry 位于公共 registry 之后、布尔配置之前', () => {
    const lines = generateNpmrc(
      createConfig({ scopes: [{ scope: 'private', registry: 'https://private.test/npm/' }] }),
    )
      .trimEnd()
      .split('\n');

    expect(lines[0]?.startsWith('registry=')).toBe(true);
    expect(lines[1]).toBe('@private:registry=https://private.test/npm/');
    expect(lines[2]).toBe('save-exact=true');
  });
});

describe('URL 校验', () => {
  it('接受合法的 http/https URL', () => {
    expect(validateRegistryUrl('https://registry.npmjs.org/')).toBeNull();
    expect(validateRegistryUrl('http://localhost:4873')).toBeNull();
    expect(validateRegistryUrl('https://npm.example.com/path?q=1')).toBeNull();
  });

  it.each([
    '',
    '   ',
    'not-a-url',
    'ftp://registry.example.com/',
    'file:///tmp/registry',
    'javascript:alert(1)',
    'https://',
    'https://registry.example.com/a b',
  ])('拒绝非法 registry URL：%j', (url) => {
    expect(validateRegistryUrl(url)).not.toBeNull();
  });

  it('同时校验公共 registry 与每个 scope registry，并给出字段位置', () => {
    const fields = issuesFor(
      createConfig({
        registry: 'ftp://bad.example.com/',
        scopes: [
          { scope: 'ok', registry: 'not a url' },
          { scope: 'two', registry: '' },
        ],
      }),
    );

    expect(fields).toContain('registry');
    expect(fields).toContain('scopes[0].registry');
    expect(fields).toContain('scopes[1].registry');
  });
});

describe('scope 校验与去重', () => {
  it('接受带或不带 @ 的合法 scope', () => {
    expect(validateScope('acme')).toBeNull();
    expect(validateScope('@acme')).toBeNull();
    expect(validateScope('@acme.ui-team')).toBeNull();
    expect(validateScope('@acme_utils')).toBeNull();
  });

  it.each([
    '',
    '   ',
    '@',
    '@acme/team',
    'acme\\team',
    '@acme team',
    'acme\tteam',
    '@@acme',
    '@acme@team',
    'acme\r\nregistry=https://evil.test/',
  ])('拒绝非法 scope：%j', (scope) => {
    expect(validateScope(scope)).not.toBeNull();
  });

  it('规范化后重复的 scope 会被拒绝，即使其中一个未写 @', () => {
    const issues = validateNpmrcConfig(
      createConfig({
        scopes: [
          { scope: '@acme', registry: 'https://one.test/' },
          { scope: 'acme', registry: 'https://two.test/' },
        ],
      }),
    );

    expect(issues).toHaveLength(1);
    expect(issues[0]?.field).toBe('scopes[1].scope');
    expect(issues[0]?.message).toContain('@acme');
    expect(issues[0]?.message).toContain('重复');
  });

  it('不同 scope 不因名称相近而误报重复', () => {
    expect(
      validateNpmrcConfig(
        createConfig({
          scopes: [
            { scope: '@acme', registry: 'https://one.test/' },
            { scope: '@acme-tools', registry: 'https://two.test/' },
          ],
        }),
      ),
    ).toEqual([]);
  });
});

describe('CRLF 与换行注入防护', () => {
  it.each([
    'https://registry.example.com/\r\nengine-strict=true',
    'https://registry.example.com/\n//evil/:_authToken=bad',
    'https://registry.example.com/\revil=true',
  ])('拒绝 registry 中的换行注入：%j', (registry) => {
    const issues = validateNpmrcConfig(createConfig({ registry }));
    expect(issues.some((issue) => issue.field === 'registry')).toBe(true);
    expect(() => generateNpmrc(createConfig({ registry }))).toThrow(NpmrcValidationError);
  });

  it.each([
    '@acme\r\nengine-strict=true',
    'acme\n@evil:registry=https://evil.test/',
    '@acme\revil=true',
  ])('拒绝 scope 中的换行注入：%j', (scope) => {
    const withScope = createConfig({
      scopes: [{ scope, registry: 'https://registry.example.com/' }],
    });

    expect(issuesFor(withScope)).toContain('scopes[0].scope');
    expect(() => generateNpmrc(withScope)).toThrow(/换行|空白/);
  });

  it('scope registry 中的 CRLF 不会产生部分成功输出', () => {
    const config = createConfig({
      scopes: [
        {
          scope: 'acme',
          registry: 'https://ok.test/\r\n//evil/:_authToken=bad',
        },
      ],
    });

    expect(issuesFor(config)).toContain('scopes[0].registry');
    expect(() => generateNpmrc(config)).toThrow(NpmrcValidationError);
  });

  it('所有输出行均为单行键值，且以一个换行结尾', () => {
    const output = generateNpmrc(
      createConfig({ scopes: [{ scope: 'acme', registry: 'https://private.test/' }] }),
    );

    expect(output.endsWith('\n')).toBe(true);
    expect(output.endsWith('\n\n')).toBe(false);
    for (const line of output.trimEnd().split('\n')) {
      expect(line).not.toContain('\r');
      expect(line.split('=')).toHaveLength(2);
    }
  });
});

describe('非法输入时生成失败', () => {
  it('抛出的错误保留全部字段问题，不返回误导性配置', () => {
    const config = createConfig({
      registry: 'ftp://bad.test/',
      scopes: [{ scope: 'bad/scope', registry: 'not-a-url' }],
    });

    try {
      generateNpmrc(config);
      throw new Error('expected generateNpmrc to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(NpmrcValidationError);
      const validationError = error as NpmrcValidationError;
      expect(validationError.issues.map((issue) => issue.field)).toEqual([
        'registry',
        'scopes[0].scope',
        'scopes[0].registry',
      ]);
    }
  });
});
