import {
  HTTP_METHODS,
  PARAMETER_LOCATIONS,
  type HttpMethod,
  type OperationDefinition,
  type ParameterDefinition,
  type ParameterLocation,
  type ParsedOpenApiDocument,
} from './types';

type JsonRecord = Record<string, unknown>;

interface ResolvedObject {
  value: JsonRecord;
  source: string;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pointerToken(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function parameterIdentity(location: ParameterLocation, name: string): string {
  return `${location}\u0000${name}`;
}

function formatJsonSyntaxError(error: SyntaxError): string {
  const message = error.message;
  const lineColumn = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColumn?.[1] && lineColumn[2]) {
    return `JSON 语法错误（第 ${lineColumn[1]} 行，第 ${lineColumn[2]} 列）`;
  }
  const position = message.match(/position\s+(\d+)/i)?.[1];
  if (position) {
    return `JSON 语法错误（字符位置 ${position}）`;
  }
  return `JSON 语法错误：${message}`;
}

function decodePointerSegment(segment: string): string {
  if (/~(?:[^01]|$)/.test(segment)) {
    throw new Error(`无效的 JSON Pointer 转义：${segment}`);
  }
  try {
    return decodeURIComponent(segment).replaceAll('~1', '/').replaceAll('~0', '~');
  } catch {
    throw new Error(`JSON Pointer 中包含无效的百分号编码：${segment}`);
  }
}

function resolvePointer(root: unknown, ref: string, context: string): unknown {
  if (!ref.startsWith('#/')) {
    throw new Error(`${context} 使用了不受支持的 $ref：${ref}。仅支持同文件局部引用（#/...）`);
  }

  let current: unknown = root;
  for (const encodedSegment of ref.slice(2).split('/')) {
    const segment = decodePointerSegment(encodedSegment);
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9]\d*)$/.test(segment)) {
        throw new Error(`${context} 的引用无法解析：${ref}（数组段 ${segment} 无效）`);
      }
      current = current[Number(segment)];
    } else if (isRecord(current)) {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        throw new Error(`${context} 的引用无法解析：${ref}（不存在 ${segment}）`);
      }
      current = current[segment];
    } else {
      throw new Error(`${context} 的引用无法解析：${ref}（路径经过非对象节点）`);
    }
  }
  return current;
}

class LocalReferenceResolver {
  private readonly activeReferences = new Set<string>();

  constructor(private readonly root: JsonRecord) {}

  resolve(value: unknown, context: string, source = '#'): ResolvedObject {
    if (!isRecord(value)) {
      throw new Error(`${context} 必须是对象`);
    }

    if (!Object.prototype.hasOwnProperty.call(value, '$ref')) {
      return { value, source };
    }

    const ref = value.$ref;
    if (typeof ref !== 'string' || ref.trim() === '') {
      throw new Error(`${context} 的 $ref 必须是非空字符串`);
    }
    if (this.activeReferences.has(ref)) {
      throw new Error(`${context} 存在循环 $ref：${ref}`);
    }

    this.activeReferences.add(ref);
    try {
      const target = resolvePointer(this.root, ref, context);
      return this.resolve(target, `${context} 的 $ref 目标`, ref);
    } finally {
      this.activeReferences.delete(ref);
    }
  }
}

function parseParameters(
  value: unknown,
  context: string,
  sourceBase: string,
  resolver: LocalReferenceResolver,
): ParameterDefinition[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`${context}.parameters 必须是数组`);
  }

  const parameters: ParameterDefinition[] = [];
  const seen = new Set<string>();

  value.forEach((item, index) => {
    const itemContext = `${context}.parameters[${index}]`;
    const itemSource = `${sourceBase}/parameters/${index}`;
    const resolved = resolver.resolve(item, itemContext, itemSource);
    const definition = resolved.value;
    const name = definition.name;
    const location = definition.in;

    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error(`${itemContext} 缺少有效的 name`);
    }
    if (
      typeof location !== 'string' ||
      !PARAMETER_LOCATIONS.includes(location as ParameterLocation)
    ) {
      throw new Error(
        `${itemContext}（${name}）的 in 必须是 query、header、path 或 cookie`,
      );
    }

    const parameterLocation = location as ParameterLocation;
    if (definition.required !== undefined && typeof definition.required !== 'boolean') {
      throw new Error(`${itemContext}（${parameterLocation} ${name}）的 required 必须是布尔值`);
    }
    if (parameterLocation === 'path' && definition.required !== true) {
      throw new Error(`路径参数 ${name} 必须设置 required: true（${itemContext}）`);
    }

    const identity = parameterIdentity(parameterLocation, name);
    if (seen.has(identity)) {
      throw new Error(
        `${context} 存在重复参数：${parameterLocation} ${name}。同一参数列表中 name + in 必须唯一`,
      );
    }
    seen.add(identity);

    parameters.push({
      name,
      in: parameterLocation,
      required: definition.required === true,
      source: resolved.source,
      definition,
    });
  });

  return parameters;
}

function mergeParameters(
  pathParameters: ParameterDefinition[],
  operationParameters: ParameterDefinition[],
): ParameterDefinition[] {
  const merged = new Map<string, ParameterDefinition>();
  for (const parameter of pathParameters) {
    merged.set(parameterIdentity(parameter.in, parameter.name), parameter);
  }
  // 操作级同名同位置参数按 OpenAPI 规则覆盖路径级参数。
  for (const parameter of operationParameters) {
    merged.set(parameterIdentity(parameter.in, parameter.name), parameter);
  }
  return [...merged.values()];
}

/**
 * 解析 JSON OpenAPI 3.x 文档，并提取路径操作及合并后的参数。
 * 这里只校验本工具读取所需结构，不声称完成完整 OpenAPI Schema 校验。
 */
export function parseOpenApiText(text: string): ParsedOpenApiDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(formatJsonSyntaxError(error));
    }
    throw error;
  }

  if (!isRecord(parsed)) {
    throw new Error('OpenAPI 文档顶层必须是 JSON 对象');
  }
  if (typeof parsed.openapi !== 'string' || !/^3\.\d+\.\d+(?:[-+].+)?$/.test(parsed.openapi)) {
    throw new Error('仅支持 OpenAPI 3.x，且 openapi 必须是完整版本号（例如 3.0.3 或 3.1.0）');
  }
  if (!Object.prototype.hasOwnProperty.call(parsed, 'paths')) {
    throw new Error('OpenAPI 文档缺少 paths 对象');
  }
  if (!isRecord(parsed.paths)) {
    throw new Error('paths 必须是对象');
  }

  const resolver = new LocalReferenceResolver(parsed);
  const operations: OperationDefinition[] = [];

  for (const [path, pathItemValue] of Object.entries(parsed.paths)) {
    if (path.startsWith('x-')) {
      continue;
    }
    if (!path.startsWith('/')) {
      throw new Error(`路径 ${JSON.stringify(path)} 必须以 / 开头`);
    }

    const pathContext = `paths[${JSON.stringify(path)}]`;
    const pathItem = resolver.resolve(pathItemValue, pathContext, `#/paths/${pointerToken(path)}`);
    const pathParameters = parseParameters(
      pathItem.value.parameters,
      pathContext,
      pathItem.source,
      resolver,
    );

    for (const method of HTTP_METHODS) {
      if (!Object.prototype.hasOwnProperty.call(pathItem.value, method)) {
        continue;
      }
      const operationValue = pathItem.value[method];
      const operationContext = `${pathContext}.${method}`;
      const operationSource = `${pathItem.source}/${method}`;
      const operation = resolver.resolve(operationValue, operationContext, operationSource);
      const operationDefinition = operation.value;

      const operationParameters = parseParameters(
        operationDefinition.parameters,
        operationContext,
        operation.source,
        resolver,
      );
      operations.push({
        path,
        method: method as HttpMethod,
        source: operation.source,
        definition: operationDefinition,
        parameters: mergeParameters(pathParameters, operationParameters),
      });
    }
  }

  return { openapi: parsed.openapi, operations };
}
