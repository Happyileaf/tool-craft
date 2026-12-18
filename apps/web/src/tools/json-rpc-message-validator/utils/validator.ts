export type IssueSeverity = 'error' | 'warning';

export type JsonRpcMessageKind = 'request' | 'notification' | 'response' | 'error-response';

export type ValidationStatus = 'empty' | 'valid' | 'invalid';

export type ValidationIssueCode =
  | 'json-parse'
  | 'root-type'
  | 'empty-batch'
  | 'member-type'
  | 'jsonrpc-version'
  | 'method-required'
  | 'method-type'
  | 'method-empty'
  | 'params-type'
  | 'id-type'
  | 'id-fractional'
  | 'id-required'
  | 'request-result'
  | 'request-error'
  | 'response-method'
  | 'response-params'
  | 'response-payload-required'
  | 'response-result-error'
  | 'error-type'
  | 'error-code-required'
  | 'error-code-type'
  | 'error-message-required'
  | 'error-message-type'
  | 'unknown-field';

export interface ValidationIssue {
  severity: IssueSeverity;
  /** RFC 6901 JSON Pointer；根节点为空字符串。 */
  pointer: string;
  code: ValidationIssueCode;
  message: string;
}

export interface ValidatedMessage {
  /** 单条消息为 0；批量消息为数组下标。 */
  index: number;
  kind: JsonRpcMessageKind;
}

export type MessageCounts = Record<JsonRpcMessageKind, number>;

export interface ValidationResult {
  status: ValidationStatus;
  /** 空输入没有可校验文档，此时为 true 且 status 为 empty。 */
  valid: boolean;
  documentKind: 'single' | 'batch' | null;
  issues: ValidationIssue[];
  /** 仅包含没有 error 的可识别消息。 */
  messages: ValidatedMessage[];
  counts: MessageCounts;
  errorCount: number;
  warningCount: number;
}

type JsonObject = Record<string, unknown>;

const TOP_LEVEL_FIELDS = new Set(['jsonrpc', 'method', 'params', 'id', 'result', 'error']);
const ERROR_FIELDS = new Set(['code', 'message', 'data']);

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(value: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

/** 按 RFC 6901 转义一个 Pointer token；必须先转义 ~，再转义 /。 */
export function escapeJsonPointerToken(token: string | number): string {
  return String(token).replace(/~/g, '~0').replace(/\//g, '~1');
}

export function appendJsonPointer(pointer: string, token: string | number): string {
  return `${pointer}/${escapeJsonPointerToken(token)}`;
}

function emptyCounts(): MessageCounts {
  return { request: 0, notification: 0, response: 0, 'error-response': 0 };
}

function finishResult(
  documentKind: ValidationResult['documentKind'],
  issues: ValidationIssue[],
  messages: ValidatedMessage[],
): ValidationResult {
  const counts = emptyCounts();
  for (const message of messages) counts[message.kind] += 1;
  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.length - errorCount;
  const status = documentKind === null ? 'empty' : errorCount === 0 ? 'valid' : 'invalid';

  return {
    status,
    valid: errorCount === 0,
    documentKind,
    issues,
    messages,
    counts,
    errorCount,
    warningCount,
  };
}

function validateId(
  object: JsonObject,
  pointer: string,
  required: boolean,
  issues: ValidationIssue[],
): void {
  if (!hasOwn(object, 'id')) {
    if (required) {
      issues.push({
        severity: 'error',
        pointer: appendJsonPointer(pointer, 'id'),
        code: 'id-required',
        message: '响应必须包含 id；其值应与请求一致，解析错误响应通常使用 null。',
      });
    }
    return;
  }

  const id = object.id;
  if (
    id !== null &&
    typeof id !== 'string' &&
    !(typeof id === 'number' && Number.isFinite(id))
  ) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'id'),
      code: 'id-type',
      message: 'id 仅允许字符串、数字或 null，不能是布尔值、对象或数组。',
    });
    return;
  }

  if (typeof id === 'number' && !Number.isInteger(id)) {
    issues.push({
      severity: 'warning',
      pointer: appendJsonPointer(pointer, 'id'),
      code: 'id-fractional',
      message: '建议避免使用小数 id；JSON-RPC 2.0 不鼓励包含小数的数字标识符。',
    });
  }
}

function validateUnknownFields(
  object: JsonObject,
  pointer: string,
  allowed: Set<string>,
  issues: ValidationIssue[],
): void {
  for (const key of Object.keys(object)) {
    if (allowed.has(key)) continue;
    issues.push({
      severity: 'warning',
      pointer: appendJsonPointer(pointer, key),
      code: 'unknown-field',
      message: `未知字段 ${JSON.stringify(key)} 不属于此对象的核心字段；已忽略，仅给出 warning。`,
    });
  }
}

function validateErrorObject(value: unknown, pointer: string, issues: ValidationIssue[]): void {
  const errorPointer = appendJsonPointer(pointer, 'error');
  if (!isObject(value)) {
    issues.push({
      severity: 'error',
      pointer: errorPointer,
      code: 'error-type',
      message: 'error 必须是对象，且包含整数 code、字符串 message，可携带任意 data。',
    });
    return;
  }

  if (!hasOwn(value, 'code')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(errorPointer, 'code'),
      code: 'error-code-required',
      message: 'error.code 为必需字段，必须是整数。',
    });
  } else if (typeof value.code !== 'number' || !Number.isInteger(value.code)) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(errorPointer, 'code'),
      code: 'error-code-type',
      message: 'error.code 必须是整数。',
    });
  }

  if (!hasOwn(value, 'message')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(errorPointer, 'message'),
      code: 'error-message-required',
      message: 'error.message 为必需字段，必须是字符串。',
    });
  } else if (typeof value.message !== 'string') {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(errorPointer, 'message'),
      code: 'error-message-type',
      message: 'error.message 必须是字符串。',
    });
  }

  validateUnknownFields(value, errorPointer, ERROR_FIELDS, issues);
}

function validateRequest(
  message: JsonObject,
  pointer: string,
  issues: ValidationIssue[],
): JsonRpcMessageKind {
  if (!hasOwn(message, 'method')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'method'),
      code: 'method-required',
      message: '请求或通知必须包含 method，且 method 为字符串。',
    });
  } else if (typeof message.method !== 'string') {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'method'),
      code: 'method-type',
      message: 'method 必须是字符串。',
    });
  } else if (message.method.trim() === '') {
    issues.push({
      severity: 'warning',
      pointer: appendJsonPointer(pointer, 'method'),
      code: 'method-empty',
      message: '建议 method 使用非空字符串；空字符串在结构上可解析，但通常不是有效方法名。',
    });
  }

  if (hasOwn(message, 'params')) {
    const params = message.params;
    if (!Array.isArray(params) && !isObject(params)) {
      issues.push({
        severity: 'error',
        pointer: appendJsonPointer(pointer, 'params'),
        code: 'params-type',
        message: 'params 仅允许为结构化对象或数组；省略 params 表示无参数，不允许 null 或原始值。',
      });
    }
  }

  validateId(message, pointer, false, issues);

  if (hasOwn(message, 'result')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'result'),
      code: 'request-result',
      message: '请求或通知不得包含 result；result 只属于成功响应。',
    });
  }
  if (hasOwn(message, 'error')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'error'),
      code: 'request-error',
      message: '请求或通知不得包含 error；error 只属于错误响应。',
    });
  }

  return hasOwn(message, 'id') ? 'request' : 'notification';
}

function validateResponse(
  message: JsonObject,
  pointer: string,
  issues: ValidationIssue[],
  validateIdentifier = true,
): JsonRpcMessageKind | null {
  if (validateIdentifier) validateId(message, pointer, true, issues);

  if (hasOwn(message, 'method')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'method'),
      code: 'response-method',
      message: '响应不得包含 method；请求方法应由发送方通过 id 关联。',
    });
  }
  if (hasOwn(message, 'params')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'params'),
      code: 'response-params',
      message: '响应不得包含 params。',
    });
  }

  const hasResult = hasOwn(message, 'result');
  const hasError = hasOwn(message, 'error');

  if (hasResult && hasError) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'error'),
      code: 'response-result-error',
      message: 'result 与 error 必须互斥：成功响应只能有 result，错误响应只能有 error。',
    });
  } else if (!hasResult && !hasError) {
    issues.push({
      severity: 'error',
      pointer,
      code: 'response-payload-required',
      message: '响应必须包含 result（成功）或 error（失败），二者不能同时省略。',
    });
  }

  if (hasError) validateErrorObject(message.error, pointer, issues);

  if (hasResult && !hasError) return 'response';
  if (hasError && !hasResult) return 'error-response';
  return null;
}

function validateMessage(
  value: unknown,
  index: number,
  batch: boolean,
  issues: ValidationIssue[],
  messages: ValidatedMessage[],
): void {
  const pointer = batch ? appendJsonPointer('', index) : '';
  if (!isObject(value)) {
    issues.push({
      severity: 'error',
      pointer,
      code: 'member-type',
      message: batch
        ? '批量消息的每个成员都必须是 JSON 对象；原始值、数组和 null 均无效。'
        : '顶层消息必须是 JSON 对象。',
    });
    return;
  }

  const before = issues.length;
  if (!hasOwn(value, 'jsonrpc')) {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'jsonrpc'),
      code: 'jsonrpc-version',
      message: 'jsonrpc 为必需字段，且值必须为 "2.0"。',
    });
  } else if (value.jsonrpc !== '2.0') {
    issues.push({
      severity: 'error',
      pointer: appendJsonPointer(pointer, 'jsonrpc'),
      code: 'jsonrpc-version',
      message: 'jsonrpc 必须精确为 "2.0"。',
    });
  }

  const hasMethod = hasOwn(value, 'method');
  const hasResponsePayload = hasOwn(value, 'result') || hasOwn(value, 'error');
  let kind: JsonRpcMessageKind | null = null;

  if (hasMethod || !hasResponsePayload) {
    kind = validateRequest(value, pointer, issues);
  }
  if (hasResponsePayload) {
    kind = validateResponse(value, pointer, issues, !hasMethod);
  }
  if (!hasMethod && !hasResponsePayload && hasOwn(value, 'id')) {
    validateResponse(value, pointer, issues, false);
    kind = null;
  }

  validateUnknownFields(value, pointer, TOP_LEVEL_FIELDS, issues);

  if (kind !== null && issues.slice(before).every((issue) => issue.severity !== 'error')) {
    messages.push({ index, kind });
  }
}

/** 校验已解析的 JSON 值；不依赖 DOM，也不修改输入。 */
export function validateJsonRpcValue(value: unknown): ValidationResult {
  if (Array.isArray(value)) {
    const issues: ValidationIssue[] = [];
    if (value.length === 0) {
      issues.push({
        severity: 'error',
        pointer: '',
        code: 'empty-batch',
        message: '批量请求数组不能为空；空批处理不是有效的 JSON-RPC 消息。',
      });
      return finishResult('batch', issues, []);
    }

    const messages: ValidatedMessage[] = [];
    value.forEach((member, index) => validateMessage(member, index, true, issues, messages));
    return finishResult('batch', issues, messages);
  }

  if (!isObject(value)) {
    return finishResult(
      'single',
      [
        {
          severity: 'error',
          pointer: '',
          code: 'root-type',
          message: '顶层必须是单个 JSON-RPC 对象或非空数组；原始值、null 和布尔值均无效。',
        },
      ],
      [],
    );
  }

  const issues: ValidationIssue[] = [];
  const messages: ValidatedMessage[] = [];
  validateMessage(value, 0, false, issues, messages);
  return finishResult('single', issues, messages);
}

/** 解析并校验 JSON 文本。空白输入返回 empty，不产生 issue。 */
export function validateJsonRpcMessages(input: string): ValidationResult {
  if (typeof input !== 'string' || input.trim() === '') {
    return finishResult(null, [], []);
  }

  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    return finishResult('single', [
      {
        severity: 'error',
        pointer: '',
        code: 'json-parse',
        message: 'JSON 解析失败：请检查引号、逗号、冒号以及括号是否成对，输入必须是合法 JSON。',
      },
    ], []);
  }

  return validateJsonRpcValue(value);
}

/** 生成不含原始输入、可复制的结构化 JSON 报告。 */
export function buildValidationReport(result: ValidationResult): string {
  return JSON.stringify(result, null, 2);
}
