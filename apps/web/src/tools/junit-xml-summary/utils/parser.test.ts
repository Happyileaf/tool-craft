import { describe, expect, it } from "vitest";
import { DEFAULT_SAMPLE_INPUT } from "../constants";
import { analysisToJson, analysisToMarkdown, testCasesToCsv } from "./exporters";
import {
  analyzeXmlInputs,
  collectFailureDetails,
  filterTestCases,
  formatDuration,
  slowestTests,
} from "./parser";

function xml(body: string, attributes = ""): string {
  return `<testsuite name="suite" ${attributes}>${body}</testsuite>`;
}

const passed = `<testcase name="ok" classname="pkg.Math" file="Math.ts" time="0.1"/>`;
const failed = `<testcase name="bad" classname="pkg.Math" time="0.3"><failure message="expected 4 to equal 5" type="AssertionError"><![CDATA[AssertionError: expected 4 to equal 5
 at Math.test.ts:18]]></failure></testcase>`;
const error = `<testcase name="boom" classname="pkg.Api" time="0.5"><error message="ECONNREFUSED" type="RuntimeError">RuntimeError: ECONNREFUSED
 at client.ts:42</error></testcase>`;
const skipped = `<testcase name="later" classname="pkg.Math"><skipped message="unsupported"/></testcase>`;

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("Expected value to be defined");
  return value;
}

describe("analyzeXmlInputs", () => {
  it("汇总多份报告的实际状态、通过率和求和耗时，跳过不计为通过", () => {
    const analysis = analyzeXmlInputs([
      { name: "one.xml", content: xml(passed + failed + error + skipped, 'time="2"') },
      {
        name: "two.xml",
        content: `<testsuite name="second" time="1"><testcase name="ok2" classname="pkg.Api" time="1"/></testsuite>`,
      },
    ]);

    expect(analysis.reports).toHaveLength(2);
    expect(analysis).toMatchObject({
      tests: 5,
      passed: 2,
      failures: 1,
      errors: 1,
      skipped: 1,
      unknown: 0,
      durationMs: 3000,
      durationSeconds: 3,
      durationComplete: true,
      durationSource: "report",
    });
    expect(analysis.passRate).toBe(40);
    expect(analysis.executedPassRate).toBe(50);
    expect(analysis.testCases.find((testCase) => testCase.name === "later")?.status).toBe("skipped");
    expect(analysis.issues.filter((issue) => issue.severity === "error")).toHaveLength(0);
    expect(formatDuration(analysis.durationMs)).toBe("3 s");
  });

  it("拆分同一粘贴中的多份 XML 文档并生成报告/文件聚合", () => {
    const analysis = analyzeXmlInputs([
      { content: `${xml(passed)}<?xml version="1.0"?><testsuite name="other"><testcase name="second" time="0.2"/></testsuite>` },
    ]);
    expect(analysis.reports).toHaveLength(2);
    expect(analysis.tests).toBe(2);
    expect(analysis.files).toHaveLength(1);
    expect(required(analysis.files[0]).reports).toBe(2);
  });

  it("登记全部嵌套套件，支持按父套件或子套件过滤", () => {
    const content = `<testsuites><testsuite name="parent" time="3"><testcase name="parent-case" classname="pkg.Parent" time="1"/>
      <testsuite name="child" time="2"><testcase name="child-case" classname="pkg.Child" time="2"/>
        <testsuite name="grandchild"><testcase name="deep" classname="pkg.Deep"/></testsuite>
      </testsuite>
      <testsuite name="sibling"><testcase name="sibling-case"/></testsuite>
    </testsuite></testsuites>`;
    const analysis = analyzeXmlInputs([{ name: "nested.xml", content }]);

    expect(analysis.suites.map((suite) => suite.path)).toEqual([
      "parent",
      "parent / child",
      "parent / child / grandchild",
      "parent / sibling",
    ]);
    const parent = required(analysis.suites[0]);
    const child = required(analysis.suites[1]);
    expect(parent).toMatchObject({ tests: 4, passed: 4, durationMs: 3000 });
    expect(child).toMatchObject({ tests: 2, passed: 2, durationMs: 2000 });
    expect(child.parentId).toBe(parent.id);

    expect(filterTestCases(analysis.testCases, { query: "", status: "all", suiteId: parent.id })).toHaveLength(4);
    expect(filterTestCases(analysis.testCases, { query: "", status: "all", suiteId: child.id }).map((item) => item.name)).toEqual(["child-case", "deep"]);
    expect(required(analysis.suites[2]).classNames).toContain("pkg.Deep");
  });

  it("保留 file/classname/name/time 和 failure/error 消息、类型及堆栈", () => {
    const analysis = analyzeXmlInputs([{ name: "details.xml", content: xml(failed + error) }]);
    const failure = analysis.testCases.find((testCase) => testCase.name === "bad");
    expect(failure).toMatchObject({ classname: "pkg.Math", time: 0.3, timeMs: 300, status: "failed" });
    expect(required(required(failure).issues[0])).toMatchObject({
      kind: "failure",
      message: "expected 4 to equal 5",
      type: "AssertionError",
    });
    expect(required(required(failure).issues[0]).text).toContain("at Math.test.ts:18");
    expect(collectFailureDetails(analysis.testCases)).toHaveLength(2);
    expect(analysis.classes.find((item) => item.classname === "pkg.Api")?.errors).toBe(1);
  });

  it("支持状态、套件和关键字组合筛选，包括失败堆栈文本", () => {
    const analysis = analyzeXmlInputs([{ name: "filter.xml", content: xml(passed + failed + error + skipped) }]);
    expect(filterTestCases(analysis.testCases, { query: "", status: "failed", suiteId: "" }).map((item) => item.name)).toEqual(["bad"]);
    expect(filterTestCases(analysis.testCases, { query: "ECONNREFUSED", status: "all", suiteId: "" }).map((item) => item.name)).toEqual(["boom"]);
    expect(filterTestCases(analysis.testCases, { query: "no-such-file.ts", status: "all", suiteId: "" })).toHaveLength(0);
    expect(filterTestCases(analysis.testCases, { query: "unsupported", status: "skipped", suiteId: "" })).toHaveLength(1);
  });

  it("最慢用例按耗时降序且不虚构缺失耗时", () => {
    const analysis = analyzeXmlInputs([{ content: xml(passed + failed + skipped) }]);
    expect(slowestTests(analysis.testCases).map((testCase) => testCase.name)).toEqual(["bad", "ok"]);
    expect(analysis.classes.find((item) => item.classname === "pkg.Math")?.durationMs).toBe(400);
  });

  it("语法错误、非 JUnit 根和非法数字只影响对应报告，并产生警告", () => {
    const valid = xml(passed, 'tests="99" time="not-a-number"');
    const analysis = analyzeXmlInputs([
      { name: "broken.xml", content: "<testsuite><testcase></testsuite>" },
      { name: "wrong.xml", content: "<html><body>no</body></html>" },
      { name: "valid.xml", content: valid },
    ]);
    expect(analysis.tests).toBe(1);
    expect(analysis.reports).toHaveLength(1);
    expect(analysis.issues.filter((issue) => issue.severity === "error")).toHaveLength(2);
    expect(analysis.warnings.some((issue) => issue.message.includes('time="not-a-number"'))).toBe(true);
    expect(analysis.warnings.some((issue) => issue.message.includes("声明的 tests=99"))).toBe(true);
    expect(analysis.warnings.some((issue) => issue.message.includes("实际 testcase"))).toBe(true);
    expect(analysis.durationMs).toBe(100);
    expect(analysis.durationSource).toBe("testcases");
    expect(analysis.durationComplete).toBe(true);
  });

  it("同名同内容重复文件跳过，不同粘贴来源不误判", () => {
    const content = xml(passed);
    const analysis = analyzeXmlInputs([
      { content },
      { content },
      { name: "same.xml", content },
      { name: "same.xml", content },
      { name: "different.xml", content: xml(passed) },
    ]);
    expect(analysis.tests).toBe(4);
    expect(analysis.warnings.filter((warning) => warning.message.includes("重复文件"))).toHaveLength(1);
  });

  it("限制文件数量、单文件与总大小，且不阻塞其他文件", () => {
    const analysis = analyzeXmlInputs(
      [
        { name: "huge.xml", content: "x".repeat(100), size: 301 },
        { name: "one.xml", content: xml(passed) },
        { name: "two.xml", content: xml(passed) },
      ],
      { maxFiles: 2, maxFileBytes: 300, maxTotalBytes: 1000 },
    );
    expect(analysis.tests).toBe(1);
    expect(analysis.issues.filter((issue) => issue.severity === "error").map((issue) => issue.source)).toEqual(["huge.xml", "two.xml"]);

    const totalLimit = analyzeXmlInputs(
      [
        { name: "one.xml", content: xml(passed), size: 60 },
        { name: "two.xml", content: xml(passed), size: 60 },
      ],
      { maxFiles: 20, maxFileBytes: 1000, maxTotalBytes: 100 },
    );
    expect(totalLimit.tests).toBe(1);
    expect(totalLimit.issues.some((issue) => issue.message.includes("总大小"))).toBe(true);
  });

  it("空输入给出错误，样例可完整解析", () => {
    const empty = analyzeXmlInputs([{ content: "   " }]);
    expect(empty.issues[0]).toMatchObject({ severity: "error" });
    const sample = analyzeXmlInputs([{ name: "sample.xml", content: DEFAULT_SAMPLE_INPUT }]);
    expect(sample.reports).toHaveLength(2);
    expect(sample.tests).toBe(6);
    expect(sample.suites.length).toBeGreaterThanOrEqual(4);
    expect(sample.testCases.some((testCase) => testCase.hasSystemOut)).toBe(true);
  });
});

describe("exports", () => {
  it("JSON 保留分析明细但不导出 system-out 正文", () => {
    const secretCase = `<testcase name="secret-log" classname="pkg.Secret" file="Math.ts"><system-out>TOP-SECRET-TOKEN</system-out><system-err>TOP-SECRET-ERR</system-err></testcase>`;
    const analysis = analyzeXmlInputs([{ name: "secret.xml", content: xml(secretCase + failed) }]);
    const json = analysisToJson(analysis);
    const csv = testCasesToCsv(analysis.testCases);
    const parsed = JSON.parse(json) as {
      summary: { tests: number };
      testCases: Array<{ file: string; systemOut?: string }>;
      durationNote: string;
    };
    expect(json).not.toContain("TOP-SECRET-TOKEN");
    expect(json).not.toContain("TOP-SECRET-ERR");
    expect(csv).not.toContain("TOP-SECRET-TOKEN");
    expect(csv).not.toContain("TOP-SECRET-ERR");
    expect(parsed.summary.tests).toBe(2);
    expect(parsed.testCases[0]).toHaveProperty("file", "Math.ts");
    expect(parsed.durationNote).toContain("not elapsed wall-clock time");
    expect(parsed.testCases.some((testCase) => "systemOut" in testCase)).toBe(false);
  });

  it("Markdown 包含耗时非墙钟声明、套件/类分布、最慢用例和失败堆栈", () => {
    const analysis = analyzeXmlInputs([{ name: "report.xml", content: xml(passed + failed + error) }]);
    const markdown = analysisToMarkdown(analysis);
    expect(markdown).toContain("算术求和，不是墙钟时间");
    expect(markdown).toContain("## 按套件");
    expect(markdown).toContain("## 按类");
    expect(markdown).toContain("## 最慢用例");
    expect(markdown).toContain("expected 4 to equal 5");
    expect(markdown).toContain("at client.ts:42");
  });
});
