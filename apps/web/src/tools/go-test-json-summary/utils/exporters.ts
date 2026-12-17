import type { GoTestFilters, ParseResult, TestCase } from "./types";

function escapeCsvCell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function testsToCsv(tests: readonly TestCase[]): string {
  const headers = [
    "package",
    "test",
    "status",
    "elapsedSeconds",
    "output",
    "outputEvents",
    "outputChars",
    "truncatedOutputEvents",
    "lastAction",
  ];
  const rows = tests.map((test) => [
    test.packageName,
    test.name,
    test.status,
    test.elapsed,
    test.output,
    test.outputEvents,
    test.outputChars,
    test.truncatedOutputEvents,
    test.lastAction,
  ]);
  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
    .join("\r\n");
}

export function summaryToJson(
  result: ParseResult,
  filters: GoTestFilters,
): string {
  return JSON.stringify(
    {
      format: "go-test-json-summary",
      version: 1,
      scope: {
        description:
          "完整解析结果；filters 仅记录当前筛选，不裁剪 packages/tests。",
        filters,
      },
      summary: result.summary,
      warnings: result.warnings,
      packages: result.packages,
      tests: result.tests,
      diagnostics: result.diagnostics,
      limits: result.limits,
    },
    null,
    2,
  );
}
