import { describe, expect, it } from "vitest";
import {
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  MAX_IMAGE_SIZE,
  MAX_TEXT_LENGTH,
  MIN_IMAGE_SIZE,
} from "../constants";
import {
  DEFAULT_PLACEHOLDER_INPUT,
  buildPlaceholderSvg,
  escapeXml,
  getPlaceholderFilename,
  getPlaceholderFontSize,
  normalizeHexColor,
  normalizePlaceholderText,
  svgToDataUri,
  validatePlaceholderInput,
  type PlaceholderInput,
} from "./placeholder";

/**
 * 构造可覆盖部分字段的测试输入。
 *
 * @param patch - 需要覆盖的配置
 * @returns 完整输入
 */
function createInput(patch: Partial<PlaceholderInput> = {}): PlaceholderInput {
  return { ...DEFAULT_PLACEHOLDER_INPUT, ...patch };
}

describe("validatePlaceholderInput", () => {
  it("接受默认配置并标准化颜色与首尾空白", () => {
    const result = validatePlaceholderInput(
      createInput({
        width: " 320 ",
        height: 180,
        backgroundColor: "#abc",
        textColor: " #112233 ",
        text: " Hello world ",
      }),
    );

    expect(result.error).toBeNull();
    expect(result.options).toEqual({
      width: 320,
      height: 180,
      backgroundColor: "#AABBCC",
      textColor: "#112233",
      text: "Hello world",
    });
  });

  it.each([
    ["宽度", ""],
    ["宽度", "0"],
    ["宽度", String(MAX_IMAGE_SIZE + 1)],
    ["宽度", "12.5"],
    ["宽度", "abc"],
    ["宽度", "Infinity"],
    ["高度", "-1"],
    ["高度", "1e3"],
    ["高度", "NaN"],
  ])("拒绝无效%s：%s", (field, value) => {
    const result = validatePlaceholderInput(
      field === "宽度"
        ? createInput({ width: value })
        : createInput({ height: value }),
    );

    expect(result.options).toBeNull();
    expect(result.error).toContain(field);
  });

  it("接受边长的上下边界", () => {
    expect(
      validatePlaceholderInput(
        createInput({ width: MIN_IMAGE_SIZE, height: MAX_IMAGE_SIZE }),
      ).error,
    ).toBeNull();
  });

  it.each(["red", "#12", "#12345", "#ggg", "#11223344", "112233"])(
    "拒绝无效颜色 %s",
    (color) => {
      expect(
        validatePlaceholderInput(createInput({ backgroundColor: color })).error,
      ).toContain("背景色");
      expect(
        validatePlaceholderInput(createInput({ textColor: color })).error,
      ).toContain("文字颜色");
    },
  );

  it(`文字最多允许 ${MAX_TEXT_LENGTH} 个字符`, () => {
    expect(
      validatePlaceholderInput(
        createInput({ text: "a".repeat(MAX_TEXT_LENGTH) }),
      ).error,
    ).toBeNull();
    expect(
      validatePlaceholderInput(
        createInput({ text: "a".repeat(MAX_TEXT_LENGTH + 1) }),
      ).error,
    ).toContain("文字");
  });

  it("按 Unicode 字符而不是 UTF-16 码元计数", () => {
    const text = "😀".repeat(MAX_TEXT_LENGTH);
    expect(validatePlaceholderInput(createInput({ text })).error).toBeNull();
  });

  it("拒绝控制字符和孤立代理项", () => {
    expect(
      validatePlaceholderInput(createInput({ text: "hello\u0000world" })).error,
    ).toContain("文字");
    expect(
      validatePlaceholderInput(createInput({ text: "\uD800" })).error,
    ).toContain("文字");
  });
});

describe("normalizeHexColor", () => {
  it("展开三位 HEX 并转为大写", () => {
    expect(normalizeHexColor("#aF3")).toBe("#AAFF33");
  });

  it("保留六位 HEX 的数值并转为大写", () => {
    expect(normalizeHexColor(" #a1b2c3 ")).toBe("#A1B2C3");
  });

  it("拒绝非 HEX 颜色", () => {
    expect(normalizeHexColor("transparent")).toBeNull();
  });
});

describe("normalizePlaceholderText", () => {
  it("折叠连续空白并允许空文字", () => {
    expect(normalizePlaceholderText("  hello\n\t world  ")).toBe("hello world");
    expect(normalizePlaceholderText("   ")).toBe("");
  });
});

describe("escapeXml", () => {
  it("转义文本与属性中的特殊字符", () => {
    expect(escapeXml(`<a href="x">&'`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&apos;",
    );
  });
});

describe("buildPlaceholderSvg", () => {
  it("包含尺寸、颜色和转义后的自定义文字", () => {
    const validation = validatePlaceholderInput(
      createInput({ text: '<前端> & "占位"' }),
    );
    expect(validation.options).not.toBeNull();
    if (!validation.options) {
      return;
    }

    const svg = buildPlaceholderSvg(validation.options);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(
      true,
    );
    expect(svg).toContain(`width="${DEFAULT_WIDTH}"`);
    expect(svg).toContain(`height="${DEFAULT_HEIGHT}"`);
    expect(svg).toContain(
      `fill="${DEFAULT_PLACEHOLDER_INPUT.backgroundColor}"`,
    );
    expect(svg).toContain("&lt;前端&gt; &amp; &quot;占位&quot;");
    expect(svg).not.toContain("<前端>");
    expect(svg).not.toContain("<script");
  });

  it("空文字只保留背景，并使用尺寸作为无障碍标签", () => {
    const validation = validatePlaceholderInput(createInput({ text: " " }));
    expect(validation.options).not.toBeNull();
    if (!validation.options) {
      return;
    }

    const svg = buildPlaceholderSvg(validation.options);
    expect(svg).not.toContain("<text");
    expect(svg).toContain(`aria-label="${DEFAULT_WIDTH} × ${DEFAULT_HEIGHT}"`);
  });

  it("长文字的字号不超过短文字，且保持正数", () => {
    const short = validatePlaceholderInput(createInput({ text: "320 × 180" }));
    const long = validatePlaceholderInput(
      createInput({
        width: 320,
        height: 180,
        text: "这是一段非常长的占位图片说明文字".repeat(4),
      }),
    );
    expect(short.options).not.toBeNull();
    expect(long.options).not.toBeNull();
    if (!short.options || !long.options) {
      return;
    }

    expect(getPlaceholderFontSize(long.options)).toBeLessThan(
      getPlaceholderFontSize(short.options),
    );
    expect(getPlaceholderFontSize(long.options)).toBeGreaterThanOrEqual(1);
  });
});

describe("data URI 与文件名", () => {
  it("生成编码后的 SVG data URI", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg"><text>你好</text></svg>';
    expect(svgToDataUri(svg)).toBe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    );
  });

  it("生成包含尺寸的 PNG/SVG 文件名", () => {
    const options = { width: 320, height: 180 };
    expect(getPlaceholderFilename(options, "svg")).toBe(
      "placeholder-320x180.svg",
    );
    expect(getPlaceholderFilename(options, "png")).toBe(
      "placeholder-320x180.png",
    );
  });
});
