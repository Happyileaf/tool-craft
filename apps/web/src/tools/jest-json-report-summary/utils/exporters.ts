import { formatDuration, formatTimestamp } from "./format";
import type {
  Assertion,
  FilteredReport,
  JestFilters,
  JestReport,
} from "./types";

function escapeCsvCell(value: string | number | null): string {
  if (value === null) return '""';
  if (typeof value === "number" && Number.isFinite(value)) {
    return `"${String(value)}"`;
  }
  let text = String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell as string | number | null)).join(","))
    .join("\r\n");
}

export function assertionsToCsv(assertions: readonly Assertion[]): string {
  const headers = [
    "suite",
    "fullName",
    "title",
    "ancestorTitles",
    "status",
    "rawStatus",
    "durationMs",
    "failureMessages",
    "failureDetailsJson",
  ];
  const rows = assertions.map((assertion) => [
    assertion.suiteName,
    assertion.fullName,
    assertion.title,
    assertion.ancestorTitles.join(" > "),
    assertion.status,
    assertion.rawStatus,
    assertion.durationMs,
    assertion.failureMessages.join("\n\n"),
    assertion.failureDetails === null
      ? null
      : JSON.stringify(assertion.failureDetails),
  ]);
  return toCsv(headers, rows);
}

export function failuresToCsv(failures: readonly Assertion[]): string {
  return assertionsToCsv(failures);
}

export function failuresToJson(failures: readonly Assertion[]): string {
  return JSON.stringify(
    {
      format: "jest-json-report-failures",
      version: 1,
      count: failures.length,
      failures,
    },
    null,
    2,
  );
}

export function summaryToJson(
  report: JestReport,
  filters: JestFilters,
  filtered: FilteredReport,
): string {
  return JSON.stringify(
    {
      format: "jest-json-report-summary",
      version: 1,
      scope: {
        description:
          "overview 与全量计数不受筛选影响；suites/assertions 为当前筛选结果。",
        filters,
      },
      overview: report.overview,
      duration: report.duration,
      allSuiteCounts: report.suiteCounts,
      allAssertionCounts: report.assertionCounts,
      suites: filtered.suites,
      assertions: filtered.assertions,
    },
    null,
    2,
  );
}

export function failureTextSummary(
  report: JestReport,
  filters: JestFilters,
  failures: readonly Assertion[],
): string {
  const { overview, duration } = report;
  const lines = [
    "Jest JSON 测试报告摘要",
    `成功状态：${overview.success === null ? "未提供" : overview.success ? "成功" : "失败"}`,
    `套件：顶层 ${overview.numTotalTestSuites ?? "未提供"}；已解析 ${report.suites.length}`,
    `断言：总数 ${overview.numTotalTests ?? "未提供"}，通过 ${overview.numPassedTests ?? "未提供"}，失败 ${overview.numFailedTests ?? "未提供"}，pending ${overview.numPendingTests ?? "未提供"}，todo ${overview.numTodoTests ?? "未提供"}`,
    `递归断言计数：total ${report.assertionCounts.total} / passed ${report.assertionCounts.passed} / failed ${report.assertionCounts.failed} / pending ${report.assertionCounts.pending} / todo ${report.assertionCounts.todo} / skipped ${report.assertionCounts.skipped}`,
    `开始时间：${formatTimestamp(overview.startTime)}`,
    `主耗时：${formatDuration(duration.totalMs)}（${duration.source ?? "无可用来源"}）`,
    `筛选：suite=${filters.suiteId}, status=${filters.status}, query=${filters.query || "（空）"}`,
    `失败明细：${failures.length} 条`,
    "",
  ];

  failures.forEach((failure, index) => {
    lines.push(
      `${index + 1}. ${failure.fullName}`,
      `   套件：${failure.suiteName}`,
      `   耗时：${formatDuration(failure.durationMs)}；状态：${failure.rawStatus ?? failure.status}`,
    );
    if (failure.failureMessages.length === 0) {
      lines.push("   failureMessages：未提供");
    } else {
      lines.push("   failureMessages：");
      lines.push(failure.failureMessages.join("\n\n"));
    }
    lines.push("");
  });

  return lines.join("\n");
}
