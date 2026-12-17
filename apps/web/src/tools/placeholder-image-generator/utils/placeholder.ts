import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_HEIGHT,
  DEFAULT_TEXT,
  DEFAULT_TEXT_COLOR,
  DEFAULT_WIDTH,
  MAX_FONT_SIZE,
  MAX_IMAGE_SIZE,
  MAX_TEXT_LENGTH,
  MIN_IMAGE_SIZE,
} from "../constants";

/** 生成器表单的原始尺寸，允许输入框暂时保留字符串 */
export interface PlaceholderInput {
  width: string | number;
  height: string | number;
  backgroundColor: string;
  textColor: string;
  text: string;
}

/** 校验并标准化后的占位图配置 */
export interface PlaceholderOptions {
  width: number;
  height: number;
  backgroundColor: string;
  textColor: string;
  text: string;
}

/** 配置校验结果；无效时 options 为 null */
export type PlaceholderValidation =
  | { options: PlaceholderOptions; error: null }
  | { options: null; error: string };

/** 默认生成器配置 */
export const DEFAULT_PLACEHOLDER_INPUT: PlaceholderInput = {
  width: DEFAULT_WIDTH,
  height: DEFAULT_HEIGHT,
  backgroundColor: DEFAULT_BACKGROUND_COLOR,
  textColor: DEFAULT_TEXT_COLOR,
  text: DEFAULT_TEXT,
};

/**
 * 校验并解析整数尺寸。
 *
 * @param value - 原始宽度或高度
 * @param label - 用于错误提示的字段名称
 * @returns 尺寸或错误信息
 */
function parseDimension(
  value: string | number,
  label: string,
): { value: number } | { error: string } {
  const normalized = typeof value === "string" ? value.trim() : value;
  if (normalized === "") {
    return { error: `请输入${label}` };
  }
  if (typeof normalized === "string" && !/^\d+$/.test(normalized)) {
    return {
      error: `${label}须为 ${MIN_IMAGE_SIZE}–${MAX_IMAGE_SIZE} 之间的整数`,
    };
  }

  const dimension = Number(normalized);

  if (
    !Number.isInteger(dimension) ||
    dimension < MIN_IMAGE_SIZE ||
    dimension > MAX_IMAGE_SIZE
  ) {
    return {
      error: `${label}须为 ${MIN_IMAGE_SIZE}–${MAX_IMAGE_SIZE} 之间的整数`,
    };
  }

  return { value: dimension };
}

/**
 * 将 #RGB 或 #RRGGBB 颜色统一为大写 #RRGGBB。
 *
 * @param value - 原始颜色值
 * @returns 标准化颜色或 null
 */
export function normalizeHexColor(value: string): string | null {
  const color = value.trim();
  if (/^#[\da-f]{3}$/i.test(color)) {
    return `#${color
      .slice(1)
      .split("")
      .map((character) => character + character)
      .join("")}`.toUpperCase();
  }

  if (/^#[\da-f]{6}$/i.test(color)) {
    return color.toUpperCase();
  }

  return null;
}

/**
 * 校验自定义文字，并将换行等连续空白折叠为空格。
 *
 * @param value - 原始文字
 * @returns 标准化文字或 null
 */
export function normalizePlaceholderText(value: string): string | null {
  const text = value.trim().replace(/\s+/g, " ");
  const characters = Array.from(text);

  if (characters.length > MAX_TEXT_LENGTH) {
    return null;
  }

  // 禁止 XML 控制字符、永久保留的非字符，以及无法编码为 UTF-8 的孤立代理项。
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (
      codePoint <= 0x1f ||
      codePoint === 0xfffe ||
      codePoint === 0xffff ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) {
      return null;
    }
  }

  return text;
}

/**
 * 校验全部输入。
 *
 * @param input - 原始表单值
 * @returns 标准化配置或字段错误
 */
export function validatePlaceholderInput(
  input: PlaceholderInput,
): PlaceholderValidation {
  const width = parseDimension(input.width, "宽度");
  if ("error" in width) {
    return { options: null, error: width.error };
  }

  const height = parseDimension(input.height, "高度");
  if ("error" in height) {
    return { options: null, error: height.error };
  }

  const backgroundColor = normalizeHexColor(input.backgroundColor);
  if (!backgroundColor) {
    return { options: null, error: "背景色须为 #RGB 或 #RRGGBB 格式" };
  }

  const textColor = normalizeHexColor(input.textColor);
  if (!textColor) {
    return { options: null, error: "文字颜色须为 #RGB 或 #RRGGBB 格式" };
  }

  const text = normalizePlaceholderText(input.text);
  if (text === null) {
    return {
      options: null,
      error: `文字最多 ${MAX_TEXT_LENGTH} 个字符，且不能包含控制字符`,
    };
  }

  return {
    options: {
      width: width.value,
      height: height.value,
      backgroundColor,
      textColor,
      text,
    },
    error: null,
  };
}

/**
 * 转义 SVG 文本和属性中的 XML 特殊字符。
 *
 * @param value - 原始文本
 * @returns 可安全嵌入 XML 的文本
 */
export function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[character] as string,
  );
}

/**
 * 根据画布尺寸和文字长度估算字号，避免长文字超出图片。
 *
 * @param options - 已校验的配置
 * @returns 建议字号（px）
 */
export function getPlaceholderFontSize(options: PlaceholderOptions): number {
  const { width, height, text } = options;
  if (!text) {
    return Math.min(MAX_FONT_SIZE, Math.max(1, Math.round(height / 5)));
  }

  const characterCount = Array.from(text).length;
  const latinCharacterCount = (text.match(/[\x00-\xff]/g) ?? []).length;
  // 拉丁字符平均约为 0.58em，其他字符按 1em 估算。
  const estimatedWidth =
    latinCharacterCount * 0.58 + (characterCount - latinCharacterCount);
  const widthLimitedSize = (width * 0.8) / Math.max(estimatedWidth, 1);
  const heightLimitedSize = height / 5;

  return Math.max(
    1,
    Math.floor(Math.min(MAX_FONT_SIZE, widthLimitedSize, heightLimitedSize)),
  );
}

/**
 * 生成独立、无外部资源的 SVG 文档。
 *
 * @param options - 已校验的配置
 * @returns SVG 字符串
 */
export function buildPlaceholderSvg(options: PlaceholderOptions): string {
  const { width, height, backgroundColor, textColor, text } = options;
  const fontSize = getPlaceholderFontSize(options);
  const escapedText = escapeXml(text);
  const accessibleLabel = text || `${width} × ${height}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(accessibleLabel)}"><title>${escapeXml(accessibleLabel)}</title><rect width="100%" height="100%" fill="${backgroundColor}"/>${text ? `<text x="50%" y="50%" fill="${textColor}" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="${fontSize}" font-weight="600" text-anchor="middle" dominant-baseline="central">${escapedText}</text>` : ""}</svg>`;
}

/**
 * 将 SVG 编码为可用于 img、浏览器地址栏或复制的 data URI。
 *
 * @param svg - SVG 文档
 * @returns 带 UTF-8 编码的 SVG data URI
 */
export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * 生成不含路径分隔符的下载文件名。
 *
 * @param options - 已校验的配置
 * @param extension - 文件扩展名，不含点
 * @returns 安全的下载文件名
 */
export function getPlaceholderFilename(
  options: Pick<PlaceholderOptions, "width" | "height">,
  extension: "svg" | "png",
): string {
  return `placeholder-${options.width}x${options.height}.${extension}`;
}
