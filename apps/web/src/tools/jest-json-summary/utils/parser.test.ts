import { describe, expect, it } from "vitest";
import { DEFAULT_SAMPLE_INPUT } from "../constants";
import {
  failureToText,
  failuresToCsv,
  failuresToJson,
  failuresToText,
  reportToJson,
  testsToCsv,
  testsToJson,
} from "./exporters";
import {
  applyFilters,
  formatDuration,
  parseJestReport,
  parseJestReportResult,
  slowestSuites,
  slowestTests,
} from "./parser";

function assertion(overrides: Record<string, unknown> = {}) {
  return {
    ancestorTitles: ["math"],
    title: "adds",
    fullName: "math adds",
    status: "passed",
    duration: 12,
    failureMessages: [],
    location: null,
    ...overrides,
  };
}

function suite(overrides: Record<string, unknown> = {}) {
  return {
    name: "/repo/math.test.ts",
    status: "passed",
    startTime: 1000,
    endTime: 1200,
    assertionResults: [assertion()],
    message: "",
    ...overrides,
  };
}

function report(testResults: unknown[], overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    success: false,
    numTotalTestSuites: testResults.length,
    numTotalTests: 2,
    startTime: 1000,
    endTime: 5000,
    snapshot: {
      added: 1,
      matched: 8,
      unmatched: 1,
      updated: 0,
      unchecked: 2,
      total: 12,
      filesAdded: 1,
      filesRemoved: 0,
      filesUnmatched: 1,
      filesUpdated: 0,
    },
    testResults,
    ...overrides,
  });
}

const filters = { query: "", status: "all" as const };

describe("parseJestReport", () => {
  it("汇总多个 suite 的通过、失败、跳过、pending 与 todo", () => {
    const parsed = parseJestReport(
      report([
        suite({
          status: "failed",
          assertionResults: [
            assertion({ status: "passed", duration: 10 }),
            assertion({
              title: "bad",
              fullName: "math bad",
              status: "failed",
              duration: 30,
              failureMessages: ["Expected 1 to be 2"],
              location: { line: 8, column: 3 },
            }),
            assertion({ title: "skip", fullName: "math skip", status: "skipped", duration: null }),
            assertion({ title: "later", fullName: "math later", status: "pending", duration: null }),
            assertion({ title: "todo", fullName: "math todo", status: "todo", duration: null }),
          ],
        }),
        suite({
          name: "/repo/other.test.ts",
          status: "passed",
          assertionResults: [assertion({ fullName: "other works", duration: 20 })],
        }),
      ]),
    );

    expect(parsed.suites).toHaveLength(2);
    expect(parsed.suiteCounts).toMatchObject({ total: 2, passed: 1, failed: 1 });
    expect(parsed.testCounts).toMatchObject({
      total: 6,
      passed: 2,
      failed: 1,
      skipped: 1,
      pending: 1,
      todo: 1,
    });
    expect(parsed.snapshot).toMatchObject({
      added: 1,
      matched: 8,
      unmatched: 1,
      unchecked: 2,
      total: 12,
      filesAdded: 1,
    });
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0]).toMatchObject({
      kind: "assertion",
      fullName: "math bad",
      suiteName: "/repo/math.test.ts",
      duration: 30,
      failureMessages: ["Expected 1 to be 2"],
    });
    expect(parsed.failures[0]?.failureLocation).toBe("/repo/math.test.ts:8:3");
  });

  it("读取原始 Jest AggregatedResult 的 testFilePath 与套件 testResults", () => {
    const parsed = parseJestReport(
      report([
        {
          testFilePath: "/repo/raw.test.ts",
          perfStats: { start: 1000, end: 1180, runtime: 180 },
          numPassingTests: 1,
          numFailingTests: 0,
          numPendingTests: 0,
          numTodoTests: 0,
          skipped: false,
          testResults: [assertion({ numPassingAsserts: 2 })],
        },
      ]),
    );
    expect(parsed.suites[0]).toMatchObject({
      name: "/repo/raw.test.ts",
      status: "passed",
      duration: 180,
    });
    expect(parsed.tests[0]?.passingAsserts).toBe(2);
    expect(parsed.suiteDurationSum).toBe(180);
  });

  it("保留 testExecError，即使 suite 没有 assertionResults 中的失败", () => {
    const parsed = parseJestReport(
      report([
        suite({
          status: "failed",
          assertionResults: [assertion({ status: "passed" })],
          testExecError: {
            message: "Cannot find module './missing'",
            stack: "Error: Cannot find module './missing'\n at /repo/a.test.ts:1:1",
          },
        }),
      ]),
    );
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0]).toMatchObject({
      kind: "suite",
      title: "套件执行错误 testExecError",
      status: "failed",
    });
    expect(parsed.failures[0]?.failureMessages.join("\n")).toContain("Cannot find module");
    expect(parsed.failures[0]?.failureLocation).toContain("/repo/a.test.ts:1:1");
  });

  it("读取 assertionResults 的 failureMessages 与堆栈首帧", () => {
    const parsed = parseJestReport(
      report([
        suite({
          assertionResults: [
            assertion({
              status: "failed",
              failureMessages: [
                "expect(received).toBe(expected)",
                "at Object.<anonymous> (/repo/math.test.ts:42:13)",
              ],
              location: null,
            }),
          ],
        }),
      ]),
    );
    expect(parsed.tests[0]?.failureMessages).toHaveLength(2);
    expect(parsed.tests[0]?.failureLocation).toBe("/repo/math.test.ts:42:13");
  });

  it("拒绝缺失、异常 JSON 和缺少 testResults 的对象", () => {
    expect(parseJestReportResult("")).toMatchObject({
      ok: false,
      error: { path: "$" },
    });
    expect(parseJestReportResult("{not json")).toMatchObject({
      ok: false,
      error: { path: "$" },
    });
    expect(parseJestReportResult("[]")).toMatchObject({
      ok: false,
      error: { path: "$" },
    });
    expect(parseJestReportResult('{"success":true}')).toMatchObject({
      ok: false,
      error: { path: "$.testResults" },
    });
    expect(
      parseJestReportResult(JSON.stringify({ testResults: [{ name: "x" }] })),
    ).toMatchObject({ ok: false, error: { path: "$.testResults[0].assertionResults" } });
  });

  it("支持空套件和空报告，并将缺失耗时保留为 null", () => {
    const parsed = parseJestReport(
      report([], { startTime: undefined, endTime: undefined, numTotalTests: 0 }),
    );
    expect(parsed.suiteCounts.total).toBe(0);
    expect(parsed.testCounts.total).toBe(0);
    expect(parsed.failures).toEqual([]);
    expect(parsed.totalDuration).toBeNull();
    expect(parsed.suiteDurationSum).toBeNull();
    expect(parsed.warnings.join("\n")).toContain("没有任何测试套件");
    expect(formatDuration(null)).toBe("未提供");

    const emptySuite = parseJestReport(
      report([suite({ assertionResults: [], startTime: undefined, endTime: undefined })]),
    );
    expect(emptySuite.suiteCounts.total).toBe(1);
    expect(emptySuite.suiteDurationSum).toBeNull();
  });

  it("汇总套件耗时并优先使用顶层或 perfStats 的可靠耗时", () => {
    const parsed = parseJestReport(
      report([
        suite({ name: "a", startTime: 0, endTime: 100 }),
        suite({ name: "b", startTime: 0, endTime: 300 }),
      ]),
    );
    expect(parsed.suiteDurationSum).toBe(400);
    expect(parsed.totalDuration).toBe(4000);
    expect(parsed.durationSource).toBe("start-end");

    const withRuntime = parseJestReport(
      report(
        [suite({ perfStats: { start: 0, end: 999, runtime: 250 } })],
        { totalDuration: 4321, startTime: undefined, endTime: undefined },
      ),
    );
    expect(withRuntime.suites[0]?.duration).toBe(250);
    expect(withRuntime.totalDuration).toBe(4321);
    expect(withRuntime.durationSource).toBe("top-level");

    const suiteRange = parseJestReport(
      report([suite({ startTime: 100, endTime: 450 })], {
        startTime: undefined,
        endTime: undefined,
      }),
    );
    expect(suiteRange.totalDuration).toBe(350);
    expect(suiteRange.durationSource).toBe("suite-range");

    const suiteSum = parseJestReport(
      report([suite({ duration: 120, startTime: undefined, endTime: undefined })], {
        startTime: undefined,
        endTime: undefined,
      }),
    );
    expect(suiteSum.totalDuration).toBe(120);
    expect(suiteSum.durationSource).toBe("suite-sum");
  });

  it("格式化不同数量级的耗时", () => {
    expect(formatDuration(0)).toBe("0 ms");
    expect(formatDuration(12.345)).toBe("12.35 ms");
    expect(formatDuration(860)).toBe("860 ms");
    expect(formatDuration(1234)).toBe("1.234 s");
    expect(formatDuration(65_000)).toBe("1m 5.0s");
  });

  it("默认示例符合解析结构且原始总数与明细一致", () => {
    const sample = parseJestReport(DEFAULT_SAMPLE_INPUT);
    expect(sample.suiteCounts).toMatchObject({ total: 2, passed: 1, failed: 1 });
    expect(sample.testCounts).toMatchObject({
      total: 7,
      passed: 3,
      failed: 1,
      skipped: 1,
      pending: 1,
      todo: 1,
    });
    expect(sample.numTotalTests).toBe(sample.testCounts.total);
    expect(sample.numPassedTests).toBe(sample.testCounts.passed);
    expect(sample.numFailedTests).toBe(sample.testCounts.failed);
    expect(sample.failures[0]?.failureMessages[0]).toContain("特殊字符");
  });

  it("从混杂控制台文本提取首个完整 JSON，并限制输入大小", () => {
    const json = report([]);
    const parsed = parseJestReport(`console output\n${json}\nDone in 2s`);
    expect(parsed.extractedFromText).toBe(true);
    expect(parsed.suites).toEqual([]);
    expect(() => parseJestReport("x".repeat(5_000_001))).toThrow(/字符上限/);
  });
});

describe("筛选、排名和导出", () => {
  const parsed = parseJestReport(
    report([
      suite({
        name: "/repo/a.test.ts",
        assertionResults: [
          assertion({ duration: 100, fullName: "a passes" }),
          assertion({
            duration: 300,
            title: "explodes",
            fullName: "a explodes",
            status: "failed",
            failureMessages: ["Expected true\nat /repo/a.test.ts:9:2"],
          }),
          assertion({ duration: null, status: "pending", fullName: "a pending" }),
        ],
      }),
      suite({
        name: "/repo/b.test.ts",
        startTime: 2000,
        endTime: 2050,
        assertionResults: [assertion({ duration: 50, fullName: "b passes" })],
      }),
    ]),
  );

  it("按状态和名称路径筛选", () => {
    expect(applyFilters(parsed, filters).tests).toHaveLength(4);
    expect(applyFilters(parsed, { query: "a explode", status: "all" }).tests).toHaveLength(1);
    expect(applyFilters(parsed, { query: "b.test.ts", status: "all" }).tests).toHaveLength(1);
    expect(applyFilters(parsed, { query: "", status: "failed" }).failures).toHaveLength(1);
    expect(applyFilters(parsed, { query: "not-found", status: "all" }).tests).toHaveLength(0);
  });

  it("给出慢速 suite/test 排名且忽略缺失耗时", () => {
    expect(slowestSuites(parsed.suites, 1)[0]?.item.name).toBe("/repo/a.test.ts");
    expect(slowestTests(parsed.tests, 1)[0]?.item.fullName).toBe("a explodes");
  });

  it("导出包含 fullName、suiteName、消息、位置和耗时的 CSV/JSON/文本", () => {
    const failure = parsed.failures[0];
    if (!failure) throw new Error("expected one failure");
    const csv = failuresToCsv(parsed.failures);
    expect(csv).toContain("fullName,title,status,durationMs,location");
    expect(csv).toContain("/repo/a.test.ts");
    expect(csv).toContain("a explodes");
    expect(csv).toContain("300");
    expect(csv).toContain("Expected true");
    expect(csv).toContain('"Expected true\nat /repo/a.test.ts:9:2"');

    const json = failuresToJson(parsed);
    const decoded = JSON.parse(json);
    expect(decoded.failures[0]).toMatchObject({
      fullName: "a explodes",
      suiteName: "/repo/a.test.ts",
      duration: 300,
      failureLocation: "/repo/a.test.ts:9:2",
    });
    expect(reportToJson(parsed)).toContain('"testCounts"');
    expect(testsToJson(parsed.tests)).toContain('"fullName": "a passes"');

    const testCsv = testsToCsv(parsed.tests);
    expect(testCsv).toContain("ancestorTitles,fullName");
    expect(testCsv).toContain("math");
    expect(testCsv).toContain("a pending");

    const text = failuresToText(parsed);
    expect(text).toContain("a explodes");
    expect(text).toContain("/repo/a.test.ts:9:2");
    expect(text).toContain("Expected true");
    expect(failuresToText(parsed, [])).toContain("没有失败详情");
    expect(failureToText(failure)).toContain("fullName: a explodes");
    expect(failureToText(failure)).toContain("Expected true");
  });

  it("详情固定字段在失败模型与导出中始终可用", () => {
    const failure = parsed.failures[0];
    for (const key of [
      "kind",
      "suiteName",
      "fullName",
      "title",
      "status",
      "duration",
      "failureMessages",
      "location",
      "failureLocation",
    ] as const) {
      expect(failure).toHaveProperty(key);
    }
    expect(failure?.fullName).toBe("a explodes");
    expect(failure?.title).toBe("explodes");
    expect(failure?.failureMessages.join("")).toContain("Expected true");
    expect(failure?.failureLocation).toBe("/repo/a.test.ts:9:2");
  });
});
