import { describe, expect, it } from "vitest";
import {
  DEFAULT_CURRENT_INPUT,
  DEFAULT_TEMPLATE_INPUT,
  MAX_INPUT_CHARS,
  MAX_INPUT_LINES,
} from "../constants";
import { EnvContractInputError } from "../types";
import {
  compareEnvContracts,
  entriesToCsv,
  parseEnvText,
  reportToJson,
} from "./env";

function byKey(report: ReturnType<typeof compareEnvContracts>, key: string) {
  const entry = report.entries.find((item) => item.key === key);
  if (!entry) throw new Error(`missing test key: ${key}`);
  return entry;
}

describe("env 契约比较", () => {
  it("正确分类缺失、多余、当前为空、模板为空与一致", () => {
    const report = compareEnvContracts(
      [
        "PRESENT=template-secret-a",
        "MISSING=template-secret-b",
        "CURRENT_EMPTY=template-secret-c",
        "BOTH_EMPTY=",
        "TEMPLATE_EMPTY=",
      ].join("\n"),
      [
        "PRESENT=current-secret-a",
        "EXTRA=current-secret-d",
        'CURRENT_EMPTY=""',
        "BOTH_EMPTY=",
        "TEMPLATE_EMPTY=current-secret-e",
      ].join("\n"),
    );

    expect(byKey(report, "PRESENT")).toMatchObject({
      status: "matched",
      templateLine: 1,
      currentLine: 1,
      templateEmpty: false,
      currentEmpty: false,
    });
    expect(byKey(report, "MISSING")).toMatchObject({
      status: "missing",
      templateLine: 2,
      currentLine: null,
    });
    expect(byKey(report, "EXTRA")).toMatchObject({
      status: "extra",
      templateLine: null,
      currentLine: 2,
    });
    expect(byKey(report, "CURRENT_EMPTY")).toMatchObject({
      status: "empty",
      templateEmpty: false,
      currentEmpty: true,
    });
    expect(byKey(report, "BOTH_EMPTY")).toMatchObject({
      status: "empty",
      templateEmpty: true,
      currentEmpty: true,
    });
    expect(byKey(report, "TEMPLATE_EMPTY")).toMatchObject({
      status: "template-empty",
      templateEmpty: true,
      currentEmpty: false,
    });
    expect(report.summary).toMatchObject({
      templateKeys: 5,
      currentKeys: 5,
      missing: 1,
      extra: 1,
      empty: 2,
      templateEmpty: 1,
      matched: 1,
      bothEmpty: 1,
    });
  });

  it("忽略值是否变化，只比较键契约与当前空值状态", () => {
    const report = compareEnvContracts(
      "A=first-private-value\nB=nonempty",
      "A=completely-different-private-value\nB=also-different",
    );
    expect(report.entries.every((entry) => entry.status === "matched")).toBe(
      true,
    );
  });

  it("支持 export、空行、注释、引号和值内等号", () => {
    const template = [
      "",
      "# full line comment",
      "export SIMPLE=plain",
      'DATABASE_URL="postgres://user:secret@host/db?ssl=true"',
      "SINGLE='a=b=c'",
      "UNQUOTED=part=with=equals # trailing comment",
      'EMPTY_DOUBLE=""',
      "EMPTY_SINGLE=''",
      "DOTTED.KEY=allowed",
      "DASH-KEY=allowed",
    ].join("\n");
    const current = [
      " export SIMPLE=another",
      "DATABASE_URL=changed",
      "SINGLE=changed",
      "UNQUOTED=changed",
      'EMPTY_DOUBLE="not-empty"',
      "EMPTY_SINGLE=",
      "DOTTED.KEY=changed",
      "DASH-KEY=changed",
    ].join("\n");

    const parsed = parseEnvText(template);
    expect(parsed.summary).toMatchObject({
      validEntries: 8,
      uniqueKeys: 8,
      invalidLines: 0,
    });
    expect(parsed.issues).toEqual([]);
    expect(parsed.keys.get("SIMPLE")?.line).toBe(3);
    expect(parsed.keys.get("DATABASE_URL")?.empty).toBe(false);
    expect(parsed.keys.get("UNQUOTED")?.empty).toBe(false);
    expect(parsed.keys.get("EMPTY_DOUBLE")?.empty).toBe(true);
    expect(parsed.keys.get("EMPTY_SINGLE")?.empty).toBe(true);

    const report = compareEnvContracts(template, current);
    expect(report.summary.missing).toBe(0);
    expect(report.summary.invalidLines).toBe(0);
    expect(byKey(report, "EMPTY_SINGLE").status).toBe("empty");
    expect(byKey(report, "EMPTY_DOUBLE").status).toBe("template-empty");
  });

  it("正确处理 CRLF、无末尾换行和 # 注释边界", () => {
    const result = parseEnvText("A=1\r\nB=2\r\nEMPTY= # comment");
    expect(result.summary.physicalLines).toBe(3);
    expect(result.keys.get("A")?.line).toBe(1);
    expect(result.keys.get("B")?.line).toBe(2);
    expect(result.keys.get("EMPTY")?.empty).toBe(true);
    expect(parseEnvText("A=1\n").summary.physicalLines).toBe(1);
    expect(parseEnvText("\n\n").summary.physicalLines).toBe(2);
  });

  it("记录重复键及全部行号，空值状态以最后一次有效出现为准", () => {
    const report = compareEnvContracts(
      "DUP=first\nDUP=second\nDUP=",
      "DUP=current\nDUP=last\nONLY_CURRENT=1\nONLY_CURRENT=2",
    );
    const dup = byKey(report, "DUP");
    expect(dup).toMatchObject({
      status: "template-empty",
      templateLine: 3,
      currentLine: 2,
      templateOccurrences: [1, 2, 3],
      currentOccurrences: [1, 2],
      templateDuplicate: true,
      currentDuplicate: true,
      templateEmpty: true,
      currentEmpty: false,
    });
    expect(byKey(report, "ONLY_CURRENT").currentOccurrences).toEqual([3, 4]);
    expect(report.summary.duplicateKeys).toBe(2);
    expect(report.summary.duplicateOccurrences).toBe(7);
    expect(report.parsing.template).toMatchObject({
      validEntries: 3,
      uniqueKeys: 1,
      duplicateKeys: 1,
      duplicateOccurrences: 3,
    });
  });

  it("非法行带侧别和行号，且不影响其他有效键", () => {
    const report = compareEnvContracts(
      [
        "VALID=secret",
        "NOT_AN_ASSIGNMENT",
        "1BAD_KEY=secret",
        'BROKEN_QUOTE="unterminated',
        "export =missing-key",
        "AFTER=ok",
      ].join("\n"),
      ["CURRENT_OK=value", "export BAD KEY=value", "ANOTHER_BAD"].join("\n"),
    );

    expect(report.entries.map((entry) => entry.key)).toEqual([
      "AFTER",
      "VALID",
      "CURRENT_OK",
    ]);
    expect(report.issues).toEqual([
      { side: "template", line: 2, reason: "invalid_syntax" },
      { side: "template", line: 3, reason: "invalid_key" },
      { side: "template", line: 4, reason: "invalid_syntax" },
      { side: "template", line: 5, reason: "invalid_syntax" },
      { side: "current", line: 2, reason: "invalid_key" },
      { side: "current", line: 3, reason: "invalid_syntax" },
    ]);
    expect(report.summary.invalidLines).toBe(6);
    expect(report.summary.templateInvalidLines).toBe(4);
    expect(report.summary.currentInvalidLines).toBe(2);
  });

  it("空输入与仅注释输入返回确定的空报告，不抛错", () => {
    const empty = compareEnvContracts("", "");
    expect(empty.entries).toEqual([]);
    expect(empty.issues).toEqual([]);
    expect(empty.summary.missing).toBe(0);
    expect(empty.parsing.template.physicalLines).toBe(0);

    const comments = compareEnvContracts("# only comment\n\n", "   ");
    expect(comments.entries).toEqual([]);
    expect(comments.issues).toEqual([]);
    expect(comments.parsing.template.physicalLines).toBe(2);
    expect(comments.parsing.current.physicalLines).toBe(1);

    const oneSided = compareEnvContracts("A=secret", "");
    expect(byKey(oneSided, "A").status).toBe("missing");
  });

  it("超过明确字符或行数上限时抛出带侧别的输入错误", () => {
    expect(() => parseEnvText("A=1", "current")).not.toThrow();
    expect(() =>
      parseEnvText("A".repeat(MAX_INPUT_CHARS + 1), "template"),
    ).toThrowError(
      expect.objectContaining({
        name: "EnvContractInputError",
        code: "too_many_chars",
        side: "template",
        limit: MAX_INPUT_CHARS,
      }),
    );
    const tooManyLines = `${"A=1\n".repeat(MAX_INPUT_LINES)}B=2`;
    expect(() => parseEnvText(tooManyLines, "current")).toThrowError(
      expect.objectContaining({
        code: "too_many_lines",
        side: "current",
        limit: MAX_INPUT_LINES,
      }),
    );
    expect(() => compareEnvContracts("", tooManyLines)).toThrow(
      EnvContractInputError,
    );
  });
});

describe("隐私与导出", () => {
  const secretValues = [
    "TOP_SECRET_PRIVATE_VALUE_9f27",
    "postgres://user:TOP_SECRET_PASSWORD_71ac@example/db",
    "QUOTED_SECRET_52bd=with=equals",
    "UNQUOTED_SECRET_c83x # comment",
  ];

  function privateReport() {
    return compareEnvContracts(
      [
        "A=" + secretValues[0],
        'DATABASE_URL="' + secretValues[1] + '"',
        "QUOTED=" + JSON.stringify(secretValues[2]),
        "UNQUOTED=" + secretValues[3],
        "EMPTY=" + secretValues[4],
        "DUP=first-" + secretValues[0],
        "DUP=second-" + secretValues[1],
        "this is invalid " + secretValues[2],
      ].join("\n"),
      [
        "A=current-" + secretValues[0],
        "EXTRA=" + secretValues[1],
        "QUOTED=changed",
        "UNQUOTED=changed",
        "EMPTY=changed",
        "DUP=last",
        "invalid " + secretValues[3],
      ].join("\n"),
    );
  }

  it("结构化报告、JSON 与 CSV 均不包含任何原始值或非法行原文", () => {
    const report = privateReport();
    const json = reportToJson(report);
    const csv = entriesToCsv(report.entries, { includeBom: false });
    const serializedReport = JSON.stringify(report);
    const allOutputs = [json, csv, serializedReport];
    const forbidden = [
      ...secretValues,
      "TOP_SECRET",
      "postgres://",
      "this is invalid",
      "invalid UNQUOTED_SECRET",
      "first-",
      "second-",
    ];

    for (const output of allOutputs) {
      for (const value of forbidden) {
        expect(output).not.toContain(value);
      }
    }
    expect(json).toContain('"scope": "keys-only-no-values"');
    expect(csv.startsWith('"key","status"')).toBe(true);
    expect(csv).toContain('"DATABASE_URL","missing"');
  });

  it("JSON 可无损往返，CSV 转义键名且默认带 BOM", () => {
    const report = compareEnvContracts('A=1\n=bad\n"BAD KEY"=2', "A=2\n=bad");
    const payload = JSON.parse(reportToJson(report));
    expect(payload.format).toBe("env-contract-diff-report");
    expect(payload.keys).toHaveLength(1);
    expect(payload.invalidLines).toHaveLength(3);
    expect(payload.keys[0].occurrences).toBeUndefined();
    expect(payload.keys[0].templateOccurrences).toEqual([1]);

    const csv = entriesToCsv(report.entries);
    expect(csv.startsWith('\uFEFF"key"')).toBe(true);
    expect(csv).toContain('"A","matched","1","1","false","false","1","1"');

    const formulaKeyReport = compareEnvContracts("=SUM(A1)=secret", "");
    expect(formulaKeyReport.entries).toHaveLength(0);
  });

  it("默认示例可比较且不包含真实凭据格式", () => {
    const report = compareEnvContracts(
      DEFAULT_TEMPLATE_INPUT,
      DEFAULT_CURRENT_INPUT,
    );
    expect(report.summary.missing).toBe(1);
    expect(report.summary.extra).toBe(2);
    expect(report.summary.empty).toBe(1);
    expect(report.summary.templateEmpty).toBe(1);
    expect(report.summary.matched).toBe(4);
    expect(report.issues).toEqual([]);
    expect(reportToJson(report)).not.toContain("postgres://");
  });
});
