export const MAX_INPUT_CHARACTERS = 1_000_000;
export const MAX_BATCH_MESSAGES = 10_000;

export type IssueSeverity = 'error' | 'warning' | 'info';
export type MessageKind =
  | 'request'
  | 'notification'
  | 'response'
  | 'error'
  | 'invalid';

export interface ValidationIssue {
  severity: IssueSeverity;
  /** JSON Pointer；语法错误等不存在的结构化路径使用 null。 */
  pointer: string | null;
  message: string;
  code: string;
}

export interface MessageValidation {
  index: number;
  kind: MessageKind;
  valid: boolean;
  issues: ValidationIssue[];
}

export interface SourcePosition {
  line: number;
  column: number;
}

export interface ValidationReport {
  total: number;
  valid: number;
  invalid: number;
  warnings: number;
  warningMessages: number;
  infos: number;
  messages: MessageValidation[];
  fatal: ValidationIssue | null;
  position: SourcePosition | null;
  isBatch: boolean;
  parsed: unknown;
}

export interface JsonParseFailure {
  kind: 'syntax';
  issue: ValidationIssue;
  position: SourcePosition;
}

export interface JsonParseSuccess {
  kind: 'success';
  value: unknown;
}

export type JsonParseResult = JsonParseSuccess | JsonParseFailure;

interface JsonObject {
  [key: string]: unknown;
}

const STANDARD_ERROR_CODES: Record<number, string> = {
  '-32700': 'Parse error',
  '-32600': 'Invalid Request',
  '-32601': 'Method not found',
  '-32602': 'Invalid params',
  '-32603': 'Internal error',
};

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(object: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

export function appendPointer(base: string, key: string | number): string {
  const escaped = String(key).replace(/~/g, '~0').replace(/\//g, '~1');
  return `${base}/${escaped}`;
}

function sourcePositionAt(text: string, offset: number): SourcePosition {
  const safeOffset = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lineStart = 0;

  for (let index = 0; index < safeOffset; index += 1) {
    const character = text[index];
    if (character === '\n' || character === '\r') {
      line += 1;
      if (character === '\r' && text[index + 1] === '\n') {
        index += 1;
      }
      lineStart = index + 1;
    }
  }

  return { line, column: safeOffset - lineStart + 1 };
}

/**
 * 当运行时错误不含位置时，用严格递归扫描估算第一个语法错误偏移。
 * 不构造值，也不执行输入；只用于补充行列。
 */
function scanJsonErrorOffset(text: string): number | null {
  let index = 0;

  class SyntaxScanError extends Error {
    constructor(readonly offset: number) {
      super('JSON syntax scan failed');
    }
  }

  const fail = (offset = index): never => {
    throw new SyntaxScanError(offset);
  };

  const skipWhitespace = () => {
    while (index < text.length && /[\t\n\r ]/.test(text[index] ?? '')) {
      index += 1;
    }
  };

  const scanString = () => {
    if (text[index] !== '"') {
      fail();
    }
    index += 1;
    while (index < text.length) {
      const character = text[index] ?? '';
      if (character === '"') {
        index += 1;
        return;
      }
      if (character.charCodeAt(0) < 0x20) {
        fail();
      }
      if (character !== '\\') {
        index += 1;
        continue;
      }

      index += 1;
      const escape = text[index];
      if (escape === '"' || escape === '\\' || escape === '/' || escape === 'b' ||
          escape === 'f' || escape === 'n' || escape === 'r' || escape === 't') {
        index += 1;
        continue;
      }
      if (escape !== 'u') {
        fail();
      }
      index += 1;
      for (let digit = 0; digit < 4; digit += 1) {
        if (!/[0-9a-fA-F]/.test(text[index] ?? '')) {
          fail();
        }
        index += 1;
      }
    }
    fail(text.length);
  };

  const scanNumber = () => {
    if (text[index] === '-') {
      index += 1;
    }
    if (text[index] === '0') {
      index += 1;
      if (/[0-9]/.test(text[index] ?? '')) {
        fail();
      }
    } else if (/[1-9]/.test(text[index] ?? '')) {
      index += 1;
      while (/[0-9]/.test(text[index] ?? '')) {
        index += 1;
      }
    } else {
      fail();
    }

    if (text[index] === '.') {
      index += 1;
      if (!/[0-9]/.test(text[index] ?? '')) {
        fail();
      }
      while (/[0-9]/.test(text[index] ?? '')) {
        index += 1;
      }
    }

    if (text[index] === 'e' || text[index] === 'E') {
      index += 1;
      if (text[index] === '+' || text[index] === '-') {
        index += 1;
      }
      if (!/[0-9]/.test(text[index] ?? '')) {
        fail();
      }
      while (/[0-9]/.test(text[index] ?? '')) {
        index += 1;
      }
    }
  };

  const scanLiteral = (literal: string) => {
    for (const character of literal) {
      if (text[index] !== character) {
        fail();
      }
      index += 1;
    }
  };

  const scanValue = (): void => {
    skipWhitespace();
    const character = text[index];
    if (character === '{') {
      index += 1;
      skipWhitespace();
      if (text[index] === '}') {
        index += 1;
        return;
      }
      while (true) {
        skipWhitespace();
        scanString();
        skipWhitespace();
        if (text[index] !== ':') {
          fail();
        }
        index += 1;
        scanValue();
        skipWhitespace();
        if (text[index] === '}') {
          index += 1;
          return;
        }
        if (text[index] !== ',') {
          fail();
        }
        index += 1;
      }
    }

    if (character === '[') {
      index += 1;
      skipWhitespace();
      if (text[index] === ']') {
        index += 1;
        return;
      }
      while (true) {
        scanValue();
        skipWhitespace();
        if (text[index] === ']') {
          index += 1;
          return;
        }
        if (text[index] !== ',') {
          fail();
        }
        index += 1;
      }
    }

    if (character === '"') {
      scanString();
    } else if (character === 't') {
      scanLiteral('true');
    } else if (character === 'f') {
      scanLiteral('false');
    } else if (character === 'n') {
      scanLiteral('null');
    } else if (character === '-' || /[0-9]/.test(character ?? '')) {
      scanNumber();
    } else {
      fail();
    }
  };

  try {
    scanValue();
    skipWhitespace();
    if (index < text.length) {
      fail();
    }
    return null;
  } catch (error) {
    return error instanceof SyntaxScanError ? error.offset : null;
  }
}

function positionFromErrorMessage(text: string, error: Error): SourcePosition | null {
  const message = error.message;
  const lineColumn = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColumn) {
    const line = Number(lineColumn[1]);
    const column = Number(lineColumn[2]);
    if (Number.isSafeInteger(line) && Number.isSafeInteger(column)) {
      return { line, column };
    }
  }

  const lineColumnParenthesized = message.match(/\((\d+):(\d+)\)/);
  if (lineColumnParenthesized) {
    return {
      line: Number(lineColumnParenthesized[1]),
      column: Number(lineColumnParenthesized[2]),
    };
  }

  const offsetPatterns = [
    /position\s+(\d+)/i,
    /at\s+index\s+(\d+)/i,
    /offset\s+(\d+)/i,
    /at\s+character\s+(\d+)/i,
  ];
  for (const pattern of offsetPatterns) {
    const match = message.match(pattern);
    if (match) {
      return sourcePositionAt(text, Number(match[1]));
    }
  }

  return null;
}

export function parseJsonInput(text: string): JsonParseResult {
  if (!text.trim()) {
    return {
      kind: 'syntax',
      issue: {
        severity: 'error',
        pointer: null,
        code: 'EMPTY_INPUT',
        message: '输入为空，请粘贴一条 JSON-RPC 消息或批量数组。',
      },
      position: { line: 1, column: 1 },
    };
  }

  if (text.length > MAX_INPUT_CHARACTERS) {
    return {
      kind: 'syntax',
      issue: {
        severity: 'error',
        pointer: null,
        code: 'INPUT_TOO_LARGE',
        message: `输入超过 ${MAX_INPUT_CHARACTERS.toLocaleString('en-US')} 个字符的上限，请拆分后再校验。`,
      },
      position: { line: 1, column: 1 },
    };
  }

  try {
    return { kind: 'success', value: JSON.parse(text) as unknown };
  } catch (error) {
    const parseError = error instanceof Error ? error : new Error(String(error));
    const errorOffset = scanJsonErrorOffset(text);
    const position = positionFromErrorMessage(text, parseError)
      ?? (errorOffset === null ? null : sourcePositionAt(text, errorOffset))
      ?? { line: 1, column: 1 };
    return {
      kind: 'syntax',
      issue: {
        severity: 'error',
        pointer: null,
        code: 'JSON_SYNTAX',
        message: `JSON 语法错误（第 ${position.line} 行，第 ${position.column} 列）：${parseError.message}`,
      },
      position,
    };
  }
}

function addIssue(
  issues: ValidationIssue[],
  severity: IssueSeverity,
  pointer: string,
  code: string,
  message: string,
): void {
  issues.push({ severity, pointer, code, message });
}

function validateJsonRpcVersion(message: JsonObject, base: string, issues: ValidationIssue[]): void {
  const pointer = appendPointer(base, 'jsonrpc');
  if (!hasOwn(message, 'jsonrpc')) {
    addIssue(issues, 'error', pointer, 'MISSING_JSONRPC', "缺少 jsonrpc，成员值必须为字符串 '2.0'。");
  } else if (message.jsonrpc !== '2.0') {
    addIssue(issues, 'error', pointer, 'INVALID_JSONRPC', "jsonrpc 必须严格等于字符串 '2.0'。");
  }
}

function validateId(
  message: JsonObject,
  base: string,
  issues: ValidationIssue[],
  required: boolean,
): void {
  const pointer = appendPointer(base, 'id');
  if (!hasOwn(message, 'id')) {
    if (required) {
      addIssue(issues, 'error', pointer, 'MISSING_ID', '响应必须包含 id，且与对应请求的 id 相同。');
    }
    return;
  }

  const id = message.id;
  if (id === null) {
    addIssue(issues, 'warning', pointer, 'NULL_ID', '规范不鼓励在请求中使用 null 作为 id；响应 id 为 null 通常表示无法检测请求 id。');
    return;
  }

  if (typeof id === 'number') {
    if (!Number.isFinite(id)) {
      addIssue(issues, 'error', pointer, 'INVALID_ID', 'id 数字必须是 JSON 可表示的有限数值。');
    } else if (!Number.isInteger(id)) {
      addIssue(issues, 'warning', pointer, 'FRACTIONAL_ID', '规范不鼓励使用小数作为 id，建议使用整数或字符串。');
    }
    return;
  }

  if (typeof id !== 'string') {
    addIssue(issues, 'error', pointer, 'INVALID_ID', 'id 只允许 string、number 或 null，禁止 boolean、object 和 array。');
  }
}

function validateParams(message: JsonObject, base: string, issues: ValidationIssue[]): void {
  if (!hasOwn(message, 'params')) {
    return;
  }
  const params = message.params;
  if (!Array.isArray(params) && !isObject(params)) {
    addIssue(
      issues,
      'error',
      appendPointer(base, 'params'),
      'INVALID_PARAMS',
      'params 若存在，必须是结构化的数组或对象；不允许字符串、数字、布尔值或 null。',
    );
  }
}

function validateErrorObject(error: unknown, pointer: string, issues: ValidationIssue[]): void {
  if (!isObject(error)) {
    addIssue(issues, 'error', pointer, 'INVALID_ERROR', 'error 必须是对象，且包含整数 code 与字符串 message。');
    return;
  }

  const codePointer = appendPointer(pointer, 'code');
  if (!hasOwn(error, 'code')) {
    addIssue(issues, 'error', codePointer, 'MISSING_ERROR_CODE', 'error.code 缺失，必须为整数。');
  } else if (typeof error.code !== 'number' || !Number.isInteger(error.code)) {
    addIssue(issues, 'error', codePointer, 'INVALID_ERROR_CODE', 'error.code 必须是整数，不应改为字符串或小数。');
  } else {
    const standardName = STANDARD_ERROR_CODES[error.code];
    if (standardName) {
      addIssue(issues, 'info', codePointer, 'STANDARD_ERROR_CODE', `标准错误码 ${error.code}：${standardName}。`);
    } else if (error.code >= -32099 && error.code <= -32000) {
      addIssue(issues, 'warning', codePointer, 'SERVER_ERROR_RANGE', `错误码 ${error.code} 位于保留的 Server error 范围 -32000 至 -32099；请确认已定义其服务端含义。`);
    } else if (error.code >= -32768 && error.code <= -32000) {
      addIssue(issues, 'warning', codePointer, 'RESERVED_ERROR_CODE', `错误码 ${error.code} 位于预定义错误保留范围；未知或尚未分配的 code 不影响结构有效性，请核对规范。`);
    } else {
      addIssue(issues, 'info', codePointer, 'CUSTOM_ERROR_CODE', `错误码 ${error.code} 不是已列出的标准错误码，将由应用自行约定；结构仍然有效。`);
    }
  }

  const messagePointer = appendPointer(pointer, 'message');
  if (!hasOwn(error, 'message')) {
    addIssue(issues, 'error', messagePointer, 'MISSING_ERROR_MESSAGE', 'error.message 缺失，必须为字符串。');
  } else if (typeof error.message !== 'string') {
    addIssue(issues, 'error', messagePointer, 'INVALID_ERROR_MESSAGE', 'error.message 必须是字符串。');
  }
}

function validateRequest(
  message: JsonObject,
  base: string,
  issues: ValidationIssue[],
): MessageKind {
  const kind = hasOwn(message, 'id') ? 'request' : 'notification';
  const methodPointer = appendPointer(base, 'method');

  if (typeof message.method !== 'string') {
    addIssue(issues, 'error', methodPointer, 'INVALID_METHOD', 'method 必须是字符串。');
  } else if (message.method.startsWith('rpc.')) {
    addIssue(issues, 'warning', methodPointer, 'RPC_RESERVED_METHOD', `方法名 ${message.method} 使用保留的 rpc. 前缀；该范围保留给 JSON-RPC 系统扩展。`);
  }

  validateParams(message, base, issues);
  validateId(message, base, issues, false);

  if (hasOwn(message, 'result') || hasOwn(message, 'error')) {
    addIssue(issues, 'error', base, 'REQUEST_WITH_RESPONSE_MEMBER', 'request/notification 不应包含响应成员 result 或 error。');
  }

  return kind;
}

function validateResponse(
  message: JsonObject,
  base: string,
  issues: ValidationIssue[],
): MessageKind {
  validateId(message, base, issues, true);

  const hasResult = hasOwn(message, 'result');
  const hasError = hasOwn(message, 'error');
  const resultPointer = appendPointer(base, 'result');
  const errorPointer = appendPointer(base, 'error');

  if (hasResult && hasError) {
    addIssue(issues, 'error', base, 'RESULT_AND_ERROR', 'response 必须且只能包含 result 或 error 之一，不能同时存在。');
  } else if (!hasResult && !hasError) {
    addIssue(issues, 'error', resultPointer, 'MISSING_RESULT_OR_ERROR', 'response 缺少结果成员：必须包含 result 或 error 之一。');
  }

  if (hasError) {
    validateErrorObject(message.error, errorPointer, issues);
  }

  if (hasOwn(message, 'method')) {
    addIssue(issues, 'error', appendPointer(base, 'method'), 'RESPONSE_WITH_METHOD', 'response 不应包含 method；请求与响应应按消息结构区分。');
  }

  return 'response';
}

function validateStandaloneError(
  message: JsonObject,
  base: string,
  issues: ValidationIssue[],
): void {
  addIssue(issues, 'error', base, 'STANDALONE_ERROR_OBJECT', 'error 对象只能作为 error response 的成员；顶层 error 对象不是完整的 JSON-RPC 消息。');
  validateErrorObject(message, base, issues);
}

function validateMessage(value: unknown, index: number, isBatch: boolean): MessageValidation {
  const base = isBatch ? `/${index}` : '';
  const issues: ValidationIssue[] = [];

  if (!isObject(value)) {
    addIssue(issues, 'error', base, 'INVALID_MESSAGE', '每条 JSON-RPC 消息都必须是对象，不能是数组、字符串、数字、布尔值或 null。');
    return { index, kind: 'invalid', valid: false, issues };
  }

  validateJsonRpcVersion(value, base, issues);

  const hasMethod = hasOwn(value, 'method');
  const hasResult = hasOwn(value, 'result');
  const hasError = hasOwn(value, 'error');

  if (hasMethod) {
    const kind = validateRequest(value, base, issues);
    return { index, kind, valid: !issues.some((issue) => issue.severity === 'error'), issues };
  }

  if (hasResult || hasError) {
    const kind = validateResponse(value, base, issues);
    return { index, kind, valid: !issues.some((issue) => issue.severity === 'error'), issues };
  }

  if (!hasMethod && !hasResult && !hasError && hasOwn(value, 'id')) {
    validateId(value, base, issues, false);
    addIssue(issues, 'error', appendPointer(base, 'method'), 'INVALID_METHOD', '无法确定消息类型：若它是 request/notification，则缺少字符串 method。');
    addIssue(issues, 'error', appendPointer(base, 'result'), 'MISSING_RESULT_OR_ERROR', '若它是 response，则必须包含 result 或 error 之一。');
    return { index, kind: 'invalid', valid: false, issues };
  }

  if (
    hasOwn(value, 'code') &&
    hasOwn(value, 'message') &&
    Object.keys(value).every((key) => ['code', 'message', 'data'].includes(key))
  ) {
    validateStandaloneError(value, base, issues);
    return { index, kind: 'error', valid: false, issues };
  }

  addIssue(
    issues,
    'error',
    hasOwn(value, 'jsonrpc') ? base : appendPointer(base, 'method'),
    'UNRECOGNIZED_MESSAGE',
    '无法识别消息类型：request/notification 需要 method，response 需要 id 以及 result 或 error。',
  );
  validateId(value, base, issues, false);
  return { index, kind: 'invalid', valid: false, issues };
}

export function validateJsonRpcText(text: string): ValidationReport {
  const parsed = parseJsonInput(text);
  if (parsed.kind === 'syntax') {
    return {
      total: 0,
      valid: 0,
      invalid: 0,
      warnings: 0,
      warningMessages: 0,
      infos: 0,
      messages: [],
      fatal: parsed.issue,
      position: parsed.position,
      isBatch: false,
      parsed: undefined,
    };
  }

  return validateJsonRpcValue(parsed.value);
}

export function validateJsonRpcValue(value: unknown): ValidationReport {
  const isBatch = Array.isArray(value);
  const messages: MessageValidation[] = [];

  if (isBatch && value.length === 0) {
    const issue: ValidationIssue = {
      severity: 'error',
      pointer: '',
      code: 'EMPTY_BATCH',
      message: '空数组是无效的 Request 数组；规范明确规定空批处理不会得到响应。',
    };
    messages.push({ index: 0, kind: 'invalid', valid: false, issues: [issue] });
  } else if (isBatch && value.length > MAX_BATCH_MESSAGES) {
    const issue: ValidationIssue = {
      severity: 'error',
      pointer: '',
      code: 'TOO_MANY_BATCH_MESSAGES',
      message: `批量消息超过 ${MAX_BATCH_MESSAGES.toLocaleString('en-US')} 条的上限，请拆分后再校验。`,
    };
    messages.push({ index: 0, kind: 'invalid', valid: false, issues: [issue] });
  } else {
    const values = isBatch ? value : [value];
    values.forEach((item, index) => messages.push(validateMessage(item, index, isBatch)));
  }

  const warnings = messages.reduce(
    (sum, message) => sum + message.issues.filter((issue) => issue.severity === 'warning').length,
    0,
  );
  const infos = messages.reduce(
    (sum, message) => sum + message.issues.filter((issue) => issue.severity === 'info').length,
    0,
  );
  const invalid = messages.filter((message) => !message.valid).length;

  return {
    total: isBatch && value.length > MAX_BATCH_MESSAGES ? value.length : messages.length,
    valid: messages.filter((message) => message.valid).length,
    invalid,
    warnings,
    warningMessages: messages.filter((message) =>
      message.issues.some((issue) => issue.severity === 'warning'),
    ).length,
    infos,
    messages,
    fatal: null,
    position: null,
    isBatch,
    parsed: value,
  };
}

export function formatJson(text: string, minify = false): { ok: true; text: string } | { ok: false; error: string } {
  const parsed = parseJsonInput(text);
  if (parsed.kind === 'syntax') {
    return { ok: false, error: parsed.issue.message };
  }
  return { ok: true, text: JSON.stringify(parsed.value, null, minify ? 0 : 2) };
}

export function createValidationReportText(report: ValidationReport): string {
  const lines = [
    'JSON-RPC 2.0 Validation Report',
    'Scope: structural validation only; no request was sent.',
    `Total: ${report.total}`,
    `Valid: ${report.valid}`,
    `Invalid: ${report.invalid}`,
    `Warnings: ${report.warnings}`,
    `Messages with warnings: ${report.warningMessages}`,
    `Info: ${report.infos}`,
    '',
  ];

  if (report.fatal) {
    lines.push(`[error] ${report.fatal.code} ${report.fatal.message}`);
    if (report.position) {
      lines.push(`Line: ${report.position.line}, column: ${report.position.column}`);
    }
    return lines.join('\n');
  }

  for (const message of report.messages) {
    lines.push(
      `#${message.index} ${message.kind} ${message.valid ? 'valid' : 'invalid'}`,
    );
    if (message.issues.length === 0) {
      lines.push('  No structural issues.');
    }
    for (const issue of message.issues) {
      lines.push(
        `  [${issue.severity}] ${issue.code} pointer=${issue.pointer === null ? '<none>' : JSON.stringify(issue.pointer)}`,
        `    ${issue.message}`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
