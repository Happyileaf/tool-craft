import { describe, expect, it } from "vitest";
import {
  analyzeMessages,
  appendPointer,
  createTextReport,
  parsePlaceholders,
  type AnalysisReport,
  type I18nIssue,
  type LanguageInput,
} from "./checker";

function json(value: Record<string, unknown>): string {
  return JSON.stringify(value, null, 2);
}

function analyze(
  baseline: Record<string, unknown> | string,
  target: Record<string, unknown> | string,
  language = "zh-CN",
): AnalysisReport {
  return analyzeMessages({
    baselineText: typeof baseline === "string" ? baseline : json(baseline),
    baselineLanguage: "en-US",
    comparisons: [
      {
        language,
        text: typeof target === "string" ? target : json(target),
      },
    ],
  });
}

function issuesFor(report: AnalysisReport, language = "zh-CN"): I18nIssue[] {
  return report.issues.filter((issue) => issue.language === language);
}

function codes(report: AnalysisReport, language = "zh-CN"): string[] {
  return issuesFor(report, language).map((issue) => issue.code);
}

function issue(
  report: AnalysisReport,
  code: I18nIssue["code"],
  language = "zh-CN",
): I18nIssue {
  const found = report.issues.find(
    (item) => item.code === code && item.language === language,
  );
  if (!found) {
    throw new Error(`Missing issue ${code} for ${language}`);
  }
  return found;
}

describe("键集合与多语言统计", () => {
  it("报告 missing-key 与 extra-key，并使用 JSON Pointer", () => {
    const report = analyze(
      { welcome: "Hello", bye: "Bye" },
      { welcome: "你好", added: "新增" },
    );

    expect(issue(report, "missing-key").pointer).toBe("/bye");
    expect(issue(report, "missing-key").severity).toBe("error");
    expect(issue(report, "extra-key").pointer).toBe("/added");
    expect(issue(report, "extra-key").severity).toBe("warning");
  });

  it("各对照语言独立解析、比较和计数", () => {
    const comparisons: LanguageInput[] = [
      { language: "zh-CN", text: json({ welcome: "你好" }) },
      {
        language: "fr-FR",
        text: json({ welcome: "Bonjour", bye: "Au revoir", extra: "X" }),
      },
    ];
    const report = analyzeMessages({
      baselineLanguage: "en-US",
      baselineText: json({ welcome: "Hello", bye: "Goodbye" }),
      comparisons,
    });

    expect(codes(report, "zh-CN")).toContain("missing-key");
    expect(codes(report, "fr-FR")).not.toContain("missing-key");
    expect(codes(report, "fr-FR")).toContain("extra-key");
    expect(report.languages.map((item) => item.language)).toEqual([
      "en-US",
      "zh-CN",
      "fr-FR",
    ]);
    expect(report.languages[1]?.errorCount).toBe(1);
    expect(report.languages[1]?.warningCount).toBe(0);
    expect(report.languages[2]?.errorCount).toBe(0);
    expect(report.languages[2]?.warningCount).toBe(1);
    expect(report.totals.baselineKeys).toBe(2);
    expect(report.totals.errors).toBe(1);
    expect(report.totals.warnings).toBe(1);
  });

  it("语言代码必填、去重且不区分大小写", () => {
    const report = analyzeMessages({
      baselineLanguage: "en-US",
      baselineText: "{}",
      comparisons: [
        { language: "en-us", text: "{}" },
        { language: " ", text: "{}" },
      ],
    });
    expect(
      report.issues.filter((item) => item.code === "duplicate-language"),
    ).toHaveLength(1);
    expect(
      report.issues.filter((item) => item.code === "required-language"),
    ).toHaveLength(1);
  });
});

describe("命名占位符", () => {
  it("检测 missing-placeholder 与 extra-placeholder", () => {
    const missing = analyze({ welcome: "Hello {name}" }, { welcome: "你好" });
    expect(issue(missing, "missing-placeholder").expected).toBe("{name}");
    expect(issue(missing, "missing-placeholder").pointer).toBe("/welcome");

    const extra = analyze({ welcome: "Hello" }, { welcome: "你好 {name}" });
    expect(issue(extra, "extra-placeholder").actual).toBe("{name}");
  });

  it("名称不同同时报告缺失与新增，不视为类型差异", () => {
    const report = analyze(
      { welcome: "Hello {name}" },
      { welcome: "Hello {userName}" },
    );
    expect(codes(report)).toContain("missing-placeholder");
    expect(codes(report)).toContain("extra-placeholder");
    expect(codes(report)).not.toContain("placeholder-kind-mismatch");
  });

  it("{name} 与 {{name}} 是不同语法机制并报告 kind mismatch", () => {
    const report = analyze(
      { welcome: "Hello {name}" },
      { welcome: "Hello {{name}}" },
    );
    const mismatch = issue(report, "placeholder-kind-mismatch");
    expect(mismatch.expected).toBe("{name}");
    expect(mismatch.actual).toBe("{{name}}");
    expect(codes(report)).not.toContain("missing-placeholder");
    expect(codes(report)).not.toContain("extra-placeholder");

    const parsed = parsePlaceholders("{one} {{two}}");
    expect(parsed.occurrences.map((item) => item.id)).toEqual([
      "brace:one",
      "double-brace:two",
    ]);
  });

  it("named 与 printf 归为 placeholder-kind-mismatch", () => {
    const report = analyze({ value: "{name}" }, { value: "%s" });
    const mismatch = issue(report, "placeholder-kind-mismatch");
    expect(mismatch.expected).toBe("{name}");
    expect(mismatch.actual).toBe("%s");
    expect(codes(report)).not.toContain("missing-placeholder");
    expect(codes(report)).not.toContain("extra-placeholder");
  });

  it("同一占位符重复次数不同只给 warning，不误报缺失或新增", () => {
    const report = analyze({ count: "{n}, {n}" }, { count: "{n}" });
    const countIssue = issue(report, "placeholder-count-mismatch");
    expect(countIssue.severity).toBe("warning");
    expect(countIssue.expected).toBe("2");
    expect(countIssue.actual).toBe("1");
    expect(codes(report)).not.toContain("missing-placeholder");
    expect(codes(report)).not.toContain("extra-placeholder");
  });
});

describe("printf 占位符", () => {
  it("支持 %s/%d/%i/%f/%x/%o/%c/%e 与 %% 转义", () => {
    const formats = ["s", "d", "i", "f", "x", "o", "c", "e"];
    for (const format of formats) {
      const report = analyze(
        { value: `%${format} 100%%` },
        { value: `%${format} 100%%` },
      );
      expect(report.issues, format).toHaveLength(0);
    }

    const parsed = parsePlaceholders("100%% %s %d");
    expect(parsed.occurrences.map((item) => item.format)).toEqual(["%s", "%d"]);
  });

  it("%s 与 %d 报告 placeholder-type-mismatch", () => {
    const report = analyze({ value: "%s" }, { value: "%d" });
    const mismatch = issue(report, "placeholder-type-mismatch");
    expect(mismatch.expected).toBe("%s");
    expect(mismatch.actual).toBe("%d");
  });

  it("支持 %1$s 位置索引，顺序变化不影响结果", () => {
    const report = analyze({ value: "%1$s: %2$d" }, { value: "%2$d: %1$s" });
    expect(report.issues).toHaveLength(0);
    expect(parsePlaceholders("%1$s").occurrences[0]?.position).toBe(1);
  });

  it("相同位置的格式类型变化会被识别", () => {
    const report = analyze({ value: "%1$s" }, { value: "%1$d" });
    expect(codes(report)).toContain("placeholder-type-mismatch");
  });

  it("无法识别的 printf 片段给 warning，不静默猜测", () => {
    const report = analyze({ value: "%1$@" }, { value: "%1$@" });
    expect(codes(report)).toContain("unsupported-printf");
  });
});

describe("值类型、JSON 与边界", () => {
  it("非字符串、嵌套对象和数组均报告准确 pointer，且不递归合并", () => {
    const report = analyze(
      {
        count: 1,
        enabled: true,
        nothing: null,
        nested: { welcome: "Hello" },
        list: ["Hello"],
      },
      {},
    );

    expect(issue(report, "non-string-value", "en-US").pointer).toBe("/count");
    expect(
      report.issues.filter((item) => item.code === "non-string-value"),
    ).toHaveLength(3);
    const nested = report.issues.find(
      (item) =>
        item.code === "unsupported-nested-value" && item.pointer === "/nested",
    );
    expect(nested).toBeDefined();
    expect(
      report.issues.filter((item) => item.code === "unsupported-nested-value"),
    ).toHaveLength(2);
    expect(report.languages[0]?.keyCount).toBe(5);
    expect(report.languages[0]?.keys).toHaveLength(5);
    expect("keyMap" in (report.languages[0] ?? {})).toBe(false);
  });

  it("转义 JSON Pointer 中的 ~ 与 /", () => {
    const key = "a/b~c";
    expect(appendPointer("", key)).toBe("/a~1b~0c");
    const report = analyze({ [key]: "Hello" }, {});
    expect(issue(report, "missing-key").pointer).toBe("/a~1b~0c");
  });

  it("JSON 语法错误带行列且不伪造字段 pointer", () => {
    const report = analyze('{\n  "welcome": "Hello",\n}', "{}");
    const syntax = issue(report, "json-syntax-error", "en-US");
    expect(syntax.pointer).toBeNull();
    expect(syntax.message).toContain("第 3 行");
    expect(report.languages[0]?.parseStatus).toBe("error");
  });

  it("顶层数组明确报 invalid-root", () => {
    const report = analyze("[]", "{}");
    expect(issue(report, "invalid-root", "en-US").pointer).toBe("");
  });

  it("空输入是 info，不进入 JSON.parse，也不阻塞其他语言统计", () => {
    const report = analyzeMessages({
      baselineText: "",
      comparisons: [{ language: "zh-CN", text: '{"a":"你好"}' }],
    });
    expect(issue(report, "empty-input", "en-US").severity).toBe("info");
    expect(report.totals.errors).toBe(0);
    expect(report.languages[1]?.keyCount).toBe(1);
  });

  it("位置索引相同但参数类型对调时报告 position mismatch", () => {
    const report = analyze({ value: "%1$s %2$d" }, { value: "%1$d %2$s" });
    // 同时存在格式类型差异；先确保索引语义差异也被明确指出。
    expect(codes(report)).toContain("placeholder-position-mismatch");
  });

  it("限制为 8 种语言，并对超过 1MB 的输入给结构化错误", () => {
    const report = analyzeMessages({
      baselineLanguage: "en-US",
      baselineText: "{}",
      comparisons: Array.from({ length: 8 }, (_, index) => ({
        language: `lang-${index}`,
        text: "{}",
      })),
    });
    expect(report.languages).toHaveLength(8);
    expect(
      report.issues.some((item) => item.code === "too-many-languages"),
    ).toBe(true);

    const oversized = analyzeMessages({
      baselineText: `"${"x".repeat(1024 * 1024 + 1)}"`,
    });
    expect(oversized.issues[0]?.code).toBe("input-too-large");
    expect(oversized.languages[0]?.parseStatus).toBe("error");
  });

  it("ICU 嵌套分支明确不支持并给 warning", () => {
    const report = analyze(
      { count: "{count, plural, one {# item} other {# items}}" },
      { count: "{count, plural, one {# 项} other {# 项}}" },
    );
    expect(
      report.issues.filter((item) => item.code === "unsupported-icu"),
    ).toHaveLength(2);
    expect(report.languages[0]?.keys[0]?.placeholders).toHaveLength(0);
  });

  it("文本报告包含语言、pointer、严重级别和键集合", () => {
    const report = analyze({ welcome: "Hello {name}" }, {});
    const text = createTextReport(report);
    expect(text).toContain("[ERROR] zh-CN missing-key");
    expect(text).toContain("pointer=/welcome");
    expect(text).toContain("en-US (baseline)");
    expect(text).toContain("{name}×1");
  });
});
