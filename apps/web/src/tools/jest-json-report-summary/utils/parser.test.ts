import { describe, expect, it } from "vitest";
import { normalizeJestReport, parseJestReport } from "./parser";

type RawRecord = Record<string, unknown>;

function assertion(overrides: RawRecord = {}): RawRecord {
  return {
    ancestorTitles: ["suite"],
    fullName: "suite works",
    title: "works",
    status: "passed",
    duration: 10,
    failureMessages: [],
    ...overrides,
  };
}

function suite(overrides: RawRecord = {}): RawRecord {
  return {
    name: "tests/example.test.ts",
    status: "passed",
    startTime: 1_000,
    endTime: 2_500,
    assertionResults: [assertion()],
    ...overrides,
  };
}

function report(overrides: RawRecord = {}): RawRecord {
  return {
    success: true,
    startTime: 1_000,
    endTime: 3_000,
    numTotalTests: 1,
    numPassedTests: 1,
    numFailedTests: 0,
    numPendingTests: 0,
    numTodoTests: 0,
    numTotalTestSuites: 1,
    testResults: [suite()],
    ...overrides,
  };
}

function parseRaw(raw: RawRecord) {
  const result = normalizeJestReport(raw);
  if (!result.report) throw new Error(result.fatal ?? "report missing");
  return result;
}

describe("parseJestReport", () => {
  it("统计通过、失败、pending、todo、skipped，并保留完整失败信息", () => {
    const failureMessages = [
      'Expected: "approved"\nReceived: "declined"\n  at test.ts:42',
      "第二个错误\n多行内容",
    ];
    const result = parseRaw(
      report({
        success: false,
        numTotalTests: 6,
        numPassedTests: 1,
        numFailedTests: 1,
        numPendingTests: 1,
        numTodoTests: 1,
        testResults: [
          suite({
            status: "failed",
            assertionResults: [
              assertion({ title: "pass", fullName: "suite pass" }),
              assertion({
                title: "fail",
                fullName: "suite fail",
                status: "failed",
                duration: 25,
                failureMessages,
                failureDetails: [{ actual: "declined", expected: "approved" }],
              }),
              assertion({ title: "pending", status: "pending", duration: 0 }),
              assertion({ title: "todo", status: "todo" }),
              assertion({ title: "skip", status: "skipped" }),
              assertion({ title: "off", status: "disabled" }),
            ],
          }),
        ],
      }),
    );

    expect(result.fatal).toBeNull();
    expect(result.report?.overview).toMatchObject({
      success: false,
      numTotalTests: 6,
      numPassedTests: 1,
      numFailedTests: 1,
      numPendingTests: 1,
      numTodoTests: 1,
    });
    expect(result.report?.assertionCounts).toEqual({
      total: 6,
      passed: 1,
      failed: 1,
      pending: 1,
      todo: 1,
      skipped: 1,
      disabled: 1,
      unknown: 0,
    });
    expect(result.report?.suites).toHaveLength(1);
    expect(result.report?.suites[0]?.counts.failed).toBe(1);
    expect(result.report?.assertions[1]).toMatchObject({
      title: "fail",
      status: "failed",
      durationMs: 25,
      failureMessages,
      failureDetails: [{ actual: "declined", expected: "approved" }],
    });
    expect(result.report?.duration).toMatchObject({
      totalMs: 1_500,
      source: "suite-sum",
      suiteSumMs: 1_500,
      suitesWithDuration: 1,
      suitesMissingDuration: 0,
      suiteTimingComplete: true,
      wallClockMs: 1_500,
      globalRangeMs: 2_000,
    });
  });

  it("递归处理嵌套 assertionResults、ancestorTitles 和 fullName", () => {
    const result = parseRaw(
      report({
        testResults: [
          suite({
            assertionResults: [
              {
                title: "Payment",
                ancestorTitles: ["Payment"],
                assertionResults: [
                  {
                    title: "create",
                    ancestorTitles: ["Payment", "create"],
                    assertionResults: [
                      assertion({
                        title: "works",
                        fullName: "Payment create works",
                        ancestorTitles: ["Payment", "create"],
                      }),
                    ],
                  },
                ],
              },
              assertion({
                title: "fallback",
                fullName: undefined,
                ancestorTitles: ["Outer", "Inner"],
                status: "failed",
                failureMessages: undefined,
              }),
            ],
          }),
        ],
      }),
    );

    expect(result.report?.assertions).toHaveLength(2);
    expect(result.report?.assertions[0]).toMatchObject({
      title: "works",
      fullName: "Payment create works",
      ancestorTitles: ["Payment", "create"],
    });
    expect(result.report?.assertions[1]).toMatchObject({
      title: "fallback",
      fullName: "Outer › Inner › fallback",
      ancestorTitles: ["Outer", "Inner"],
      failureMessages: [],
      failureDetails: null,
    });
    expect(result.report?.assertionCounts.failed).toBe(1);
  });

  it("缺失可选计数、success、时间和失败信息时保持 null / 空数组", () => {
    const result = normalizeJestReport({
      testResults: [
        {
          assertionResults: [{ title: "only title", status: "passed" }],
        },
      ],
    });
    if (!result.report) throw new Error(result.fatal ?? "report missing");

    expect(result.report.overview).toMatchObject({
      success: null,
      startTime: null,
      endTime: null,
      reportedDurationMs: null,
      numTotalTests: null,
      numPassedTests: null,
      numFailedTests: null,
      numPendingTests: null,
      numTodoTests: null,
      numTotalTestSuites: null,
      snapshot: null,
    });
    expect(result.report?.duration).toMatchObject({
      totalMs: null,
      source: null,
      suiteSumMs: null,
      suitesWithDuration: 0,
      suitesMissingDuration: 1,
      suiteTimingComplete: false,
      wallClockMs: null,
      globalRangeMs: null,
    });
    expect(result.report?.suites[0]).toMatchObject({
      durationMs: null,
      startTime: null,
      endTime: null,
      failureMessages: [],
    });
    expect(result.report?.assertions[0]?.durationMs).toBeNull();
    expect(Number.isNaN(result.report?.duration.totalMs)).toBe(false);
  });

  it("空 testResults 保留成功状态并给出 warning，而不是虚构断言", () => {
    const result = parseRaw(
      report({
        testResults: [],
        numTotalTests: 0,
        numPassedTests: 0,
        numFailedTests: 0,
        numPendingTests: 0,
        numTodoTests: 0,
        numTotalTestSuites: 0,
      }),
    );

    expect(result.report?.overview.success).toBe(true);
    expect(result.report?.assertions).toEqual([]);
    expect(result.report?.assertionCounts.total).toBe(0);
    expect(result.diagnostics[0]).toMatchObject({
      severity: "warning",
      code: "empty-test-results",
      path: "$.testResults",
    });
  });

  it("无效 JSON、顶层类型和缺失 testResults 返回可理解的 fatal", () => {
    const invalidJson = parseJestReport('{"testResults": [');
    expect(invalidJson.report).toBeNull();
    expect(invalidJson.fatal).toContain("JSON 语法错误");

    const arrayRoot = normalizeJestReport([]);
    expect(arrayRoot.fatal).toContain("顶层必须是 JSON 对象");

    const missing = normalizeJestReport({ success: true });
    expect(missing.fatal).toContain("$.testResults");
    expect(missing.report).toBeNull();

    expect(parseJestReport("   ")).toMatchObject({
      isEmpty: true,
      report: null,
      fatal: null,
    });
  });

  it("跳过无效套件和断言，并在 JSON 路径记录类型问题", () => {
    const result = normalizeJestReport(
      report({
        numTotalTests: "6",
        startTime: "tomorrow",
        testResults: [
          null,
          suite({
            name: 42,
            startTime: 2_000,
            endTime: 1_000,
            duration: "12",
            failureMessages: "not-array",
            assertionResults: [
              null,
              { title: "bad duration", status: "passed", duration: "20" },
              { title: "weird", status: "unknownish" },
            ],
          }),
        ],
      }),
    );

    expect(result.fatal).toBeNull();
    expect(result.report?.suites).toHaveLength(1);
    expect(result.report?.suites[0]?.name).toContain("未命名套件");
    expect(result.report?.suites[0]?.durationMs).toBeNull();
    expect(result.report?.assertions).toHaveLength(2);
    expect(result.report?.overview.numTotalTests).toBeNull();
    expect(result.report?.overview.startTime).toBeNull();
    const paths = result.diagnostics.map((diagnostic) => diagnostic.path);
    expect(paths).toContain("$.numTotalTests");
    expect(paths).toContain("testResults[0]");
    expect(paths).toContain("testResults[1].duration");
    expect(paths).toContain("testResults[1].assertionResults[0]");
    expect(paths).toContain(
      "testResults[1].assertionResults[1].duration",
    );
  });

  it("没有套件耗时时依次回退顶层 duration 和全局时间范围", () => {
    const durationFallback = parseRaw(
      report({
        duration: 4321,
        testResults: [suite({ startTime: undefined, endTime: undefined })],
      }),
    );
    expect(durationFallback.report?.duration).toMatchObject({
      totalMs: 4321,
      source: "global-duration",
    });

    const rangeFallback = parseRaw(
      report({
        startTime: 100,
        endTime: 450,
        duration: undefined,
        testResults: [suite({ startTime: undefined, endTime: undefined })],
      }),
    );
    expect(rangeFallback.report?.duration).toMatchObject({
      totalMs: 350,
      source: "global-range",
      globalRangeMs: 350,
    });
  });

  it("套件耗时合计不会把缺失耗时当成零", () => {
    const result = parseRaw(
      report({
        testResults: [
          suite({ name: "a", startTime: 0, endTime: 100 }),
          suite({ name: "b", startTime: undefined, endTime: undefined }),
        ],
      }),
    );

    expect(result.report?.duration).toMatchObject({
      suiteSumMs: 100,
      totalMs: 100,
      suitesWithDuration: 1,
      suitesMissingDuration: 1,
      suiteTimingComplete: false,
    });
  });
});
