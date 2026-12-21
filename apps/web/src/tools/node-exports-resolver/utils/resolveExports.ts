export type ResolutionMode = 'import' | 'require';

export type ErrorCode =
  | 'INVALID_JSON'
  | 'INVALID_SUBPATH'
  | 'INVALID_EXPORTS'
  | 'UNKNOWN_SUBPATH'
  | 'NO_MATCHING_CONDITION'
  | 'INVALID_TARGET'
  | 'ALL_FALLBACKS_FAILED'
  | 'BLOCKED';

export type TraceStatus = 'pending' | 'match' | 'skip' | 'success' | 'blocked' | 'error';
export type TraceKind = 'subpath' | 'pattern' | 'condition' | 'array' | 'target';

export interface TraceStep {
  id: number;
  kind: TraceKind;
  path: string;
  message: string;
  detail?: string;
  status: TraceStatus;
}

export interface ResolveOptions {
  subpath: string;
  mode: ResolutionMode;
  customConditions?: string[];
}

interface ResolutionBase {
  requestedSubpath: string;
  mode: ResolutionMode;
  customConditions: string[];
  activeConditions: string[];
  matchedEntry: string | null;
  pattern: string | null;
  capture: string | null;
  traces: TraceStep[];
}

export interface ResolutionSuccess extends ResolutionBase {
  ok: true;
  status: 'resolved';
  target: string;
}

export interface ResolutionFailure extends ResolutionBase {
  ok: false;
  status: 'blocked' | 'error';
  code: ErrorCode;
  error: string;
}

export type ResolutionResult = ResolutionSuccess | ResolutionFailure;

export type ParsedExports =
  | { ok: true; value: unknown; source: 'exports' | 'package-json' }
  | { ok: false; code: 'INVALID_JSON' | 'EMPTY_INPUT'; error: string };

type BranchStatus = 'resolved' | 'blocked' | 'unmatched' | 'invalid';

interface BranchResult {
  status: BranchStatus;
  target?: string;
  error?: string;
}

interface PatternCandidate {
  key: string;
  starIndex: number;
  trailer: string;
  capture: string;
  order: number;
}

const PACKAGE_MARKERS = new Set([
  'name',
  'version',
  'private',
  'type',
  'main',
  'module',
  'browser',
  'types',
  'typings',
  'scripts',
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
  'packageManager',
  'engines',
  'workspaces',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function formatKeyPath(base: string, key: string): string {
  return `${base}[${JSON.stringify(key)}]`;
}

function invalidTargetMessage(target: unknown, path: string): string {
  const shown = typeof target === 'string' ? JSON.stringify(target) : JSON.stringify(target);
  return `${path} 的目标无效：${shown ?? String(target)}。字符串目标必须以 "./" 开头，且只能是字符串、null、条件对象或数组。`;
}

function validateSubpath(subpath: string): string | null {
  if (!subpath) return '请输入子路径，例如 "." 或 "./features/auth.js"。';
  if (subpath !== '.' && !subpath.startsWith('./')) {
    return `非法 subpath "${subpath}"：包内子路径必须以 "./" 开头，包根入口请使用 "."。`;
  }
  if (subpath.includes('\\')) {
    return `非法 subpath "${subpath}"：请使用 "/" 作为路径分隔符，不要使用反斜杠。`;
  }
  if (subpath.split('/').includes('..')) {
    return `非法 subpath "${subpath}"：不能包含 ".." 路径段。`;
  }
  return null;
}

/**
 * 解析 exports 文本；既接受 exports 字段值，也接受包含 exports 的完整 package.json。
 */
export function parseExportsInput(text: string): ParsedExports {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, code: 'EMPTY_INPUT', error: '请粘贴 exports JSON 或完整 package.json。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, code: 'INVALID_JSON', error: `JSON 解析失败：${detail}` };
  }

  if (isRecord(parsed) && hasOwn(parsed, 'exports')) {
    const keys = Object.keys(parsed);
    const looksLikePackage =
      keys.some((key) => PACKAGE_MARKERS.has(key)) ||
      keys.every((key) => key === 'exports' || key === '$schema');
    if (looksLikePackage) {
      return { ok: true, value: parsed.exports, source: 'package-json' };
    }
  }

  return { ok: true, value: parsed, source: 'exports' };
}

function comparePatterns(a: PatternCandidate, b: PatternCandidate): number {
  const baseLengthA = a.starIndex + 1;
  const baseLengthB = b.starIndex + 1;
  if (baseLengthA !== baseLengthB) return baseLengthB - baseLengthA;
  if (a.key.length !== b.key.length) return b.key.length - a.key.length;
  return a.order - b.order;
}

function findPatternCandidate(
  exportsValue: Record<string, unknown>,
  subpath: string,
): PatternCandidate | null {
  const candidates: PatternCandidate[] = [];
  Object.keys(exportsValue).forEach((key, order) => {
    const starIndex = key.indexOf('*');
    if (starIndex === -1 || key.lastIndexOf('*') !== starIndex) return;

    const prefix = key.slice(0, starIndex);
    const trailer = key.slice(starIndex + 1);
    if (!subpath.startsWith(prefix) || !subpath.endsWith(trailer)) return;
    if (subpath.length < key.length - 1) return;

    candidates.push({
      key,
      starIndex,
      trailer,
      capture: subpath.slice(starIndex, subpath.length - trailer.length),
      order,
    });
  });

  candidates.sort(comparePatterns);
  return candidates[0] ?? null;
}

/**
 * 在浏览器中模拟 Node.js exports 目标解析，不读取 node_modules，也不检查文件是否存在。
 */
export function resolveExports(exportsValue: unknown, options: ResolveOptions): ResolutionResult {
  const requestedSubpath = options.subpath;
  const customConditions = Array.from(new Set(options.customConditions ?? []));
  const activeConditions = Array.from(
    new Set(['node', 'node-addons', options.mode, ...customConditions]),
  );
  const traces: TraceStep[] = [];
  const base: ResolutionBase = {
    requestedSubpath,
    mode: options.mode,
    customConditions,
    activeConditions,
    matchedEntry: null,
    pattern: null,
    capture: null,
    traces,
  };

  const invalidSubpath = validateSubpath(requestedSubpath);
  if (invalidSubpath) {
    return {
      ...base,
      ok: false,
      status: 'error',
      code: 'INVALID_SUBPATH',
      error: invalidSubpath,
    };
  }

  function addTrace(step: Omit<TraceStep, 'id'>): TraceStep {
    const trace: TraceStep = { ...step, id: traces.length + 1 };
    traces.push(trace);
    return trace;
  }

  function resolveTarget(
    target: unknown,
    path: string,
    capture: string | null,
    fromArray = false,
  ): BranchResult {
    if (typeof target === 'string') {
      if (!target.startsWith('./')) {
        const error = invalidTargetMessage(target, path);
        addTrace({
          kind: 'target',
          path,
          message: '字符串目标无效',
          detail: error,
          status: 'error',
        });
        return { status: 'invalid', error };
      }

      const resolved = capture === null ? target : target.replaceAll('*', capture);
      addTrace({
        kind: 'target',
        path,
        message: resolved,
        detail: capture === null ? '未发生 * 替换' : `已将 * 替换为 ${JSON.stringify(capture)}`,
        status: 'success',
      });
      return { status: 'resolved', target: resolved };
    }

    if (target === null) {
      addTrace({
        kind: 'target',
        path,
        message: 'null：当前分支显式阻断',
        status: 'blocked',
      });
      return { status: 'blocked' };
    }

    if (Array.isArray(target)) {
      if (target.length === 0) {
        addTrace({
          kind: 'array',
          path,
          message: '空 fallback 数组，没有可尝试的目标',
          status: 'blocked',
        });
        return { status: 'blocked' };
      }

      let lastInvalid: BranchResult | null = null;
      let sawBlocked = false;

      for (let index = 0; index < target.length; index += 1) {
        const itemPath = `${path}[${index}]`;
        const arrayTrace = addTrace({
          kind: 'array',
          path: itemPath,
          message: `尝试 fallback #${index + 1}`,
          status: 'pending',
        });
        const result = resolveTarget(target[index], itemPath, capture, true);
        if (result.status === 'resolved') {
          arrayTrace.status = 'match';
          arrayTrace.detail = '采用此分支，停止尝试后续数组项';
          return result;
        }
        if (result.status === 'blocked') {
          sawBlocked = true;
          lastInvalid = null;
          arrayTrace.status = 'blocked';
          arrayTrace.detail = '记录阻断并继续尝试后续数组项';
          continue;
        }
        if (result.status === 'invalid') {
          lastInvalid = result;
          arrayTrace.status = 'error';
          arrayTrace.detail = fromArray
            ? '记录无效目标；若没有后续有效项，将报告此错误'
            : '记录无效目标并继续尝试后续数组项';
          continue;
        }
        arrayTrace.status = 'skip';
        arrayTrace.detail = '此分支没有匹配的条件，继续下一项';
      }

      if (lastInvalid) return lastInvalid;
      return { status: sawBlocked ? 'blocked' : 'unmatched' };
    }

    if (isRecord(target)) {
      const keys = Object.keys(target);
      for (const key of keys) {
        const conditionPath = formatKeyPath(path, key);
        const enabled = key === 'default' || activeConditions.includes(key);
        const conditionTrace = addTrace({
          kind: 'condition',
          path: conditionPath,
          message: `条件 ${JSON.stringify(key)}${key === 'default' ? '（默认兜底）' : ''}`,
          detail: enabled ? '条件已启用，按对象键顺序尝试' : '条件未启用，跳过',
          status: enabled ? 'pending' : 'skip',
        });
        if (!enabled) continue;

        const result = resolveTarget(target[key], conditionPath, capture);
        if (result.status === 'unmatched') {
          conditionTrace.status = 'skip';
          conditionTrace.detail = '子级没有可匹配条件，继续检查当前对象的后续键';
          continue;
        }

        conditionTrace.status =
          result.status === 'resolved'
            ? 'match'
            : result.status === 'blocked'
              ? 'blocked'
              : 'error';
        return result;
      }
      return { status: 'unmatched' };
    }

    const error = invalidTargetMessage(target, path);
    addTrace({ kind: 'target', path, message: '目标类型无效', detail: error, status: 'error' });
    return { status: 'invalid', error };
  }

  let exportMap: Record<string, unknown>;
  let rootShorthand = false;

  if (typeof exportsValue === 'string' || exportsValue === null || Array.isArray(exportsValue)) {
    rootShorthand = true;
    exportMap = { '.': exportsValue };
  } else if (isRecord(exportsValue)) {
    const keys = Object.keys(exportsValue);
    const hasSubpathKey = keys.some((key) => key.startsWith('.'));
    const hasConditionKey = keys.some((key) => key === '' || !key.startsWith('.'));
    if (hasSubpathKey && hasConditionKey) {
      return {
        ...base,
        ok: false,
        status: 'error',
        code: 'INVALID_EXPORTS',
        error: '无效 exports：对象不能混合 "." / "./..." 子路径键与 import / require / default 等条件键。',
      };
    }
    rootShorthand = keys.length > 0 && !hasSubpathKey;
    exportMap = rootShorthand ? { '.': exportsValue } : exportsValue;
  } else {
    return {
      ...base,
      ok: false,
      status: 'error',
      code: 'INVALID_EXPORTS',
      error: '无效 exports：顶层必须是字符串、null、条件对象、数组，或以 "." / "./" 为键的子路径对象。',
    };
  }

  if (rootShorthand && requestedSubpath !== '.') {
    const error = `当前 exports 是根入口简写，没有子路径 ${JSON.stringify(requestedSubpath)}。请改用 "."，或提供包含 "./..." 键的 exports 对象。`;
    addTrace({ kind: 'subpath', path: 'exports', message: error, status: 'error' });
    return {
      ...base,
      ok: false,
      status: 'error',
      code: 'UNKNOWN_SUBPATH',
      error,
    };
  }

  let matchedEntry: string;
  let capture: string | null = null;
  let pattern: string | null = null;
  let selectedTarget: unknown;

  if (hasOwn(exportMap, requestedSubpath) && !requestedSubpath.includes('*') && !requestedSubpath.endsWith('/')) {
    matchedEntry = requestedSubpath;
    selectedTarget = exportMap[requestedSubpath];
    addTrace({
      kind: 'subpath',
      path: `exports[${JSON.stringify(matchedEntry)}]`,
      message: requestedSubpath === '.' ? '精确命中包根入口 "."' : `精确命中子路径 ${JSON.stringify(requestedSubpath)}`,
      detail: '精确键优先于所有 * pattern',
      status: 'match',
    });
  } else {
    const candidate = findPatternCandidate(exportMap, requestedSubpath);
    if (!candidate) {
      const available = Object.keys(exportMap);
      const error = `未知子路径 ${JSON.stringify(requestedSubpath)}：没有精确导出，也没有匹配的单 * pattern。可用键：${available.join(', ') || '（空对象）'}。`;
      addTrace({ kind: 'subpath', path: 'exports', message: error, status: 'error' });
      return {
        ...base,
        ok: false,
        status: 'error',
        code: 'UNKNOWN_SUBPATH',
        error,
      };
    }

    matchedEntry = candidate.key;
    pattern = candidate.key;
    capture = candidate.capture;
    selectedTarget = exportMap[candidate.key];
    addTrace({
      kind: 'pattern',
      path: `exports[${JSON.stringify(candidate.key)}]`,
      message: `pattern ${JSON.stringify(candidate.key)} 匹配成功`,
      detail: `* 捕获 ${JSON.stringify(candidate.capture)}；按前缀长度、键长度及原始顺序选择`,
      status: 'match',
    });
  }

  const entryPath = `exports[${JSON.stringify(matchedEntry)}]`;
  const result = resolveTarget(selectedTarget, entryPath, capture);
  const resultBase: ResolutionBase = {
    ...base,
    matchedEntry,
    pattern,
    capture,
  };

  if (result.status === 'resolved') {
    return { ...resultBase, ok: true, status: 'resolved', target: result.target! };
  }

  if (result.status === 'blocked') {
    const error = `子路径 ${JSON.stringify(requestedSubpath)} 被 null 显式阻断、所有数组项均为 null，或 fallback 数组为空。`;
    return { ...resultBase, ok: false, status: 'blocked', code: 'BLOCKED', error };
  }

  if (result.status === 'invalid') {
    return {
      ...resultBase,
      ok: false,
      status: 'error',
      code: Array.isArray(selectedTarget) ? 'ALL_FALLBACKS_FAILED' : 'INVALID_TARGET',
      error: Array.isArray(selectedTarget)
        ? `所有 fallback 均未产生有效目标；最后一个无效目标错误：${result.error}`
        : result.error ?? '目标无效。',
    };
  }

  return {
    ...resultBase,
    ok: false,
    status: 'error',
    code: Array.isArray(selectedTarget) ? 'ALL_FALLBACKS_FAILED' : 'NO_MATCHING_CONDITION',
    error: Array.isArray(selectedTarget)
      ? '所有 fallback 都未匹配到已启用条件，数组已耗尽。可添加自定义条件或检查 default 的位置。'
      : `命中 ${JSON.stringify(matchedEntry)}，但没有已启用的条件分支，也没有可用的 default。请切换 import/require 或添加自定义条件。`,
  };
}

/** 将完整请求、匹配信息与逐步路径序列化为可复制的 JSON。 */
export function serializeResolutionReport(result: ResolutionResult): string {
  return JSON.stringify(result, null, 2);
}
