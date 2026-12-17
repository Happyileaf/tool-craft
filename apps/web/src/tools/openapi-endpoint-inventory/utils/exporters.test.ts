import { describe, expect, it } from 'vitest';
import { operationsToCsv, operationsToJson, operationsToMarkdown } from './exporters';
import { parseOpenApiInventory } from './openapi';
import type { InventoryJsonExport, OpenApiInventory } from './types';

const source = {
  openapi: '3.0.3',
  info: { title: 'Export API', version: '2.0.0' },
  paths: {
    '/pets': {
      get: {
        operationId: 'listPets',
        summary: 'List | "all" pets\nSecond line',
        description: 'Returns pets',
        tags: ['pets', 'read'],
        parameters: [
          { name: 'limit', in: 'query', required: false, description: 'Page, size', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'OK, success', content: { 'application/json': {} } },
          400: { description: 'Bad request' },
        },
      },
      post: {
        operationId: 'createPet',
        summary: 'Create pet',
        tags: ['pets', 'write'],
        requestBody: { required: true, content: { 'application/json': {} } },
        responses: { 201: { description: 'Created' } },
      },
    },
    '/health': {
      get: { operationId: 'health', responses: { 503: { description: 'Unavailable' } } },
    },
  },
};

function fixture(): OpenApiInventory {
  const result = parseOpenApiInventory(JSON.stringify(source));
  if (!result.ok) throw new Error(result.error);
  return result.inventory;
}

describe('Markdown 导出', () => {
  it('包含 API 元信息、汇总表和完整参数/请求体/响应明细', () => {
    const inventory = fixture();
    const markdown = operationsToMarkdown(inventory.operations, undefined, inventory);

    expect(markdown).toContain('# OpenAPI Endpoint Inventory');
    expect(markdown).toContain('API: Export API (2.0.0)');
    expect(markdown).toContain('OpenAPI: 3.0.3');
    expect(markdown).toContain('Operations: 3');
    expect(markdown).toContain('| GET | /pets | listPets |');
    expect(markdown).toContain('## GET /pets');
    expect(markdown).toContain('| limit | query | false | integer | Page, size |');
    expect(markdown).toContain('### Request body');
    expect(markdown).toContain('| 200 | OK, success | application/json |');
    expect(markdown).toContain('## POST /pets');
    expect(markdown).toContain('- Content types: application/json');
    expect(markdown.endsWith('\n')).toBe(true);
  });

  it('转义表格竖线并将换行折叠为安全的 Markdown 内容', () => {
    const markdown = operationsToMarkdown(fixture().operations);
    expect(markdown).toContain('List \\| "all" pets<br>Second line');
    expect(markdown).not.toContain('List | "all" pets\n');
  });

  it('只导出筛选后的操作，空结果也有可读占位', () => {
    const markdown = operationsToMarkdown(fixture().operations, { tag: 'write' });
    expect(markdown).toContain('Operations: 1');
    expect(markdown).toContain('createPet');
    expect(markdown).not.toContain('## GET /pets');

    const empty = operationsToMarkdown(fixture().operations, { query: 'does-not-exist' });
    expect(empty).toContain('Operations: 0');
    expect(empty).toContain('No operations match the current filters.');
  });
});

describe('CSV 导出', () => {
  it('输出表头、CRLF 行和操作明细，正确转义逗号与双引号', () => {
    const csv = operationsToCsv(fixture().operations);
    const lines = csv.split('\r\n');

    expect(lines[0]).toBe('method,path,operationId,summary,description,tags,deprecated,parameterCount,parameters,requestBody,responseCodes,responses');
    expect(lines).toHaveLength(4);
    expect(csv).toContain('GET,/pets,listPets,');
    expect(csv).toContain('"List | ""all"" pets\nSecond line"');
    expect(csv).toContain('"limit in=query required=false schema=integer description=Page, size"');
    expect(csv).toContain('200|400');
    expect(csv).toContain('"200: OK, success [application/json]; 400: Bad request"');
    expect(csv).toContain('POST,/pets,createPet');
    expect(csv).toContain('required=true content=application/json');
  });

  it('应用筛选并允许空操作列表仅导出表头', () => {
    const filtered = operationsToCsv(fixture().operations, { method: 'post' });
    expect(filtered.split('\r\n')).toHaveLength(2);
    expect(filtered).toContain('createPet');
    expect(filtered).not.toContain('listPets');

    const empty = operationsToCsv([]);
    expect(empty.split('\r\n')).toHaveLength(1);
    expect(empty.startsWith('method,path,operationId')).toBe(true);
  });
});

describe('JSON 导出', () => {
  it('导出可重新解析的结构化操作、统计、筛选条件和元信息', () => {
    const inventory = fixture();
    const filters = { tag: 'pets', response: '2xx' };
    const json = operationsToJson(inventory.operations, filters, {
      ...inventory,
      exportedAt: '2026-12-18T00:00:00.000Z',
    });
    const exported = JSON.parse(json) as InventoryJsonExport;

    expect(exported.openapi).toBe('3.0.3');
    expect(exported.api).toEqual({ title: 'Export API', version: '2.0.0' });
    expect(exported.exportedAt).toBe('2026-12-18T00:00:00.000Z');
    expect(exported.filters).toEqual({ query: '', method: 'all', tag: 'pets', response: '2xx' });
    expect(exported.operations).toHaveLength(2);
    expect(exported.stats.operations).toBe(2);
    expect(exported.stats.paths).toBe(1);
    expect(exported.stats.responses).toBe(3);
    expect(exported.operations[0]?.parameters[0]).toMatchObject({ name: 'limit', in: 'query' });
  });

  it('无筛选参数时导出全部操作并规范化 filters', () => {
    const exported = JSON.parse(operationsToJson(fixture().operations)) as InventoryJsonExport;
    expect(exported.operations).toHaveLength(3);
    expect(exported.filters).toEqual({ query: '', method: 'all', tag: 'all', response: 'all' });
    expect(exported.exportedAt).toBeUndefined();
  });

  it('筛选无结果时保留零值统计和空 operations', () => {
    const exported = JSON.parse(operationsToJson(fixture().operations, { method: 'delete' })) as InventoryJsonExport;
    expect(exported.operations).toEqual([]);
    expect(exported.stats).toMatchObject({ operations: 0, paths: 0, tags: 0, parameters: 0 });
  });
});
