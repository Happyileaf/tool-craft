/**
 * 单份 tsconfig 文本的 JSONC 清洗与 compilerOptions 校验。
 * 本模块不读取 extends、不访问文件系统，也不依赖 TypeScript 编译器。
 */

export interface PathsConfig {
  [pattern: string]: string[];
}

export interface TsconfigConfig {
  baseUrl?: string;
  paths: PathsConfig;
}

export type ParseTsconfigResult =
  | { ok: true; config: TsconfigConfig; warnings: string[] }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 将注释替换为等长空白，保留换行，便于解析错误定位。 */
export function stripJsonComments(input: string): string {
  let output = "";
  let inString = false;
  let i = 0;

  while (i < input.length) {
    const char = input[i]!;

    if (inString) {
      output += char;
      if (char === "\\" && i + 1 < input.length) {
        output += input[i + 1]!;
        i += 2;
        continue;
      }
      if (char === '"') inString = false;
      i += 1;
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      i += 1;
      continue;
    }

    if (char === "/" && input[i + 1] === "/") {
      output += "  ";
      i += 2;
      while (i < input.length && input[i] !== "\n") {
        output += " ";
        i += 1;
      }
      continue;
    }

    if (char === "/" && input[i + 1] === "*") {
      output += "  ";
      i += 2;
      let closed = false;
      while (i < input.length) {
        if (input[i] === "*" && input[i + 1] === "/") {
          output += "  ";
          i += 2;
          closed = true;
          break;
        }
        output += input[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (!closed) throw new Error("JSONC 块注释未闭合，缺少 */");
      continue;
    }

    output += char;
    i += 1;
  }

  return output;
}

function stripTrailingCommas(input: string): string {
  let output = "";
  let inString = false;
  let i = 0;

  while (i < input.length) {
    const char = input[i]!;
    if (inString) {
      output += char;
      if (char === "\\" && i + 1 < input.length) {
        output += input[i + 1]!;
        i += 2;
        continue;
      }
      if (char === '"') inString = false;
      i += 1;
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      i += 1;
      continue;
    }

    if (char === ",") {
      let next = i + 1;
      while (next < input.length && /\s/.test(input[next]!)) next += 1;
      if (input[next] === "}" || input[next] === "]") {
        output += " ";
        i += 1;
        continue;
      }
    }

    output += char;
    i += 1;
  }

  return output;
}

function validatePaths(value: unknown): PathsConfig | string {
  if (value === undefined) return {};
  if (!isRecord(value))
    return 'compilerOptions.paths 必须是对象，例如 { "@/*": ["src/*"] }';

  const paths: PathsConfig = {};
  for (const [pattern, targets] of Object.entries(value)) {
    const location = `paths[${JSON.stringify(pattern)}]`;
    if (typeof pattern !== "string")
      return `${location} 不是合法的 pattern 名称`;
    if ((pattern.match(/\*/g) ?? []).length > 1) {
      return `${location} 含多个 *；每个 path pattern 最多允许一个 *`;
    }
    if (!Array.isArray(targets)) return `${location} 必须是字符串数组`;

    const nextTargets: string[] = [];
    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index];
      if (typeof target !== "string") {
        return `${location}[${index}] 必须是字符串`;
      }
      if ((target.match(/\*/g) ?? []).length > 1) {
        return `${location}[${index}] 含多个 *；每个替换目标最多允许一个 *`;
      }
      nextTargets.push(target);
    }
    paths[pattern] = nextTargets;
  }
  return paths;
}

/**
 * 解析完整 tsconfig，或直接解析仅含 baseUrl / paths 的 compilerOptions 对象。
 * 注释、尾随逗号与 UTF-8 BOM 均支持。
 */
export function parseTsconfig(input: string): ParseTsconfigResult {
  if (input.trim().length === 0)
    return { ok: false, error: "请输入 tsconfig JSON / JSONC 配置" };

  let cleaned = input.replace(/^\uFEFF/, "");
  try {
    cleaned = stripTrailingCommas(stripJsonComments(cleaned));
  } catch (caught) {
    return {
      ok: false,
      error: caught instanceof Error ? caught.message : "JSONC 词法解析失败",
    };
  }

  let root: unknown;
  try {
    root = JSON.parse(cleaned);
  } catch (caught) {
    const detail = caught instanceof Error ? caught.message : String(caught);
    return { ok: false, error: `JSON / JSONC 语法错误：${detail}` };
  }

  if (!isRecord(root)) return { ok: false, error: "配置顶层必须是 JSON 对象" };

  const compilerOptionsValue = root.compilerOptions ?? root;
  if (!isRecord(compilerOptionsValue)) {
    return { ok: false, error: "compilerOptions 必须是对象" };
  }

  if (
    compilerOptionsValue.baseUrl !== undefined &&
    typeof compilerOptionsValue.baseUrl !== "string"
  ) {
    return { ok: false, error: "compilerOptions.baseUrl 必须是字符串" };
  }

  const pathsResult = validatePaths(compilerOptionsValue.paths);
  if (typeof pathsResult === "string") return { ok: false, error: pathsResult };

  const warnings: string[] = [];
  if ("extends" in root) {
    warnings.push(
      "检测到 extends；不会读取或合并继承配置，仅分析当前文本中的 baseUrl 与 paths。",
    );
  }

  return {
    ok: true,
    config: {
      ...(compilerOptionsValue.baseUrl !== undefined
        ? { baseUrl: compilerOptionsValue.baseUrl }
        : {}),
      paths: pathsResult,
    },
    warnings,
  };
}
