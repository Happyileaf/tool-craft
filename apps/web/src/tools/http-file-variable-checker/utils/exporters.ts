import type { HttpAnalysis, VariableDefinition } from './types';

type PublicDefinition = Omit<VariableDefinition, 'value'>;

function publicDefinition(definition: VariableDefinition): PublicDefinition {
  const { value: _value, ...metadata } = definition;
  return metadata;
}

/** 生成不含变量值、原始源码和未脱敏 URL 的结构化报告。 */
export function analysisToJson(analysis: HttpAnalysis): string {
  const report = {
    format: 'http-file-variable-checker',
    version: 1,
    privacy: {
      variableValuesIncluded: false,
      rawSourceIncluded: false,
      requestUrls: 'variable-references-masked',
    },
    stats: analysis.stats,
    requests: analysis.requests,
    variables: analysis.variables.map((variable) => ({
      name: variable.name,
      builtin: variable.builtin,
      referenceCount: variable.referenceCount,
      unresolvedCount: variable.unresolvedCount,
      definitions: variable.definitions.map(publicDefinition),
      references: variable.references,
    })),
    diagnostics: analysis.diagnostics,
  };
  return JSON.stringify(report, null, 2);
}

function csvCell(value: string | number | boolean | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** 将请求、定义、引用和诊断平铺为一张不含变量值的 CSV。 */
export function analysisToCsv(analysis: HttpAnalysis): string {
  const header = [
    'record_type',
    'request',
    'line',
    'column',
    'scope',
    'method',
    'name',
    'location',
    'status',
    'severity',
    'code',
    'url_masked',
    'related_line',
  ];
  const rows: Array<Array<string | number | boolean | null | undefined>> = [header];

  for (const request of analysis.requests) {
    rows.push([
      'request',
      request.name || `#${request.index}`,
      request.line ?? request.separatorLine ?? '',
      '',
      '',
      request.method,
      '',
      '',
      '',
      '',
      '',
      request.urlMasked,
      '',
    ]);
  }

  for (const variable of analysis.variables) {
    for (const definition of variable.definitions) {
      rows.push([
        'definition',
        definition.requestId
          ? analysis.requests.find((request) => request.id === definition.requestId)?.name ||
            definition.requestId
          : '',
        definition.line,
        definition.column,
        definition.scope,
        '',
        definition.name,
        '',
        'defined',
        '',
        '',
        '',
        '',
      ]);
    }

    for (const reference of variable.references) {
      rows.push([
        'reference',
        reference.requestName,
        reference.line,
        reference.column,
        '',
        '',
        reference.name,
        reference.location,
        reference.builtin ? 'builtin' : reference.resolved ? 'resolved' : 'undefined',
        '',
        '',
        '',
        '',
      ]);
    }
  }

  for (const diagnostic of analysis.diagnostics) {
    rows.push([
      'diagnostic',
      diagnostic.requestName,
      diagnostic.line,
      diagnostic.column,
      '',
      '',
      diagnostic.params.name,
      '',
      '',
      diagnostic.severity,
      diagnostic.code,
      '',
      diagnostic.params.previousLine,
    ]);
  }

  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
