import { describe, expect, it } from "vitest";
import { parseTsconfig } from "./tsconfig";
import type { TsconfigConfig } from "./tsconfig";
import {
  joinWithBaseUrl,
  matchPathPatterns,
  normalizeDisplayPath,
  resolveImport,
} from "./paths";

function parse(input: string): TsconfigConfig {
  const result = parseTsconfig(input);
  if (!result.ok) throw new Error(result.error);
  return result.config;
}

describe("parseTsconfig", () => {
  it("解析完整 tsconfig 中的 JSONC、baseUrl 与 paths，并提示不合并 extends", () => {
    const result = parseTsconfig(`{
      // 本地配置
      "extends": "./tsconfig.base.json",
      "compilerOptions": {
        "baseUrl": ".", /* 注释 */
        "paths": {
          "@/*": ["src/*", "fallback/*"],
        },
      },
    }`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config).toEqual({
      baseUrl: ".",
      paths: { "@/*": ["src/*", "fallback/*"] },
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("extends");
  });

  it("也接受直接填写 compilerOptions 对象", () => {
    expect(
      parse('{ "baseUrl": "src", "paths": { "~/*": ["app/*"] } }'),
    ).toEqual({
      baseUrl: "src",
      paths: { "~/*": ["app/*"] },
    });
    expect(parse("{}")).toEqual({ paths: {} });
  });

  it("报告 JSON 语法错误、未闭合注释和错误顶层类型", () => {
    expect(parseTsconfig('{ "baseUrl": ').ok).toBe(false);
    expect(parseTsconfig("{ /* unclosed }")).toMatchObject({
      ok: false,
      error: expect.stringContaining("未闭合"),
    });
    expect(parseTsconfig("[]")).toMatchObject({
      ok: false,
      error: expect.stringContaining("顶层必须是 JSON 对象"),
    });
    expect(parseTsconfig("")).toMatchObject({ ok: false });
  });

  it.each([
    ['{ "compilerOptions": [] }', "compilerOptions 必须是对象"],
    ['{ "baseUrl": 42 }', "baseUrl 必须是字符串"],
    ['{ "paths": [] }', "paths 必须是对象"],
    ['{ "paths": { "@/*": "src/*" } }', "必须是字符串数组"],
    ['{ "paths": { "@/*": ["src/*", 1] } }', "必须是字符串"],
    ['{ "paths": { "@*/*": ["src/*"] } }', "pattern 最多允许一个 *"],
    ['{ "paths": { "@/*": ["src/*/*"] } }', "替换目标最多允许一个 *"],
  ])("拒绝非法配置：%s", (input, message) => {
    const result = parseTsconfig(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });
});

describe("paths pattern 匹配与替换", () => {
  it("精确匹配优先于通配符，且不解释替换目标中的 *", () => {
    const matches = matchPathPatterns("@/button", {
      "@/*": ["generated/*"],
      "@/button": ["src/button"],
    });
    expect(matches).toHaveLength(2);
    expect(matches[0]).toMatchObject({
      pattern: "@/button",
      kind: "exact",
      captured: null,
      rank: 1,
    });
    expect(matches[0]!.candidates[0]!.target).toBe("src/button");
    expect(matches[1]!.rank).toBe(2);
  });

  it("捕获 * 跨越斜杠的全部剩余内容并替换到目标", () => {
    const result = resolveImport(
      "@/components/Button",
      parse(`{
      "baseUrl": ".",
      "paths": { "@/*": ["src/*"] }
    }`),
    );
    expect(result.status).toBe("matched");
    expect(result.best).toMatchObject({
      pattern: "@/*",
      captured: "components/Button",
      prefixLength: 2,
    });
    expect(result.best!.candidates).toHaveLength(1);
    expect(result.best!.candidates[0]).toMatchObject({
      target: "src/components/Button",
      targetOrder: 1,
      resolvedDisplay: "src/components/Button",
    });
  });

  it("选择 * 前前缀最长的 pattern，并列出其他匹配项", () => {
    const matches = matchPathPatterns("@components/Button", {
      "@*": ["general/*"],
      "@components/*": ["components/*"],
    });
    expect(matches.map((match) => match.pattern)).toEqual([
      "@components/*",
      "@*",
    ]);
    expect(matches[0]!.captured).toBe("Button");
    expect(matches[1]!.captured).toBe("components/Button");
    expect(matches[1]!.rank).toBe(2);
  });

  it("前缀长度相同时保持 paths 配置顺序，候选保持数组顺序", () => {
    const matches = matchPathPatterns("@/a.ts", {
      "@/*.ts": ["exact-extension/*"],
      "@/*": ["first/*", "second/*"],
    });
    expect(matches[0]!.pattern).toBe("@/*.ts");
    const samePrefix = matchPathPatterns("@/a.ts", {
      "@/*": ["first/*", "second/*"],
      "@/*.ts": ["extension/*"],
    });
    expect(samePrefix[0]!.pattern).toBe("@/*");
    expect(
      samePrefix[0]!.candidates.map((candidate) => candidate.target),
    ).toEqual(["first/a.ts", "second/a.ts"]);
    expect(
      samePrefix[0]!.candidates.map((candidate) => candidate.targetOrder),
    ).toEqual([1, 2]);
  });

  it("支持带后缀的星号捕获与不含 * 的替换目标", () => {
    const matches = matchPathPatterns("home.svg", {
      "*.svg": ["assets/*.svg"],
      "*": ["assets/fallback"],
    });
    expect(matches[0]!.captured).toBe("home");
    expect(matches[0]!.candidates[0]!.target).toBe("assets/home.svg");
    expect(matches[1]!.candidates[0]!.target).toBe("assets/fallback");
  });

  it("拒绝多 * 的非法输入，而不是猜测替换规则", () => {
    expect(() => matchPathPatterns("@/x", { "@*/*": ["src/*"] })).toThrow(
      "最多允许一个 *",
    );
  });
});

describe("baseUrl 与诊断", () => {
  it("仅拼接并规范化 baseUrl，不判断文件是否存在", () => {
    expect(joinWithBaseUrl(".", "./src/*")).toBe("src/*");
    expect(joinWithBaseUrl("packages/app/", "src/index")).toBe(
      "packages/app/src/index",
    );
    expect(joinWithBaseUrl("/workspace/app", "@/button")).toBe(
      "/workspace/app/@/button",
    );
    expect(joinWithBaseUrl("/workspace/app", "/absolute/button")).toBeNull();
    expect(joinWithBaseUrl(undefined, "src/button")).toBeNull();
    expect(normalizeDisplayPath("src/./a/../b//c.ts")).toBe("src/b/c.ts");
    expect(normalizeDisplayPath("../shared/../lib/a.ts")).toBe("../lib/a.ts");
    expect(normalizeDisplayPath("/")).toBe("/");
  });

  it("无匹配时给出诊断和可选的 baseUrl 直接前缀展示", () => {
    const result = resolveImport(
      "lodash",
      parse(`{
      "baseUrl": "src",
      "paths": { "@/*": ["src/*"] }
    }`),
    );
    expect(result.status).toBe("no-match");
    expect(result.best).toBeNull();
    expect(result.matches).toEqual([]);
    expect(result.baseUrlFallback).toEqual({
      target: "lodash",
      resolvedDisplay: "src/lodash",
    });
    expect(result.message).toContain("没有 pattern");
  });

  it("没有 baseUrl 且无匹配时不伪造路径", () => {
    const result = resolveImport("lodash", parse('{ "paths": {} }'));
    expect(result.baseUrlFallback).toBeNull();
  });

  it("相对 import 与空 import 不进入别名匹配", () => {
    const config = parse('{ "baseUrl": ".", "paths": { "./*": ["src/*"] } }');
    expect(resolveImport("../button", config).status).toBe("relative-import");
    expect(resolveImport("./button", config).matches).toEqual([]);
    expect(resolveImport("", config).status).toBe("empty-import");
  });
});
