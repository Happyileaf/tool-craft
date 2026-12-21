import { parseOpenApiText } from './parser';
import type {
  AnalysisOutcome,
  BreakingChange,
  ChangeReport,
  ChangeSummary,
  ChangeTypeFilter,
  OperationDefinition,
  ParameterDefinition,
  ParameterLocation,
  SideErrors,
} from './types';

export const LIMITED_SCOPE_NOTE =
  '仅检查 path + method 操作删除，以及保留操作中新增必填参数、optional → required 两类参数变化；未覆盖其他兼容规则，不等于完全兼容。';

export const PARAMETER_LOCATION_LABELS: Record<ParameterLocation, string> = {
  query: 'query',
  header: 'header',
  path: 'path',
  cookie: 'cookie',
};

export const CHANGE_TYPE_LABELS = {
  'endpoint-removed': '端点删除',
  'parameter-added-required': '新增必填参数',
  'parameter-became-required': '可选参数变为必填',
} as const;

function operationKey(path: string, method: string): string {
  return JSON.stringify([path, method]);
}

function parameterKey(parameter: ParameterDefinition): string {
  return JSON.stringify([parameter.in, parameter.name]);
}

function createReport(
  oldVersion: string,
  newVersion: string,
  oldOperations: OperationDefinition[],
  newOperations: OperationDefinition[],
  retainedEndpoints: number,
  findings: BreakingChange[],
): ChangeReport {
  const summary: ChangeSummary = {
    oldEndpoints: oldOperations.length,
    newEndpoints: newOperations.length,
    retainedEndpoints,
    endpointsRemoved: findings.filter((finding) => finding.type === 'endpoint-removed').length,
    parametersAddedRequired: findings.filter(
      (finding) => finding.type === 'parameter-added-required',
    ).length,
    parametersBecameRequired: findings.filter(
      (finding) => finding.type === 'parameter-became-required',
    ).length,
    breakingChanges: findings.length,
  };

  return {
    format: 'openapi-breaking-change-report',
    formatVersion: 1,
    openapi: { oldVersion, newVersion },
    scope: {
      operations: ['removed path + method operations only'],
      parameters: [
        'new required parameters on retained operations',
        'optional to required on retained operations',
        'identity includes name and query/header/path/cookie location',
      ],
      note: LIMITED_SCOPE_NOTE,
    },
    summary,
    findings,
  };
}

/**
 * 比较两侧已解析的 OpenAPI 操作。仅生成严格限定的两类破坏性变更。
 */
export function compareOperations(
  oldOperations: OperationDefinition[],
  newOperations: OperationDefinition[],
): { retainedEndpoints: number; findings: BreakingChange[] } {
  const oldByKey = new Map(
    oldOperations.map((operation) => [operationKey(operation.path, operation.method), operation]),
  );
  const newByKey = new Map(
    newOperations.map((operation) => [operationKey(operation.path, operation.method), operation]),
  );
  const findings: BreakingChange[] = [];
  let retainedEndpoints = 0;

  for (const oldOperation of oldOperations) {
    const key = operationKey(oldOperation.path, oldOperation.method);
    const newOperation = newByKey.get(key);
    if (!newOperation) {
      findings.push({
        id: `endpoint-removed:${oldOperation.method.toUpperCase()} ${oldOperation.path}`,
        type: 'endpoint-removed',
        method: oldOperation.method.toUpperCase(),
        path: oldOperation.path,
        parameterName: null,
        parameterIn: null,
        oldRequired: null,
        newRequired: null,
        before: oldOperation.definition,
        after: null,
        beforeSource: oldOperation.source,
        afterSource: null,
      });
      continue;
    }

    retainedEndpoints += 1;
    const oldParameters = new Map(
      oldOperation.parameters.map((parameter) => [parameterKey(parameter), parameter]),
    );
    const newParameters = new Map(
      newOperation.parameters.map((parameter) => [parameterKey(parameter), parameter]),
    );

    for (const [identity, newParameter] of newParameters) {
      const oldParameter = oldParameters.get(identity);
      const common = {
        method: oldOperation.method.toUpperCase(),
        path: oldOperation.path,
        parameterName: newParameter.name,
        parameterIn: newParameter.in,
        newRequired: newParameter.required,
        after: newParameter.definition,
        afterSource: newParameter.source,
      };

      if (!oldParameter && newParameter.required) {
        findings.push({
          ...common,
          id: `parameter-added-required:${oldOperation.method.toUpperCase()} ${oldOperation.path}:${newParameter.in}:${newParameter.name}`,
          type: 'parameter-added-required',
          oldRequired: null,
          before: null,
          beforeSource: null,
        });
      } else if (oldParameter && !oldParameter.required && newParameter.required) {
        findings.push({
          ...common,
          id: `parameter-became-required:${oldOperation.method.toUpperCase()} ${oldOperation.path}:${newParameter.in}:${newParameter.name}`,
          type: 'parameter-became-required',
          oldRequired: false,
          before: oldParameter.definition,
          beforeSource: oldParameter.source,
        });
      }
    }
  }

  findings.sort((left, right) => {
    const endpointOrder = `${left.path}\u0000${left.method}`.localeCompare(
      `${right.path}\u0000${right.method}`,
    );
    if (endpointOrder !== 0) {
      return endpointOrder;
    }
    const typeOrder = left.type.localeCompare(right.type);
    if (typeOrder !== 0) {
      return typeOrder;
    }
    return `${left.parameterIn ?? ''}\u0000${left.parameterName ?? ''}`.localeCompare(
      `${right.parameterIn ?? ''}\u0000${right.parameterName ?? ''}`,
    );
  });

  return { retainedEndpoints, findings };
}

/**
 * 解析并比较新旧 JSON 文本。所有预期输入错误均按 old/new 分别返回。
 */
export function analyzeOpenApiTexts(input: {
  oldText: string;
  newText: string;
}): AnalysisOutcome {
  const errors: SideErrors = {};
  let oldDocument;
  let newDocument;

  if (!input.oldText.trim()) {
    errors.old = '请输入旧版 OpenAPI 3.x JSON';
  } else {
    try {
      oldDocument = parseOpenApiText(input.oldText);
    } catch (error) {
      errors.old = error instanceof Error ? error.message : '旧版文档解析失败';
    }
  }

  if (!input.newText.trim()) {
    errors.new = '请输入新版 OpenAPI 3.x JSON';
  } else {
    try {
      newDocument = parseOpenApiText(input.newText);
    } catch (error) {
      errors.new = error instanceof Error ? error.message : '新版文档解析失败';
    }
  }

  if (errors.old || errors.new || !oldDocument || !newDocument) {
    return { ok: false, errors };
  }

  const comparison = compareOperations(oldDocument.operations, newDocument.operations);
  return {
    ok: true,
    report: createReport(
      oldDocument.openapi,
      newDocument.openapi,
      oldDocument.operations,
      newDocument.operations,
      comparison.retainedEndpoints,
      comparison.findings,
    ),
  };
}

/** 类型筛选与跨 path/method/参数名/位置/来源的不区分大小写搜索。 */
export function filterFindings(
  findings: BreakingChange[],
  type: ChangeTypeFilter,
  query: string,
): BreakingChange[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return findings.filter((finding) => {
    if (type !== 'all' && finding.type !== type) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    const searchable = [
      finding.type,
      CHANGE_TYPE_LABELS[finding.type],
      finding.method,
      finding.path,
      `${finding.method} ${finding.path}`,
      finding.parameterName,
      finding.parameterIn,
      finding.beforeSource,
      finding.afterSource,
    ]
      .filter((value): value is string => Boolean(value))
      .join('\n')
      .toLocaleLowerCase();
    return searchable.includes(normalizedQuery);
  });
}
