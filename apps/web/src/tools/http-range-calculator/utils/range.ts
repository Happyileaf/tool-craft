const MAX_SAFE_SIZE = BigInt(Number.MAX_SAFE_INTEGER);
const DIGITS_ONLY = /^\d+$/;

export interface ByteRange {
  start: number;
  end: number;
  length: number;
  contentRange: string;
  contentLength: string;
}

export interface InvalidRangeResult {
  status: null;
  valid: false;
  kind: 'invalid';
  error: string;
  reason: string;
}

export interface UnsatisfiableRangeResult {
  status: 416;
  valid: false;
  kind: 'unsatisfiable';
  error: string;
  reason: string;
  contentRange: string;
}

export interface SatisfiableRangeResult extends ByteRange {
  status: 206;
  valid: true;
  kind: 'satisfiable';
}

export type RangeRequestResult =
  | SatisfiableRangeResult
  | UnsatisfiableRangeResult
  | InvalidRangeResult;

export interface ParsedContentRange {
  start: number;
  end: number;
  size: number;
  length: number;
  contentRange: string;
}

export type ContentRangeValidationResult =
  | {
      status: 200;
      valid: true;
      kind: 'valid';
      range: ParsedContentRange;
      reason: string;
    }
  | {
      status: null;
      valid: false;
      kind: 'invalid';
      error: string;
      reason: string;
    };

interface ParsedSize {
  value?: number;
  error?: string;
}

interface SingleRangeSpec {
  startText: string;
  endText: string;
  suffixLength?: bigint;
}

/** 将资源总字节数解析为非负安全整数。 */
export function parseResourceSize(input: string | number): ParsedSize {
  if (typeof input === 'number') {
    if (!Number.isSafeInteger(input) || input < 0) {
      return { error: '资源总大小必须是非负安全整数（0 到 9007199254740991）' };
    }
    return { value: input };
  }

  const text = input.trim();
  if (!text) {
    return { error: '请输入资源总字节数 size' };
  }
  if (!DIGITS_ONLY.test(text)) {
    return { error: '资源总大小 size 必须是非负整数，不能包含符号、小数点、指数或其他字符' };
  }

  const value = BigInt(text);
  if (value > MAX_SAFE_SIZE) {
    return { error: 'size 超过 JavaScript 安全整数上限 9007199254740991' };
  }
  return { value: Number(value) };
}

function invalid(message: string): InvalidRangeResult {
  return { status: null, valid: false, kind: 'invalid', error: message, reason: message };
}

function unsatisfiable(size: number, reason: string): UnsatisfiableRangeResult {
  return {
    status: 416,
    valid: false,
    kind: 'unsatisfiable',
    error: reason,
    reason,
    contentRange: `bytes */${size}`,
  };
}

function parseNonNegativeInteger(text: string): bigint | null {
  if (!DIGITS_ONLY.test(text)) {
    return null;
  }
  try {
    return BigInt(text);
  } catch {
    return null;
  }
}

function parseRangeSpec(header: string): { spec?: SingleRangeSpec; error?: string } {
  const trimmed = header.trim();
  if (!trimmed) {
    return { error: '请输入单个 Range 请求头值，例如 bytes=0-499' };
  }

  const equalsIndex = trimmed.indexOf('=');
  if (equalsIndex === -1) {
    return { error: 'Range 必须使用 bytes=start-end 格式，缺少“=”' };
  }
  if (trimmed.indexOf('=', equalsIndex + 1) !== -1) {
    return { error: 'Range 中只能有一个“=”' };
  }

  const unit = trimmed.slice(0, equalsIndex).trim();
  if (!unit) {
    return { error: '缺少范围单位；仅支持 bytes' };
  }
  if (unit.toLowerCase() !== 'bytes') {
    return { error: `不支持范围单位“${unit}”；本工具仅处理 bytes` };
  }

  const rangeSet = trimmed.slice(equalsIndex + 1);
  if (rangeSet.includes(',')) {
    return { error: '检测到多个区间；本工具仅支持单个 Range，不支持多区间或 multipart 响应' };
  }

  const dashIndex = rangeSet.indexOf('-');
  if (dashIndex === -1) {
    return { error: '范围缺少“-”；应为 start-end、start- 或 -suffixLength' };
  }
  if (rangeSet.indexOf('-', dashIndex + 1) !== -1) {
    return { error: '范围中只能有一个“-”，且端点不能为负数' };
  }

  const startText = rangeSet.slice(0, dashIndex);
  const endText = rangeSet.slice(dashIndex + 1);

  if (startText === '') {
    if (endText === '') {
      return { error: '“-”两侧均为空；请使用 -500 表示最后 500 字节' };
    }
    const suffixLength = parseNonNegativeInteger(endText);
    if (suffixLength === null) {
      return { error: `后缀长度“${endText}”非法，必须是非负十进制整数` };
    }
    return { spec: { startText, endText, suffixLength } };
  }

  if (parseNonNegativeInteger(startText) === null) {
    return { error: `起点“${startText}”非法，必须是非负十进制整数` };
  }
  if (endText !== '' && parseNonNegativeInteger(endText) === null) {
    return { error: `终点“${endText}”非法，必须是非负十进制整数或留空` };
  }

  return { spec: { startText, endText } };
}

function buildSatisfiable(start: bigint, end: bigint, size: number): SatisfiableRangeResult {
  const startNumber = Number(start);
  const endNumber = Number(end);
  const length = endNumber - startNumber + 1;
  const contentRange = `bytes ${startNumber}-${endNumber}/${size}`;
  return {
    status: 206,
    valid: true,
    kind: 'satisfiable',
    start: startNumber,
    end: endNumber,
    length,
    contentRange,
    contentLength: String(length),
  };
}

/**
 * 按 RFC 9110 处理单个 bytes Range。
 * 格式错误返回 invalid；语法正确但资源无法满足时返回 416。
 */
export function calculateByteRange(sizeInput: string | number, header: string): RangeRequestResult {
  const parsedSize = parseResourceSize(sizeInput);
  if (parsedSize.value === undefined) {
    return invalid(parsedSize.error ?? '资源总大小非法');
  }
  const size = parsedSize.value;

  const parsedHeader = parseRangeSpec(header);
  if (!parsedHeader.spec) {
    return invalid(parsedHeader.error ?? 'Range 请求头格式非法');
  }
  const { startText, endText, suffixLength } = parsedHeader.spec;

  if (suffixLength !== undefined) {
    if (suffixLength === BigInt(0)) {
      return unsatisfiable(size, '后缀范围 N=0 无法满足：最后 0 字节不构成有效区间');
    }
    if (size === 0) {
      return unsatisfiable(size, '资源总大小为 0，任何非空范围都无法满足');
    }

    const sizeBigInt = BigInt(size);
    const start = suffixLength >= sizeBigInt ? BigInt(0) : sizeBigInt - suffixLength;
    const end = sizeBigInt - BigInt(1);
    return buildSatisfiable(start, end, size);
  }

  const requestedStart = BigInt(startText);
  const lastPosition = BigInt(size - 1);
  let requestedEnd: bigint;
  if (endText === '') {
    requestedEnd = lastPosition;
  } else {
    requestedEnd = BigInt(endText);
    if (requestedEnd < requestedStart) {
      return invalid(`起点 ${startText} 大于终点 ${endText}，区间起止倒置`);
    }
  }

  if (requestedStart >= BigInt(size)) {
    if (size === 0) {
      return unsatisfiable(size, '资源总大小为 0，任何非空范围都无法满足');
    }
    return unsatisfiable(
      size,
      `起点 ${startText} 大于等于资源总大小 ${size}，没有可传输的字节`,
    );
  }

  // RFC 9110：终点超过资源末尾时截断到最后一个位置。
  const end = requestedEnd > lastPosition ? lastPosition : requestedEnd;
  return buildSatisfiable(requestedStart, end, size);
}

function invalidContentRange(message: string): ContentRangeValidationResult {
  return { status: null, valid: false, kind: 'invalid', error: message, reason: message };
}

/**
 * 严格解析并校验 206 Content-Range 响应头。
 * 可传完整“Content-Range: ...”头，也可只传字段值。
 */
export function parseAndValidateContentRange(
  header: string,
  expectedSizeInput?: string | number,
): ContentRangeValidationResult {
  const trimmed = header.trim();
  if (!trimmed) {
    return invalidContentRange('请输入 Content-Range 响应头值');
  }

  let fieldValue = trimmed;
  const prefixMatch = /^content-range:/i.exec(trimmed);
  if (prefixMatch) {
    fieldValue = trimmed.slice(prefixMatch[0].length).trim();
  }

  const match = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(fieldValue);
  if (!match) {
    if (/^bytes\s+\*\/\*/i.test(fieldValue) || /^bytes\s+\d+-\d+\/\*/i.test(fieldValue)) {
      return invalidContentRange('206 的完整资源总大小必须是十进制整数，不能使用 *');
    }
    if (/^bytes\s+\*\/\d+$/i.test(fieldValue)) {
      return invalidContentRange('bytes */size 是 416 响应格式，不是有效的 206 内容范围');
    }
    return invalidContentRange(
      '格式必须为 bytes start-end/size（单位后恰好一个空格，例如 bytes 0-499/10000）',
    );
  }

  const [, startText, endText, totalText] = match;
  if (startText === undefined || endText === undefined || totalText === undefined) {
    return invalidContentRange('Content-Range 缺少 start、end 或 size');
  }

  const start = BigInt(startText);
  const end = BigInt(endText);
  const total = BigInt(totalText);
  if (
    start > MAX_SAFE_SIZE ||
    end > MAX_SAFE_SIZE ||
    total > MAX_SAFE_SIZE
  ) {
    return invalidContentRange('start、end 和 size 均不能超过安全整数上限 9007199254740991');
  }

  if (start > end) {
    return invalidContentRange(`start ${startText} 大于 end ${endText}，起止倒置`);
  }
  if (total === BigInt(0)) {
    return invalidContentRange('206 不能描述空资源：总大小为 0 时不存在有效的非空内容范围');
  }
  if (end >= total) {
    return invalidContentRange(`end ${endText} 必须小于总大小 ${totalText}，即 end < size`);
  }

  let expectedSize: number | undefined;
  if (expectedSizeInput !== undefined) {
    const parsedSize = parseResourceSize(expectedSizeInput);
    if (parsedSize.value === undefined) {
      return invalidContentRange(parsedSize.error ?? '期望的资源总大小非法');
    }
    expectedSize = parsedSize.value;
    if (total !== BigInt(expectedSize)) {
      return invalidContentRange(
        `响应头总大小 ${totalText} 与输入的资源总大小 ${expectedSize} 不一致`,
      );
    }
  }

  const startNumber = Number(start);
  const endNumber = Number(end);
  const size = Number(total);
  const length = endNumber - startNumber + 1;
  const contentRange = `bytes ${startNumber}-${endNumber}/${size}`;

  return {
    status: 200,
    valid: true,
    kind: 'valid',
    reason: `合法的 206 内容范围；共 ${length} 字节，且未超出资源末尾`,
    range: { start: startNumber, end: endNumber, size, length, contentRange },
  };
}
