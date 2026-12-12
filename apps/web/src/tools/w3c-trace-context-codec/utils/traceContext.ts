/**
 * W3C Trace Context（traceparent / tracestate）纯函数编解码逻辑。
 *
 * 依据 W3C Recommendation「Trace Context」（Level 2）：
 * - traceparent 形如 `version-trace-id-parent-id-trace-flags`，四段以连字符分隔；
 * - 当前版本为 `00`，trace-id 为 16 字节（32 hex）、parent-id 为 8 字节（16 hex）、
 *   trace-flags 为 1 字节（2 hex）；全零 trace-id / parent-id 为非法值；
 * - `ff` 为保留版本号，禁止使用；
 * - tracestate 为有序 `key=value` 成员列表，逗号分隔（OWS 可选空白），成员最多 32 个。
 *
 * 本模块不触碰 DOM / React，全部为确定性字符串与字节规则处理，便于单测复现。
 */

/** traceparent 版本号（当前仅定义 00） */
export const TRACEPARENT_VERSION = '00';

/** 保留版本号，规范明确禁止使用 */
export const RESERVED_VERSION = 'ff';

/** tracestate 成员数量上限 */
export const TRACESTATE_MAX_MEMBERS = 32;

/** tracestate 头整体长度软上限（RFC 建议超过 512 字符时考虑裁剪） */
export const TRACESTATE_SOFT_LIMIT = 512;

const HEX_RE = /^[0-9a-f]+$/;

/** 生成结果（随机 ID 在浏览器侧通过 Web Crypto 产生，与纯函数逻辑分离） */
export interface TraceparentParts {
  version: string;
  traceId: string;
  parentId: string;
  traceFlags: string;
}

/** traceparent 解析结果：合法时 errors 为空数组 */
export interface TraceparentParseResult {
  valid: boolean;
  parts: TraceparentParts | null;
  errors: string[];
}

/** tracestate 单个成员 */
export interface TracestateMember {
  key: string;
  value: string;
}

/** tracestate 解析结果 */
export interface TracestateParseResult {
  valid: boolean;
  members: TracestateMember[];
  errors: string[];
  /** 超过 512 字符软上限的告警（不影响合法性） */
  warnings: string[];
}

/**
 * 生成随机十六进制字符串（小写）
 *
 * @param byteLength - 随机字节数
 * @returns 2 × byteLength 长度的小写 hex 字符串
 */
export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 生成合法的 trace-id（16 字节，保证非全零）
 *
 * @returns 32 字符小写 hex
 */
export function generateTraceId(): string {
  let traceId = randomHex(16);
  // 2^128 分之一的全零概率，循环到非零为止
  while (!isNonZeroHex(traceId)) {
    traceId = randomHex(16);
  }
  return traceId;
}

/**
 * 生成合法的 parent-id（8 字节，保证非全零）
 *
 * @returns 16 字符小写 hex
 */
export function generateParentId(): string {
  let parentId = randomHex(8);
  while (!isNonZeroHex(parentId)) {
    parentId = randomHex(8);
  }
  return parentId;
}

/**
 * 生成 traceparent 头字段文本
 *
 * @param sampled - 是否置位 sampled 标志（trace-flags 最低位）
 * @returns 形如 `00-<32hex>-<16hex>-01` 的头字段值
 */
export function generateTraceparent(sampled: boolean): string {
  const flags = sampled ? '01' : '00';
  return [TRACEPARENT_VERSION, generateTraceId(), generateParentId(), flags].join('-');
}

function isNonZeroHex(hex: string): boolean {
  return hex.split('').some((ch) => ch !== '0');
}

/**
 * 解析并校验 traceparent 头字段
 *
 * @param header - 原始头字段值（允许首尾空白）
 * @returns 解析结果，含逐字段错误原因
 */
export function parseTraceparent(header: string): TraceparentParseResult {
  const errors: string[] = [];
  const trimmed = header.trim();

  if (trimmed === '') {
    return { valid: false, parts: null, errors: ['traceparent 不能为空'] };
  }

  const segments = trimmed.split('-');
  if (segments.length !== 4) {
    errors.push(`段数错误：应为 4 段（version-trace-id-parent-id-flags），实际 ${segments.length} 段`);
    return { valid: false, parts: null, errors };
  }

  const [version, traceId, parentId, traceFlags] = [
    segments[0]!.toLowerCase(),
    segments[1]!.toLowerCase(),
    segments[2]!.toLowerCase(),
    segments[3]!.toLowerCase(),
  ];

  if (!/^[0-9a-f]{2}$/.test(version)) {
    errors.push('version 必须为 2 位十六进制字符');
  } else if (version === RESERVED_VERSION) {
    errors.push('version `ff` 为保留值，禁止使用');
  } else if (version !== TRACEPARENT_VERSION) {
    errors.push(`version ${version} 暂不支持，当前仅定义 00`);
  }

  if (!/^[0-9a-f]{32}$/.test(traceId)) {
    errors.push('trace-id 必须为 32 位十六进制字符（16 字节）');
  } else if (!isNonZeroHex(traceId)) {
    errors.push('trace-id 不能为全零（全零为非法值）');
  }

  if (!/^[0-9a-f]{16}$/.test(parentId)) {
    errors.push('parent-id 必须为 16 位十六进制字符（8 字节）');
  } else if (!isNonZeroHex(parentId)) {
    errors.push('parent-id 不能为全零（全零为非法值）');
  }

  if (!/^[0-9a-f]{2}$/.test(traceFlags)) {
    errors.push('trace-flags 必须为 2 位十六进制字符（1 字节）');
  }

  if (errors.length > 0) {
    return { valid: false, parts: null, errors };
  }

  return {
    valid: true,
    parts: { version, traceId, parentId, traceFlags },
    errors: [],
  };
}

/**
 * 判断 sampled 标志（trace-flags 最低位）是否置位
 *
 * @param traceFlags - 2 位 hex 的 trace-flags
 * @returns 是否采样
 */
export function isSampled(traceFlags: string): boolean {
  return (parseInt(traceFlags, 16) & 0x01) === 0x01;
}

/**
 * 校验 tracestate 键名
 *
 * 规则：租户形式 `tenant@vendor` 或普通 vendor 键；小写字母 / 数字 /
 * `_` / `-` / `*` / `/`，租户与 vendor 长度分别受限，整体 ≤ 256 字符。
 *
 * @param key - 待校验键名
 * @returns 错误原因，合法时为 null
 */
export function validateTracestateKey(key: string): string | null {
  if (key === '') {
    return '键名不能为空';
  }
  if (key.length > 256) {
    return `键名长度 ${key.length} 超过 256 字符上限`;
  }
  const allowed = /^[0-9a-z_*\-/]+(@[0-9a-z_*\-/]+)?$/;
  if (!allowed.test(key)) {
    return '键名仅允许小写字母、数字与 _ - * / 字符，租户形式以 @ 分隔且仅允许一个 @';
  }
  const atIndex = key.indexOf('@');
  if (atIndex !== -1) {
    const tenant = key.slice(0, atIndex);
    const vendor = key.slice(atIndex + 1);
    if (tenant.length === 0 || tenant.length > 241) {
      return '租户标识长度须在 1–241 字符之间';
    }
    if (vendor.length === 0 || vendor.length > 14) {
      return 'vendor 标识长度须在 1–14 字符之间';
    }
  }
  return null;
}

/**
 * 校验 tracestate 成员值
 *
 * 规则：可见 ASCII（0x20–0x7E），首尾不能为空白，长度 1–256。
 *
 * @param value - 待校验值
 * @returns 错误原因，合法时为 null
 */
export function validateTracestateValue(value: string): string | null {
  if (value.length === 0 || value.length > 256) {
    return `成员值长度须在 1–256 字符之间，实际 ${value.length}`;
  }
  if (value !== value.trim()) {
    return '成员值首尾不能包含空白字符';
  }
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code > 0x7e) {
      return '成员值仅允许可见 ASCII 字符（0x20–0x7E）';
    }
    if (ch === ',' || ch === '=') {
      return '成员值不能包含逗号或等号';
    }
  }
  return null;
}

/**
 * 解析 tracestate 头字段，保持成员顺序
 *
 * @param header - 原始头字段值（允许首尾空白、空串）
 * @returns 解析结果，含逐成员错误定位与软上限告警
 */
export function parseTracestate(header: string): TracestateParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const members: TracestateMember[] = [];
  const trimmed = header.trim();

  if (trimmed === '') {
    return { valid: true, members, errors, warnings };
  }

  if (trimmed.length > TRACESTATE_SOFT_LIMIT) {
    warnings.push(`tracestate 总长 ${trimmed.length} 字符，超过 ${TRACESTATE_SOFT_LIMIT} 软上限，传播时建议裁剪`);
  }

  const rawMembers = trimmed.split(',');
  if (rawMembers.length > TRACESTATE_MAX_MEMBERS) {
    errors.push(`成员数量 ${rawMembers.length} 超过上限 ${TRACESTATE_MAX_MEMBERS}`);
  }

  const seenKeys = new Set<string>();

  rawMembers.forEach((raw, index) => {
    const position = `第 ${index + 1} 个成员`;
    const memberText = raw.trim();
    if (memberText === '') {
      errors.push(`${position}：存在空成员（连续逗号或多余分隔符）`);
      return;
    }
    const eqIndex = memberText.indexOf('=');
    if (eqIndex <= 0) {
      errors.push(`${position}：缺少 "=" 或键名为空（${memberText}）`);
      return;
    }
    const key = memberText.slice(0, eqIndex);
    const value = memberText.slice(eqIndex + 1);

    const keyError = validateTracestateKey(key);
    if (keyError) {
      errors.push(`${position}：键名 "${key}" 非法，${keyError}`);
    }
    const valueError = validateTracestateValue(value);
    if (valueError) {
      errors.push(`${position}：键 "${key}" 的值非法，${valueError}`);
    }
    if (seenKeys.has(key)) {
      errors.push(`${position}：键名 "${key}" 重复`);
    }
    seenKeys.add(key);

    if (!keyError && !valueError) {
      members.push({ key, value });
    }
  });

  return { valid: errors.length === 0, members, errors, warnings };
}

/**
 * 将成员列表拼装为 tracestate 头字段文本
 *
 * @param members - 有序成员列表
 * @returns 逗号分隔的头字段值；空列表返回空串
 */
export function buildTracestate(members: TracestateMember[]): string {
  return members.map((m) => `${m.key}=${m.value}`).join(',');
}

/**
 * 规范化 hex 字符串：去空白、转小写，并校验字符集与长度
 *
 * @param input - 原始输入
 * @param expectedLength - 期望字符数
 * @returns 规范化结果
 */
export function normalizeHexId(
  input: string,
  expectedLength: number,
): { ok: true; value: string } | { ok: false; error: string } {
  const value = input.trim().toLowerCase();
  if (value === '') {
    return { ok: false, error: '输入不能为空' };
  }
  if (!HEX_RE.test(value)) {
    return { ok: false, error: '仅允许十六进制字符（0–9、a–f）' };
  }
  if (value.length !== expectedLength) {
    return { ok: false, error: `长度应为 ${expectedLength} 字符，实际 ${value.length}` };
  }
  return { ok: true, value };
}
