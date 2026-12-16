export interface PathsConfig {
  baseUrl: string;
  paths: Record<string, string[]>;
}

export interface PathCandidate {
  target: string;
  substituted: string;
  resolved: string;
}

export interface PatternMatch {
  pattern: string;
  captured?: string;
  candidates: PathCandidate[];
}

export type ResolveResult =
  | { valid: true; matches: PatternMatch[]; best?: PatternMatch; baseUrl: string; warnings: string[] }
  | { valid: false; error: string };

/** 移除 JSONC 注释与尾逗号，保留字符串中的 //、/* 和逗号。 */
export function stripJsonComments(input: string): string {
  let output = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const next = input[i + 1];
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      output += char;
    } else if (char === '/' && next === '/') {
      i += 2;
      while (i < input.length && input[i] !== '\n') i += 1;
      if (i < input.length) output += '\n';
    } else if (char === '/' && next === '*') {
      i += 2;
      let newlines = '';
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) {
        if (input[i] === '\n') newlines += '\n';
        i += 1;
      }
      if (i >= input.length) throw new Error('JSONC 块注释未闭合');
      i += 1;
      output += newlines;
    } else {
      output += char;
    }
  }

  return output.replace(/,\s*([}\]])/g, '$1');
}

function normalizeSlashes(path: string): string {
  return path.replaceAll('\\', '/');
}

export function joinBaseUrl(baseUrl: string, target: string): string {
  const base = normalizeSlashes(baseUrl).replace(/\/+$/, '');
  const value = normalizeSlashes(target);
  const combined = value.startsWith('/') ? value : `${base}/${value}`;
  const absolute = combined.startsWith('/');
  const prefix = /^[A-Za-z]:/.exec(combined)?.[0] ?? '';
  const parts = combined.split('/');
  const result: string[] = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..' && result.length && result[result.length - 1] !== '..') result.pop();
    else result.push(part);
  }

  const joined = result.join('/');
  if (prefix) return joined;
  return `${absolute ? '/' : ''}${joined}` || '.';
}

export function parsePathsConfig(input: unknown): { config: PathsConfig; warnings: string[] } {
  const root = input as {
    compilerOptions?: { baseUrl?: unknown; paths?: unknown };
    baseUrl?: unknown;
    paths?: unknown;
  };
  const options = root?.compilerOptions && typeof root.compilerOptions === 'object'
    ? root.compilerOptions
    : root;
  if (!options || typeof options !== 'object') throw new Error('配置必须是 JSON 对象');

  const paths = options.paths;
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) {
    throw new Error('缺少 compilerOptions.paths 对象');
  }

  const normalizedPaths: Record<string, string[]> = {};
  for (const [pattern, targets] of Object.entries(paths)) {
    if (!pattern) throw new Error('paths 中存在空匹配键');
    if ((pattern.match(/\*/g) ?? []).length > 1) {
      throw new Error(`pattern "${pattern}" 最多只能包含一个 *`);
    }
    if (!Array.isArray(targets) || targets.length === 0 || targets.some((target) => typeof target !== 'string' || !target)) {
      throw new Error(`pattern "${pattern}" 的目标必须是非空字符串数组`);
    }
    normalizedPaths[pattern] = targets as string[];
  }

  let baseUrl = '.';
  const warnings: string[] = [];
  if (options.baseUrl !== undefined) {
    if (typeof options.baseUrl !== 'string' || !options.baseUrl.trim()) {
      throw new Error('compilerOptions.baseUrl 必须是非空字符串');
    }
    baseUrl = options.baseUrl.trim();
  } else {
    warnings.push('未配置 baseUrl，按 tsconfig 所在目录（.）进行字符串拼接；不解析 extends。');
  }

  return { config: { baseUrl, paths: normalizedPaths }, warnings };
}

function matchPattern(specifier: string, pattern: string): { captured?: string; prefixLength: number; suffixLength: number } | undefined {
  const star = pattern.indexOf('*');
  if (star < 0) return specifier === pattern ? { prefixLength: pattern.length, suffixLength: 0 } : undefined;

  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) return undefined;
  if (specifier.length < prefix.length + suffix.length) return undefined;
  return {
    captured: specifier.slice(prefix.length, specifier.length - suffix.length),
    prefixLength: prefix.length,
    suffixLength: suffix.length,
  };
}

export function resolvePaths(config: PathsConfig, specifierInput: string): ResolveResult {
  const specifier = specifierInput.trim();
  if (!specifier) return { valid: false, error: '请输入待解析的模块说明符' };

  const matches: PatternMatch[] = [];
  for (const [pattern, targets] of Object.entries(config.paths)) {
    const match = matchPattern(specifier, pattern);
    if (!match) continue;
    matches.push({
      pattern,
      captured: match.captured,
      candidates: targets.map((target) => {
        const substituted = match.captured === undefined ? target : target.replaceAll('*', match.captured ?? '');
        return {
          target,
          substituted,
          resolved: joinBaseUrl(config.baseUrl, substituted),
        };
      }),
    });
    Object.assign(matches[matches.length - 1], {
      prefixLength: match.prefixLength,
      suffixLength: match.suffixLength,
    });
  }

  matches.sort((a, b) => {
    const left = a as PatternMatch & { prefixLength: number; suffixLength: number };
    const right = b as PatternMatch & { prefixLength: number; suffixLength: number };
    return right.prefixLength - left.prefixLength || right.suffixLength - left.suffixLength;
  });

  const warnings = matches.length === 0
    ? [`没有 paths pattern 匹配 "${specifier}"；这不是文件存在性或完整模块解析结论。`]
    : [];

  return { valid: true, matches, best: matches[0], baseUrl: config.baseUrl, warnings };
}

export function parseAndResolve(configText: string, specifier: string): ResolveResult {
  try {
    const parsed = JSON.parse(stripJsonComments(configText)) as unknown;
    const { config, warnings } = parsePathsConfig(parsed);
    const result = resolvePaths(config, specifier);
    return result.valid ? { ...result, warnings: [...warnings, ...result.warnings] } : result;
  } catch (error) {
    return { valid: false, error: error instanceof Error ? error.message : '配置解析失败' };
  }
}
