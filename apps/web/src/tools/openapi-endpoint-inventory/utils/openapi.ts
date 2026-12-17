import {
  HTTP_METHODS,
  MAX_INPUT_CHARACTERS,
  MAX_OPERATIONS,
  MAX_PARAMETERS_PER_OPERATION,
  MAX_PATHS,
  MAX_WARNINGS,
  NON_OPERATION_PATH_KEYS,
  UNTAGGED_FILTER_VALUE,
} from '../constants';
import type {
  EndpointOperation,
  HttpMethod,
  InventoryFilters,
  InventoryParameter,
  InventoryRequestBody,
  InventoryResponse,
  InventoryStats,
  OpenApiInventory,
  ParseOpenApiResult,
} from './types';

type UnknownRecord = Record<string, unknown>;

class OpenApiInputError extends Error {}

class Diagnostics {
  private messages: string[] = [];

  private omitted = 0;

  warn(message: string) {
    if (this.messages.length < MAX_WARNINGS) {
      this.messages.push(message);
    } else {
      this.omitted += 1;
    }
  }

  flush(): string[] {
    if (this.omitted > 0) {
      this.messages.push(`另有 ${this.omitted} 条诊断因数量过多未展开，请修正文档中的同类问题。`);
      this.omitted = 0;
    }
    return [...this.messages];
  }
}

function fail(message: string): never {
  throw new OpenApiInputError(message);
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown, label: string, diagnostics: Diagnostics): UnknownRecord | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    diagnostics.warn(`${label} 应为对象，已忽略该字段。`);
    return undefined;
  }
  return value;
}

function textValue(value: unknown, label: string, diagnostics: Diagnostics): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') {
    diagnostics.warn(`${label} 应为字符串，已按空值处理。`);
    return '';
  }
  return value;
}

function locationLabel(path: string, method?: string): string {
  return method ? `paths["${path}"].${method}` : `paths["${path}"]`;
}

function refName(ref: string): string {
  const last = ref.split('/').pop() ?? ref;
  return last.replace(/~1/g, '/').replace(/~0/g, '~');
}

function schemaText(value: unknown, diagnostics: Diagnostics, label: string, depth = 0): string {
  if (value === undefined) return '';
  if (!isRecord(value)) {
    diagnostics.warn(`${label}.schema 应为对象，已忽略 schema。`);
    return '';
  }
  if (depth > 2) return '…';
  if (typeof value.$ref === 'string' && value.$ref.trim()) {
    return `$ref: ${value.$ref}`;
  }

  let base = '';
  if (typeof value.type === 'string') {
    base = value.type;
  } else if (Array.isArray(value.type)) {
    base = value.type.filter((item): item is string => typeof item === 'string').join(' | ');
  }

  if (base === 'array' && isRecord(value.items)) {
    const itemType = schemaText(value.items, diagnostics, label, depth + 1);
    if (itemType) base = `array<${itemType.replace('$ref: ', '')}>`;
  } else if (!base && isRecord(value.properties)) {
    base = 'object';
  }

  if (typeof value.format === 'string' && value.format) {
    base = base ? `${base} (${value.format})` : value.format;
  }
  return base;
}

function parseParameters(
  value: unknown,
  label: string,
  source: InventoryParameter['source'],
  diagnostics: Diagnostics,
): InventoryParameter[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    fail(`${label} 必须是参数数组；请检查 parameters 的层级和 JSON 括号。`);
  }
  if (value.length > MAX_PARAMETERS_PER_OPERATION) {
    fail(`${label} 包含 ${value.length} 个参数，超过 ${MAX_PARAMETERS_PER_OPERATION} 个上限。`);
  }

  const parameters: InventoryParameter[] = [];
  value.forEach((entry, index) => {
    const itemLabel = `${label}[${index}]`;
    if (!isRecord(entry)) {
      diagnostics.warn(`${itemLabel} 应为参数对象，已跳过。`);
      return;
    }

    if (typeof entry.$ref === 'string' && entry.$ref.trim()) {
      const ref = entry.$ref;
      parameters.push({
        name: refName(ref),
        in: 'reference',
        required: null,
        description: '',
        schema: '',
        source,
        ref,
      });
      return;
    }

    if (typeof entry.name !== 'string' || !entry.name.trim()) {
      diagnostics.warn(`${itemLabel} 缺少非空字符串 name，已跳过。`);
      return;
    }
    if (typeof entry.in !== 'string' || !entry.in.trim()) {
      diagnostics.warn(`${itemLabel}（${entry.name}）缺少字符串 in，已跳过。`);
      return;
    }
    if (!['path', 'query', 'header', 'cookie'].includes(entry.in)) {
      diagnostics.warn(`${itemLabel}（${entry.name}）的参数位置 "${entry.in}" 不属于 path/query/header/cookie，仍保留以供检查。`);
    }
    if (entry.required !== undefined && typeof entry.required !== 'boolean') {
      diagnostics.warn(`${itemLabel}（${entry.name}）的 required 应为布尔值，已标记为未知。`);
    }

    parameters.push({
      name: entry.name,
      in: entry.in,
      required: typeof entry.required === 'boolean' ? entry.required : null,
      description: textValue(entry.description, `${itemLabel}.description`, diagnostics),
      schema: schemaText(entry.schema, diagnostics, itemLabel),
      source,
    });
  });
  return parameters;
}

function parseContentTypes(
  value: unknown,
  label: string,
  diagnostics: Diagnostics,
): string[] {
  if (value === undefined) return [];
  if (!isRecord(value)) {
    diagnostics.warn(`${label} 应为 media type 对象，已按无内容处理。`);
    return [];
  }
  return Object.keys(value);
}

function parseRequestBody(
  value: unknown,
  label: string,
  diagnostics: Diagnostics,
): InventoryRequestBody | null {
  if (value === undefined) return null;
  const body = asRecord(value, label, diagnostics);
  if (!body) return null;

  const ref = typeof body.$ref === 'string' ? body.$ref : undefined;
  if (body.required !== undefined && typeof body.required !== 'boolean') {
    diagnostics.warn(`${label}.required 应为布尔值，已标记为未知。`);
  }
  return {
    required: typeof body.required === 'boolean' ? body.required : null,
    description: textValue(body.description, `${label}.description`, diagnostics),
    contentTypes: parseContentTypes(body.content, `${label}.content`, diagnostics),
    ...(ref ? { ref } : {}),
  };
}

function parseResponses(
  value: unknown,
  label: string,
  diagnostics: Diagnostics,
): InventoryResponse[] {
  if (value === undefined) {
    diagnostics.warn(`${label} 缺少 responses 对象；该操作仍会列入清单，但响应信息为空。`);
    return [];
  }
  if (!isRecord(value)) {
    diagnostics.warn(`${label} 应为响应对象，已按空响应处理。`);
    return [];
  }

  const responses: InventoryResponse[] = Object.entries(value).map(([statusCode, rawResponse]) => {
    const responseLabel = `${label}["${statusCode}"]`;
    if (!isRecord(rawResponse)) {
      diagnostics.warn(`${responseLabel} 应为响应对象，已保留状态码并跳过详情。`);
      return { statusCode, description: '', contentTypes: [] };
    }
    const ref = typeof rawResponse.$ref === 'string' ? rawResponse.$ref : undefined;
    return {
      statusCode,
      description: textValue(rawResponse.description, `${responseLabel}.description`, diagnostics),
      contentTypes: parseContentTypes(rawResponse.content, `${responseLabel}.content`, diagnostics),
      ...(ref ? { ref } : {}),
    };
  });

  return responses.sort((a, b) => {
    const aDefault = a.statusCode.toLowerCase() === 'default';
    const bDefault = b.statusCode.toLowerCase() === 'default';
    if (aDefault !== bDefault) return aDefault ? 1 : -1;
    const aNumber = /^\d{3}$/.test(a.statusCode);
    const bNumber = /^\d{3}$/.test(b.statusCode);
    if (aNumber && bNumber) return Number(a.statusCode) - Number(b.statusCode);
    return a.statusCode.localeCompare(b.statusCode);
  });
}

function parseTags(value: unknown, label: string, diagnostics: Diagnostics): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    diagnostics.warn(`${label}.tags 应为字符串数组，已按无标签处理。`);
    return [];
  }
  const tags = new Set<string>();
  value.forEach((tag, index) => {
    if (typeof tag !== 'string') {
      diagnostics.warn(`${label}.tags[${index}] 应为字符串，已跳过。`);
      return;
    }
    const trimmed = tag.trim();
    if (trimmed) tags.add(trimmed);
  });
  return [...tags];
}

/**
 * 解析单文件 OpenAPI 3.x JSON。仅提取当前文档中的字段，不解析或拉取外部 $ref。
 */
export function parseOpenApiInventory(input: string): ParseOpenApiResult {
  const diagnostics = new Diagnostics();
  let parsed: unknown;

  if (typeof input !== 'string') {
    return { ok: false, error: '输入必须是 OpenAPI JSON 文本。', warnings: [] };
  }
  if (!input.trim()) {
    return { ok: false, error: '请输入 OpenAPI 3.x JSON 后再解析。', warnings: [] };
  }
  if (input.length > MAX_INPUT_CHARACTERS) {
    return {
      ok: false,
      error: `输入为 ${input.length.toLocaleString()} 个字符，超过 ${MAX_INPUT_CHARACTERS.toLocaleString()} 字符上限。请拆分文档或移除无关示例后重试。`,
      warnings: [],
    };
  }

  try {
    parsed = JSON.parse(input.replace(/^\uFEFF/, ''));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `JSON 语法错误：${detail}。请检查逗号、引号和括号；YAML 不受支持，请先转换为 JSON。`,
      warnings: [],
    };
  }

  try {
    if (!isRecord(parsed)) {
      fail('OpenAPI 文档根节点必须是 JSON 对象，不能是数组、字符串或 null。');
    }

    if (typeof parsed.openapi !== 'string' || !parsed.openapi.trim()) {
      if (parsed.swagger !== undefined) {
        fail('检测到 Swagger 文档。本工具仅支持 OpenAPI 3.x，不支持 Swagger 2.0；请先升级并转换为 OpenAPI 3.x JSON。');
      }
      fail('缺少字符串字段 openapi。仅支持单文件 OpenAPI 3.x JSON，不支持 YAML。');
    }
    const openapi = parsed.openapi.trim();
    if (!/^3\.\d+(?:\.\d+)?(?:[-+][0-9A-Za-z.-]+)?$/.test(openapi)) {
      fail(`不支持 openapi 版本 "${openapi}"。仅支持 OpenAPI 3.x（例如 3.0.3、3.1.0），不支持 OpenAPI 2.0 或其他主版本。`);
    }

    let title = '未命名 API';
    let apiVersion = '';
    if (parsed.info === undefined) {
      diagnostics.warn('缺少 info 对象；已使用默认 API 名称，端点提取仍继续。');
    } else if (!isRecord(parsed.info)) {
      diagnostics.warn('info 应为对象；已使用默认 API 名称和空版本号。');
    } else {
      if (typeof parsed.info.title === 'string' && parsed.info.title.trim()) {
        title = parsed.info.title.trim();
      } else {
        diagnostics.warn('info.title 应为非空字符串，已使用默认 API 名称。');
      }
      if (typeof parsed.info.version === 'string') {
        apiVersion = parsed.info.version;
      } else {
        diagnostics.warn('info.version 应为字符串，已按空版本号处理。');
      }
    }

    if (parsed.paths === undefined) {
      fail('缺少 paths 对象。OpenAPI 3.x 文档必须包含 paths，且其结构应为“路径 → 路径项 → HTTP 操作”。');
    }
    if (!isRecord(parsed.paths)) {
      fail('paths 结构错误：paths 必须是对象，不能是数组、字符串或 null。正确示例：{"/pets":{"get":{...}}}。');
    }
    const pathKeys = Object.keys(parsed.paths);
    if (pathKeys.length > MAX_PATHS) {
      fail(`paths 包含 ${pathKeys.length} 个键，超过 ${MAX_PATHS.toLocaleString()} 个上限。请按服务或版本拆分文档。`);
    }

    const operations: EndpointOperation[] = [];
    const operationIds = new Map<string, string[]>();

    for (const path of pathKeys) {
      if (path.startsWith('x-')) continue;
      if (!path.startsWith('/')) {
        fail(`paths 中的 "${path}" 不是有效路径：路径必须以 "/" 开头（扩展字段需以 "x-" 开头）。`);
      }

      const rawPathItem = parsed.paths[path];
      if (!isRecord(rawPathItem)) {
        fail(`${locationLabel(path)} 必须是路径项对象，不能是数组、null 或标量。`);
      }
      if (typeof rawPathItem.$ref === 'string' && rawPathItem.$ref.trim()) {
        diagnostics.warn(`${locationLabel(path)} 使用 $ref（${rawPathItem.$ref}）；不会解析或拉取外部引用，仅提取同一路径项中直接声明的操作。`);
      }

      const pathParameters = parseParameters(
        rawPathItem.parameters,
        `${locationLabel(path)}.parameters`,
        'path',
        diagnostics,
      );

      for (const method of HTTP_METHODS) {
        const rawOperation = rawPathItem[method];
        if (rawOperation === undefined) continue;
        if (operations.length >= MAX_OPERATIONS) {
          fail(`可提取操作超过 ${MAX_OPERATIONS.toLocaleString()} 个上限。请按服务、标签或版本拆分文档。`);
        }
        if (!isRecord(rawOperation)) {
          fail(`${locationLabel(path, method)} 必须是操作对象。`);
        }

        const label = locationLabel(path, method);
        const operationParameters = parseParameters(
          rawOperation.parameters,
          `${label}.parameters`,
          'operation',
          diagnostics,
        );
        const mergedParameters = new Map<string, InventoryParameter>();
        [...pathParameters, ...operationParameters].forEach((parameter) => {
          mergedParameters.set(`${parameter.in}\u0000${parameter.name}`, parameter);
        });
        if (mergedParameters.size > MAX_PARAMETERS_PER_OPERATION) {
          fail(`${label} 合并路径级与操作级参数后超过 ${MAX_PARAMETERS_PER_OPERATION} 个上限。`);
        }

        const operationId = textValue(rawOperation.operationId, `${label}.operationId`, diagnostics).trim();
        if (operationId) {
          const locations = operationIds.get(operationId) ?? [];
          locations.push(`${method.toUpperCase()} ${path}`);
          operationIds.set(operationId, locations);
        }

        if (rawOperation.deprecated !== undefined && typeof rawOperation.deprecated !== 'boolean') {
          diagnostics.warn(`${label}.deprecated 应为布尔值，已按 false 处理。`);
        }

        operations.push({
          id: `${method.toUpperCase()} ${path}`,
          path,
          method,
          operationId,
          summary: textValue(rawOperation.summary, `${label}.summary`, diagnostics),
          description: textValue(rawOperation.description, `${label}.description`, diagnostics),
          tags: parseTags(rawOperation.tags, label, diagnostics),
          deprecated: rawOperation.deprecated === true,
          parameters: [...mergedParameters.values()],
          requestBody: parseRequestBody(rawOperation.requestBody, `${label}.requestBody`, diagnostics),
          responses: parseResponses(rawOperation.responses, `${label}.responses`, diagnostics),
        });
      }

      for (const key of Object.keys(rawPathItem)) {
        if (key.startsWith('x-') || HTTP_METHODS.includes(key as HttpMethod)) continue;
        if (NON_OPERATION_PATH_KEYS.has(key)) continue;
        diagnostics.warn(`${locationLabel(path)} 中的 "${key}" 不是支持的 HTTP 方法，也不是标准路径项字段，已忽略。`);
      }
    }

    for (const [operationId, locations] of operationIds) {
      if (locations.length > 1) {
        diagnostics.warn(`重复 operationId "${operationId}" 出现在：${locations.join('、')}。清单仍会保留这些操作，但客户端代码生成可能发生冲突。`);
      }
    }

    const missingOperationIds = operations.filter((operation) => !operation.operationId).length;
    if (missingOperationIds > 0) {
      diagnostics.warn(`有 ${missingOperationIds} 个操作缺少 operationId；可改用“方法 + 路径”定位，建议补齐以便生成客户端代码。`);
    }

    return {
      ok: true,
      inventory: {
        title,
        version: apiVersion,
        openapi,
        operations,
        warnings: diagnostics.flush(),
      },
    };
  } catch (error) {
    if (error instanceof OpenApiInputError) {
      return { ok: false, error: error.message, warnings: diagnostics.flush() };
    }
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `解析 OpenAPI 文档时发生未预期错误：${detail}`, warnings: diagnostics.flush() };
  }
}

/** 计算方法、标签、参数、请求体、响应和 operationId 统计。 */
export function calculateInventoryStats(operations: readonly EndpointOperation[]): InventoryStats {
  const methods = Object.fromEntries(HTTP_METHODS.map((method) => [method, 0])) as Record<HttpMethod, number>;
  const paths = new Set<string>();
  const tags = new Map<string, number>();
  const responseCodes = new Set<string>();
  let untagged = 0;
  let deprecated = 0;
  let withRequestBody = 0;
  let parameters = 0;
  let responses = 0;
  let missingOperationIds = 0;

  operations.forEach((operation) => {
    methods[operation.method] += 1;
    paths.add(operation.path);
    if (operation.tags.length === 0) untagged += 1;
    if (operation.deprecated) deprecated += 1;
    if (operation.requestBody) withRequestBody += 1;
    if (!operation.operationId) missingOperationIds += 1;
    parameters += operation.parameters.length;
    responses += operation.responses.length;
    operation.tags.forEach((tag) => tags.set(tag, (tags.get(tag) ?? 0) + 1));
    operation.responses.forEach((response) => responseCodes.add(response.statusCode));
  });

  const duplicateOperationIds = new Map<string, number>();
  operations.forEach((operation) => {
    if (!operation.operationId) return;
    duplicateOperationIds.set(operation.operationId, (duplicateOperationIds.get(operation.operationId) ?? 0) + 1);
  });

  return {
    operations: operations.length,
    paths: paths.size,
    tags: tags.size,
    untagged,
    deprecated,
    withRequestBody,
    parameters,
    responses,
    responseCodes: responseCodes.size,
    missingOperationIds,
    duplicateOperationIds: [...duplicateOperationIds.values()].filter((count) => count > 1).length,
    methods,
    tagCounts: [...tags.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
  };
}

function operationSearchText(operation: EndpointOperation): string {
  return [
    operation.path,
    operation.method,
    operation.operationId,
    operation.summary,
    operation.description,
    ...operation.tags,
    ...operation.parameters.flatMap((parameter) => [
      parameter.name,
      parameter.in,
      parameter.description,
      parameter.schema,
      parameter.ref,
    ]),
    operation.requestBody?.description,
    operation.requestBody?.ref,
    ...(operation.requestBody?.contentTypes ?? []),
    ...operation.responses.flatMap((response) => [
      response.statusCode,
      response.description,
      response.ref,
      ...response.contentTypes,
    ]),
  ]
    .filter((value): value is string => Boolean(value))
    .join('\n')
    .toLowerCase();
}

function matchesResponse(operation: EndpointOperation, responseFilter: string): boolean {
  const normalized = responseFilter.trim().toLowerCase();
  if (!normalized || normalized === 'all') return true;
  return operation.responses.some((response) => {
    const code = response.statusCode.toLowerCase();
    if (/^[1-5]xx$/.test(normalized)) return code.startsWith(normalized[0] ?? '');
    if (/^[1-5]$/.test(normalized)) return code.startsWith(normalized);
    return code === normalized;
  });
}

/** 按全文、HTTP 方法、标签和响应码筛选；多个搜索词之间为 AND。 */
export function filterOperations(
  operations: readonly EndpointOperation[],
  filters: Partial<InventoryFilters> = {},
): EndpointOperation[] {
  const query = (filters.query ?? '').trim().toLowerCase();
  const terms = query.split(/\s+/).filter(Boolean);
  const method = filters.method ?? 'all';
  const tag = filters.tag ?? 'all';

  return operations.filter((operation) => {
    if (method !== 'all' && operation.method !== method.toLowerCase()) return false;
    if (tag === UNTAGGED_FILTER_VALUE) {
      if (operation.tags.length > 0) return false;
    } else if (tag !== 'all' && !operation.tags.includes(tag)) {
      return false;
    }
    if (!matchesResponse(operation, filters.response ?? 'all')) return false;
    if (terms.length > 0) {
      const haystack = operationSearchText(operation);
      if (!terms.every((term) => haystack.includes(term))) return false;
    }
    return true;
  });
}
