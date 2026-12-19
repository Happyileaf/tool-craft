import { describe, expect, it } from "vitest";
import { DEFAULT_LOCATION_CONFIG, DEFAULT_REQUEST_PATH } from "../constants";
import {
  matchLocations,
  NginxLocationError,
  normalizeRequestPath,
  parseLocations,
} from "./matcher";

describe("parseLocations", () => {
  it("解析修饰符、引号、注释、块内指令与真实行号", () => {
    const config = [
      "# 顶部注释",
      "location = /health {",
      '  return 200 "ok";',
      "}",
      "",
      'location "/api#v1" { # 行内注释',
      "  proxy_pass http://localhost:8080;",
      "}",
      'location ~* "\\.PNG$" {}',
    ].join("\n");

    const rules = parseLocations(config);
    expect(rules).toHaveLength(3);
    expect(rules[0]).toMatchObject({
      lineNumber: 2,
      modifier: "=",
      pattern: "/health",
      raw: "location = /health",
    });
    expect(rules[1]).toMatchObject({
      lineNumber: 6,
      modifier: "",
      pattern: "/api#v1",
    });
    expect(rules[2]).toMatchObject({
      lineNumber: 9,
      modifier: "~*",
      pattern: "\\.PNG$",
      isRegex: true,
    });
  });

  it("保留正则量词中的花括号", () => {
    const rules = parseLocations("location ~ ^/v[0-9]{2,4}/item$ {}");
    expect(rules[0]?.pattern).toBe("^/v[0-9]{2,4}/item$");
    expect(rules[0]?.regex?.test("/v123/item")).toBe(true);
  });

  it("报告无效正则、缺少右括号、无效修饰符和不支持的命名 location", () => {
    expect(() =>
      parseLocations("location / {}\n# comment\nlocation ~ [ {}"),
    ).toThrow(/第 3 行.*正则表达式无效/);

    expect(() =>
      parseLocations("location /api/ {\n proxy_pass http://x;"),
    ).toThrow(/第 1 行.*缺少右括号/);

    expect(() => parseLocations("location !~ /api {}")).toThrow(
      /无效或不支持的 location 修饰符/,
    );

    expect(() => parseLocations("location @named {}")).toThrow(
      /不支持命名 location/,
    );
  });

  it("拒绝 server 外壳和其他顶层指令，而不是假装解析完整 nginx 配置", () => {
    expect(() => parseLocations("server {\n location / {}\n}")).toThrow(
      /仅支持同一 server 内的 location 块集合/,
    );
    expect(() => parseLocations("http {}")).toThrow(/不要粘贴 server/);
    expect(() => parseLocations("location / {} }")).toThrow(/多余的右括号/);
    expect(() => parseLocations("location /")).toThrow(/缺少开括号/);
  });
});

describe("请求路径处理", () => {
  it("去掉 query，空路径和仅 query 路径补 /", () => {
    expect(normalizeRequestPath("/health?full=1&x=2")).toBe("/health");
    expect(normalizeRequestPath("")).toBe("/");
    expect(normalizeRequestPath("   ")).toBe("/");
    expect(normalizeRequestPath("?x=1")).toBe("/");
  });

  it("不做 URI 解码、路径规范化或完整 URL 解析", () => {
    const result = normalizeRequestPath("/a%2Fb//../c?x=1");
    expect(result).toBe("/a%2Fb//../c");
    expect(() => normalizeRequestPath("api/users")).toThrow(/必须以 \/ 开头/);
    expect(() => normalizeRequestPath("https://example.com/api")).toThrow(
      /必须以 \/ 开头/,
    );
    expect(() => normalizeRequestPath("/bad path")).toThrow(/不能包含空白/);
  });
});

describe("Nginx location 选择顺序", () => {
  it("精确 = 命中后立即停止，优先于更长前缀和正则", () => {
    const config = [
      "location / { return 404; }",
      "location /health/check {}",
      "location = /health {}",
      "location ~ .* {}",
    ].join("\n");

    const result = matchLocations(config, "/health?source=probe");
    expect(result.requestPath).toBe("/health");
    expect(result.selectedRule).toMatchObject({
      lineNumber: 3,
      modifier: "=",
      pattern: "/health",
    });
    expect(result.selectionKind).toBe("exact");
    expect(result.longestPrefix).toBeNull();
    expect(
      result.regexCandidates.every(
        (candidate) => candidate.status === "skipped",
      ),
    ).toBe(true);
    expect(
      result.chain.some(
        (item) => item.status === "selected" && item.stage === "exact",
      ),
    ).toBe(true);
  });

  it("普通前缀取最长命中，而非配置顺序或正则之前的首个前缀", () => {
    const config = [
      "location / {}",
      "location /api/ {}",
      "location /api/v1/users {}",
      "location /api/v1 {}",
    ].join("\n");

    const result = matchLocations(config, "/api/v1/users/42");
    expect(result.longestPrefix?.pattern).toBe("/api/v1/users");
    expect(result.selectedRule?.pattern).toBe("/api/v1/users");
    expect(result.selectionKind).toBe("prefix");
    expect(
      result.prefixCandidates.find(
        (candidate) => candidate.rule.pattern === "/api/v1",
      )?.reason,
    ).toContain("小于最长前缀");
  });

  it("最长前缀为 ^~ 时阻止正则；较短的 ^~ 不会阻止更长普通前缀参与竞选", () => {
    const config = [
      "location / {}",
      "location ^~ /assets/ {}",
      "location ~ \\.js$ {}",
      "location ~* \\.png$ {}",
    ].join("\n");

    const blocked = matchLocations(config, "/assets/app.js");
    expect(blocked.longestPrefix?.modifier).toBe("^~");
    expect(blocked.selectedRule?.pattern).toBe("/assets/");
    expect(blocked.selectionKind).toBe("prefix");
    expect(blocked.regexCandidates).toHaveLength(2);
    expect(
      blocked.regexCandidates.every(
        (candidate) => candidate.status === "skipped",
      ),
    ).toBe(true);
    expect(
      blocked.chain.some((item) => item.message.includes("跳过全部正则")),
    ).toBe(true);

    const shorterCarets = [
      "location ^~ /api {}",
      "location /api/v1/ {}",
      "location ~ .* {}",
    ].join("\n");
    const longerWins = matchLocations(shorterCarets, "/api/v1/users");
    expect(longerWins.longestPrefix?.pattern).toBe("/api/v1/");
    expect(longerWins.regexCandidates[0]?.status).toBe("matched");
  });

  it("正则按配置顺序检查，首个命中生效，不比较正则匹配长度", () => {
    const config = [
      "location / {}",
      "location ~ \\.js$ {}",
      "location ~ .*\\.js$ {}",
      "location ~* \\.JS$ {}",
    ].join("\n");

    const result = matchLocations(config, "/assets/app.js");
    expect(result.selectedRule?.lineNumber).toBe(2);
    expect(result.selectionKind).toBe("regex");
    expect(result.regexCandidates.map((candidate) => candidate.status)).toEqual(
      ["matched", "skipped", "skipped"],
    );
    expect(result.regexCandidates[0]?.order).toBe(1);
    expect(result.regexCandidates[1]?.reason).toContain("后续正则不再检查");
    expect(result.longestPrefix?.pattern).toBe("/");
  });

  it("~* 不区分大小写，~ 保持区分大小写", () => {
    const config = ["location ~ \\.png$ {}", "location ~* \\.PNG$ {}"].join(
      "\n",
    );

    const upper = matchLocations(config, "/LOGO.PNG");
    expect(upper.selectedRule?.modifier).toBe("~*");
    expect(upper.selectedRule?.lineNumber).toBe(2);
    expect(upper.regexCandidates[0]?.status).toBe("not-matched");
    expect(upper.regexCandidates[1]?.status).toBe("matched");

    const lowerWithSensitiveOnly = matchLocations(
      "location ~ \\.PNG$ {}",
      "/logo.png",
    );
    expect(lowerWithSensitiveOnly.selectedRule).toBeNull();
  });

  it("所有正则未命中时回退最长前缀；没有 / 前缀时返回无 location", () => {
    const withPrefix = matchLocations(
      "location /api/ {}\nlocation ~ \\.js$ {}",
      "/api/users",
    );
    expect(withPrefix.selectionKind).toBe("prefix");
    expect(withPrefix.selectedRule?.pattern).toBe("/api/");
    expect(withPrefix.chain.at(-1)?.detail).toContain("最长前缀");

    const noFallback = matchLocations(
      "location /api/ {}\nlocation ~ \\.js$ {}",
      "/welcome",
    );
    expect(noFallback.longestPrefix).toBeNull();
    expect(noFallback.selectedRule).toBeNull();
    expect(noFallback.selectionKind).toBe("none");
    expect(noFallback.chain.at(-1)).toMatchObject({
      stage: "decision",
      status: "miss",
    });
    expect(noFallback.chain.at(-1)?.detail).toContain("可能返回 404");
  });

  it("空路径匹配 location = /，编码路径和重复斜杠原样参与匹配", () => {
    const empty = matchLocations("location = / {}", "   ");
    expect(empty.requestPath).toBe("/");
    expect(empty.selectedRule?.modifier).toBe("=");

    const encoded = matchLocations(
      "location /files%2F {}",
      "/files%2F..%2Fadmin?download=1",
    );
    expect(encoded.requestPath).toBe("/files%2F..%2Fadmin");
    expect(encoded.selectedRule?.pattern).toBe("/files%2F");

    const doubleSlash = matchLocations(
      "location //static/ {}",
      "//static/app.js",
    );
    expect(doubleSlash.selectedRule?.pattern).toBe("//static/");
  });

  it("无效路径与无效正则抛出可定位的中文错误", () => {
    expect(() => matchLocations("location / {}", "relative")).toThrow(
      NginxLocationError,
    );
    expect(() => matchLocations("location ~ ( {}\n", "/")).toThrow(/第 1 行/);
  });
});

describe("默认示例", () => {
  it("可解析，并以移除 query 后的路径命中首个 .js 正则", () => {
    const result = matchLocations(
      DEFAULT_LOCATION_CONFIG,
      DEFAULT_REQUEST_PATH,
    );
    expect(result.rules).toHaveLength(6);
    expect(result.requestPath).toBe("/static/app.js");
    expect(result.longestPrefix?.pattern).toBe("/static/");
    expect(result.selectedRule?.modifier).toBe("~");
    expect(result.selectedRule?.pattern).toBe("\\.js$");
    expect(result.regexCandidates[0]?.status).toBe("matched");
    expect(result.regexCandidates[1]?.status).toBe("skipped");
  });
});

describe("完整解释链", () => {
  it("包含路径处理、精确检查、全部前缀长度与淘汰原因、正则顺序和最终决定", () => {
    const config = [
      "location = /api/v1/users {}",
      "location /api {}",
      "location ^~ /static/ {}",
      "location /api/v1/ {}",
      "location ~ \\.json$ {}",
      "location ~* users$ {}",
    ].join("\n");

    const result = matchLocations(config, "/api/v1/users/42?expand=all");
    expect(result.selectedRule?.pattern).toBe("/api/v1/");
    expect(
      result.prefixCandidates.map((candidate) => candidate.rule.pattern),
    ).toEqual(["/api", "/static/", "/api/v1/"]);
    expect(
      result.prefixCandidates.find((candidate) => candidate.longest),
    ).toMatchObject({
      matched: true,
      longest: true,
      selected: true,
    });
    expect(result.regexCandidates.map((candidate) => candidate.order)).toEqual([
      1, 2,
    ]);
    expect(result.regexCandidates[0]).toMatchObject({
      status: "not-matched",
      order: 1,
    });
    expect(result.regexCandidates[1]).toMatchObject({
      status: "not-matched",
      order: 2,
    });

    const stages = result.chain.map((item) => item.stage);
    expect(stages).toEqual([
      "path",
      "exact",
      "exact",
      "prefix",
      "prefix",
      "prefix",
      "prefix",
      "regex",
      "regex",
      "regex",
      "decision",
    ]);
    expect(result.chain[0]?.detail).toContain("已去掉");
    expect(result.chain.filter((item) => item.stage === "prefix").length).toBe(
      4,
    );
    expect(result.chain.filter((item) => item.stage === "regex").length).toBe(
      3,
    );
    expect(result.chain.at(-1)).toMatchObject({
      stage: "decision",
      lineNumber: 4,
      status: "selected",
    });
    expect(result.chain.at(-1)?.message).toContain("/api/v1/");
  });
});
