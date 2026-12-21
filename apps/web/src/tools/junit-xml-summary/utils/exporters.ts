import { formatDuration } from "./parser";
import type { JUnitAnalysis, TestCase } from "./types";

function markdownCell(value: unknown): string {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, "<br>");
}

function markdownTable(headers: string[], rows: Array<Array<string | number | null>>): string {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(markdownCell).join(" | ")} |`),
  ].join("\n");
}

function codeBlock(value: string): string {
  const longestRun = value.match(/`+/g)?.reduce((max, run) => Math.max(max, run.length), 0) ?? 0;
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}\n${value || "(空)"}\n${fence}`;
}

export function analysisToJson(analysis: JUnitAnalysis): string {
  return JSON.stringify(
    {
      format: "junit-xml-summary",
      version: 1,
      durationNote:
        "durationMs/durationSeconds are the sum of reported durations across test cases, suites or reports, not elapsed wall-clock time. Missing values are not zero; durationComplete indicates whether every item contributed a duration.",
      privacyNote: "system-out and system-err contents are never included; only presence flags are retained.",
      summary: {
        tests: analysis.tests,
        failures: analysis.failures,
        errors: analysis.errors,
        skipped: analysis.skipped,
        passed: analysis.passed,
        unknown: analysis.unknown,
        passRate: analysis.passRate,
        executedPassRate: analysis.executedPassRate,
        durationMs: analysis.durationMs,
        durationSeconds: analysis.durationSeconds,
        durationComplete: analysis.durationComplete,
        durationSource: analysis.durationSource,
      },
      reports: analysis.reports,
      files: analysis.files,
      suites: analysis.suites,
      classes: analysis.classes,
      testCases: analysis.testCases,
      issues: analysis.issues,
    },
    null,
    2,
  );
}

export function analysisToMarkdown(analysis: JUnitAnalysis): string {
  const lines: string[] = [
    "# JUnit XML 测试报告汇总",
    "",
    `> 耗时合计 **${formatDuration(analysis.durationMs)}**。这是各报告/套件/用例声明耗时的**算术求和，不是墙钟时间**，不能代表实际运行时长；缺失耗时不按 0 处理（完整：${analysis.durationComplete ? "是" : "否"}，来源：${analysis.durationSource}）。`,
    "",
    "## 总览",
    "",
    markdownTable(
      ["tests", "passed", "failures", "errors", "skipped", "unknown", "通过率", "执行通过率"],
      [[
        analysis.tests,
        analysis.passed,
        analysis.failures,
        analysis.errors,
        analysis.skipped,
        analysis.unknown,
        analysis.passRate === null ? "—" : `${analysis.passRate.toFixed(2)}%`,
        analysis.executedPassRate === null ? "—" : `${analysis.executedPassRate.toFixed(2)}%`,
      ]],
    ),
    "",
    "通过率 = passed / tests；执行通过率 = passed / (tests - skipped)。passed 按实际 testcase 状态计算，skipped 不计入 passed。",
    "",
    "## 按报告 / 文件",
    "",
    markdownTable(
      ["文件", "报告", "tests", "passed", "failures", "errors", "skipped", "耗时合计"],
      analysis.reports.map((report) => [
        report.sourceName,
        report.rootName,
        report.tests,
        report.passed,
        report.failures,
        report.errors,
        report.skipped,
        formatDuration(report.durationMs),
      ]),
    ),
    "",
    "## 按套件",
    "",
    markdownTable(
      ["套件路径", "文件", "tests", "passed", "failures", "errors", "skipped", "耗时"],
      analysis.suites.map((suite) => [
        suite.path || "(未命名套件)",
        suite.fileName,
        suite.tests,
        suite.passed,
        suite.failures,
        suite.errors,
        suite.skipped,
        formatDuration(suite.durationMs),
      ]),
    ),
    "",
    "## 按类",
    "",
    markdownTable(
      ["classname", "tests", "passed", "failures", "errors", "skipped", "耗时合计（用例）"],
      analysis.classes.map((item) => [
        item.classname,
        item.tests,
        item.passed,
        item.failures,
        item.errors,
        item.skipped,
        formatDuration(item.durationMs),
      ]),
    ),
    "",
    "## 最慢用例（前 20）",
    "",
    markdownTable(
      ["用例", "classname", "状态", "time"],
      [...analysis.testCases]
        .filter((testCase) => testCase.timeMs !== null)
        .sort((a, b) => (b.timeMs ?? 0) - (a.timeMs ?? 0))
        .slice(0, 20)
        .map((testCase) => [testCase.name, testCase.classname, testCase.status, formatDuration(testCase.timeMs)]),
    ),
    "",
    "## 失败与错误",
    "",
  ];

  const failedCases = analysis.testCases.filter((testCase) => testCase.issues.length > 0);
  if (failedCases.length === 0) {
    lines.push("未发现 failure 或 error。", "");
  } else {
    for (const testCase of failedCases) {
      lines.push(`### ${testCase.classname ? `${testCase.classname} / ` : ""}${testCase.name || "(未命名用例)"}`);
      lines.push("", `- 文件：${testCase.fileName}`, `- 套件：${testCase.suitePath || "—"}`);
      if (testCase.file) lines.push(`- 源码文件：${testCase.file}`);
      lines.push(`- 状态：${testCase.status}`, "");
      for (const issue of testCase.issues) {
        lines.push(`**${issue.kind}${issue.type ? ` · ${issue.type}` : ""}**`, "");
        if (issue.message) lines.push(issue.message, "");
        if (issue.text) lines.push(codeBlock(issue.text), "");
      }
    }
  }

  lines.push("## 解析问题", "");
  if (analysis.issues.length === 0) lines.push("无。", "");
  else {
    for (const issue of analysis.issues) {
      lines.push(`- [${issue.severity}] ${issue.source}: ${issue.message}`);
    }
    lines.push("");
  }
  lines.push("---", "");
  lines.push("system-out / system-err 正文不会导出，仅记录是否存在。", "");
  return lines.join("\n");
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function testCasesToCsv(testCases: TestCase[]): string {
  const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const headers = ["file", "suite", "classname", "name", "status", "time_seconds", "failure_message", "failure_type", "stack"];
  const rows = testCases.map((testCase) => [
    testCase.fileName,
    testCase.suitePath,
    testCase.classname,
    testCase.name,
    testCase.status,
    testCase.time ?? "",
    testCase.issues.map((issue) => issue.message).join("\n"),
    testCase.issues.map((issue) => issue.type).join("\n"),
    testCase.issues.map((issue) => issue.text).join("\n"),
  ]);
  return `﻿${[headers, ...rows].map((row) => row.map(escape).join(",")).join("\r\n")}`;
}
