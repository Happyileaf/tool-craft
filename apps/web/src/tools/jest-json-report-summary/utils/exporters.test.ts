import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, DEFAULT_SAMPLE_INPUT } from "../constants";
import {
  assertionsToCsv,
  failureTextSummary,
  failuresToJson,
  summaryToJson,
} from "./exporters";
import { filterReport } from "./filter";
import { parseJestReport } from "./parser";
import type { Assertion, JestReport } from "./types";

function sample(): JestReport {
  const result = parseJestReport(DEFAULT_SAMPLE_INPUT);
  if (!result.report) throw new Error(result.fatal ?? "sample missing");
  return result.report;
}

function failure(index: number): Assertion {
  return {
    id: `assertion-${index}`,
    suiteId: "suite-0",
    suiteName: "tests/a.test.ts",
    fullName: `group failure ${index}`,
    title: `failure ${index}`,
    ancestorTitles: ["group"],
    status: "failed",
    rawStatus: "failed",
    durationMs: index,
    failureMessages: [`message for failure ${index}\nsecond line`],
    failureDetails: null,
  };
}

describe("导出", () => {
  it("CSV 转义逗号、双引号、换行并中和公式开头", () => {
    const report = sample();
    const filtered = filterReport(report, {
      ...DEFAULT_FILTERS,
      status: "failed",
    });
    const csv = assertionsToCsv([
      ...filtered.failures,
      {
        ...failure(99),
        fullName: '=HYPERLINK("http://example.com")',
        failureMessages: ['a,"quoted"\nnext line'],
      },
    ]);

    expect(csv.startsWith('"suite","fullName"')).toBe(true);
    expect(csv).toContain('""approved""');
    expect(csv).toContain("'=HYPERLINK(");
    expect(csv).toContain('a,""quoted""\nnext line');
    expect(csv.split("\r\n").length).toBeGreaterThan(2);
  });

  it("JSON 导出可重新解析并保留完整 failureDetails", () => {
    const report = sample();
    const filtered = filterReport(report, DEFAULT_FILTERS);
    const json = summaryToJson(report, DEFAULT_FILTERS, filtered);
    const parsed = JSON.parse(json) as {
      overview: { numTotalTests: number };
      allAssertionCounts: { failed: number };
      assertions: Assertion[];
    };

    expect(parsed.overview.numTotalTests).toBe(6);
    expect(parsed.allAssertionCounts.failed).toBe(1);
    expect(parsed.assertions).toHaveLength(6);
    expect(parsed.assertions.find((item) => item.status === "failed")).toMatchObject({
      failureDetails: [{ expected: "approved", actual: "declined" }],
    });

    const failureJson = JSON.parse(failuresToJson(filtered.failures)) as {
      count: number;
      failures: Assertion[];
    };
    expect(failureJson.count).toBe(1);
    expect(failureJson.failures[0]?.failureMessages[0]).toContain("Received");
  });

  it("纯文本摘要包含全部筛选失败项，不受预览数量限制", () => {
    const report = sample();
    const failures = Array.from({ length: 25 }, (_, index) => failure(index));
    const text = failureTextSummary(report, DEFAULT_FILTERS, failures);

    expect(text).toContain("失败明细：25 条");
    for (let index = 0; index < 25; index += 1) {
      expect(text).toContain(`group failure ${index}`);
      expect(text).toContain(`message for failure ${index}`);
    }
  });
});
