/**
 * RFC 7807 Problem Details（application/problem+json）纯函数模块。
 *
 * 标准字段（RFC 7807 §3）：
 *   - type：问题类型 URI（缺省 about:blank）
 *   - title：人类可读的问题摘要
 *   - status：HTTP 状态码（数字）
 *   - detail：针对本次发生的具体解释
 *   - instance：问题发生的具体资源 URI
 * 以及任意以合法成员名出现的扩展字段（extension members）。
 *
 * 本模块负责字段合法性校验（含保留成员类型与状态码范围）、JSON 生成与
 * 解析（含 application/problem+json 响应头联动），全部为确定性纯函数。
 */

/** RFC 7807 规定的缺省问题类型 */
export const ABOUT_BLANK = 'about:blank';

/** RFC 7807 媒体类型 */
export const PROBLEM_JSON_CONTENT_TYPE = 'application/problem+json';

/** 五个标准保留成员名 */
const RESERVED_MEMBERS = ['type', 'title', 'status', 'detail', 'instance'] as const;

/** 合法 JSON 成员名（含扩展字段）：以字母 / 下划线开头，后跟字母、数字、下划线或连字符 */
const MEMBER_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;

/** HTTP 状态码合法范围 */
const HTTP_STATUS_MIN = 100;
const HTTP_STATUS_MAX = 599;

/** 单个字段诊断 */
export interface FieldIssue {
  field: string;
  message: string;
}

/** 生成方向的输入 */
export interface ProblemInput {
  type?: string;
  title?: string;
  status?: number | null;
  detail?: string;
  instance?: string;
  /** 扩展字段，键为成员名，值为任意可 JSON 序列化数据 */
  extensions?: Record<string, unknown>;
}

/** 解析后的结构化 Problem Details */
export interface ParsedProblem {
  type: string;
  title: string | null;
  status: number | null;
  detail: string | null;
  instance: string | null;
  extensions: Record<string, unknown>;
}

export interface ValidationResult {
  valid: boolean;
  issues: FieldIssue[];
}

/** 生成结果 */
export interface GenerateResult extends ValidationResult {
  /** 组装后的对象（非法输入时仍返回尽力组装结果，便于排查） */
  object: Record<string, unknown>;
  /** 序列化后的 pretty JSON 文本；无法序列化时为 null */
  json: string | null;
  /** 建议的响应头（Content-Type，可带 charset） */
  contentType: string;
}

/** 解析结果 */
export interface ParseResult extends ValidationResult {
  problem: ParsedProblem | null;
}

/** 校验 URI 形态（宽松校验：允许绝对 URI 与 about:blank、相对引用） */
function isValidUri(value: string): boolean {
  if (value === ABOUT_BLANK) {
    return true;
  }
  // 相对引用（/path、?query）或绝对 URI（scheme:）均接受，拒绝空白与控制字符
  if (value.trim() === '') {
    return false;
  }
  if (/[\u0000-\u001f\s]/.test(value)) {
    return false;
  }
  return true;
}

/**
 * 校验生成输入：保留成员类型、状态码范围与扩展成员名。
 */
export function validateProblemInput(input: ProblemInput): ValidationResult {
  const issues: FieldIssue[] = [];

  if (input.type !== undefined && input.type !== '' && !isValidUri(input.type)) {
    issues.push({ field: 'type', message: 'type 必须是合法 URI（或留空使用 about:blank）' });
  }
  if (input.instance !== undefined && input.instance !== '' && !isValidUri(input.instance)) {
    issues.push({ field: 'instance', message: 'instance 必须是合法 URI' });
  }
  if (
    input.status !== undefined &&
    input.status !== null &&
    (!Number.isInteger(input.status) ||
      input.status < HTTP_STATUS_MIN ||
      input.status > HTTP_STATUS_MAX)
  ) {
    issues.push({
      field: 'status',
      message: `status 必须是 ${HTTP_STATUS_MIN}–${HTTP_STATUS_MAX} 之间的整数 HTTP 状态码`,
    });
  }
  if (input.title !== undefined && typeof input.title !== 'string') {
    issues.push({ field: 'title', message: 'title 必须是字符串' });
  }
  if (input.detail !== undefined && typeof input.detail !== 'string') {
    issues.push({ field: 'detail', message: 'detail 必须是字符串' });
  }

  if (input.extensions) {
    for (const key of Object.keys(input.extensions)) {
      if ((RESERVED_MEMBERS as readonly string[]).includes(key)) {
        issues.push({ field: key, message: `扩展字段不能占用保留成员名 "${key}"` });
      } else if (!MEMBER_NAME_PATTERN.test(key)) {
        issues.push({
          field: key,
          message: `扩展成员名 "${key}" 不合法（须以字母或下划线开头，仅含字母、数字、下划线、连字符）`,
        });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

/**
 * 组装并序列化一个 Problem Details 对象。
 *
 * @param input - 标准字段与扩展字段
 * @param pretty - 是否以 2 空格缩进输出，默认 true
 */
export function generateProblem(input: ProblemInput, pretty = true): GenerateResult {
  const validation = validateProblemInput(input);
  const object: Record<string, unknown> = {};

  object.type = input.type && input.type.trim() !== '' ? input.type : ABOUT_BLANK;
  if (input.title !== undefined && input.title !== '') {
    object.title = input.title;
  }
  if (input.status !== undefined && input.status !== null) {
    object.status = input.status;
  }
  if (input.detail !== undefined && input.detail !== '') {
    object.detail = input.detail;
  }
  if (input.instance !== undefined && input.instance !== '') {
    object.instance = input.instance;
  }
  if (input.extensions) {
    for (const [key, value] of Object.entries(input.extensions)) {
      if (!(RESERVED_MEMBERS as readonly string[]).includes(key)) {
        object[key] = value;
      }
    }
  }

  let json: string | null = null;
  try {
    json = JSON.stringify(object, null, pretty ? 2 : 0);
  } catch {
    validation.issues.push({ field: 'extensions', message: '扩展字段包含无法 JSON 序列化的值' });
    validation.valid = validation.issues.length === 0;
  }

  return {
    ...validation,
    object,
    json,
    contentType: PROBLEM_JSON_CONTENT_TYPE,
  };
}

/**
 * 解析 application/problem+json 文本，校验标准成员类型并拆出扩展字段。
 *
 * @param text - JSON 文本
 */
export function parseProblem(text: string): ParseResult {
  const issues: FieldIssue[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return {
      valid: false,
      issues: [
        {
          field: '(root)',
          message: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`,
        },
      ],
      problem: null,
    };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      valid: false,
      issues: [{ field: '(root)', message: 'Problem Details 必须是 JSON 对象' }],
      problem: null,
    };
  }

  const record = raw as Record<string, unknown>;
  const extensions: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!(RESERVED_MEMBERS as readonly string[]).includes(key)) {
      extensions[key] = value;
    }
  }

  const typeValue = record.type;
  if (typeValue !== undefined && typeof typeValue !== 'string') {
    issues.push({ field: 'type', message: 'type 必须是字符串 URI' });
  }
  if (record.title !== undefined && typeof record.title !== 'string') {
    issues.push({ field: 'title', message: 'title 必须是字符串' });
  }
  if (
    record.status !== undefined &&
    (!Number.isInteger(record.status) ||
      (record.status as number) < HTTP_STATUS_MIN ||
      (record.status as number) > HTTP_STATUS_MAX)
  ) {
    issues.push({
      field: 'status',
      message: `status 必须是 ${HTTP_STATUS_MIN}–${HTTP_STATUS_MAX} 之间的整数`,
    });
  }
  if (record.detail !== undefined && typeof record.detail !== 'string') {
    issues.push({ field: 'detail', message: 'detail 必须是字符串' });
  }
  if (record.instance !== undefined && typeof record.instance !== 'string') {
    issues.push({ field: 'instance', message: 'instance 必须是字符串 URI' });
  }

  const problem: ParsedProblem = {
    type: typeof typeValue === 'string' && typeValue !== '' ? typeValue : ABOUT_BLANK,
    title: typeof record.title === 'string' ? record.title : null,
    status: typeof record.status === 'number' ? record.status : null,
    detail: typeof record.detail === 'string' ? record.detail : null,
    instance: typeof record.instance === 'string' ? record.instance : null,
    extensions,
  };

  return { valid: issues.length === 0, issues, problem };
}
