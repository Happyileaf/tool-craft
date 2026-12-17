/** 支持提取的 OpenAPI HTTP 方法。 */
export type HttpMethod = 'get' | 'put' | 'post' | 'delete' | 'options' | 'head' | 'patch' | 'trace';

/** 参数位置。 */
export type ParameterLocation = 'path' | 'query' | 'header' | 'cookie';

/** 操作参数的可读摘要。 */
export interface InventoryParameter {
  name: string;
  in: string;
  required: boolean | null;
  description: string;
  schema: string;
  source: 'path' | 'operation';
  ref?: string;
}

/** 请求体摘要。 */
export interface InventoryRequestBody {
  required: boolean | null;
  description: string;
  contentTypes: string[];
  ref?: string;
}

/** 响应摘要。 */
export interface InventoryResponse {
  statusCode: string;
  description: string;
  contentTypes: string[];
  ref?: string;
}

/** 单个路径与方法组成的操作。 */
export interface EndpointOperation {
  id: string;
  path: string;
  method: HttpMethod;
  operationId: string;
  summary: string;
  description: string;
  tags: string[];
  deprecated: boolean;
  parameters: InventoryParameter[];
  requestBody: InventoryRequestBody | null;
  responses: InventoryResponse[];
}

/** 解析后的完整 API 清单。 */
export interface OpenApiInventory {
  title: string;
  version: string;
  openapi: string;
  operations: EndpointOperation[];
  warnings: string[];
}

/** 解析成功或带诊断的失败结果。 */
export type ParseOpenApiResult =
  | { ok: true; inventory: OpenApiInventory }
  | { ok: false; error: string; warnings: string[] };

/** 清单统计，计数均针对传入的操作集合。 */
export interface InventoryStats {
  operations: number;
  paths: number;
  tags: number;
  untagged: number;
  deprecated: number;
  withRequestBody: number;
  parameters: number;
  responses: number;
  responseCodes: number;
  missingOperationIds: number;
  duplicateOperationIds: number;
  methods: Record<HttpMethod, number>;
  tagCounts: Array<{ tag: string; count: number }>;
}

/** 搜索、方法、标签与响应码筛选条件。 */
export interface InventoryFilters {
  query: string;
  method: HttpMethod | 'all';
  tag: string;
  response: string;
}

/** JSON 导出的完整结构。 */
export interface InventoryJsonExport {
  openapi: string;
  api: {
    title: string;
    version: string;
  };
  exportedAt?: string;
  filters?: InventoryFilters;
  stats: InventoryStats;
  operations: EndpointOperation[];
}
