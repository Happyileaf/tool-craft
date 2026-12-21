import type {
  AssertionResult,
  FailureItem,
  JestReport,
} from "./types";
import { formatDuration, formatStartTime } from "./parser";

function csvCell(value: unknown): string {
  let text =
    value === null || value === undefined
      ? ""
      : Array.isArray(value)
        ? value.join("\n---\n")
        : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

function failureLocation(failure: FailureItem): string {
  return failure.failureLocation ?? failure.location?.text ?? "";
}

export function failuresToCsv(failures: readonly FailureItem[]): string {
  return toCsv(
    [
      "kind",
      "suiteName",
      "fullName",
      "title",
      "status",
      "durationMs",
      "location",
      "failureMessages",
    ],
    failures.map((failure) => [
      failure.kind,
      failure.suiteName,
      failure.fullName,
      failure.title,
      failure.status,
      failure.duration,
      failureLocation(failure),
      failure.failureMessages,
    ]),
  );
}

export function testsToCsv(tests: readonly AssertionResult[]): string {
  return toCsv(
    [
      "suiteName",
      "ancestorTitles",
      "fullName",
      "title",
      "status",
      "durationMs",
      "passingAsserts",
      "location",
      "failureMessages",
    ],
    tests.map((test) => [
      test.suiteName,
      test.ancestorTitles.join(" > "),
      test.fullName,
      test.title,
      test.status,
      test.duration,
      test.passingAsserts,
      test.failureLocation ?? test.location?.text ?? "",
      test.failureMessages,
    ]),
  );
}

function summaryObject(report: JestReport) {
  return {
    success: report.success,
    startTime: formatStartTime(report.startTime),
    totalDurationMs: report.totalDuration,
    durationSource: report.durationSource,
    suiteDurationSumMs: report.suiteDurationSum,
    suiteCounts: report.suiteCounts,
    testCounts: report.testCounts,
    reportedTotals: {
      numTotalTestSuites: report.numTotalTestSuites,
      numPassedTestSuites: report.numPassedTestSuites,
      numFailedTestSuites: report.numFailedTestSuites,
      numPendingTestSuites: report.numPendingTestSuites,
      numTotalTests: report.numTotalTests,
      numPassedTests: report.numPassedTests,
      numFailedTests: report.numFailedTests,
      numPendingTests: report.numPendingTests,
      numTodoTests: report.numTodoTests,
    },
    snapshot: report.snapshot,
  };
}

export function failuresToJson(
  report: JestReport,
  failures: readonly FailureItem[] = report.failures,
): string {
  return JSON.stringify(
    {
      format: "jest-json-summary/failures@1",
      summary: summaryObject(report),
      failureCount: failures.length,
      failures,
    },
    null,
    2,
  );
}

export function testsToJson(tests: readonly AssertionResult[]): string {
  return JSON.stringify(
    {
      format: "jest-json-summary/tests@1",
      testCount: tests.length,
      tests,
    },
    null,
    2,
  );
}

export function reportToJson(report: JestReport): string {
  return JSON.stringify(
    {
      format: "jest-json-summary/report@1",
      summary: summaryObject(report),
      warnings: report.warnings,
      suites: report.suites.map(({ assertions: _assertions, ...suite }) => suite),
      tests: report.tests,
      failures: report.failures,
    },
    null,
    2,
  );
}

export function failureToText(failure: FailureItem): string {
  return [
    `fullName: ${failure.fullName}`,
    `suiteName: ${failure.suiteName}`,
    `title: ${failure.title}`,
    `status: ${failure.status}`,
    `duration: ${formatDuration(failure.duration)}`,
    `location: ${failureLocation(failure) || "未提供"}`,
    "",
    ...(failure.failureMessages.length > 0
      ? failure.failureMessages
      : ["报告未提供 failureMessages / testExecError.message。"]),
  ].join("\n");
}

export function failuresToText(
  report: JestReport,
  failures: readonly FailureItem[] = report.failures,
): string {
  const lines: string[] = [
    "Jest 测试报告摘要",
    `总体：${report.success === true ? "成功" : report.success === false ? "失败" : "未提供"}`,
    `套件：共 ${report.suiteCounts.total}，通过 ${report.suiteCounts.passed}，失败 ${report.suiteCounts.failed}，跳过 ${report.suiteCounts.skipped}，待执行 ${report.suiteCounts.pending}，TODO ${report.suiteCounts.todo}，未知 ${report.suiteCounts.unknown}`,
    `用例：共 ${report.testCounts.total}，通过 ${report.testCounts.passed}，失败 ${report.testCounts.failed}，跳过 ${report.testCounts.skipped}，待执行 ${report.testCounts.pending}，TODO ${report.testCounts.todo}，未知 ${report.testCounts.unknown}`,
    `端到端耗时：${formatDuration(report.totalDuration)}${report.durationSource === "start-end" ? "（按顶层起止时间计算）" : ""}`,
    `套件耗时合计：${formatDuration(report.suiteDurationSum)}`,
    `失败详情：${failures.length} 项`,
    "",
  ];

  if (failures.length === 0) {
    lines.push("当前筛选条件下没有失败详情。");
  }
  failures.forEach((failure, index) => {
    lines.push(
      `${index + 1}. ${failure.fullName}`,
      `   类型：${failure.kind === "suite" ? "套件执行错误" : "断言失败"}`,
      `   套件路径：${failure.suiteName}`,
      `   状态：${failure.status}`,
      `   耗时：${formatDuration(failure.duration)}`,
      `   位置：${failureLocation(failure) || "未提供"}`,
    );
    if (failure.failureMessages.length > 0) {
      lines.push("   失败消息 / 堆栈：");
      for (const message of failure.failureMessages) {
        lines.push(
          message
            .split(/\r?\n/)
            .map((line) => `   ${line}`)
            .join("\n"),
        );
      }
    } else {
      lines.push("   失败消息：报告未提供");
    }
    lines.push("");
  });
  return lines.join("\n");
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8",
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
