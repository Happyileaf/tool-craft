import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS } from "../constants";
import { filterReport, topSlowest } from "./filter";
import { normalizeJestReport } from "./parser";
import type { JestFilters } from "./types";

function parsedReport() {
  const result = normalizeJestReport({
    success: false,
    numTotalTests: 5,
    testResults: [
      {
        name: "tests/a.test.ts",
        status: "failed",
        startTime: 0,
        endTime: 1_000,
        assertionResults: [
          {
            title: "alpha passes",
            fullName: "group alpha passes",
            ancestorTitles: ["group"],
            status: "passed",
            duration: 9,
          },
          {
            title: "beta fails",
            fullName: "group beta fails",
            ancestorTitles: ["group"],
            status: "failed",
            duration: 100,
            failureMessages: ["expected 1 to be 2"],
          },
        ],
      },
      {
        name: "tests/b.test.ts",
        status: "failed",
        startTime: 0,
        endTime: 2_000,
        assertionResults: [
          {
            title: "gamma fails",
            fullName: "other gamma fails",
            ancestorTitles: ["other"],
            status: "failed",
            duration: 25,
            failureMessages: ["network timeout"],
          },
          {
            title: "delta todo",
            fullName: "other delta todo",
            ancestorTitles: ["other"],
            status: "todo",
            duration: null,
          },
          {
            title: "epsilon pending",
            fullName: "other epsilon pending",
            ancestorTitles: ["other"],
            status: "pending",
            duration: 50,
          },
        ],
      },
    ],
  });
  if (!result.report) throw new Error(result.fatal ?? "report missing");
  return result.report;
}

function filters(overrides: Partial<JestFilters> = {}): JestFilters {
  return { ...DEFAULT_FILTERS, ...overrides };
}

describe("filterReport", () => {
  it("按状态、套件和名称 / 祖先 / 失败消息搜索", () => {
    const report = parsedReport();

    const failed = filterReport(report, filters({ status: "failed" }));
    expect(failed.assertions.map((item) => item.title)).toEqual([
      "beta fails",
      "gamma fails",
    ]);
    expect(failed.failures).toHaveLength(2);
    expect(failed.suites).toHaveLength(2);

    const byMessage = filterReport(report, filters({ query: "NETWORK timeout" }));
    expect(byMessage.assertions.map((item) => item.title)).toEqual([
      "gamma fails",
    ]);
    expect(byMessage.suites.map((suite) => suite.name)).toEqual([
      "tests/b.test.ts",
    ]);

    const byAncestor = filterReport(report, filters({ query: "group" }));
    expect(byAncestor.assertions).toHaveLength(2);
    expect(byAncestor.suites).toHaveLength(1);

    const selected = filterReport(
      report,
      filters({ suiteId: "suite-1", status: "pending" }),
    );
    expect(selected.assertions.map((item) => item.title)).toEqual([
      "epsilon pending",
    ]);

    const empty = filterReport(report, filters({ query: "不存在的用例" }));
    expect(empty.assertions).toEqual([]);
    expect(empty.suites).toEqual([]);
    expect(empty.failures).toEqual([]);
  });

  it("耗时按数值降序，缺失耗时不参与排行，Top N 不修改原数组", () => {
    const report = parsedReport();
    const filtered = filterReport(report, DEFAULT_FILTERS);

    expect(filtered.slowestAssertions.map((item) => item.durationMs)).toEqual([
      100, 50, 25, 9,
    ]);
    expect(filtered.slowestSuites.map((suite) => suite.durationMs)).toEqual([
      2_000, 1_000,
    ]);
    expect(topSlowest(filtered.slowestAssertions, 2)).toHaveLength(2);
    expect(filtered.slowestAssertions).toHaveLength(4);
    expect(report.assertions).toHaveLength(5);
    expect(report.overview.numTotalTests).toBe(5);
  });

  it("筛选不会改变原始全量计数", () => {
    const report = parsedReport();
    filterReport(report, filters({ status: "failed", query: "beta" }));
    expect(report.assertionCounts).toMatchObject({
      total: 5,
      passed: 1,
      failed: 2,
      pending: 1,
      todo: 1,
    });
  });
});
