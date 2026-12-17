import type { HttpMethod } from './utils/types';

/** 粘贴文本的最大字符数。 */
export const MAX_INPUT_CHARACTERS = 1_500_000;

/** 上传 JSON 文件的最大字节数。 */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** paths 下允许声明的最大路径数（含扩展字段）。 */
export const MAX_PATHS = 1_000;

/** 单份文档允许提取的最大操作数。 */
export const MAX_OPERATIONS = 4_000;

/** 单个操作允许合并的最大参数数。 */
export const MAX_PARAMETERS_PER_OPERATION = 200;

/** 诊断列表最多保留的明细条数。 */
export const MAX_WARNINGS = 100;

/** 路径项中不属于 HTTP 操作的标准键。 */
export const NON_OPERATION_PATH_KEYS = new Set([
  '$ref',
  'summary',
  'description',
  'servers',
  'parameters',
]);

export const HTTP_METHODS: HttpMethod[] = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
  'head',
  'trace',
];

export const METHOD_COLORS: Record<HttpMethod, string> = {
  get: 'blue',
  post: 'green',
  put: 'orange',
  patch: 'purple',
  delete: 'red',
  options: 'cyan',
  head: 'geekblue',
  trace: 'default',
};

export const EMPTY_FILTERS = {
  query: '',
  method: 'all' as const,
  tag: 'all',
  response: 'all',
};

export const UNTAGGED_FILTER_VALUE = '__untagged__';

/** 注册表与页面初始状态共用的小型 OpenAPI 3.0 示例。 */
export const DEFAULT_SAMPLE_INPUT = `{
  "openapi": "3.0.3",
  "info": { "title": "Bookstore API", "version": "1.2.0" },
  "paths": {
    "/books": {
      "get": {
        "operationId": "listBooks",
        "summary": "List books",
        "tags": ["books"],
        "parameters": [
          { "name": "limit", "in": "query", "required": false, "schema": { "type": "integer", "default": 20 } },
          { "name": "X-Tenant", "in": "header", "schema": { "type": "string" } }
        ],
        "responses": {
          "200": { "description": "A list of books", "content": { "application/json": {} } },
          "400": { "description": "Invalid query" }
        }
      },
      "post": {
        "operationId": "createBook",
        "summary": "Create a book",
        "tags": ["books"],
        "requestBody": {
          "required": true,
          "content": { "application/json": { "schema": { "$ref": "#/components/schemas/BookInput" } } }
        },
        "responses": {
          "201": { "description": "Created", "content": { "application/json": {} } },
          "409": { "description": "Duplicate ISBN" }
        }
      }
    },
    "/books/{bookId}": {
      "parameters": [
        { "name": "bookId", "in": "path", "required": true, "schema": { "type": "string", "format": "uuid" } }
      ],
      "get": {
        "operationId": "getBook",
        "summary": "Get a book by ID",
        "tags": ["books"],
        "responses": {
          "200": { "description": "Book detail", "content": { "application/json": {} } },
          "404": { "description": "Book not found" }
        }
      },
      "delete": {
        "operationId": "deleteBook",
        "summary": "Delete a book",
        "tags": ["books", "admin"],
        "deprecated": true,
        "responses": { "204": { "description": "Deleted" }, "404": { "description": "Book not found" } }
      }
    },
    "/health": {
      "get": {
        "operationId": "healthCheck",
        "summary": "Health check",
        "responses": { "200": { "description": "Healthy" }, "503": { "description": "Unavailable" } }
      }
    }
  }
}`;
