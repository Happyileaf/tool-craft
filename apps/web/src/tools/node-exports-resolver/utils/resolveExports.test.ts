import { describe, expect, it } from 'vitest';
import {
  parseExportsInput,
  resolveExports,
  serializeResolutionReport,
  type ResolutionResult,
  type ResolveOptions,
} from './resolveExports';

function resolve(
  exportsValue: unknown,
  subpath = '.',
  mode: ResolveOptions['mode'] = 'import',
  customConditions: string[] = [],
): ResolutionResult {
  return resolveExports(exportsValue, { subpath, mode, customConditions });
}

function expectResolved(result: ResolutionResult, target: string): void {
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.target).toBe(target);
}

describe('parseExportsInput', () => {
  it('parses a direct exports value and preserves key order', () => {
    const parsed = parseExportsInput('{ "default": "./first.js", "import": "./second.mjs" }');
    expect(parsed).toMatchObject({ ok: true, source: 'exports' });
    if (parsed.ok) expect(Object.keys(parsed.value as object)).toEqual(['default', 'import']);
  });

  it('unwraps exports from a complete package.json', () => {
    const parsed = parseExportsInput(
      JSON.stringify({ name: 'demo', version: '1.0.0', exports: { '.': './index.js' } }),
    );
    expect(parsed).toMatchObject({ ok: true, source: 'package-json' });
    if (parsed.ok) expect(parsed.value).toEqual({ '.': './index.js' });

    const minimal = parseExportsInput(JSON.stringify({ exports: { '.': './minimal.js' } }));
    expect(minimal).toMatchObject({ ok: true, source: 'package-json' });
  });

  it('reports empty and malformed JSON explicitly', () => {
    expect(parseExportsInput('')).toMatchObject({ ok: false, code: 'EMPTY_INPUT' });
    expect(parseExportsInput('{')).toMatchObject({ ok: false, code: 'INVALID_JSON' });
  });
});

describe('condition resolution', () => {
  it('uses object key order rather than prioritizing import or default', () => {
    const exportsValue = {
      '.': {
        default: './default.js',
        import: './import.mjs',
      },
    };
    expectResolved(resolve(exportsValue), './default.js');
  });

  it.each([
    ['import' as const, './esm/index.mjs'],
    ['require' as const, './cjs/index.cjs'],
  ])('activates the %s condition', (mode, target) => {
    expectResolved(
      resolve({ '.': { import: './esm/index.mjs', require: './cjs/index.cjs' } }, '.', mode),
      target,
    );
  });

  it('matches custom conditions without reordering object keys', () => {
    const exportsValue = {
      '.': {
        browser: './browser.js',
        development: './development.js',
        default: './default.js',
      },
    };
    expectResolved(resolve(exportsValue, '.', 'import', ['development']), './development.js');
    expectResolved(resolve(exportsValue, '.', 'import', ['browser']), './browser.js');
  });

  it('skips inactive conditions and uses default only when reached', () => {
    const result = resolve({ '.': { browser: './browser.js', default: './default.js' } });
    expectResolved(result, './default.js');
    expect(result.traces.some((step) => step.status === 'skip' && step.message.includes('browser'))).toBe(true);
  });

  it('continues the outer condition when a nested object has no matching condition', () => {
    const result = resolve({
      '.': {
        import: { browser: './browser.mjs' },
        default: './default.js',
      },
    });
    expectResolved(result, './default.js');
  });

  it('reports no matching condition when no enabled branch or default exists', () => {
    const result = resolve({ '.': { browser: './browser.js' } });
    expect(result).toMatchObject({ ok: false, code: 'NO_MATCHING_CONDITION' });
  });

  it('supports a root condition object shorthand', () => {
    expectResolved(resolve({ require: './require.cjs', default: './index.js' }, '.', 'require'), './require.cjs');
  });
});

describe('subpaths and patterns', () => {
  it('supports the root and exact feature subpaths', () => {
    const exportsValue = { '.': './index.js', './feature': './feature.js' };
    expectResolved(resolve(exportsValue), './index.js');
    expectResolved(resolve(exportsValue, './feature'), './feature.js');
  });

  it('rejects subpaths that do not start with ./', () => {
    const result = resolve({ '.': './index.js' }, 'feature');
    expect(result).toMatchObject({ ok: false, code: 'INVALID_SUBPATH' });
  });

  it('reports unknown subpaths', () => {
    const result = resolve({ './feature': './feature.js' }, './missing');
    expect(result).toMatchObject({ ok: false, code: 'UNKNOWN_SUBPATH' });
  });

  it('captures * across slashes and replaces every * in the target', () => {
    const result = resolve({ './features/*.js': './src/*.js' }, './features/auth/session.js');
    expectResolved(result, './src/auth/session.js');
    expect(result).toMatchObject({ capture: 'auth/session', pattern: './features/*.js' });
  });

  it('allows an empty wildcard capture', () => {
    const result = resolve({ './features/*.js': './src/*.js' }, './features/.js');
    expectResolved(result, './src/.js');
    expect(result.capture).toBe('');
  });

  it('gives exact keys priority over patterns', () => {
    const result = resolve(
      { './features/*.js': './wildcard.js', './features/auth.js': './exact.js' },
      './features/auth.js',
    );
    expectResolved(result, './exact.js');
    expect(result.matchedEntry).toBe('./features/auth.js');
  });

  it('chooses the longest pattern prefix and then the longer key', () => {
    const exportsValue = {
      './features/*.js': './general/*.js',
      './features/admin/*.js': './admin/*.js',
    };
    const result = resolve(exportsValue, './features/admin/users.js');
    expectResolved(result, './admin/users.js');
    expect(result.capture).toBe('users');

    const suffixResult = resolve(
      { './features/*': './star/*.js', './features/*.js': './suffix/*.js' },
      './features/auth.js',
    );
    expectResolved(suffixResult, './suffix/auth.js');
  });
});

describe('targets, arrays and null', () => {
  it('validates that string targets begin with ./', () => {
    const result = resolve({ '.': 'dist/index.js' });
    expect(result).toMatchObject({ ok: false, code: 'INVALID_TARGET' });
  });

  it('tries valid array fallbacks in order', () => {
    const result = resolve({ '.': ['wrong.js', './second.js', './third.js'] });
    expectResolved(result, './second.js');
    expect(result.traces.filter((step) => step.kind === 'array')).toHaveLength(2);
  });

  it('continues after unmatched condition objects in an array', () => {
    const result = resolve({
      '.': [{ browser: './browser.js' }, './fallback.js'],
    });
    expectResolved(result, './fallback.js');
  });

  it('continues after null array entries', () => {
    expectResolved(resolve({ '.': [null, './fallback.js'] }), './fallback.js');
  });

  it('blocks an explicitly null export', () => {
    const result = resolve({ './private/*': null }, './private/token.js');
    expect(result).toMatchObject({ ok: false, status: 'blocked', code: 'BLOCKED' });
  });

  it('treats an empty fallback array as no usable export', () => {
    const result = resolve({ '.': [] });
    expect(result).toMatchObject({ ok: false, status: 'blocked', code: 'BLOCKED' });
  });

  it('reports all failed array fallbacks with the last invalid target', () => {
    const result = resolve({ '.': ['first.js', 'second.js'] });
    expect(result).toMatchObject({ ok: false, code: 'ALL_FALLBACKS_FAILED' });
    if (result.ok) throw new Error('Expected all fallbacks to fail');
    expect(result.error).toContain('second.js');
  });

  it('reports exhausted condition-only array fallbacks', () => {
    const result = resolve({ '.': [{ browser: './browser.js' }, { node: undefined }] });
    expect(result).toMatchObject({ ok: false, code: 'ALL_FALLBACKS_FAILED' });
  });

  it('rejects mixed subpath and condition keys', () => {
    const result = resolve({ '.': './index.js', import: './index.mjs' });
    expect(result).toMatchObject({ ok: false, code: 'INVALID_EXPORTS' });
  });
});

describe('report', () => {
  it('serializes the request, capture and every trace step', () => {
    const result = resolve({ './features/*.js': './src/*.js' }, './features/a.js');
    const report = JSON.parse(serializeResolutionReport(result));
    expect(report.target).toBe('./src/a.js');
    expect(report.capture).toBe('a');
    expect(report.traces.length).toBeGreaterThanOrEqual(2);
  });
});
