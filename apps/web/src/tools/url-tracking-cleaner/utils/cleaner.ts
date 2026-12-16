import {
  DEFAULT_TRACKING_KEYS,
  DEFAULT_TRACKING_PREFIXES,
  OPTIONAL_REF_KEYS,
  CSV_HEADERS,
} from '../constants';

/** 一条被移除的参数，保留其在原始 URL 中的键、值与所在位置 */
export interface RemovedParameter {
  key: string;
  value: string;
  location: 'query' | 'fragment';
}

/** 单条 URL 的清理结果；解析失败时 cleanedUrl 为 null */
export interface CleanUrlResult {
  ok: boolean;
  original: string;
  cleanedUrl: string | null;
  removed: RemovedParameter[];
  error: string | null;
}

/** 批量结果中的一行，lineNumber 对应输入文本的实际行号（从 1 开始） */
export interface CleanedUrlRow extends CleanUrlResult {
  lineNumber: number;
}

/** 批量清理结果，rows 按原始顺序保留有效行与错误行 */
export interface BatchCleanResult {
  rows: CleanedUrlRow[];
  /** 非空输入行总数 */
  totalCount: number;
  /** 保留下来的成功清理行数 */
  validCount: number;
  /** 解析失败行数 */
  errorCount: number;
  /** 因清理后 URL 重复而跳过的行数 */
  duplicateCount: number;
  /** 保留行中移除的参数总数 */
  removedCount: number;
}

/** 自定义规则既可以传逗号/换行分隔的文本，也可以传数组 */
export type RuleInput = string | readonly string[];

export interface CleanUrlOptions {
  /** 额外精确匹配的参数键 */
  exactKeys?: RuleInput;
  /** 额外按前缀匹配的参数键 */
  prefixes?: RuleInput;
  /** 是否同时清理 ref、ref_src 等可能有业务语义的来源参数 */
  includeRef?: boolean;
  /** 是否清理 fragment 中形如查询参数的跟踪项，不会默认删除整个 hash */
  cleanFragment?: boolean;
  /** 批量处理时是否对清理后的 URL 去重 */
  deduplicate?: boolean;
}

type ParameterMatcher = (key: string) => boolean;

/**
 * 解析逗号或换行分隔的规则文本，并去除空白、空项与重复项。
 * 匹配阶段统一转成小写，因此这里也按小写去重。
 */
function parseRules(input: RuleInput | undefined): string[] {
  if (input === undefined) return [];
  const values = typeof input === 'string' ? [input] : input;
  const seen = new Set<string>();
  const rules: string[] = [];

  for (const value of values) {
    for (const part of value.split(/[,\r\n]+/)) {
      const rule = part.trim();
      const normalized = rule.toLowerCase();
      if (rule === '' || seen.has(normalized)) continue;
      seen.add(normalized);
      rules.push(rule);
    }
  }

  return rules;
}

/** 构造大小写不敏感的精确键 / 前缀匹配器 */
function createMatcher(options: CleanUrlOptions): ParameterMatcher {
  const exactKeys = new Set(
    [...DEFAULT_TRACKING_KEYS, ...parseRules(options.exactKeys)].map((key) =>
      key.toLowerCase(),
    ),
  );
  const prefixes = [...DEFAULT_TRACKING_PREFIXES, ...parseRules(options.prefixes)].map(
    (prefix) => prefix.toLowerCase(),
  );

  if (options.includeRef) {
    for (const key of OPTIONAL_REF_KEYS) exactKeys.add(key.toLowerCase());
  }

  return (key: string): boolean => {
    const normalized = key.toLowerCase();
    return exactKeys.has(normalized) || prefixes.some((prefix) => normalized.startsWith(prefix));
  };
}

/** 使用 URLSearchParams 过滤一段查询字符串，保留其余键及重复键 */
function filterParameters(
  query: string,
  location: RemovedParameter['location'],
  isTracking: ParameterMatcher,
): { search: string; removed: RemovedParameter[] } {
  const params = new URLSearchParams(query);
  const kept = new URLSearchParams();
  const removed: RemovedParameter[] = [];

  for (const [key, value] of params) {
    if (isTracking(key)) {
      removed.push({ key, value, location });
    } else {
      kept.append(key, value);
    }
  }

  return { search: kept.toString(), removed };
}

/**
 * 清理 hash 中的跟踪参数。支持 #section、#/route?utm_source=x 以及
 * #utm_source=x 三种常见形式；普通锚点文本不会被当作查询串处理。
 */
function cleanHash(hash: string, isTracking: ParameterMatcher): {
  hash: string;
  removed: RemovedParameter[];
} {
  if (!hash.startsWith('#') || hash.length === 1) {
    return { hash, removed: [] };
  }

  const fragment = hash.slice(1);
  const questionIndex = fragment.indexOf('?');

  // 带 ? 时，? 前的内容视为路由或锚点路径并原样保留。
  if (questionIndex >= 0) {
    const path = fragment.slice(0, questionIndex);
    const query = fragment.slice(questionIndex + 1);
    const filtered = filterParameters(query, 'fragment', isTracking);
    if (filtered.removed.length === 0) return { hash, removed: [] };

    if (filtered.search === '') {
      return { hash: path === '' ? '' : `#${path}`, removed: filtered.removed };
    }
    return {
      hash: `#${path}?${filtered.search}`,
      removed: filtered.removed,
    };
  }

  // 没有 ? 时，仅在出现 = 时按纯查询式 fragment 处理，避免误删普通锚点。
  if (!fragment.includes('=')) return { hash, removed: [] };

  const filtered = filterParameters(fragment, 'fragment', isTracking);
  if (filtered.removed.length === 0) return { hash, removed: [] };

  return {
    hash: filtered.search === '' ? '' : `#${filtered.search}`,
    removed: filtered.removed,
  };
}

/**
 * 清理单个绝对 URL 中的跟踪参数。
 * 仅接受带协议的绝对 URL，不发送任何网络请求；单行解析失败不会抛出异常。
 */
export function cleanUrl(input: string, options: CleanUrlOptions = {}): CleanUrlResult {
  const original = input.trim();
  if (original === '') {
    return {
      ok: false,
      original,
      cleanedUrl: null,
      removed: [],
      error: 'URL 不能为空',
    };
  }

  let url: URL;
  try {
    url = new URL(original);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '无法解析该地址';
    const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(original);
    const message = hasScheme
      ? `无效 URL：${detail}`
      : '相对 URL 不受支持，请输入包含协议的绝对 URL';
    return {
      ok: false,
      original,
      cleanedUrl: null,
      removed: [],
      error: message,
    };
  }

  const isTracking = createMatcher(options);
  const removed: RemovedParameter[] = [];
  let changed = false;

  if (url.search !== '') {
    const filtered = filterParameters(url.search, 'query', isTracking);
    if (filtered.removed.length > 0) {
      url.search = filtered.search;
      removed.push(...filtered.removed);
      changed = true;
    }
  }

  if (options.cleanFragment) {
    const filteredHash = cleanHash(url.hash, isTracking);
    if (filteredHash.removed.length > 0) {
      url.hash = filteredHash.hash;
      removed.push(...filteredHash.removed);
      changed = true;
    }
  }

  return {
    ok: true,
    original,
    // 没有删除任何参数时保留用户原始文本，避免不必要的编码或格式化变化。
    cleanedUrl: changed ? url.toString() : original,
    removed,
    error: null,
  };
}

/** 按行批量处理 URL，跳过空行并保留非空行的先后顺序与实际行号 */
export function cleanUrls(
  input: string | readonly string[],
  options: CleanUrlOptions = {},
): BatchCleanResult {
  const lines = typeof input === 'string' ? input.split(/\r?\n/) : input;
  const rows: CleanedUrlRow[] = [];
  const seen = new Set<string>();
  let totalCount = 0;
  let validCount = 0;
  let errorCount = 0;
  let duplicateCount = 0;
  let removedCount = 0;

  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    totalCount += 1;

    const result = cleanUrl(line, options);
    if (!result.ok) {
      errorCount += 1;
      rows.push({ ...result, lineNumber: index + 1 });
      return;
    }

    const cleanedUrl = result.cleanedUrl ?? result.original;
    if (options.deduplicate && seen.has(cleanedUrl)) {
      duplicateCount += 1;
      return;
    }
    seen.add(cleanedUrl);

    validCount += 1;
    removedCount += result.removed.length;
    rows.push({ ...result, lineNumber: index + 1 });
  });

  return {
    rows,
    totalCount,
    validCount,
    errorCount,
    duplicateCount,
    removedCount,
  };
}

/** 将移除项格式化为 key=value，多项以分号分隔 */
export function formatRemovedParameters(removed: readonly RemovedParameter[]): string {
  return removed.map(({ key, value }) => `${key}=${value}`).join('; ');
}

/** 按 CSV 规则转义单个字段：含逗号、双引号或换行时使用双引号包裹 */
export function escapeCsvCell(value: string): string {
  if (!/[",\r\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

/** 生成带表头的 CSV；没有可导出的行时返回空字符串 */
export function toCsv(rows: readonly CleanUrlResult[]): string {
  if (rows.length === 0) return '';

  const lines = [CSV_HEADERS.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const cells = [
      row.original,
      row.cleanedUrl ?? '',
      formatRemovedParameters(row.removed),
      row.error ?? '',
    ];
    lines.push(cells.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return lines.join('\n');
}

/** 复制用的纯文本：每行一个清理后的有效 URL */
export function resultsToText(rows: readonly CleanUrlResult[]): string {
  return rows.flatMap((row) => (row.ok && row.cleanedUrl ? [row.cleanedUrl] : [])).join('\n');
}
