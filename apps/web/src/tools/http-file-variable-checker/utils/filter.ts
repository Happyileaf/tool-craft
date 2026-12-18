import type {
  Diagnostic,
  DiagnosticFilter,
  RequestSummary,
  VariableUsage,
} from './types';

function normalizeQuery(query: string): string {
  return query.trim().toLocaleLowerCase();
}

export function requestMatchesQuery(request: RequestSummary, query: string): boolean {
  const needle = normalizeQuery(query);
  if (!needle) return true;
  return [
    request.name,
    `#${request.index}`,
    request.method,
    request.urlMasked,
    String(request.line ?? ''),
    ...request.references.map((reference) => reference.name),
  ].some((value) => value?.toLocaleLowerCase().includes(needle));
}

export function filterRequests(
  requests: readonly RequestSummary[],
  query: string,
): RequestSummary[] {
  return requests.filter((request) => requestMatchesQuery(request, query));
}

export function filterVariables(
  variables: readonly VariableUsage[],
  query: string,
): VariableUsage[] {
  const needle = normalizeQuery(query);
  if (!needle) return [...variables];
  return variables.filter(
    (variable) =>
      variable.name.toLocaleLowerCase().includes(needle) ||
      variable.definitions.some(
        (definition) =>
          definition.scope.toLocaleLowerCase().includes(needle) ||
          String(definition.line).includes(needle),
      ) ||
      variable.references.some(
        (reference) =>
          reference.requestName.toLocaleLowerCase().includes(needle) ||
          reference.location.includes(needle) ||
          String(reference.line).includes(needle),
      ),
  );
}

export function filterDiagnostics(
  diagnostics: readonly Diagnostic[],
  query: string,
  severity: DiagnosticFilter = 'all',
): Diagnostic[] {
  const needle = normalizeQuery(query);
  return diagnostics.filter((diagnostic) => {
    if (severity !== 'all' && diagnostic.severity !== severity) return false;
    if (!needle) return true;
    return [
      diagnostic.code,
      diagnostic.requestName,
      String(diagnostic.line),
      String(diagnostic.params.name ?? ''),
      String(diagnostic.params.method ?? ''),
    ].some((value) => value.toLocaleLowerCase().includes(needle));
  });
}
