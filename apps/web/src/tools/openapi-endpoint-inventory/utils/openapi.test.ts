import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAMPLE_INPUT,
  HTTP_METHODS,
  MAX_INPUT_CHARACTERS,
  MAX_PARAMETERS_PER_OPERATION,
  MAX_PATHS,
} from '../constants';
import {
  calculateInventoryStats,
  filterOperations,
  parseOpenApiInventory,
} from './openapi';
import type { OpenApiInventory } from './types';

function document(paths: unknown = {}, overrides: Record<string, unknown> = {}) {
  return {
    openapi: '3.0.3',
    info: { title: 'Pets API', version: '1.0.0' },
    paths,
    ...overrides,
  };
}

function parse(value: unknown) {
  return parseOpenApiInventory(typeof value === 'string' ? value : JSON.stringify(value));
}

function parseSuccess(value: unknown): OpenApiInventory {
  const result = parse(value);
  if (!result.ok) throw new Error(`Expected successful parse, got: ${result.error}`);
  return result.inventory;
}

function parseError(value: unknown): string {
  const result = parse(value);
  if (result.ok) throw new Error('Expected parse failure, got an inventory');
  return result.error;
}

function operation(path = '/pets', method = 'get', extra: Record<string, unknown> = {}) {
  return {
    operationId: `${method}Pets`,
    summary: 'Operation summary',
    responses: { '200': { description: 'OK' } },
    ...extra,
  };
}

describe('parseOpenApiInventory 正常提取', () => {
  it('默认示例可直接解析且没有诊断警告', () => {
    const inventory = parseSuccess(DEFAULT_SAMPLE_INPUT);
    expect(inventory.title).toBe('Bookstore API');
    expect(inventory.operations).toHaveLength(5);
    expect(inventory.warnings).toEqual([]);
    expect(calculateInventoryStats(inventory.operations)).toMatchObject({
      paths: 3,
      tags: 2,
      untagged: 1,
      deprecated: 1,
      withRequestBody: 1,
    });
  });

  it('提取路径、方法、operationId、摘要、标签、参数、请求体和响应', () => {
    const inventory = parseSuccess(document({
      '/pets/{petId}': {
        parameters: [
          { name: 'petId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'X-Tenant', in: 'header', schema: { type: 'string' } },
        ],
        get: operation('/pets/{petId}', 'get', {
          summary: 'Get pet',
          description: 'Returns one pet',
          tags: ['pets', 'pets', ' read '],
          parameters: [
            { name: 'petId', in: 'path', required: false, description: 'Operation override' },
            { name: 'verbose', in: 'query', schema: { type: 'boolean' } },
          ],
          responses: {
            '404': { description: 'Missing' },
            '200': {
              description: 'Pet',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
            },
            default: { description: 'Unexpected' },
          },
        }),
        post: operation('/pets/{petId}', 'post', {
          requestBody: {
            required: true,
            description: 'Pet changes',
            content: { 'application/json': {}, 'application/xml': {} },
          },
          responses: { '201': { description: 'Created' } },
        }),
      },
    }));

    expect(inventory.title).toBe('Pets API');
    expect(inventory.version).toBe('1.0.0');
    expect(inventory.openapi).toBe('3.0.3');
    expect(inventory.operations).toHaveLength(2);

    const get = inventory.operations[0];
    expect(get).toMatchObject({
      id: 'GET /pets/{petId}',
      path: '/pets/{petId}',
      method: 'get',
      operationId: 'getPets',
      summary: 'Get pet',
      description: 'Returns one pet',
      tags: ['pets', 'read'],
      deprecated: false,
    });
    expect(get?.parameters).toHaveLength(3);
    expect(get?.parameters.find((parameter) => parameter.name === 'petId')).toMatchObject({
      in: 'path',
      required: false,
      description: 'Operation override',
      source: 'operation',
    });
    expect(get?.parameters.find((parameter) => parameter.name === 'X-Tenant')).toMatchObject({
      in: 'header',
      required: null,
      schema: 'string',
      source: 'path',
    });
    expect(get?.parameters.find((parameter) => parameter.name === 'verbose')?.schema).toBe('boolean');
    expect(get?.responses.map((response) => response.statusCode)).toEqual(['200', '404', 'default']);
    expect(get?.responses[0]?.contentTypes).toEqual(['application/json']);

    const post = inventory.operations[1];
    expect(post?.requestBody).toMatchObject({
      required: true,
      description: 'Pet changes',
      contentTypes: ['application/json', 'application/xml'],
    });
  });

  it('提取 deprecated、数组 schema、cookie 参数及所有标准 HTTP 方法', () => {
    const pathItem: Record<string, unknown> = {};
    HTTP_METHODS.forEach((method) => {
      pathItem[method] = operation('/methods', method, {
        deprecated: method === 'delete',
        parameters: [{ name: 'session', in: 'cookie', schema: { type: 'array', items: { type: 'string' } } }],
      });
    });
    const inventory = parseSuccess(document({ '/methods': pathItem }));

    expect(inventory.operations.map((item) => item.method)).toEqual(HTTP_METHODS);
    expect(inventory.operations.find((item) => item.method === 'delete')?.deprecated).toBe(true);
    expect(inventory.operations[0]?.parameters[0]?.schema).toBe('array<string>');
    expect(calculateInventoryStats(inventory.operations).methods.trace).toBe(1);
  });

  it('支持 OpenAPI 3.1.0、可空 info.version 和无操作的空 paths', () => {
    const inventory = parseSuccess(document({}, {
      openapi: '3.1.0',
      info: { title: 'Empty', version: '' },
    }));
    expect(inventory.openapi).toBe('3.1.0');
    expect(inventory.operations).toEqual([]);
    expect(inventory.warnings).toEqual([]);
  });

  it('保留本地 $ref 摘要且不解析外部引用', () => {
    const inventory = parseSuccess(document({
      '/pets': {
        $ref: './external-pets.yaml#/paths/~1pets',
        get: operation('/pets', 'get', {
          parameters: [{ $ref: '#/components/parameters/Trace' }],
          requestBody: { $ref: '#/components/requestBodies/PetInput' },
          responses: { '200': { $ref: '#/components/responses/PetResponse' } },
        }),
      },
    }));
    const item = inventory.operations[0];

    expect(item?.parameters[0]).toMatchObject({
      name: 'Trace',
      in: 'reference',
      ref: '#/components/parameters/Trace',
    });
    expect(item?.requestBody?.ref).toBe('#/components/requestBodies/PetInput');
    expect(item?.responses[0]).toMatchObject({
      statusCode: '200',
      ref: '#/components/responses/PetResponse',
    });
    expect(inventory.warnings.join('\n')).toContain('./external-pets.yaml');
  });

  it('忽略扩展和已知非操作路径字段，并对未知路径键给出诊断', () => {
    const inventory = parseSuccess(document({
      '/pets': {
        summary: 'Path summary',
        description: 'Path description',
        servers: [{ url: 'https://example.test' }],
        parameters: [],
        'x-internal': true,
        get: operation(),
        connect: {},
      },
      'x-top-level': {},
    }));

    expect(inventory.operations).toHaveLength(1);
    expect(inventory.warnings).toHaveLength(1);
    expect(inventory.warnings[0]).toContain('connect');
    expect(inventory.warnings[0]).toContain('不是支持的 HTTP 方法');
  });
});

describe('parseOpenApiInventory 诊断与边界', () => {
  it('重复 operationId 和缺失 operationId 不阻断解析，但会给出可读警告', () => {
    const inventory = parseSuccess(document({
      '/a': { get: operation('/a', 'get', { operationId: 'same' }) },
      '/b': { post: operation('/b', 'post', { operationId: 'same' }) },
      '/c': { get: { summary: 'No ID', responses: { '204': { description: 'OK' } } } },
    }));

    expect(inventory.operations).toHaveLength(3);
    expect(inventory.warnings.join('\n')).toContain('重复 operationId "same"');
    expect(inventory.warnings.join('\n')).toContain('GET /a、POST /b');
    expect(inventory.warnings.join('\n')).toContain('1 个操作缺少 operationId');
    expect(calculateInventoryStats(inventory.operations)).toMatchObject({
      missingOperationIds: 1,
      duplicateOperationIds: 1,
    });
  });

  it('可选字段类型异常时跳过或使用安全空值，不抛异常', () => {
    const inventory = parseSuccess(document({
      '/pets': {
        get: {
          operationId: 42,
          summary: null,
          tags: ['ok', 3],
          deprecated: 'yes',
          parameters: [
            null,
            { in: 'query' },
            { name: 'badIn', in: 'body' },
            { name: 'badRequired', in: 'query', required: 'no', schema: [] },
          ],
          requestBody: [],
          responses: { '200': null, '201': { description: 7, content: [] } },
        },
      },
    }));
    const item = inventory.operations[0];

    expect(item?.operationId).toBe('');
    expect(item?.summary).toBe('');
    expect(item?.tags).toEqual(['ok']);
    expect(item?.deprecated).toBe(false);
    expect(item?.parameters).toHaveLength(2);
    expect(item?.parameters[1]?.required).toBeNull();
    expect(item?.requestBody).toBeNull();
    expect(item?.responses[0]).toMatchObject({ statusCode: '200', description: '' });
    expect(item?.responses[1]?.contentTypes).toEqual([]);
    expect(inventory.warnings.length).toBeGreaterThan(5);
  });

  it('缺少 responses 时保留操作并警告', () => {
    const inventory = parseSuccess(document({ '/pets': { get: { operationId: 'x' } } }));
    expect(inventory.operations[0]?.responses).toEqual([]);
    expect(inventory.warnings.join('\n')).toContain('缺少 responses');
  });

  it('对空输入、非法 JSON、根节点和版本给出明确错误', () => {
    expect(parse('').ok).toBe(false);
    expect(parseError('   ')).toContain('请输入');
    expect(parseError('{"openapi":')).toContain('JSON 语法错误');
    expect(parseError('[]')).toContain('根节点必须是 JSON 对象');
    expect(parseError({ info: {}, paths: {} })).toContain('缺少字符串字段 openapi');
    expect(parseError({ swagger: '2.0', paths: {} })).toContain('不支持 Swagger 2.0');
    expect(parseError(document({}, { openapi: '2.0' }))).toContain('仅支持 OpenAPI 3.x');
  });

  it('拒绝 YAML 风格输入并提示先转换', () => {
    expect(parseError('openapi: 3.0.3\npaths: {}')).toContain('YAML 不受支持');
  });

  it('校验 paths、路径项、操作和 parameters 容器结构', () => {
    expect(parse(document()).ok).toBe(true);
    expect(parseError({ openapi: '3.0.3', info: {} })).toContain('缺少 paths');
    expect(parseError(document([]))).toContain('paths 结构错误');
    expect(parseError(document({ pets: {} }))).toContain('必须以 "/" 开头');
    expect(parseError(document({ '/pets': [] }))).toContain('必须是路径项对象');
    expect(parseError(document({ '/pets': { get: null } }))).toContain('必须是操作对象');
    expect(parseError(document({ '/pets': { parameters: {} } }))).toContain('必须是参数数组');
  });

  it('限制输入字符数，允许恰好达到上限的 JSON', () => {
    const valid = JSON.stringify(document({}));
    const exact = valid + ' '.repeat(MAX_INPUT_CHARACTERS - valid.length);
    expect(exact).toHaveLength(MAX_INPUT_CHARACTERS);
    expect(parse(exact).ok).toBe(true);

    const oversized = valid + ' '.repeat(MAX_INPUT_CHARACTERS - valid.length + 1);
    expect(parseError(oversized)).toContain('字符上限');
  });

  it('限制 paths 数量，允许恰好 MAX_PATHS 个空路径项', () => {
    const paths: Record<string, unknown> = {};
    for (let index = 0; index < MAX_PATHS; index += 1) paths[`/${index}`] = {};
    const exact = parse(document(paths));
    expect(exact.ok).toBe(true);
    if (exact.ok) expect(exact.inventory.operations).toHaveLength(0);

    paths[`/${MAX_PATHS}`] = {};
    expect(parseError(document(paths))).toContain('超过 1,000 个上限');
  });

  it('限制单个操作合并后的参数数量', () => {
    const parameters = Array.from({ length: MAX_PARAMETERS_PER_OPERATION }, (_, index) => ({
      name: `q${index}`,
      in: 'query',
    }));
    const exact = parseSuccess(document({ '/pets': { get: operation('/pets', 'get', { parameters }) } }));
    expect(exact.operations[0]?.parameters).toHaveLength(MAX_PARAMETERS_PER_OPERATION);

    const oversized = [...parameters, { name: 'extra', in: 'query' }];
    expect(parseError(document({ '/pets': { get: operation('/pets', 'get', { parameters: oversized }) } }))).toContain('超过 200 个上限');
  });

  it('限制可提取操作总数，防止生成过大清单', () => {
    const paths: Record<string, unknown> = {};
    for (let pathIndex = 0; pathIndex < 501; pathIndex += 1) {
      const pathItem: Record<string, unknown> = {};
      HTTP_METHODS.forEach((method) => {
        pathItem[method] = operation(`/${pathIndex}`, method, { operationId: `${method}${pathIndex}` });
      });
      paths[`/${pathIndex}`] = pathItem;
    }
    expect(parseError(document(paths))).toContain('超过 4,000 个上限');
  });
});

describe('统计与筛选', () => {
  const inventory = parseSuccess(document({
    '/books': {
      get: operation('/books', 'get', {
        operationId: 'listBooks',
        summary: 'List books',
        tags: ['books'],
        parameters: [{ name: 'limit', in: 'query', description: 'Page size' }],
        responses: { '200': { description: 'Books' }, '400': { description: 'Bad query' } },
      }),
      post: operation('/books', 'post', {
        operationId: 'createBook',
        tags: ['books', 'admin'],
        requestBody: { content: { 'application/json': {} } },
        responses: { '201': { description: 'Created' } },
      }),
    },
    '/health': {
      get: operation('/health', 'get', {
        operationId: 'health',
        responses: { '503': { description: 'Unavailable' } },
      }),
    },
  }));

  it('统计路径、标签、参数、请求体、响应和方法分布', () => {
    expect(calculateInventoryStats(inventory.operations)).toMatchObject({
      operations: 3,
      paths: 2,
      tags: 2,
      untagged: 1,
      withRequestBody: 1,
      parameters: 1,
      responses: 4,
      responseCodes: 4,
      methods: { get: 2, post: 1 },
      tagCounts: [{ tag: 'books', count: 2 }, { tag: 'admin', count: 1 }],
    });
  });

  it('支持搜索、方法、标签、无标签和响应码筛选及组合', () => {
    expect(filterOperations(inventory.operations, { query: 'page size' })).toHaveLength(1);
    expect(filterOperations(inventory.operations, { query: 'books list' })).toHaveLength(1);
    expect(filterOperations(inventory.operations, { query: 'application/json' })[0]?.operationId).toBe('createBook');
    expect(filterOperations(inventory.operations, { method: 'post' })).toHaveLength(1);
    expect(filterOperations(inventory.operations, { tag: 'admin' })).toHaveLength(1);
    expect(filterOperations(inventory.operations, { tag: '__untagged__' })[0]?.operationId).toBe('health');
    expect(filterOperations(inventory.operations, { response: '400' })[0]?.operationId).toBe('listBooks');
    expect(filterOperations(inventory.operations, { response: '2xx' })).toHaveLength(2);
    expect(filterOperations(inventory.operations, { response: '5' })[0]?.operationId).toBe('health');
    expect(filterOperations(inventory.operations, { method: 'get', response: '201' })).toHaveLength(0);
  });

  it('空筛选条件返回原顺序的全部操作', () => {
    expect(filterOperations(inventory.operations)).toEqual(inventory.operations);
    expect(filterOperations(inventory.operations, { query: '  ', method: 'all', tag: 'all', response: 'all' })).toEqual(inventory.operations);
  });
});
