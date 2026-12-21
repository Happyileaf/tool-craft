/**
 * HTTP/1.1 chunked body 解析与构造（RFC 9112）。
 *
 * 输入必须是已经与 HTTP 头部隔离的 chunked body。除扩展参数的 BWS 外，
 * 协议行严格要求 CRLF；chunk data 内的任意字节（包括 CRLF）不参与行解析。
 */

export type TextEncoding = 'utf-8' | 'latin1';
export type ChunkParseErrorCode =
  | 'empty-input'
  | 'truncated-line'
  | 'truncated-data'
  | 'missing-data-crlf'
  | 'invalid-crlf'
  | 'invalid-size'
  | 'size-overflow'
  | 'invalid-extension'
  | 'invalid-trailer'
  | 'trailing-data'
  | 'input-limit'
  | 'payload-limit'
  | 'chunk-limit'
  | 'trailer-limit'
  | 'line-limit';

export interface ChunkedLimits {
  maxInputBytes: number;
  maxPayloadBytes: number;
  maxWireBytes: number;
  maxChunks: number;
  maxTrailers: number;
  maxLineBytes: number;
  previewBytes: number;
}

export const DEFAULT_LIMITS: ChunkedLimits = {
  maxInputBytes: 4 * 1024 * 1024,
  maxPayloadBytes: 2 * 1024 * 1024,
  maxWireBytes: 4 * 1024 * 1024,
  maxChunks: 2000,
  maxTrailers: 100,
  maxLineBytes: 16 * 1024,
  previewBytes: 96,
};

export interface ChunkExtension {
  name: string;
  /** null 表示没有 `=value` 的标志型扩展。 */
  value: string | null;
  quoted: boolean;
  /** 未去除引号、未反转义的参数值；标志型扩展为 null。 */
  rawValue: string | null;
  offset: number;
}

export interface ParsedChunk {
  index: number;
  size: number;
  /** 实际已读入的 data 字节数；截断时可能小于 size。 */
  actualSize: number;
  sizeLineOffset: number;
  sizeLine: number;
  dataOffset: number;
  /** 已读 data 的结束偏移（不含）。 */
  dataEnd: number;
  extensions: ChunkExtension[];
  dataPreview: string;
  dataHex: string;
  previewTruncated: boolean;
  complete: boolean;
  isLast: boolean;
}

export interface TrailerField {
  index: number;
  name: string;
  value: string;
  offset: number;
  line: number;
}

export interface ChunkParseIssue {
  code: ChunkParseErrorCode | 'non-minimal-size';
  message: string;
  offset: number;
  line: number;
}

export interface ChunkParseError extends ChunkParseIssue {
  category: 'truncated' | 'syntax' | 'limit' | 'trailing';
}

export interface ChunkedParseResult {
  chunks: ParsedChunk[];
  dataChunkCount: number;
  trailers: TrailerField[];
  payload: Uint8Array;
  payloadBytes: number;
  consumedBytes: number;
  totalBytes: number;
  complete: boolean;
  error: ChunkParseError | null;
  warnings: ChunkParseIssue[];
}

export interface ChunkExtensionInput {
  name: string;
  value?: string | null;
  /** 强制使用 quoted-string；否则仅在 token 不合法时自动加引号。 */
  quoted?: boolean;
}

export interface TrailerInput {
  name: string;
  value: string;
}

export interface BuildChunkedOptions {
  chunkSize: number;
  extensions?: ChunkExtensionInput[];
  trailers?: TrailerInput[];
  encoding?: TextEncoding;
  limits?: Partial<ChunkedLimits>;
}

const TOKEN_CHARS = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HEX_DIGITS = new Set('0123456789abcdefABCDEF');
const encoder = new TextEncoder();

class ParseFailure extends Error {
  readonly info: ChunkParseError;

  constructor(info: ChunkParseError) {
    super(info.message);
    this.info = info;
  }
}

interface Line {
  bytes: Uint8Array;
  text: string;
  start: number;
  end: number;
  next: number;
  number: number;
}

function resolveLimits(limits?: Partial<ChunkedLimits>): ChunkedLimits {
  const resolved = { ...DEFAULT_LIMITS, ...limits };
  for (const [key, value] of Object.entries(resolved)) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new TypeError(`限制 ${key} 必须是正安全整数`);
    }
  }
  return resolved;
}

function latin1(bytes: Uint8Array): string {
  let text = '';
  const blockSize = 8192;
  for (let offset = 0; offset < bytes.length; offset += blockSize) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + blockSize));
  }
  return text;
}

export function decodeText(bytes: Uint8Array, encoding: TextEncoding = 'utf-8'): string {
  return encoding === 'latin1' ? latin1(bytes) : new TextDecoder().decode(bytes);
}

export function encodeText(text: string, encoding: TextEncoding = 'utf-8'): Uint8Array {
  if (encoding === 'utf-8') return encoder.encode(text);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code > 0xff) {
      throw new Error(`Latin-1 无法编码字符「${text[index]}」（U+${code.toString(16).toUpperCase()}）`);
    }
    bytes[index] = code;
  }
  return bytes;
}

export function bytesToHex(bytes: Uint8Array, separator = ' '): string {
  // 分块累积，避免为每个字节创建一个数组元素而放大内存峰值。
  const blocks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    let block = '';
    const end = Math.min(bytes.length, offset + 8192);
    for (let index = offset; index < end; index += 1) {
      if (index > 0) block += separator;
      block += bytes[index]!.toString(16).toUpperCase().padStart(2, '0');
    }
    blocks.push(block);
  }
  return blocks.join('');
}

function makeDataView(bytes: Uint8Array, limits: ChunkedLimits, encoding: TextEncoding) {
  const previewBytes = bytes.subarray(0, limits.previewBytes);
  const preview = decodeText(previewBytes, encoding)
    .replace(/\\/g, '\\\\')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, (char) =>
      `\\x${char.charCodeAt(0).toString(16).padStart(2, '0')}`,
    );
  return {
    dataPreview: preview,
    dataHex: bytesToHex(previewBytes),
    previewTruncated: bytes.length > limits.previewBytes,
  };
}

function isToken(text: string): boolean {
  return text.length > 0 && TOKEN_CHARS.test(text);
}

function parseQuotedValue(
  text: string,
  start: number,
  line: Line,
): { value: string; end: number; rawValue: string } {
  let index = start + 1;
  let value = '';
  while (index < text.length) {
    const code = text.charCodeAt(index);
    const char = text[index]!;
    if (char === '"') {
      return {
        value,
        end: index + 1,
        rawValue: text.slice(start, index + 1),
      };
    }
    if (char === '\\') {
      if (index + 1 >= text.length) {
        throw new ParseFailure({
          code: 'invalid-extension',
          category: 'syntax',
          message: 'quoted-string 的 quoted-pair 缺少被转义字符',
          offset: line.start + index,
          line: line.number,
        });
      }
      const escaped = text[index + 1]!;
      const escapedCode = text.charCodeAt(index + 1);
      if (
        escapedCode !== 9 &&
        !(escapedCode >= 32 && escapedCode <= 126) &&
        escapedCode < 128
      ) {
        throw new ParseFailure({
          code: 'invalid-extension',
          category: 'syntax',
          message: 'quoted-pair 中包含非法控制字符',
          offset: line.start + index,
          line: line.number,
        });
      }
      value += escaped;
      index += 2;
      continue;
    }
    if (
      code === 9 ||
      code === 32 ||
      code === 33 ||
      (code >= 35 && code <= 91) ||
      (code >= 93 && code <= 126) ||
      code >= 128
    ) {
      value += char;
      index += 1;
      continue;
    }
    throw new ParseFailure({
      code: 'invalid-extension',
      category: 'syntax',
      message: 'quoted-string 中包含未转义的控制字符',
      offset: line.start + index,
      line: line.number,
    });
  }
  throw new ParseFailure({
    code: 'invalid-extension',
    category: 'truncated',
    message: 'chunk 扩展的 quoted-string 缺少结束双引号',
    offset: line.start + start,
    line: line.number,
  });
}

function parseSizeLine(
  line: Line,
): { size: number; extensions: ChunkExtension[]; hexLength: number } {
  const text = line.text;
  let index = 0;
  while (index < text.length && HEX_DIGITS.has(text[index]!)) index += 1;
  if (index === 0) {
    throw new ParseFailure({
      code: 'invalid-size',
      category: 'syntax',
      message: 'chunk-size 必须以至少一个十六进制数字开始',
      offset: line.start,
      line: line.number,
    });
  }

  const hex = text.slice(0, index);
  let size = 0;
  for (let digitIndex = 0; digitIndex < hex.length; digitIndex += 1) {
    const digit = Number.parseInt(hex[digitIndex]!, 16);
    if (size > (Number.MAX_SAFE_INTEGER - digit) / 16) {
      throw new ParseFailure({
        code: 'size-overflow',
        category: 'syntax',
        message: 'chunk-size 超出可安全处理的整数范围',
        offset: line.start,
        line: line.number,
      });
    }
    size = size * 16 + digit;
  }

  const extensions: ChunkExtension[] = [];
  while (index < text.length) {
    const separatorStart = index;
    while (text[index] === ' ' || text[index] === '\t') index += 1;
    if (index >= text.length) {
      if (index > separatorStart) {
        throw new ParseFailure({
          code: 'invalid-extension',
          category: 'syntax',
          message: '分号前的可选空白之后缺少 chunk-ext；行尾不允许孤立空白',
          offset: line.start + separatorStart,
          line: line.number,
        });
      }
      break;
    }
    if (text[index] !== ';') {
      throw new ParseFailure({
        code: 'invalid-extension',
        category: 'syntax',
        message: 'chunk-size 后只能出现分号引导的 chunk-ext',
        offset: line.start + index,
        line: line.number,
      });
    }
    index += 1;
    while (text[index] === ' ' || text[index] === '\t') index += 1;
    const nameStart = index;
    while (index < text.length && TOKEN_CHARS.test(text[index]!)) index += 1;
    // 逐字符累积后再用完整 token 正则校验，避免把分号或等号吞入名称。
    const name = text.slice(nameStart, index);
    if (!name) {
      throw new ParseFailure({
        code: 'invalid-extension',
        category: 'syntax',
        message: 'chunk-ext 缺少合法名称',
        offset: line.start + nameStart,
        line: line.number,
      });
    }

    let value: string | null = null;
    let rawValue: string | null = null;
    let quoted = false;
    while (text[index] === ' ' || text[index] === '\t') index += 1;
    if (text[index] === '=') {
      index += 1;
      while (text[index] === ' ' || text[index] === '\t') index += 1;
      const valueStart = index;
      if (text[index] === '"') {
        const parsed = parseQuotedValue(text, index, line);
        value = parsed.value;
        rawValue = parsed.rawValue;
        quoted = true;
        index = parsed.end;
      } else {
        while (index < text.length && TOKEN_CHARS.test(text[index]!)) index += 1;
        value = text.slice(valueStart, index);
        rawValue = value;
        if (!value) {
          throw new ParseFailure({
            code: 'invalid-extension',
            category: 'syntax',
            message: 'chunk-ext 的等号后缺少合法 token 或 quoted-string',
            offset: line.start + valueStart,
            line: line.number,
          });
        }
      }
    }
    extensions.push({
      name,
      value,
      quoted,
      rawValue,
      offset: line.start + nameStart,
    });
  }

  return { size, extensions, hexLength: hex.length };
}

function isTrailerValueByte(byte: number): boolean {
  return byte === 9 || (byte >= 32 && byte !== 127);
}

/**
 * 解析已分离的 chunked body。任何语法或限制错误均通过 result.error 返回，
 * 已完成的 chunk、trailer 与可确认的 payload 字节仍会保留。
 */
export function parseChunked(input: Uint8Array, options?: {
  encoding?: TextEncoding;
  limits?: Partial<ChunkedLimits>;
}): ChunkedParseResult {
  const limits = resolveLimits(options?.limits);
  const encoding = options?.encoding ?? 'utf-8';
  const chunks: ParsedChunk[] = [];
  const trailers: TrailerField[] = [];
  const warnings: ChunkParseIssue[] = [];
  const parts: Uint8Array[] = [];
  let payloadBytes = 0;
  let position = 0;
  let lineNumber = 1;
  let consumedBytes = 0;

  const payload = (): Uint8Array => {
    const result = new Uint8Array(payloadBytes);
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  };

  const baseResult = (error: ChunkParseError | null, complete: boolean): ChunkedParseResult => ({
    chunks,
    dataChunkCount: chunks.filter((chunk) => !chunk.isLast).length,
    trailers,
    payload: payload(),
    payloadBytes,
    consumedBytes,
    totalBytes: input.length,
    complete,
    error,
    warnings,
  });

  if (input.length === 0) {
    return baseResult({
      code: 'empty-input',
      category: 'syntax',
      message: '输入为空；合法的空 body 至少应为 0\\r\\n\\r\\n',
      offset: 0,
      line: 1,
    }, false);
  }
  if (input.length > limits.maxInputBytes) {
    return baseResult({
      code: 'input-limit',
      category: 'limit',
      message: `输入为 ${input.length} 字节，超过 ${limits.maxInputBytes} 字节上限；请截断样本或提高程序内限制`,
      offset: 0,
      line: 1,
    }, false);
  }

  const readLine = (context: string): Line => {
    const start = position;
    let lf = -1;
    const scanEnd = Math.min(input.length, start + limits.maxLineBytes + 2);
    for (let index = start; index < scanEnd; index += 1) {
      if (input[index] === 10) {
        lf = index;
        break;
      }
    }
    if (lf === -1) {
      if (input.length - start > limits.maxLineBytes) {
        throw new ParseFailure({
          code: 'line-limit',
          category: 'limit',
          message: `${context}行超过 ${limits.maxLineBytes} 字节上限，或其中混入了未转义的二进制数据`,
          offset: start,
          line: lineNumber,
        });
      }
      if (input.length > start && input[input.length - 1] === 13) {
        throw new ParseFailure({
          code: 'invalid-crlf',
          category: 'truncated',
          message: `${context}行尾只有 CR，缺少 LF；协议行必须使用 CRLF`,
          offset: input.length - 1,
          line: lineNumber,
        });
      }
      throw new ParseFailure({
        code: 'truncated-line',
        category: 'truncated',
        message: `${context}在偏移 ${input.length} 处截断，未找到结束 CRLF`,
        offset: input.length,
        line: lineNumber,
      });
    }

    const cr = lf - 1;
    if (cr < start || input[cr] !== 13) {
      throw new ParseFailure({
        code: 'invalid-crlf',
        category: 'syntax',
        message: `${context}行使用裸 LF 或错误行尾；HTTP/1.1 chunked 协议行要求 CRLF`,
        offset: lf,
        line: lineNumber,
      });
    }
    if (cr - start > limits.maxLineBytes) {
      throw new ParseFailure({
        code: 'line-limit',
        category: 'limit',
        message: `${context}行内容超过 ${limits.maxLineBytes} 字节上限`,
        offset: start,
        line: lineNumber,
      });
    }

    const bytes = input.subarray(start, cr);
    const bareCrIndex = bytes.indexOf(13);
    if (bareCrIndex !== -1) {
      throw new ParseFailure({
        code: 'invalid-crlf',
        category: 'syntax',
        message: `${context}行内容中存在未紧跟 LF 的裸 CR`,
        offset: start + bareCrIndex,
        line: lineNumber,
      });
    }
    const line: Line = {
      bytes,
      text: latin1(bytes),
      start,
      end: cr,
      next: lf + 1,
      number: lineNumber,
    };
    position = lf + 1;
    lineNumber += 1;
    return line;
  };

  const appendChunk = (
    size: number,
    sizeLine: Line,
    dataOffset: number,
    dataEnd: number,
    extensions: ChunkExtension[],
    complete: boolean,
    isLast: boolean,
  ): ParsedChunk => {
    const actualSize = dataEnd - dataOffset;
    const chunk: ParsedChunk = {
      index: chunks.length + 1,
      size,
      actualSize,
      sizeLineOffset: sizeLine.start,
      sizeLine: sizeLine.number,
      dataOffset,
      dataEnd,
      extensions,
      ...makeDataView(input.subarray(dataOffset, dataEnd), limits, encoding),
      complete,
      isLast,
    };
    chunks.push(chunk);
    if (actualSize > 0) {
      parts.push(input.subarray(dataOffset, dataEnd));
    }
    payloadBytes += actualSize;
    return chunk;
  };

  try {
    while (true) {
      const sizeLine = readLine('chunk-size / last-chunk');
      const { size, extensions, hexLength } = parseSizeLine(sizeLine);
      if (hexLength > 1 && sizeLine.text.startsWith('0')) {
        warnings.push({
          code: 'non-minimal-size',
          message: `chunk-size 使用非最短十六进制表示（${sizeLine.text.slice(0, hexLength)}），已接受`,
          offset: sizeLine.start,
          line: sizeLine.number,
        });
      }

      if (size === 0) {
        appendChunk(0, sizeLine, sizeLine.next, sizeLine.next, extensions, true, true);
        while (true) {
          const trailerLine = readLine('trailer / 结束空行');
          if (trailerLine.bytes.length === 0) {
            consumedBytes = trailerLine.next;
            if (consumedBytes < input.length) {
              throw new ParseFailure({
                code: 'trailing-data',
                category: 'trailing',
                message: `chunked body 已在偏移 ${consumedBytes} 结束，但后面还有 ${input.length - consumedBytes} 字节多余数据`,
                offset: consumedBytes,
                line: trailerLine.number,
              });
            }
            return baseResult(null, true);
          }

          if (trailers.length >= limits.maxTrailers) {
            throw new ParseFailure({
              code: 'trailer-limit',
              category: 'limit',
              message: `trailer 字段数超过 ${limits.maxTrailers} 条上限`,
              offset: trailerLine.start,
              line: trailerLine.number,
            });
          }
          const text = trailerLine.text;
          const colon = text.indexOf(':');
          const name = colon === -1 ? text : text.slice(0, colon);
          if (colon <= 0 || !isToken(name)) {
            throw new ParseFailure({
              code: 'invalid-trailer',
              category: 'syntax',
              message: colon === -1
                ? 'trailer 字段缺少冒号；字段区结束后还需要一个空行 CRLF'
                : 'trailer 字段名包含非法字符或为空',
              offset: trailerLine.start,
              line: trailerLine.number,
            });
          }
          const valueStart = colon + 1;
          let valueEnd = trailerLine.bytes.length;
          let leading = valueStart;
          while (leading < valueEnd && (input[trailerLine.start + leading] === 32 || input[trailerLine.start + leading] === 9)) {
            leading += 1;
          }
          while (valueEnd > leading) {
            const byte = input[trailerLine.start + valueEnd - 1]!;
            if (byte !== 32 && byte !== 9) break;
            valueEnd -= 1;
          }
          for (let index = valueStart; index < trailerLine.bytes.length; index += 1) {
            if (!isTrailerValueByte(trailerLine.bytes[index]!)) {
              throw new ParseFailure({
                code: 'invalid-trailer',
                category: 'syntax',
                message: 'trailer 值包含 NUL、裸 CR/LF 或其他非法控制字符；已废弃的折叠续行也不受支持',
                offset: trailerLine.start + index,
                line: trailerLine.number,
              });
            }
          }
          trailers.push({
            index: trailers.length + 1,
            name,
            value: decodeText(trailerLine.bytes.subarray(leading, valueEnd), encoding),
            offset: trailerLine.start,
            line: trailerLine.number,
          });
        }
      }

      const dataChunkCount = chunks.filter((chunk) => !chunk.isLast).length;
      if (dataChunkCount >= limits.maxChunks) {
        throw new ParseFailure({
          code: 'chunk-limit',
          category: 'limit',
          message: `数据 chunk 数超过 ${limits.maxChunks} 个上限`,
          offset: sizeLine.start,
          line: sizeLine.number,
        });
      }
      if (size > limits.maxPayloadBytes - payloadBytes) {
        throw new ParseFailure({
          code: 'payload-limit',
          category: 'limit',
          message: `声明的 chunk 将使 payload 超过 ${limits.maxPayloadBytes} 字节上限（当前 ${payloadBytes}，本块 ${size}）`,
          offset: sizeLine.start,
          line: sizeLine.number,
        });
      }

      const dataOffset = sizeLine.next;
      const dataEnd = dataOffset + size;
      if (dataEnd > input.length) {
        const availableEnd = input.length;
        appendChunk(size, sizeLine, dataOffset, availableEnd, extensions, false, false);
        consumedBytes = availableEnd;
        throw new ParseFailure({
          code: 'truncated-data',
          category: 'truncated',
          message: `chunk 声明 ${size} 字节 data，但从偏移 ${dataOffset} 起只剩 ${Math.max(0, input.length - dataOffset)} 字节`,
          offset: input.length,
          line: sizeLine.number,
        });
      }

      appendChunk(size, sizeLine, dataOffset, dataEnd, extensions, true, false);
      position = dataEnd;
      if (dataEnd + 2 > input.length) {
        consumedBytes = dataEnd;
        throw new ParseFailure({
          code: 'missing-data-crlf',
          category: 'truncated',
          message: `chunk data 已完整，但偏移 ${dataEnd} 后缺少结束 CRLF`,
          offset: input.length,
          line: sizeLine.number + 1,
        });
      }
      if (input[dataEnd] !== 13 || input[dataEnd + 1] !== 10) {
        consumedBytes = dataEnd;
        throw new ParseFailure({
          code: 'missing-data-crlf',
          category: 'syntax',
          message: `chunk data 后必须紧跟 CRLF，实际字节为 ${input[dataEnd]?.toString(16) ?? 'EOF'} ${input[dataEnd + 1]?.toString(16) ?? 'EOF'}`,
          offset: dataEnd,
          line: sizeLine.number + 1,
        });
      }
      position = dataEnd + 2;
      consumedBytes = position;
      lineNumber += 1;
    }
  } catch (error) {
    if (error instanceof ParseFailure) {
      if (error.info.code === 'trailing-data') {
        // consumedBytes 已指向合法 chunked body 的结尾。
      } else if (consumedBytes === 0) {
        consumedBytes = position;
      }
      return baseResult(error.info, false);
    }
    throw error;
  }
}

function serializeExtension(extension: ChunkExtensionInput): Uint8Array {
  if (!isToken(extension.name)) {
    throw new Error(`非法 extension 名称「${extension.name}」：必须符合 HTTP token 语法`);
  }
  const prefix = encoder.encode(`;${extension.name}`);
  if (extension.value === undefined || extension.value === null) return prefix;

  const value = String(extension.value);
  const needsQuotes = extension.quoted === true || !isToken(value);
  if (!needsQuotes) {
    return encoder.encode(`;${extension.name}=${value}`);
  }
  // quoted-string 不允许裸 CR/LF；其余控制字符也直接拒绝，避免构造非法报文。
  if (/[\x00-\x08\x0a-\x1f\x7f]/.test(value)) {
    throw new Error(`extension「${extension.name}」的值包含非法控制字符`);
  }
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const suffix = `=${needsQuotes ? `"${escaped}"` : value}`;
  // size 行按单字节偏移解析；扩展值使用 Latin-1/obs-text，避免 UTF-8 改变偏移。
  const valueBytes = encodeText(suffix, 'latin1');
  const output = new Uint8Array(prefix.length + valueBytes.length);
  output.set(prefix);
  output.set(valueBytes, prefix.length);
  return output;
}

function validateTrailer(trailer: TrailerInput, encoding: TextEncoding): void {
  if (!isToken(trailer.name)) {
    throw new Error(`非法 trailer 字段名「${trailer.name}」`);
  }
  if (/[\x00-\x08\x0a-\x1f\x7f]/.test(trailer.value)) {
    throw new Error(`trailer「${trailer.name}」的值包含换行或其他非法控制字符`);
  }
  if (encoding === 'latin1') encodeText(trailer.value, encoding);
}

/** 将 payload 按固定 chunkSize 切分，并生成精确 CRLF 的完整 chunked body。 */
export function buildChunked(payload: Uint8Array, options: BuildChunkedOptions): Uint8Array {
  const limits = resolveLimits(options.limits);
  const chunkSize = options.chunkSize;
  if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0) {
    throw new Error('chunkSize 必须是正安全整数');
  }
  if (payload.length > limits.maxPayloadBytes) {
    throw new Error(`payload 为 ${payload.length} 字节，超过 ${limits.maxPayloadBytes} 字节上限`);
  }
  const extensions = options.extensions ?? [];
  const trailers = options.trailers ?? [];
  if (trailers.length > limits.maxTrailers) {
    throw new Error(`trailer 数量超过 ${limits.maxTrailers} 条上限`);
  }
  const encoding = options.encoding ?? 'utf-8';
  const encodedExtensions = extensions.map((extension) => serializeExtension(extension));
  for (const trailer of trailers) validateTrailer(trailer, encoding);

  const chunkCount = payload.length === 0 ? 0 : Math.ceil(payload.length / chunkSize);
  if (chunkCount > limits.maxChunks) {
    throw new Error(`将产生 ${chunkCount} 个数据 chunk，超过 ${limits.maxChunks} 个上限；请增大 chunkSize`);
  }

  let wireLength = 0;
  const sizeLines: Uint8Array[] = [];
  for (let index = 0; index < chunkCount; index += 1) {
    const size = Math.min(chunkSize, payload.length - index * chunkSize);
    const sizeBytes = encoder.encode(size.toString(16).toUpperCase());
    const lineLength = sizeBytes.length + encodedExtensions.reduce((sum, item) => sum + item.length, 0) + 2;
    if (lineLength > limits.maxLineBytes) throw new Error('chunk-size + extension 行超过长度上限');
    const line = new Uint8Array(lineLength);
    let offset = 0;
    line.set(sizeBytes, offset);
    offset += sizeBytes.length;
    for (const extension of encodedExtensions) {
      line.set(extension, offset);
      offset += extension.length;
    }
    line.set([13, 10], offset);
    sizeLines.push(line);
    wireLength += line.length + size + 2;
  }

  const lastLine = encoder.encode('0\r\n');
  wireLength += lastLine.length;
  const trailerLines: Uint8Array[] = [];
  for (const trailer of trailers) {
    const nameBytes = encoder.encode(trailer.name);
    const valueBytes = encodeText(trailer.value, encoding);
    const line = new Uint8Array(nameBytes.length + 2 + valueBytes.length + 2);
    line.set(nameBytes);
    line.set([58, 32], nameBytes.length);
    line.set(valueBytes, nameBytes.length + 2);
    line.set([13, 10], line.length - 2);
    if (line.length - 2 > limits.maxLineBytes) throw new Error(`trailer「${trailer.name}」超过行长度上限`);
    trailerLines.push(line);
    wireLength += line.length;
  }
  wireLength += 2;
  if (wireLength > limits.maxWireBytes) {
    throw new Error(`构造结果为 ${wireLength} 字节，超过 ${limits.maxWireBytes} 字节上限`);
  }

  const output = new Uint8Array(wireLength);
  let offset = 0;
  const write = (bytes: Uint8Array) => {
    output.set(bytes, offset);
    offset += bytes.length;
  };
  for (let index = 0; index < chunkCount; index += 1) {
    write(sizeLines[index]!);
    const start = index * chunkSize;
    write(payload.subarray(start, start + Math.min(chunkSize, payload.length - start)));
    output[offset] = 13;
    output[offset + 1] = 10;
    offset += 2;
  }
  write(lastLine);
  for (const line of trailerLines) write(line);
  output[offset] = 13;
  output[offset + 1] = 10;
  return output;
}

/** 解析构造器的扩展输入：每行一个 `name=value` 或 `name`；含特殊字符时自动加引号。 */
export function parseExtensionInput(text: string): ChunkExtensionInput[] {
  return text.split(/\r?\n/).flatMap((rawLine, index): ChunkExtensionInput[] => {
    const line = rawLine.trim();
    if (!line) return [];
    const equals = line.indexOf('=');
    const name = (equals === -1 ? line : line.slice(0, equals)).trim();
    if (!isToken(name)) throw new Error(`第 ${index + 1} 行 extension 名称非法：${name || '(空)'}`);
    if (equals === -1) return [{ name, value: null }];
    const rawValue = line.slice(equals + 1).trim();
    if (!rawValue) throw new Error(`第 ${index + 1} 行 extension「${name}」缺少等号后的值`);
    if (!rawValue.startsWith('"')) return [{ name, value: rawValue }];
    if (rawValue.length < 2 || !rawValue.endsWith('"')) {
      throw new Error(`第 ${index + 1} 行 extension「${name}」的引号未闭合`);
    }
    let value = '';
    for (let valueIndex = 1; valueIndex < rawValue.length - 1; valueIndex += 1) {
      const char = rawValue[valueIndex]!;
      if (char === '\\' && valueIndex + 2 < rawValue.length) {
        value += rawValue[valueIndex + 1];
        valueIndex += 1;
      } else if (char === '"') {
        throw new Error(`第 ${index + 1} 行 extension 的 quoted-string 中有未转义双引号`);
      } else {
        value += char;
      }
    }
    return [{ name, value, quoted: true }];
  });
}

/** 解析构造器 trailer 输入：每行 `Name: value`；空行忽略，避免误插入提前结束字段区的空行。 */
export function parseTrailerInput(text: string): TrailerInput[] {
  return text.split(/\r?\n/).flatMap((rawLine, index) => {
    if (!rawLine.trim()) return [];
    const colon = rawLine.indexOf(':');
    if (colon <= 0) throw new Error(`第 ${index + 1} 行 trailer 缺少「字段名: 值」中的冒号`);
    const name = rawLine.slice(0, colon).trim();
    if (!isToken(name)) throw new Error(`第 ${index + 1} 行 trailer 字段名非法：${name}`);
    return [{ name, value: rawLine.slice(colon + 1).trim() }];
  });
}
