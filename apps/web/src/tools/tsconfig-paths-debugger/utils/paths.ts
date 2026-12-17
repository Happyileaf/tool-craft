import type { PathsConfig, TsconfigConfig } from "./tsconfig";

export interface PathCandidate {
  /** paths 数组中的原始下标，从 0 开始 */
  targetIndex: number;
  /** paths 数组中的顺序，从 1 开始 */
  targetOrder: number;
  /** 替换星号捕获后的目标，尚未拼接 baseUrl */
  target: string;
  /** 若配置了 baseUrl 且目标不是绝对路径，则为拼接并规范化后的展示路径 */
  resolvedDisplay: string | null;
}

export interface PatternMatch {
  pattern: string;
  /** 精确匹配或单个 * 匹配 */
  kind: "exact" | "wildcard";
  /** 星号捕获值；精确匹配为 null */
  captured: string | null;
  /** pattern 中 * 之前的字符串长度；精确匹配取完整 pattern 长度 */
  prefixLength: number;
  /** 在当前 paths 对象中的配置顺序，从 1 开始 */
  configOrder: number;
  /** 最佳 pattern 内的候选保持原数组顺序；其他 pattern 的 rank 为匹配优先级 */
  rank: number;
  candidates: PathCandidate[];
}

export type PathResolutionStatus =
  "empty-import" | "relative-import" | "no-match" | "matched";

export interface BaseUrlFallback {
  /** 未命中 paths 时，仅按 baseUrl 拼接 import 的展示结果 */
  target: string;
  resolvedDisplay: string | null;
}

export interface PathResolution {
  status: PathResolutionStatus;
  importPath: string;
  baseUrl: string | null;
  /** 按 TypeScript 常见优先级排序的全部匹配 pattern */
  matches: PatternMatch[];
  /** 优先级最高的 pattern；没有匹配时为 null */
  best: PatternMatch | null;
  /** 未命中 paths 时的 baseUrl 前缀展示，不代表文件存在 */
  baseUrlFallback: BaseUrlFallback | null;
  message: string;
}

function countStars(value: string): number {
  return (value.match(/\*/g) ?? []).length;
}

function isAbsoluteTarget(path: string): boolean {
  return (
    path.startsWith("/") ||
    path.startsWith("\\") ||
    /^[A-Za-z]:[\\/]/.test(path) ||
    /^[A-Za-z][A-Za-z\d+.-]*:/.test(path)
  );
}

/**
 * 仅用于展示的路径规范化：统一反斜杠、折叠空段与 "."，按段处理 ".."。
 * 不访问文件系统，也不判断扩展名、index 文件或路径是否存在。
 */
export function normalizeDisplayPath(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const absolute = isAbsoluteTarget(normalized);
  const protocol = /^[A-Za-z][A-Za-z\d+.-]*:\/\//.exec(normalized)?.[0] ?? "";
  if (protocol) return normalized;

  const prefix = /^[A-Za-z]:/.exec(normalized)?.[0] ?? "";
  let body = normalized;
  if (prefix) body = body.slice(prefix.length);

  const isUnc = normalized.startsWith("//");
  const leadingSlash = body.startsWith("/");
  const segments = body.split("/");
  const output: string[] = [];

  for (const segment of segments) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (output.length > 0 && output[output.length - 1] !== "..") {
        output.pop();
      } else if (!leadingSlash && !prefix) {
        output.push("..");
      }
      continue;
    }
    output.push(segment);
  }

  if (prefix) {
    const suffix = output.join("/");
    return suffix.length > 0 ? `${prefix}/${suffix}` : `${prefix}/`;
  }
  if (isUnc) return `//${output.join("/")}`;
  if (leadingSlash) return `/${output.join("/")}`;
  return output.join("/");
}

/** 将 baseUrl 与替换目标做纯字符串拼接；绝对目标不重复添加 baseUrl。 */
export function joinWithBaseUrl(
  baseUrl: string | undefined,
  target: string,
): string | null {
  if (baseUrl === undefined || isAbsoluteTarget(target)) return null;
  if (baseUrl.length === 0) return normalizeDisplayPath(target);
  const separator = /[\\/]$/.test(baseUrl) ? "" : "/";
  return normalizeDisplayPath(`${baseUrl}${separator}${target}`);
}

interface CapturedPattern {
  kind: "exact" | "wildcard";
  captured: string | null;
  prefixLength: number;
}

function matchPattern(
  importPath: string,
  pattern: string,
): CapturedPattern | null {
  const starIndex = pattern.indexOf("*");
  if (starIndex === -1) {
    return importPath === pattern
      ? { kind: "exact", captured: null, prefixLength: pattern.length }
      : null;
  }

  const prefix = pattern.slice(0, starIndex);
  const suffix = pattern.slice(starIndex + 1);
  if (!importPath.startsWith(prefix) || !importPath.endsWith(suffix))
    return null;
  if (importPath.length < prefix.length + suffix.length) return null;

  return {
    kind: "wildcard",
    captured: importPath.slice(
      prefix.length,
      importPath.length - suffix.length,
    ),
    prefixLength: prefix.length,
  };
}

function substituteTarget(target: string, match: CapturedPattern): string {
  const starIndex = target.indexOf("*");
  if (starIndex === -1 || match.captured === null) return target;
  return (
    target.slice(0, starIndex) + match.captured + target.slice(starIndex + 1)
  );
}

function validatePatterns(paths: PathsConfig): void {
  for (const [pattern, targets] of Object.entries(paths)) {
    if (countStars(pattern) > 1) {
      throw new Error(
        `paths[${JSON.stringify(pattern)}] 含多个 *；每个 pattern 最多允许一个 *`,
      );
    }
    targets.forEach((target, index) => {
      if (countStars(target) > 1) {
        throw new Error(
          `paths[${JSON.stringify(pattern)}][${index}] 含多个 *；替换目标最多允许一个 *`,
        );
      }
    });
  }
}

/**
 * 计算一个 import 的全部 paths 匹配。
 * 精确匹配优先于通配符；其余按 * 前前缀长度降序，同长度保持配置顺序。
 */
export function matchPathPatterns(
  importPath: string,
  paths: PathsConfig,
): PatternMatch[] {
  validatePatterns(paths);
  const matches: PatternMatch[] = [];
  let configOrder = 0;

  for (const [pattern, targets] of Object.entries(paths)) {
    configOrder += 1;
    const matched = matchPattern(importPath, pattern);
    if (!matched) continue;

    matches.push({
      pattern,
      ...matched,
      configOrder,
      rank: 0,
      candidates: targets.map((target, targetIndex) => {
        const substituted = substituteTarget(target, matched);
        return {
          targetIndex,
          targetOrder: targetIndex + 1,
          target: substituted,
          resolvedDisplay: null,
        };
      }),
    });
  }

  matches.sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === "exact" ? -1 : 1;
    if (left.prefixLength !== right.prefixLength) {
      return right.prefixLength - left.prefixLength;
    }
    return left.configOrder - right.configOrder;
  });
  matches.forEach((match, index) => {
    match.rank = index + 1;
  });
  return matches;
}

/** 在匹配结果上补充 baseUrl 展示路径，不改变候选顺序。 */
export function resolveCandidates(
  matches: PatternMatch[],
  baseUrl?: string,
): PatternMatch[] {
  return matches.map((match) => ({
    ...match,
    candidates: match.candidates.map((candidate) => ({
      ...candidate,
      resolvedDisplay: joinWithBaseUrl(baseUrl, candidate.target),
    })),
  }));
}

/** 解析单个模块说明符；相对路径不进入 TS paths 别名匹配。 */
export function resolveImport(
  importPath: string,
  config: TsconfigConfig,
): PathResolution {
  const baseUrl = config.baseUrl ?? null;
  const baseUrlFallback =
    config.baseUrl === undefined
      ? null
      : {
          target: importPath,
          resolvedDisplay: joinWithBaseUrl(config.baseUrl, importPath),
        };
  const empty: PathResolution = {
    status: "no-match",
    importPath,
    baseUrl,
    matches: [],
    best: null,
    baseUrlFallback,
    message: "",
  };

  if (importPath.length === 0) {
    return {
      ...empty,
      status: "empty-import",
      message: "请输入待解析的 import 模块说明符",
    };
  }
  if (importPath.startsWith("./") || importPath.startsWith("../")) {
    return {
      ...empty,
      status: "relative-import",
      baseUrlFallback: null,
      message:
        "相对路径 import 不经过 paths 别名匹配，请直接按当前文件位置解析。",
    };
  }

  const matches = resolveCandidates(
    matchPathPatterns(importPath, config.paths),
    config.baseUrl,
  );
  if (matches.length === 0) {
    return {
      ...empty,
      status: "no-match",
      message: "没有 pattern 完整匹配该 import；未使用 paths 替换。",
    };
  }

  return {
    ...empty,
    status: "matched",
    matches,
    best: matches[0] ?? null,
    baseUrlFallback: null,
    message: `命中 ${matches.length} 个 pattern；最佳 pattern 为 ${matches[0]!.pattern}。`,
  };
}
