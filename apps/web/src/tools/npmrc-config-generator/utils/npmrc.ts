/**
 * 常用 .npmrc 单向生成与校验。
 * 不读取、不解析、不合并用户已有的 npmrc，所有输出均来自表单字段。
 */

import { DEFAULT_REGISTRY } from '../constants';

export interface NpmrcScopeRegistry {
  /** scope，可写作 my-scope 或 @my-scope */
  scope: string;
  registry: string;
}

export interface NpmrcConfig {
  registry?: string;
  scopes?: NpmrcScopeRegistry[];
  saveExact?: boolean;
  packageLock?: boolean;
  engineStrict?: boolean;
}

export type NpmrcBooleanKey = 'saveExact' | 'packageLock' | 'engineStrict';

export interface NpmrcValidationIssue {
  field: string;
  message: string;
}

const SCOPE_PATTERN = /^@[A-Za-z0-9._-]+$/;
const LINE_BREAK_PATTERN = /[\r\n]/;

export const DEFAULT_CONFIG: Required<Pick<NpmrcConfig, 'registry' | 'saveExact' | 'packageLock' | 'engineStrict'>> &
  Pick<NpmrcConfig, 'scopes'> = {
  registry: DEFAULT_REGISTRY,
  scopes: [],
  saveExact: true,
  packageLock: true,
  engineStrict: false,
};

/** 将 scope 规范化为带前导 @ 的形式；不裁剪内部或首尾空白。 */
export function normalizeScope(raw: string): string {
  return raw.startsWith('@') ? raw : `@${raw}`;
}

/** 校验 registry URL，返回具体错误；null 表示合法。 */
export function validateRegistryUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return 'registry URL 不能为空';
  if (LINE_BREAK_PATTERN.test(raw)) return 'registry URL 不能包含 CR 或 LF 换行符';

  const value = raw.trim();
  if (/\s/.test(value)) return 'registry URL 不能包含空白字符';

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'registry URL 格式无效';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'registry URL 仅支持 http:// 或 https://';
  }
  if (!parsed.hostname) return 'registry URL 缺少有效主机名';
  return null;
}

/** 校验单个 scope，返回具体错误；null 表示合法。 */
export function validateScope(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return 'scope 不能为空';
  if (LINE_BREAK_PATTERN.test(raw)) return 'scope 不能包含 CR 或 LF 换行符';
  if (/\s/.test(raw)) return 'scope 不能包含空白字符';
  if (raw.includes('/') || raw.includes('\\')) return 'scope 不能包含斜杠';
  if (raw.includes('@') && raw.indexOf('@') !== raw.lastIndexOf('@')) {
    return 'scope 最多只能包含一个前导 @';
  }

  const normalized = normalizeScope(raw);
  if (normalized === '@') return '@ 后必须填写 scope 名称';
  if (!SCOPE_PATTERN.test(normalized)) {
    return 'scope 仅支持字母、数字、点、下划线和连字符，且不能包含重复 @';
  }
  return null;
}

/** 校验整份配置，返回字段级问题；空数组表示可以生成。 */
export function validateNpmrcConfig(config: NpmrcConfig): NpmrcValidationIssue[] {
  const issues: NpmrcValidationIssue[] = [];
  const registryError = validateRegistryUrl(config.registry ?? DEFAULT_CONFIG.registry);
  if (registryError) issues.push({ field: 'registry', message: registryError });

  const seenScopes = new Map<string, number>();
  const scopes = config.scopes ?? [];

  scopes.forEach((item, index) => {
    const scopeError = validateScope(item?.scope);
    if (scopeError) {
      issues.push({ field: `scopes[${index}].scope`, message: scopeError });
    } else if (typeof item.scope === 'string') {
      const normalized = normalizeScope(item.scope);
      const firstIndex = seenScopes.get(normalized);
      if (firstIndex === undefined) {
        seenScopes.set(normalized, index);
      } else {
        issues.push({
          field: `scopes[${index}].scope`,
          message: `scope 与第 ${firstIndex + 1} 条重复（${normalized}）`,
        });
      }
    }

    const registryErrorForScope = validateRegistryUrl(item?.registry);
    if (registryErrorForScope) {
      issues.push({ field: `scopes[${index}].registry`, message: registryErrorForScope });
    }
  });

  return issues;
}

/** 校验失败时抛出的错误，携带全部字段级问题。 */
export class NpmrcValidationError extends Error {
  readonly issues: NpmrcValidationIssue[];

  constructor(issues: NpmrcValidationIssue[]) {
    super(issues[0]?.message ?? 'npmrc 配置无效');
    this.name = 'NpmrcValidationError';
    this.issues = issues;
  }
}

/**
 * 生成 .npmrc 文本。任何输入非法时抛出 NpmrcValidationError，
 * 不返回部分配置，避免把无效或注入内容误认为成功结果。
 */
export function generateNpmrc(config: NpmrcConfig): string {
  const issues = validateNpmrcConfig(config);
  if (issues.length > 0) throw new NpmrcValidationError(issues);

  const lines = [`registry=${(config.registry ?? DEFAULT_CONFIG.registry).trim()}`];

  for (const item of config.scopes ?? []) {
    lines.push(`${normalizeScope(item.scope)}:registry=${item.registry.trim()}`);
  }

  lines.push(`save-exact=${config.saveExact ?? DEFAULT_CONFIG.saveExact}`);
  lines.push(`package-lock=${config.packageLock ?? DEFAULT_CONFIG.packageLock}`);
  lines.push(`engine-strict=${config.engineStrict ?? DEFAULT_CONFIG.engineStrict}`);

  return `${lines.join('\n')}\n`;
}

// 兼容按 validate/generate 命名导入的调用方。
export const validateConfig = validateNpmrcConfig;
export const validateNpmrc = validateNpmrcConfig;
export const generateNpmrcConfig = generateNpmrc;
