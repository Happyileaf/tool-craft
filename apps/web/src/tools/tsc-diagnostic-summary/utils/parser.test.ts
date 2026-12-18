import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, SAMPLE_INPUT } from "../constants";
import { diagnosticsToCsv, diagnosticsToJson } from "./exporters";
import { filterDiagnostics, parseTscDiagnostics } from "./parser";
import type { TscFilters } from "./types";

function filters(overrides: Partial<TscFilters> = {}): TscFilters {
  return { ...DEFAULT_FILTERS, ...overrides };
}

describe("parseTscDiagnostics 基础解析", () => {
  it("提取 error/warning、文件行列、错误码和消息", () => {
    const result = parseTscDiagnostics(
      [
        "src/app.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
        "src/app.ts(18,11): warning TS6133: 'unused' is declared but its value is never read.",
      ].join("\n"),
    );

    expect(result.summary.diagnosticCount).toBe(2);
    expect(result.summary.counts).toEqual({ error: 1, warning: 1 });
    expect(result.diagnostics[0]).toMatchObject({
      file: "src/app.ts",
      line: 12,
      column: 5,
      severity: "error",
      code: "TS2322",
      message: "Type 'string' is not assignable to type 'number'.",
      startLine: 1,
    });
    expect(result.diagnostics[1]).toMatchObject({
      line: 18,
      column: 11,
      severity: "warning",
      code: "TS6133",
    });
    expect(result.unrecognizedExamples).toEqual([]);
  });

  it("兼容 Windows 盘符、反斜杠、空格路径和 CRLF", () => {
    const result = parseTscDiagnostics(
      "C:\\repo\\my app\\src\\a.tsx(7,3): error TS2307: Cannot find module",
    );
    const crlf = parseTscDiagnostics(
      "C:\\repo\\src\\a.ts(1,2): error TS1005: ';' expected.\r\n",
    );

    expect(result.diagnostics[0]?.file).toBe("C:\\repo\\my app\\src\\a.tsx");
    expect(result.diagnostics[0]?.line).toBe(7);
    expect(crlf.diagnostics[0]).toMatchObject({ line: 1, column: 2 });
    expect(crlf.summary.totalLines).toBe(1);
  });

  it("解析无文件位置的全局诊断并保留空文件键", () => {
    const result = parseTscDiagnostics(
      "error TS5083: Cannot read file '/workspace/tsconfig.json'.\nwarning TS18003: No inputs were found.",
    );

    expect(result.diagnostics).toHaveLength(2);
    expect(result.diagnostics[0]).toMatchObject({
      file: null,
      line: null,
      column: null,
      code: "TS5083",
    });
    expect(result.fileGroups).toEqual([
      { key: "", total: 2, error: 1, warning: 1 },
    ]);
  });

  it("将缩进 continuation 合并到上一条消息和原始文本，且不误计为无关行", () => {
    const input = [
      "src/a.ts(1,1): error TS2322: Type 'A' is not assignable to type 'B'.",
      "  Property 'value' is missing in type 'A'.",
      "    additional detail",
      "npm ERR! build failed",
    ].join("\n");
    const result = parseTscDiagnostics(input);

    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.message).toContain(
      "Type 'A' is not assignable",
    );
    expect(result.diagnostics[0]?.message).toContain(
      "\n  Property 'value' is missing",
    );
    expect(result.diagnostics[0]?.raw).toBe(
      input.split("\n").slice(0, 3).join("\n"),
    );
    expect(result.summary.unrecognizedLines).toBe(1);
    expect(result.unrecognizedExamples[0]).toMatchObject({
      line: 4,
      raw: "npm ERR! build failed",
    });
  });

  it("新诊断优先于 continuation，空行结束 continuation 块", () => {
    const result = parseTscDiagnostics(
      [
        "a.ts(1,1): error TS1: first",
        "  continuation",
        "",
        "  ordinary indented log",
        "b.ts(2,3): warning TS2: second",
      ].join("\n"),
    );

    expect(result.diagnostics).toHaveLength(2);
    expect(result.diagnostics[0]?.message).toBe("first\n  continuation");
    expect(result.diagnostics[1]?.message).toBe("second");
    expect(result.summary.blankLines).toBe(1);
    expect(result.summary.unrecognizedLines).toBe(1);
  });

  it("忽略无关 CI 行但报告数量、行号和示例", () => {
    const result = parseTscDiagnostics(
      [
        "$ npm run typecheck",
        "> tsc --pretty false",
        "not a diagnostic",
        "src/a.ts(1,2): error TS2304: Cannot find name 'x'.",
        "Found 1 error.",
      ].join("\n"),
    );

    expect(result.summary.recognizedLines).toBe(1);
    expect(result.summary.unrecognizedLines).toBe(4);
    expect(result.unrecognizedExamples.map((item) => item.line)).toEqual([
      1, 2, 3, 5,
    ]);
  });

  it("清理 CI 日志中的 ANSI 颜色，同时不丢失消息", () => {
    const result = parseTscDiagnostics(
      "\x1b[31msrc/a.ts(1,2): error TS2304: Cannot find name 'x'.\x1b[0m",
    );

    expect(result.diagnostics[0]).toMatchObject({
      file: "src/a.ts",
      severity: "error",
      code: "TS2304",
      message: "Cannot find name 'x'.",
    });
  });
});

describe("parseTscDiagnostics 聚合与异常输入", () => {
  it("按错误码、文件和 severity 聚合计数", () => {
    const result = parseTscDiagnostics(
      [
        "src/a.ts(1,1): error TS2322: one",
        "src/a.ts(2,1): error TS2322: two",
        "src/a.ts(3,1): warning TS6133: three",
        "src/b.ts(1,1): error TS2307: four",
      ].join("\n"),
    );

    expect(result.codeGroups).toEqual([
      { key: "TS2322", total: 2, error: 2, warning: 0 },
      { key: "TS2307", total: 1, error: 1, warning: 0 },
      { key: "TS6133", total: 1, error: 0, warning: 1 },
    ]);
    expect(result.fileGroups[0]).toEqual({
      key: "src/a.ts",
      total: 3,
      error: 2,
      warning: 1,
    });
    expect(result.summary.fileCount).toBe(2);
  });

  it("空输入、纯空白和畸形文本不崩溃并返回明确状态", () => {
    const empty = parseTscDiagnostics("");
    const whitespace = parseTscDiagnostics(" \n\t\r\n");
    const malformed = parseTscDiagnostics(
      "src/a.ts(x,y): error TS2322: bad\nfile.ts(1,2): fatal TS9999: bad\nerror TS: missing code\na.ts(999999999999999999999,1): error TS1234: overflow",
    );

    expect(empty.isEmpty).toBe(true);
    expect(empty.hasDiagnostics).toBe(false);
    expect(empty.diagnostics).toEqual([]);
    expect(whitespace.isEmpty).toBe(true);
    expect(whitespace.summary.blankLines).toBe(2);
    expect(malformed.isEmpty).toBe(false);
    expect(malformed.hasDiagnostics).toBe(false);
    expect(malformed.summary.unrecognizedLines).toBe(4);
    expect(malformed.codeGroups).toEqual([]);
  });

  it("行数、诊断数、消息长度和无关行示例均有上限与告警", () => {
    const lines = Array.from(
      { length: 4 },
      (_, index) => `src/a.ts(${index + 1},1): error TS${index + 1}: message`,
    ).join("\n");
    const lineLimited = parseTscDiagnostics(lines, { maxLines: 2 });
    const diagnosticLimited = parseTscDiagnostics(lines, {
      maxDiagnostics: 1,
    });
    const messageLimited = parseTscDiagnostics(
      "a.ts(1,1): error TS1234: abcdefghij\n  continuation",
      { maxMessageChars: 10 },
    );
    const examplesLimited = parseTscDiagnostics("bad1\nbad2\n", {
      maxUnrecognizedExamples: 1,
    });

    expect(lineLimited.summary.processedLines).toBe(2);
    expect(lineLimited.diagnostics).toHaveLength(2);
    expect(lineLimited.warnings.some((item) => item.code === "line-limit")).toBe(true);
    expect(diagnosticLimited.diagnostics).toHaveLength(1);
    expect(
      diagnosticLimited.warnings.some((item) => item.code === "diagnostic-limit"),
    ).toBe(true);
    expect(messageLimited.diagnostics[0]?.truncated).toBe(true);
    expect(
      messageLimited.warnings.some((item) => item.code === "message-limit"),
    ).toBe(true);
    expect(examplesLimited.summary.unrecognizedLines).toBe(2);
    expect(examplesLimited.unrecognizedExamples).toHaveLength(1);
  });

  it("超大输入先截断并产生 input-limit，不扫描完整字符串", () => {
    const result = parseTscDiagnostics(
      "bad\n" + "x".repeat(100),
      { maxInputChars: 4 },
    );

    expect(result.summary.unrecognizedLines).toBe(1);
    expect(result.warnings[0]?.code).toBe("input-limit");
  });

  it("内置示例包含多文件、全局诊断、错误警告和多行消息", () => {
    const result = parseTscDiagnostics(SAMPLE_INPUT);

    expect(result.hasDiagnostics).toBe(true);
    expect(result.summary.counts).toEqual({ error: 4, warning: 2 });
    expect(result.summary.fileCount).toBe(3);
    expect(result.diagnostics[0]?.message).toContain("expected type comes from");
    expect(result.diagnostics.some((item) => item.file === null)).toBe(true);
    expect(result.unrecognizedExamples.length).toBeGreaterThan(0);
  });
});

describe("筛选与导出", () => {
  const result = parseTscDiagnostics(
    [
      "src/a.ts(1,1): error TS2322: Type string is not number",
      "src/a.ts(2,1): warning TS6133: unused discount",
      "src/b.ts(3,4): error TS2307: Cannot find module './client'",
      "error TS5083: Cannot read tsconfig",
    ].join("\n"),
  );

  it("错误码、文件、severity 和搜索可组合，搜索覆盖消息与原始文本", () => {
    expect(filterDiagnostics(result.diagnostics, filters({ code: "TS2322" })).diagnostics).toHaveLength(1);
    expect(filterDiagnostics(result.diagnostics, filters({ file: "src/a.ts" })).diagnostics).toHaveLength(2);
    expect(filterDiagnostics(result.diagnostics, filters({ severity: "warning" })).diagnostics).toHaveLength(1);
    expect(
      filterDiagnostics(result.diagnostics, filters({ query: "CLIENT" })).diagnostics[0]?.code,
    ).toBe("TS2307");
    expect(
      filterDiagnostics(
        result.diagnostics,
        filters({ file: "src/a.ts", severity: "error", query: "missing" }),
      ).diagnostics,
    ).toEqual([]);
    expect(
      filterDiagnostics(result.diagnostics, filters({ file: "" })).diagnostics[0]?.code,
    ).toBe("TS5083");
  });

  it("筛选后的聚合和 counts 只基于筛选结果", () => {
    const filtered = filterDiagnostics(
      result.diagnostics,
      filters({ file: "src/a.ts" }),
    );

    expect(filtered.counts).toEqual({ error: 1, warning: 1 });
    expect(filtered.fileGroups).toHaveLength(1);
    expect(filtered.codeGroups).toHaveLength(2);
  });

  it("CSV 转义引号、换行和公式前缀；JSON 保留筛选条件与完整消息", () => {
    const diagnostic = {
      ...result.diagnostics[0]!,
      message: '=CMD\nline "quoted"',
      raw: 'a.ts(1,1): error TS1234: =CMD\nline "quoted"',
    };
    const csv = diagnosticsToCsv([diagnostic]);
    const json = diagnosticsToJson(result, filters({ code: "TS2322" }), [diagnostic]);
    const parsed = JSON.parse(json) as {
      filteredCount: number;
      filters: { code: string };
      diagnostics: Array<{ raw: string; message: string }>;
    };

    expect(csv).toContain('"\'=CMD\nline ""quoted"""');
    expect(csv.startsWith('"code","severity","file"')).toBe(true);
    expect(parsed.filteredCount).toBe(1);
    expect(parsed.filters.code).toBe("TS2322");
    expect(parsed.diagnostics[0]?.raw).toContain("line \"quoted\"");
  });
});
