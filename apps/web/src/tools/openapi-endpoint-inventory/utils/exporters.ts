import { calculateInventoryStats, filterOperations } from './openapi';
import type {
  EndpointOperation,
  InventoryFilters,
  InventoryJsonExport,
  OpenApiInventory,
} from './types';

export interface InventoryExportContext {
  title?: string;
  version?: string;
  openapi?: string;
  exportedAt?: string;
}

function exportOperations(
  operations: readonly EndpointOperation[],
  filters?: Partial<InventoryFilters>,
): EndpointOperation[] {
  return filters ? filterOperations(operations, filters) : [...operations];
}

function normalizeFilters(filters?: Partial<InventoryFilters>): Required<InventoryFilters> {
  return {
    query: filters?.query ?? '',
    method: filters?.method ?? 'all',
    tag: filters?.tag ?? 'all',
    response: filters?.response ?? 'all',
  };
}

function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function requiredText(value: boolean | null): string {
  if (value === null) return 'unknown';
  return value ? 'true' : 'false';
}

function parameterText(operation: EndpointOperation): string {
  return operation.parameters.map((parameter) => {
    const ref = parameter.ref ? ` ref=${parameter.ref}` : '';
    const schema = parameter.schema ? ` schema=${parameter.schema}` : '';
    const description = parameter.description ? ` description=${parameter.description}` : '';
    return `${parameter.name} in=${parameter.in} required=${requiredText(parameter.required)}${schema}${ref}${description}`;
  }).join('; ');
}

function requestBodyText(operation: EndpointOperation): string {
  const body = operation.requestBody;
  if (!body) return '';
  const ref = body.ref ? ` ref=${body.ref}` : '';
  const content = body.contentTypes.length > 0 ? ` content=${body.contentTypes.join('|')}` : '';
  const description = body.description ? ` description=${body.description}` : '';
  return `required=${requiredText(body.required)}${content}${ref}${description}`;
}

function responseText(operation: EndpointOperation): string {
  return operation.responses.map((response) => {
    const content = response.contentTypes.length > 0 ? ` [${response.contentTypes.join('|')}]` : '';
    const ref = response.ref ? ` ref=${response.ref}` : '';
    return `${response.statusCode}: ${response.description}${content}${ref}`;
  }).join('; ');
}

/** 将当前操作清单导出为适合 Excel / 表格工具的 CSV。 */
export function operationsToCsv(
  operations: readonly EndpointOperation[],
  filters?: Partial<InventoryFilters>,
): string {
  const header = [
    'method',
    'path',
    'operationId',
    'summary',
    'description',
    'tags',
    'deprecated',
    'parameterCount',
    'parameters',
    'requestBody',
    'responseCodes',
    'responses',
  ];
  const rows = exportOperations(operations, filters).map((operation) => [
    operation.method.toUpperCase(),
    operation.path,
    operation.operationId,
    operation.summary,
    operation.description,
    operation.tags.join('|'),
    operation.deprecated,
    operation.parameters.length,
    parameterText(operation),
    requestBodyText(operation),
    operation.responses.map((response) => response.statusCode).join('|'),
    responseText(operation),
  ]);
  return [header, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}

function markdownCell(value: string | number): string {
  return String(value).replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|');
}

function markdownLine(value: string): string {
  return value.replace(/\r?\n/g, ' ');
}

/** 导出包含汇总表和参数、请求体、响应明细的 Markdown 文档。 */
export function operationsToMarkdown(
  operations: readonly EndpointOperation[],
  filters?: Partial<InventoryFilters>,
  context?: InventoryExportContext | OpenApiInventory,
): string {
  const filtered = exportOperations(operations, filters);
  const stats = calculateInventoryStats(filtered);
  const exportedAt = context && 'exportedAt' in context ? context.exportedAt : undefined;
  const lines: string[] = ['# OpenAPI Endpoint Inventory', ''];

  if (context?.title) {
    lines.push(`- API: ${markdownLine(context.title)}${context.version ? ` (${markdownLine(context.version)})` : ''}`);
  }
  if (context?.openapi) lines.push(`- OpenAPI: ${context.openapi}`);
  if (exportedAt) lines.push(`- Exported at: ${exportedAt}`);
  lines.push(`- Operations: ${stats.operations}`);
  lines.push(`- Paths: ${stats.paths}`);
  lines.push(`- Tags: ${stats.tags}`);
  lines.push('');

  lines.push('| Method | Path | Operation ID | Summary | Tags | Request body | Responses |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  if (filtered.length === 0) {
    lines.push('| — | No operations match the current filters. |  |  |  |  |  |');
  } else {
    filtered.forEach((operation) => {
      lines.push(`| ${operation.method.toUpperCase()} | ${markdownCell(operation.path)} | ${markdownCell(operation.operationId)} | ${markdownCell(operation.summary)} | ${markdownCell(operation.tags.join(', '))} | ${operation.requestBody ? requiredText(operation.requestBody.required) : 'no'} | ${markdownCell(operation.responses.map((response) => response.statusCode).join(', '))} |`);
    });
  }

  filtered.forEach((operation) => {
    lines.push('', `## ${operation.method.toUpperCase()} ${operation.path}`, '');
    lines.push(`- Operation ID: ${markdownLine(operation.operationId) || '—'}`);
    lines.push(`- Tags: ${operation.tags.map(markdownLine).join(', ') || '—'}`);
    lines.push(`- Deprecated: ${operation.deprecated ? 'yes' : 'no'}`);
    if (operation.summary) lines.push(`- Summary: ${markdownLine(operation.summary)}`);
    if (operation.description) lines.push('', markdownLine(operation.description));

    lines.push('', '### Parameters', '');
    if (operation.parameters.length === 0) {
      lines.push('None.');
    } else {
      lines.push('| Name | In | Required | Schema | Description |');
      lines.push('| --- | --- | --- | --- | --- |');
      operation.parameters.forEach((parameter) => {
        const name = parameter.ref ? `${parameter.name} (${parameter.ref})` : parameter.name;
        lines.push(`| ${markdownCell(name)} | ${markdownCell(parameter.in)} | ${requiredText(parameter.required)} | ${markdownCell(parameter.schema)} | ${markdownCell(parameter.description)} |`);
      });
    }

    lines.push('', '### Request body', '');
    if (!operation.requestBody) {
      lines.push('None.');
    } else {
      lines.push(`- Required: ${requiredText(operation.requestBody.required)}`);
      lines.push(`- Content types: ${operation.requestBody.contentTypes.map(markdownLine).join(', ') || '—'}`);
      if (operation.requestBody.ref) lines.push(`- $ref: ${markdownLine(operation.requestBody.ref)}`);
      if (operation.requestBody.description) lines.push('', markdownLine(operation.requestBody.description));
    }

    lines.push('', '### Responses', '');
    if (operation.responses.length === 0) {
      lines.push('None declared.');
    } else {
      lines.push('| Status | Description | Content types | $ref |');
      lines.push('| --- | --- | --- | --- |');
      operation.responses.forEach((response) => {
        lines.push(`| ${markdownCell(response.statusCode)} | ${markdownCell(response.description)} | ${markdownCell(response.contentTypes.join(', '))} | ${markdownCell(response.ref ?? '')} |`);
      });
    }
  });

  return `${lines.join('\n')}\n`;
}

/** 导出结构化 JSON，包含当前筛选条件、统计与完整操作明细。 */
export function operationsToJson(
  operations: readonly EndpointOperation[],
  filters?: Partial<InventoryFilters>,
  context?: InventoryExportContext | OpenApiInventory,
): string {
  const filtered = exportOperations(operations, filters);
  const exportedAt = context && 'exportedAt' in context ? context.exportedAt : undefined;
  const exported: InventoryJsonExport = {
    openapi: context?.openapi ?? '',
    api: {
      title: context?.title ?? '',
      version: context?.version ?? '',
    },
    ...(exportedAt ? { exportedAt } : {}),
    filters: normalizeFilters(filters),
    stats: calculateInventoryStats(filtered),
    operations: filtered,
  };
  return JSON.stringify(exported, null, 2);
}
