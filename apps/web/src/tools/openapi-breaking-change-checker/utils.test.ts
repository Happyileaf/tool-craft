import { describe, expect, it } from 'vitest';
import {
  analyzeOpenApiTexts,
  filterFindings,
  LIMITED_SCOPE_NOTE,
} from './diff';
import { parseOpenApiText } from './parser';
import { reportToJson, reportToMarkdown } from './export';
import {
  DEFAULT_NEW_OPENAPI,
  DEFAULT_OLD_OPENAPI,
  OPENAPI_BREAKING_CHANGE_DEFAULT_SAMPLE,
} from './constants';
import type { AnalysisSuccess, ChangeReport, ParameterLocation } from './types';

type TestDocument = {
  openapi: string;
  info?: Record<string, unknown>;
  paths: Record<string, unknown>;
  components?: Record<string, unknown>;
};

function document(
  paths: Record<string, unknown>,
  components?: Record<string, unknown>,
): TestDocument {
  return {
    openapi: '3.0.3',
    info: { title: 'Test API', version: '1.0.0' },
    paths,
    ...(components ? { components } : {}),
  };
}

function operation(parameters?: unknown[], extra: Record<string, unknown> = {}) {
  return {
    responses: { '200': { description: 'OK' } },
    ...(parameters ? { parameters } : {}),
    ...extra,
  };
}

function parameter(
  name: string,
  location: ParameterLocation,
  required?: boolean,
  extra: Record<string, unknown> = {},
) {
  return {
    name,
    in: location,
    ...(required === undefined ? {} : { required }),
    schema: { type: 'string' },
    ...extra,
  };
}

function analyze(oldDocument: unknown, newDocument: unknown): AnalysisSuccess['report'] {
  const outcome = analyzeOpenApiTexts({
    oldText: typeof oldDocument === 'string' ? oldDocument : JSON.stringify(oldDocument),
    newText: typeof newDocument === 'string' ? newDocument : JSON.stringify(newDocument),
  });
  if (!outcome.ok) {
    throw new Error(JSON.stringify(outcome.errors));
  }
  return outcome.report;
}

function analyzeFailure(oldDocument: unknown, newDocument: unknown) {
  const outcome = analyzeOpenApiTexts({
    oldText: typeof oldDocument === 'string' ? oldDocument : JSON.stringify(oldDocument),
    newText: typeof newDocument === 'string' ? newDocument : JSON.stringify(newDocument),
  });
  if (outcome.ok) {
    throw new Error('Expected analysis to fail');
  }
  return outcome.errors;
}

function onlyFinding(report: ChangeReport) {
  expect(report.findings).toHaveLength(1);
  const finding = report.findings[0];
  if (!finding) {
    throw new Error('Expected one finding');
  }
  return finding;
}

describe('endpoint removal', () => {
  it('distinguishes path and method and ignores added endpoints or methods', () => {
    const report = analyze(
      document({
        '/pets': {
          get: operation(),
          post: operation(),
        },
        '/gone': { delete: operation() },
      }),
      document({
        '/pets': { post: operation() },
        '/new': { get: operation() },
      }),
    );

    expect(report.findings.map((finding) => finding.type)).toEqual([
      'endpoint-removed',
      'endpoint-removed',
    ]);
    expect(report.findings.find((finding) => finding.path === '/pets')).toMatchObject({
      method: 'GET',
      path: '/pets',
      parameterName: null,
      parameterIn: null,
      oldRequired: null,
      newRequired: null,
    });
    expect(report.summary).toMatchObject({
      oldEndpoints: 3,
      newEndpoints: 2,
      retainedEndpoints: 1,
      endpointsRemoved: 2,
      breakingChanges: 2,
    });
  });

  it('reports only endpoint removal, not parameter changes on a removed operation', () => {
    const report = analyze(
      document({
        '/gone': {
          get: operation([parameter('old', 'query', false)]),
        },
      }),
      document({}),
    );

    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.type).toBe('endpoint-removed');
  });

  it('does not report newly added operations even when they require parameters', () => {
    const report = analyze(
      document({}),
      document({
        '/added': {
          post: operation([parameter('token', 'header', true)]),
        },
      }),
    );

    expect(report.findings).toEqual([]);
    expect(report.summary.newEndpoints).toBe(1);
  });
});

describe('required parameter changes', () => {
  it('reports newly required query parameters and ignores new optional parameters', () => {
    const report = analyze(
      document({ '/pets': { get: operation() } }),
      document({
        '/pets': {
          get: operation([
            parameter('owner', 'query', true),
            parameter('cursor', 'query', false),
            parameter('anonymous', 'query'),
          ]),
        },
      }),
    );

    const finding = onlyFinding(report);
    expect(finding).toMatchObject({
      type: 'parameter-added-required',
      path: '/pets',
      method: 'GET',
      parameterName: 'owner',
      parameterIn: 'query',
      oldRequired: null,
      newRequired: true,
      before: null,
    });
    expect(finding.after).toMatchObject({ name: 'owner', in: 'query', required: true });
  });

  it.each([
    ['query', false],
    ['header', false],
    ['cookie', undefined],
  ] as const)('reports optional/omitted to required for %s parameters', (location, oldRequired) => {
    const report = analyze(
      document({
        '/pets': { get: operation([parameter('session', location, oldRequired)]) },
      }),
      document({
        '/pets': { get: operation([parameter('session', location, true)]) },
      }),
    );

    const finding = onlyFinding(report);
    expect(finding).toMatchObject({
      type: 'parameter-became-required',
      parameterName: 'session',
      parameterIn: location,
      oldRequired: false,
      newRequired: true,
    });
    expect(finding.before).toMatchObject({ name: 'session', in: location });
    expect(finding.after).toMatchObject({ required: true });
  });

  it('treats name and location as identity and supports all four locations', () => {
    const report = analyze(
      document({
        '/things/{id}': {
          get: operation([
            parameter('token', 'query', false),
            parameter('token', 'header', false),
          ]),
        },
      }),
      document({
        '/things/{id}': {
          get: operation([
            parameter('token', 'query', true),
            parameter('token', 'header', true),
            parameter('token', 'cookie', true),
            parameter('id', 'path', true),
          ]),
        },
      }),
    );

    expect(report.findings).toHaveLength(4);
    const identities = report.findings.map((finding) => ({
      type: finding.type,
      location: finding.parameterIn,
      name: finding.parameterName,
    }));
    expect(identities).toEqual(
      expect.arrayContaining([
        { type: 'parameter-added-required', location: 'cookie', name: 'token' },
        { type: 'parameter-became-required', location: 'header', name: 'token' },
        { type: 'parameter-added-required', location: 'path', name: 'id' },
        { type: 'parameter-became-required', location: 'query', name: 'token' },
      ]),
    );
  });

  it('does not report unchanged required parameters, newly optional parameters, or type-only changes', () => {
    const report = analyze(
      document({
        '/pets': {
          get: operation([
            parameter('required', 'query', true),
            parameter('relaxed', 'header', true),
            parameter('typed', 'query', false),
          ]),
        },
      }),
      document({
        '/pets': {
          get: operation([
            parameter('required', 'query', true),
            parameter('relaxed', 'header', false),
            parameter('typed', 'query', false, { schema: { type: 'integer' } }),
          ]),
        },
      }),
    );

    expect(report.findings).toEqual([]);
  });

  it('merges path-level parameters and lets operation-level entries override by name + in', () => {
    const oldPath = {
      parameters: [parameter('tenant', 'header', false)],
      get: operation([parameter('request', 'query', false)]),
    };
    const newPath = {
      parameters: [parameter('tenant', 'header', true)],
      get: operation([
        parameter('request', 'query', true),
        parameter('tenant', 'header', false),
      ]),
    };
    const report = analyze(document({ '/pets': oldPath }), document({ '/pets': newPath }));

    const finding = onlyFinding(report);
    expect(finding).toMatchObject({
      type: 'parameter-became-required',
      parameterName: 'request',
      parameterIn: 'query',
    });
  });
});

describe('local references', () => {
  it('resolves parameter and path-item local references and retains their sources', () => {
    const components = {
      parameters: {
        Tenant: parameter('X-Tenant', 'header', false),
      },
      pathItems: {
        Pets: {
          get: operation([{ $ref: '#/components/parameters/Tenant' }]),
        },
      },
    };
    const newComponents = {
      parameters: {
        Tenant: parameter('X-Tenant', 'header', true),
      },
      pathItems: components.pathItems,
    };
    const report = analyze(
      document({ '/pets': { $ref: '#/components/pathItems/Pets' } }, components),
      document({ '/pets': { $ref: '#/components/pathItems/Pets' } }, newComponents),
    );

    const finding = onlyFinding(report);
    expect(finding).toMatchObject({
      type: 'parameter-became-required',
      parameterName: 'X-Tenant',
      parameterIn: 'header',
      beforeSource: '#/components/parameters/Tenant',
      afterSource: '#/components/parameters/Tenant',
    });
  });

  it('decodes JSON Pointer segments and rejects external or missing references explicitly', () => {
    const escaped = document(
      {
        '/pets': {
          get: operation([{ $ref: '#/components/parameters/A~1B' }]),
        },
      },
      {
        parameters: {
          'A/B': parameter('tenant', 'header', true),
        },
      },
    );
    expect(() => parseOpenApiText(JSON.stringify(escaped))).not.toThrow();

    const external = document({
      '/pets': {
        get: operation([{ $ref: 'https://example.com/parameters.json#/Tenant' }]),
      },
    });
    const errors = analyzeFailure(external, external);
    expect(errors.old).toContain('仅支持同文件局部引用');
    expect(errors.new).toContain('仅支持同文件局部引用');

    const missing = document({
      '/pets': { get: operation([{ $ref: '#/components/parameters/Missing' }]) },
    });
    expect(analyzeFailure(missing, missing).old).toContain('引用无法解析');
  });

  it('rejects circular local references instead of incorrectly reporting no changes', () => {
    const circular = document(
      {
        '/pets': {
          get: operation([{ $ref: '#/components/parameters/A' }]),
        },
      },
      {
        parameters: { A: { $ref: '#/components/parameters/A' } },
      },
    );

    expect(analyzeFailure(circular, circular).old).toContain('循环 $ref');
  });
});

describe('invalid input and duplicates', () => {
  it('handles malformed JSON, non-object documents, unsupported versions, and missing paths', () => {
    expect(analyzeFailure('{bad json', '{}').old).toContain('JSON 语法错误');
    expect(analyzeFailure('[]', '{}').old).toContain('顶层必须是 JSON 对象');
    expect(analyzeFailure({ swagger: '2.0', paths: {} }, {}).old).toContain('仅支持 OpenAPI 3.x');
    expect(analyzeFailure({ openapi: '3.1.0' }, {}).old).toContain('缺少 paths');
    expect(analyzeFailure({ openapi: '3.1.0', paths: [] }, {}).old).toContain('paths 必须是对象');
  });

  it('distinguishes blank sides without comparing partial input', () => {
    const outcome = analyzeOpenApiTexts({ oldText: '', newText: '{}' });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.errors.old).toContain('请输入旧版');
      expect(outcome.errors.new).toContain('OpenAPI 3.x');
    }
  });

  it('rejects duplicate name + in within one parameter list', () => {
    const duplicate = document({
      '/pets': {
        get: operation([
          parameter('tenant', 'header', false),
          parameter('tenant', 'header', true),
        ]),
      },
    });
    const errors = analyzeFailure(duplicate, duplicate);
    expect(errors.old).toContain('重复参数');
    expect(errors.old).toContain('header tenant');
  });

  it('validates parameter required values and mandatory path required semantics', () => {
    const badRequired = document({
      '/pets': { get: operation([parameter('limit', 'query', 'yes' as unknown as boolean)]) },
    });
    expect(analyzeFailure(badRequired, badRequired).old).toContain('required 必须是布尔值');

    const badPath = document({
      '/pets/{petId}': {
        get: operation([parameter('petId', 'path', false)]),
      },
    });
    expect(analyzeFailure(badPath, badPath).old).toContain('路径参数 petId 必须设置 required: true');
  });
});

describe('filtering and exports', () => {
  function reportWithThreeFindings() {
    return analyze(
      document({
        '/pets': { get: operation() },
        '/gone': { delete: operation() },
      }),
      document({
        '/pets': {
          get: operation([
            parameter('owner', 'query', true),
            parameter('X-Tenant', 'header', true),
          ]),
        },
      }),
    );
  }

  it('filters by change type and searches path, method, name, and location', () => {
    const report = reportWithThreeFindings();
    expect(filterFindings(report.findings, 'endpoint-removed', '')).toHaveLength(1);
    expect(filterFindings(report.findings, 'all', 'x-tenant').map((item) => item.parameterName)).toEqual([
      'X-Tenant',
    ]);
    expect(filterFindings(report.findings, 'all', 'DELETE /gone')).toHaveLength(1);
    expect(filterFindings(report.findings, 'parameter-added-required', 'cookie')).toEqual([]);
  });

  it('exports complete JSON with scope, summary, identity, and definitions', () => {
    const report = reportWithThreeFindings();
    const exported = reportToJson(report);
    const parsed = JSON.parse(exported) as ChangeReport;

    expect(parsed).toEqual(report);
    expect(parsed.scope.note).toBe(LIMITED_SCOPE_NOTE);
    expect(parsed.scope.note).toContain('未覆盖其他兼容规则，不等于完全兼容');
    expect(parsed.findings).toHaveLength(3);
  });

  it('exports Markdown with the limitation, endpoint, parameter location/name, and old/new snapshots', () => {
    const markdown = reportToMarkdown(reportWithThreeFindings());

    expect(markdown).toContain(LIMITED_SCOPE_NOTE);
    expect(markdown).toContain('未覆盖其他兼容规则，不等于完全兼容');
    expect(markdown).toContain('DELETE `/gone`');
    expect(markdown).toContain('query `owner`');
    expect(markdown).toContain('header `X-Tenant`');
    expect(markdown).toContain('**旧版定义**');
    expect(markdown).toContain('**新版定义**');
    expect(markdown).toContain('"required": true');
    expect(markdown).toContain('不覆盖请求体、响应、类型、枚举、认证、服务器');
  });

  it('keeps no-finding exports explicit that compatibility is not proven', () => {
    const report = analyze(document({}), document({}));
    expect(report.findings).toEqual([]);
    expect(reportToMarkdown(report)).toContain('在本次限定的两类规则下未发现变更');
    expect(reportToJson(report)).toContain('不等于完全兼容');
  });
});

describe('sample', () => {
  it('provides a valid old sample and a new sample covering all three finding types', () => {
    expect(OPENAPI_BREAKING_CHANGE_DEFAULT_SAMPLE).toBe(DEFAULT_OLD_OPENAPI);
    const report = analyze(DEFAULT_OLD_OPENAPI, DEFAULT_NEW_OPENAPI);

    expect(report.summary.endpointsRemoved).toBe(1);
    expect(report.summary.parametersAddedRequired).toBe(1);
    expect(report.summary.parametersBecameRequired).toBe(2);
    expect(report.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'endpoint-removed', path: '/pets/{petId}', method: 'DELETE' }),
        expect.objectContaining({ type: 'parameter-added-required', parameterName: 'owner' }),
        expect.objectContaining({ parameterName: 'limit', parameterIn: 'query' }),
        expect.objectContaining({ parameterName: 'X-Tenant-Id', parameterIn: 'header' }),
      ]),
    );
  });
});
