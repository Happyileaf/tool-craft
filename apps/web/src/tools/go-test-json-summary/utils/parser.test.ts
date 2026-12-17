import { describe, expect, it } from "vitest";
import { DEFAULT_SAMPLE_INPUT } from "../constants";
import { summaryToJson, testsToCsv } from "./exporters";
import { filterTests, parseGoTestJson } from "./parser";
import { DEFAULT_FILTERS } from "../constants";
import type { GoTestFilters, TestCase } from "./types";

function line(event: Record<string, unknown>): string {
  return JSON.stringify(event);
}

function eventLines(...events: Array<Record<string, unknown>>): string {
  return events.map(line).join("\n");
}

function terminal(
  action: "pass" | "fail" | "skip",
  packageName: string,
  test?: string,
  elapsed?: number | string,
) {
  return {
    Action: action,
    Package: packageName,
    ...(test === undefined ? {} : { Test: test }),
    ...(elapsed === undefined ? {} : { Elapsed: elapsed }),
  };
}

function filters(overrides: Partial<GoTestFilters> = {}): GoTestFilters {
  return { ...DEFAULT_FILTERS, ...overrides };
}

describe("parseGoTestJson 测试归并", () => {
  it("按 package 与 test 归并 pass/fail/skip 和耗时", () => {
    const result = parseGoTestJson(
      eventLines(
        terminal("pass", "pkg/a", "TestPass", 0.125),
        terminal("fail", "pkg/a", "TestFail", 1.5),
        terminal("skip", "pkg/a", "TestSkip", 0),
        terminal("pass", "pkg/b", "TestPass", 0.4),
      ),
    );

    expect(result.summary.tests).toBe(4);
    expect(result.summary.counts).toEqual({
      pass: 2,
      fail: 1,
      skip: 1,
      running: 0,
      unknown: 0,
      bench: 0,
    });
    expect(result.tests.find((test) => test.name === "TestFail")).toMatchObject(
      {
        packageName: "pkg/a",
        status: "fail",
        elapsed: 1.5,
      },
    );
    expect(result.diagnostics).toEqual([]);
  });

  it("包级 fail、output 和 elapsed 不进入测试统计", () => {
    const result = parseGoTestJson(
      eventLines(
        { Action: "run", Package: "pkg/a", Test: "TestBroken" },
        { Action: "fail", Package: "pkg/a", Test: "TestBroken", Elapsed: 0.2 },
        { Action: "output", Package: "pkg/a", Output: "FAIL\tpkg/a\n" },
        terminal("fail", "pkg/a", undefined, 2.34),
      ),
    );

    expect(result.summary.tests).toBe(1);
    expect(result.summary.counts.fail).toBe(1);
    expect(result.packages).toHaveLength(1);
    expect(result.packages[0]).toMatchObject({
      name: "pkg/a",
      status: "fail",
      elapsed: 2.34,
      output: "FAIL\tpkg/a\n",
    });
    expect(result.tests[0]?.output).toBe("");
  });

  it("包级 pass 与只有测试事件的包分别保留状态", () => {
    const result = parseGoTestJson(
      eventLines(
        terminal("pass", "pkg/a", undefined, 0.8),
        terminal("pass", "pkg/b", "TestOK", 0.1),
      ),
    );

    expect(result.tests).toHaveLength(1);
    expect(result.packages.map((pkg) => [pkg.name, pkg.status])).toEqual([
      ["pkg/a", "pass"],
      ["pkg/b", "unknown"],
    ]);
    expect(result.packages[0]?.counts.pass).toBe(0);
    expect(result.packages[1]?.counts.pass).toBe(1);
  });

  it("保留 Output 原始换行、缩进并按测试分别聚合", () => {
    const first = "=== RUN   TestA\n\tfoo_test.go:1: first\n";
    const second = "    continuation\n";
    const packageOutput = "ok  \tpkg/a\n";
    const result = parseGoTestJson(
      eventLines(
        { Action: "output", Package: "pkg/a", Test: "TestA", Output: first },
        { Action: "output", Package: "pkg/a", Test: "TestB", Output: "B\n" },
        { Action: "output", Package: "pkg/a", Test: "TestA", Output: second },
        { Action: "output", Package: "pkg/a", Output: packageOutput },
      ),
    );

    expect(result.tests.find((test) => test.name === "TestA")?.output).toBe(
      first + second,
    );
    expect(result.tests.find((test) => test.name === "TestB")?.output).toBe(
      "B\n",
    );
    expect(result.packages[0]?.output).toBe(packageOutput);
    expect(result.summary.outputChars).toBe(
      first.length + second.length + "B\n".length + packageOutput.length,
    );
  });

  it("run/pause/cont 和只有 output 的测试显示运行中或未知", () => {
    const result = parseGoTestJson(
      eventLines(
        { Action: "run", Package: "pkg", Test: "TestRunning" },
        {
          Action: "output",
          Package: "pkg",
          Test: "TestUnknown",
          Output: "log\n",
        },
        { Action: "pause", Package: "pkg", Test: "TestPaused" },
        { Action: "cont", Package: "pkg", Test: "TestPaused" },
      ),
    );

    expect(
      result.tests.find((test) => test.name === "TestRunning")?.status,
    ).toBe("running");
    expect(
      result.tests.find((test) => test.name === "TestUnknown")?.status,
    ).toBe("unknown");
    expect(
      result.tests.find((test) => test.name === "TestPaused")?.status,
    ).toBe("running");
  });

  it("缺失或非法 Elapsed 保留 null，不伪造成 0", () => {
    const result = parseGoTestJson(
      eventLines(
        terminal("pass", "pkg", "TestMissing"),
        terminal("fail", "pkg", "TestNegative", -1),
        terminal("pass", "pkg", "TestText", "1.2"),
      ),
    );

    expect(result.tests.map((test) => test.elapsed)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("同一 package 下嵌套或同名测试以完整名称区分", () => {
    const result = parseGoTestJson(
      eventLines(
        terminal("pass", "pkg", "TestParent/child-a", 0.1),
        terminal("fail", "pkg", "TestParent/child-b", 0.2),
        terminal("pass", "pkg", "TestParent", 0.3),
      ),
    );

    expect(result.summary.tests).toBe(3);
    expect(result.tests.map((test) => test.name)).toEqual([
      "TestParent",
      "TestParent/child-a",
      "TestParent/child-b",
    ]);
  });
});

describe("parseGoTestJson 诊断与限制", () => {
  it("非法 JSON 行记录行号并继续解析后续有效行", () => {
    const result = parseGoTestJson(
      [
        line(terminal("pass", "pkg", "TestBefore")),
        "{not json",
        line(terminal("fail", "pkg", "TestAfter", 0.2)),
      ].join("\n"),
    );

    expect(result.summary.validEvents).toBe(2);
    expect(result.summary.rejectedEvents).toBe(1);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      line: 2,
      code: "invalid-json",
    });
    expect(result.tests.map((test) => test.status)).toEqual(["fail", "pass"]);
  });

  it("非对象、缺 Action/Package 和非法 Output 分别诊断且不中断", () => {
    const result = parseGoTestJson(
      [
        "[]",
        "null",
        line({ Package: "pkg", Test: "TestNoAction" }),
        line({ Action: "pass", Test: "TestNoPackage" }),
        line({ Action: "output", Package: "pkg", Test: "TestOutput" }),
        line({ Action: "pass", Package: "pkg", Test: "" }),
        line(terminal("skip", "pkg", "TestOK")),
      ].join("\n"),
    );

    expect(result.summary.validEvents).toBe(1);
    expect(result.summary.rejectedEvents).toBe(6);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      "non-object",
      "non-object",
      "invalid-event",
      "invalid-event",
      "invalid-event",
      "invalid-event",
    ]);
    expect(result.tests).toHaveLength(1);
  });

  it("空输入与只有空白行给出明确空状态", () => {
    const empty = parseGoTestJson("");
    const whitespace = parseGoTestJson("  \n\t\r\n");

    expect(empty).toMatchObject({ isEmpty: true, hasValidEvents: false });
    expect(whitespace).toMatchObject({ isEmpty: true, hasValidEvents: false });
    expect(whitespace.summary.blankLines).toBe(2);
    expect(whitespace.tests).toEqual([]);
  });

  it("只有畸形行时 hasValidEvents 为 false 但保留诊断", () => {
    const result = parseGoTestJson("not-json\n42\n");

    expect(result.isEmpty).toBe(false);
    expect(result.hasValidEvents).toBe(false);
    expect(result.diagnostics).toHaveLength(2);
    expect(result.packages).toEqual([]);
  });

  it("单条 Output 截断并明确告警，后续事件仍参与统计", () => {
    const result = parseGoTestJson(
      eventLines(
        {
          Action: "output",
          Package: "pkg",
          Test: "TestLong",
          Output: "abcdefghij",
        },
        terminal("fail", "pkg", "TestLong", 1),
      ),
      { maxOutputCharsPerEvent: 4 },
    );

    expect(result.tests[0]?.output).toBe("abcd");
    expect(result.tests[0]?.truncatedOutputEvents).toBe(1);
    expect(result.tests[0]?.status).toBe("fail");
    expect(
      result.warnings.some((warning) => warning.code === "output-event-limit"),
    ).toBe(true);
  });

  it("总输出预算耗尽后丢弃后续 Output，但不影响状态与耗时", () => {
    const result = parseGoTestJson(
      eventLines(
        { Action: "output", Package: "pkg", Test: "TestA", Output: "aaaa" },
        { Action: "output", Package: "pkg", Test: "TestA", Output: "bbbb" },
        terminal("pass", "pkg", "TestA", 0.5),
      ),
      { maxTotalOutputChars: 6 },
    );

    expect(result.tests[0]?.output).toBe("aaaabb");
    expect(result.tests[0]?.status).toBe("pass");
    expect(result.tests[0]?.elapsed).toBe(0.5);
    expect(
      result.warnings.some((warning) => warning.code === "output-total-limit"),
    ).toBe(true);
  });

  it("行数上限只处理前 N 行并产生告警", () => {
    const result = parseGoTestJson(
      eventLines(
        terminal("pass", "pkg", "Test1"),
        terminal("pass", "pkg", "Test2"),
        terminal("pass", "pkg", "Test3"),
      ),
      { maxLines: 2 },
    );

    expect(result.summary.totalLines).toBe(3);
    expect(result.summary.processedLines).toBe(2);
    expect(result.tests).toHaveLength(2);
    expect(
      result.warnings.some((warning) => warning.code === "line-limit"),
    ).toBe(true);
  });

  it("有效事件数达到上限后停止解析非空事件并告警", () => {
    const result = parseGoTestJson(
      eventLines(
        terminal("pass", "pkg", "Test1"),
        terminal("fail", "pkg", "Test2"),
      ),
      { maxEvents: 1 },
    );

    expect(result.summary.validEvents).toBe(1);
    expect(result.tests).toHaveLength(1);
    expect(
      result.warnings.some((warning) => warning.code === "event-limit"),
    ).toBe(true);
  });

  it("诊断展示条数受限但异常总数继续累计", () => {
    const result = parseGoTestJson("bad1\nbad2\n", { maxDiagnostics: 1 });

    expect(result.diagnostics).toHaveLength(1);
    expect(result.summary.diagnosticCount).toBe(2);
    expect(
      result.warnings.some((warning) => warning.code === "diagnostic-limit"),
    ).toBe(true);
  });

  it("兼容 CRLF 与末尾无换行", () => {
    const result = parseGoTestJson(
      `${line(terminal("pass", "pkg", "Test1"))}\r\n${line(terminal("skip", "pkg", "Test2"))}`,
    );

    expect(result.summary.totalLines).toBe(2);
    expect(result.tests).toHaveLength(2);
    expect(result.diagnostics).toEqual([]);
  });

  it("内置示例可直接解析且包含包级失败与三类测试状态", () => {
    const result = parseGoTestJson(DEFAULT_SAMPLE_INPUT);

    expect(result.diagnostics).toEqual([]);
    expect(result.hasValidEvents).toBe(true);
    expect(result.summary.counts).toMatchObject({ pass: 2, fail: 1, skip: 1 });
    expect(
      result.packages.find((pkg) => pkg.name.endsWith("/api"))?.status,
    ).toBe("fail");
  });
});

describe("筛选、排序与导出", () => {
  const result = parseGoTestJson(
    eventLines(
      terminal("pass", "pkg/a", "TestSlowPass", 3),
      terminal("fail", "pkg/a", "TestFailure", 1),
      terminal("skip", "pkg/b", "TestSkipped", 2),
      terminal("pass", "pkg/b", "TestNoElapsed"),
      {
        Action: "output",
        Package: "pkg/a",
        Test: "TestFailure",
        Output: "needle failure output\n",
      },
    ),
  );

  it("slowest 按耗时降序排列并排除 null", () => {
    const filtered = filterTests(result.tests, filters());

    expect(filtered.slowest.map((test) => test.name)).toEqual([
      "TestSlowPass",
      "TestSkipped",
      "TestFailure",
    ]);
    expect(filtered.tests).toHaveLength(4);
  });

  it("package、status 与 search 可组合筛选，搜索覆盖 Output", () => {
    expect(
      filterTests(result.tests, filters({ packageName: "pkg/a" })).tests,
    ).toHaveLength(2);
    expect(
      filterTests(result.tests, filters({ status: "fail" })).tests.map(
        (test) => test.name,
      ),
    ).toEqual(["TestFailure"]);
    expect(
      filterTests(result.tests, filters({ query: "NEEDLE failure" })).tests.map(
        (test) => test.name,
      ),
    ).toEqual(["TestFailure"]);
    expect(
      filterTests(
        result.tests,
        filters({
          packageName: "pkg/b",
          status: "pass",
          query: "nosuch",
        }),
      ).tests,
    ).toEqual([]);
  });

  it("CSV 转义引号、换行和公式前缀，并保留原始输出", () => {
    const test = {
      ...result.tests[0]!,
      name: 'Test"Quoted',
      output: '=CMD\nline1\nline2 "quoted"',
    };
    const csv = testsToCsv([test]);

    expect(csv.split("\r\n")).toHaveLength(2);
    expect(csv).toContain('"Test""Quoted"');
    expect(csv).toContain('"\'=CMD\nline1\nline2 ""quoted"""');
    expect(csv.startsWith('"package","test","status"')).toBe(true);
  });

  it("完整摘要 JSON 保留全部测试、包、诊断和限制，不被筛选裁剪", () => {
    const json = summaryToJson(result, filters({ status: "fail" }));
    const parsed = JSON.parse(json) as {
      tests: TestCase[];
      packages: unknown[];
      summary: { tests: number };
      scope: { filters: { status: string } };
    };

    expect(parsed.tests).toHaveLength(4);
    expect(parsed.packages).toHaveLength(2);
    expect(parsed.summary.tests).toBe(4);
    expect(parsed.scope.filters.status).toBe("fail");
    expect(json).toContain("needle failure output");
  });
});
