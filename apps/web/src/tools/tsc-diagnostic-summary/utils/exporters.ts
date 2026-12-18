import type {
  ParseResult,
  TscDiagnostic,
  TscFilters,
} from "./types";

function escapeCsvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function diagnosticsToCsv(
  diagnostics: readonly TscDiagnostic[],
): string {
  const headers = [
    "code",
    "severity",
    "file",
    "line",
    "column",
    "startLine",
    "message",
    "raw",
  ];
  const rows = diagnostics.map((diagnostic) => [
    diagnostic.code,
    diagnostic.severity,
    diagnostic.file,
    diagnostic.line,
    diagnostic.column,
    diagnostic.startLine,
    diagnostic.message,
    diagnostic.raw,
  ]);
  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\r\n");
}

export function diagnosticsToJson(
  result: ParseResult,
  filters: TscFilters,
  filtered: readonly TscDiagnostic[],
): string {
  return JSON.stringify(
    {
      format: "tsc-diagnostic-summary",
      version: 1,
      scope: "Current filtered diagnostics; overall counts describe parsed input.",
      filters,
      summary: result.summary,
      filteredCount: filtered.length,
      warnings: result.warnings,
      diagnostics: filtered,
    },
    null,
    2,
  );
}
