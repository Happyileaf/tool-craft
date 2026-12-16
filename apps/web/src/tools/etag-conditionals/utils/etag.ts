import { md5BytesHex } from './md5';

export type HashAlgorithm = 'MD5' | 'SHA-1' | 'SHA-256';
export type HttpMethod = 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'PATCH';
export type ConditionalAction = 'continue' | '304' | '412';

export interface ParsedETag {
  weak: boolean;
  opaque: string;
  raw: string;
}

export interface ETagList {
  tags: ParsedETag[];
  wildcard: boolean;
}

export interface TagCandidate extends ParsedETag {
  weakMatchesCurrent: boolean;
  strongMatchesCurrent: boolean;
}

export interface ConditionalEvaluation {
  activeHeader: 'If-Match' | 'If-None-Match' | null;
  resourceExists: boolean;
  current: ParsedETag | null;
  wildcard: boolean;
  candidates: TagCandidate[];
  comparison: 'strong' | 'weak' | null;
  matched: boolean;
  suggestedStatus: 304 | 412 | null;
  action: ConditionalAction;
  shouldProceed: boolean;
  summary: string;
  steps: string[];
}

export interface MultipartPartDigest {
  index: number;
  byteLength: number;
  md5: string;
}

export interface MultipartSummary {
  /** 不含引号的 `<hex>-<partCount>` */
  digest: string;
  partCount: number;
  partSize: number;
  parts: MultipartPartDigest[];
}

export interface GeneratedETag {
  etag: string;
  opaque: string;
  weak: boolean;
  algorithm: HashAlgorithm;
  multipart: MultipartSummary | null;
}

function syntaxError(position: number, message: string): Error {
  return new Error(`ETag 列表格式错误（位置 ${position + 1}）：${message}`);
}

function skipOWS(input: string, position: number): number {
  let cursor = position;
  while (input[cursor] === ' ' || input[cursor] === '\t') cursor += 1;
  return cursor;
}

/**
 * 解析 RFC 9110 entity-tag 列表。允许列表元素之间的空逗号项（#rule 的容错规则），
 * 但不接受未闭合引号、裸标签、非法控制字符，以及与其他标签混用的 *。
 * 空白字符串视为未提供条件，返回空列表。
 */
export function parseETagList(input: string): ETagList {
  const tags: ParsedETag[] = [];
  let wildcard = false;
  let position = skipOWS(input, 0);

  while (position < input.length) {
    if (input[position] === ',') {
      position = skipOWS(input, position + 1);
      continue;
    }

    if (input[position] === '*') {
      let afterStar = skipOWS(input, position + 1);
      while (input[afterStar] === ',') {
        afterStar = skipOWS(input, afterStar + 1);
      }
      if (tags.length > 0 || afterStar !== input.length) {
        throw syntaxError(position, '* 必须单独出现，不能与其他 entity-tag 组合');
      }
      wildcard = true;
      return { tags, wildcard };
    }

    const start = position;
    let weak = false;
    if (input[position] === 'W') {
      if (input[position + 1] !== '/' || input[position + 2] !== '"') {
        throw syntaxError(position, '弱标签必须以 W/" 开头');
      }
      weak = true;
      position += 3;
    } else if (input[position] === '"') {
      position += 1;
    } else {
      throw syntaxError(position, 'entity-tag 必须是 "opaque" 或 W/"opaque"');
    }

    const opaqueStart = position;
    let closed = false;
    while (position < input.length) {
      const code = input.charCodeAt(position);
      const character = input[position]!;
      if (character === '"') {
        closed = true;
        break;
      }
      const allowed =
        code === 0x21 ||
        (code >= 0x23 && code <= 0x7e) ||
        code >= 0x80;
      if (!allowed) {
        throw syntaxError(position, '标签内容不能包含未转义的空格、双引号或控制字符');
      }
      position += 1;
    }

    if (!closed) throw syntaxError(start, '标签缺少结束双引号');

    const opaque = input.slice(opaqueStart, position);
    position += 1;
    tags.push({ weak, opaque, raw: input.slice(start, position) });

    position = skipOWS(input, position);
    if (position === input.length) break;
    if (input[position] !== ',') {
      throw syntaxError(position, '两个 entity-tag 之间必须使用逗号分隔');
    }
    position = skipOWS(input, position + 1);
  }

  return { tags, wildcard };
}

function parseSingleTag(input: string, label: string): ParsedETag {
  const list = parseETagList(input);
  if (list.wildcard || list.tags.length !== 1) {
    throw new Error(`${label}必须且只能包含一个有效 entity-tag；当前 ETag 不允许 *`);
  }
  return list.tags[0]!;
}

function asTag(tag: ParsedETag | string): ParsedETag {
  if (typeof tag !== 'string') return tag;
  return parseSingleTag(tag, '用于比较的 ETag ');
}

/** 弱比较：只比较 opaque，忽略 W/ 前缀。 */
export function weakMatch(left: ParsedETag | string, right: ParsedETag | string): boolean {
  return asTag(left).opaque === asTag(right).opaque;
}

/** 强比较：opaque 相同，且双方都不是弱标签。 */
export function strongMatch(left: ParsedETag | string, right: ParsedETag | string): boolean {
  const a = asTag(left);
  const b = asTag(right);
  return !a.weak && !b.weak && a.opaque === b.opaque;
}

function compareCandidates(tags: ParsedETag[], current: ParsedETag | null): TagCandidate[] {
  return tags.map((tag) => ({
    ...tag,
    weakMatchesCurrent: current ? weakMatch(tag, current) : false,
    strongMatchesCurrent: current ? strongMatch(tag, current) : false,
  }));
}

/**
 * 按 RFC 9110 §13.2.2 评估 If-Match / If-None-Match。
 * If-Match 失败时终止；通过后仍评估 If-None-Match。
 * 纯函数，不发送请求，也不处理 If-Modified-Since 或缓存新鲜度。
 */
export function evaluateConditionals(input: {
  ifMatch?: string;
  ifNoneMatch?: string;
  currentETag: string;
  method: HttpMethod;
}): ConditionalEvaluation {
  const ifMatchRaw = input.ifMatch?.trim() ?? '';
  const ifNoneMatchRaw = input.ifNoneMatch?.trim() ?? '';
  const currentRaw = input.currentETag.trim();
  const resourceExists = currentRaw !== '';
  const current = resourceExists ? parseSingleTag(currentRaw, '当前 ETag ') : null;
  const hasIfMatch = ifMatchRaw !== '';
  const hasIfNoneMatch = ifNoneMatchRaw !== '';
  const steps: string[] = [];

  let activeHeader: 'If-Match' | 'If-None-Match' | null = null;
  let wildcard = false;
  let candidates: TagCandidate[] = [];
  let comparison: 'strong' | 'weak' | null = null;
  let matched = false;

  steps.push(
    resourceExists
      ? `当前资源存在，ETag 为 ${current!.raw}。`
      : '当前 ETag 为空：按当前资源不存在处理；If-Match: * 不会通过。',
  );

  if (!hasIfMatch && !hasIfNoneMatch) {
    return {
      activeHeader,
      resourceExists,
      current,
      wildcard,
      candidates,
      comparison,
      matched,
      suggestedStatus: null,
      action: 'continue',
      shouldProceed: true,
      summary: '两个条件请求头均为空：不执行 ETag 前提判定，请求继续由对应方法处理。',
      steps,
    };
  }

  const evaluateHeader = (
    header: 'If-Match' | 'If-None-Match',
    raw: string,
  ): void => {
    const list = parseETagList(raw);
    candidates = compareCandidates(list.tags, current);
    comparison = header === 'If-Match' ? 'strong' : 'weak';
    wildcard = list.wildcard;
    matched = list.wildcard
      ? resourceExists
      : candidates.some((candidate) =>
          comparison === 'strong'
            ? candidate.strongMatchesCurrent
            : candidate.weakMatchesCurrent,
        );

    steps.push(
      list.wildcard
        ? `${header} 含 *：${resourceExists ? '当前资源存在，因此匹配。' : '当前资源不存在，因此不匹配。'}`
        : `${header} 解析出 ${candidates.length} 个标签，执行${comparison === 'strong' ? '强' : '弱'}比较。`,
    );

    for (const candidate of candidates) {
      if (comparison === 'strong') {
        steps.push(
          `${candidate.raw}：强比较${candidate.strongMatchesCurrent ? '通过' : '不通过'}` +
            `；弱比较${candidate.weakMatchesCurrent ? '通过' : '不通过'}。`,
        );
      } else {
        steps.push(
          `${candidate.raw}：弱比较${candidate.weakMatchesCurrent ? '通过' : '不通过'}` +
            `；强比较${candidate.strongMatchesCurrent ? '通过' : '不通过'}（If-None-Match 不要求强比较）。`,
        );
      }
    }
  };

  let ifMatchFailed = false;
  if (hasIfMatch) {
    activeHeader = 'If-Match';
    evaluateHeader('If-Match', ifMatchRaw);
    if (!matched) {
      ifMatchFailed = true;
      steps.push('If-Match 未通过：建议 412 Precondition Failed，不执行请求方法，也不再评估 If-None-Match。');
    } else {
      steps.push('If-Match 通过：继续评估后续条件。');
    }
  }

  if (!ifMatchFailed && hasIfNoneMatch) {
    activeHeader = 'If-None-Match';
    evaluateHeader('If-None-Match', ifNoneMatchRaw);
  }

  let suggestedStatus: 304 | 412 | null = null;
  let action: ConditionalAction = 'continue';
  let summary = '条件未命中：请求可继续执行；此处仅判定前提，不模拟实际资源操作。';

  if (ifMatchFailed) {
    suggestedStatus = 412;
    action = '412';
    summary = 'If-Match 强比较失败：建议返回 412 Precondition Failed，请求不应继续执行。';
  } else if (activeHeader === 'If-Match') {
    summary = 'If-Match 条件满足且没有 If-None-Match：请求可继续；此处仅判定前提，不模拟实际资源操作。';
  } else if (matched) {
    if (input.method === 'GET' || input.method === 'HEAD') {
      suggestedStatus = 304;
      action = '304';
      steps.push(`${input.method} 方法匹配：建议返回 304 Not Modified，不发送响应体。`);
      summary = `${input.method} 的 If-None-Match 弱比较匹配：建议返回 304 Not Modified。`;
    } else {
      suggestedStatus = 412;
      action = '412';
      steps.push(`${input.method} 方法匹配：建议返回 412 Precondition Failed，不执行请求方法。`);
      summary = `${input.method} 的 If-None-Match 弱比较匹配：建议返回 412 Precondition Failed。`;
    }
  } else {
    steps.push('If-None-Match 未匹配：请求继续，由服务器执行正常方法逻辑。');
    summary = 'If-None-Match 未匹配：请求可继续执行。';
  }

  return {
    activeHeader,
    resourceExists,
    current,
    wildcard,
    candidates,
    comparison,
    matched,
    suggestedStatus,
    action,
    shouldProceed: action === 'continue',
    summary,
    steps,
  };
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(16);
  for (let index = 0; index < 16; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** SHA-1/SHA-256 依赖浏览器 Web Crypto；不可用时给出可读错误。 */
function requireSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'SHA-1 / SHA-256 需要安全上下文（HTTPS 或 localhost）以及支持 Web Crypto 的浏览器；当前 crypto.subtle 不可用。请改用 MD5，或在安全上下文中打开本页。',
    );
  }
  return subtle;
}

export async function digestHex(
  algorithm: HashAlgorithm,
  data: Uint8Array,
): Promise<string> {
  if (algorithm === 'MD5') return md5BytesHex(data);

  const subtle = requireSubtleCrypto();
  try {
    // 精确复制当前视图对应的字节，避免 Uint8Array.byteOffset 被忽略。
    const buffer = data.buffer.slice(
      data.byteOffset,
      data.byteOffset + data.byteLength,
    ) as ArrayBuffer;
    const digest = await subtle.digest(algorithm, buffer);
    return toHex(new Uint8Array(digest));
  } catch (error) {
    throw new Error(
      `${algorithm} 摘要计算失败：${error instanceof Error ? error.message : '未知错误'}`,
    );
  }
}

export function formatETag(opaque: string, weak = false): string {
  return `${weak ? 'W/' : ''}"${opaque}"`;
}

/** 拼接每段原始 16 字节 MD5；仅供 multipart 规则与测试使用。 */
export function concatenateRawMd5Parts(parts: readonly Uint8Array[]): Uint8Array {
  if (parts.length === 0) {
    throw new Error('空文件不能生成 S3 multipart ETag：至少需要一个非空分段。');
  }
  const concatenated = new Uint8Array(parts.length * 16);
  parts.forEach((part, index) => {
    if (part.length !== 16) {
      throw new Error(`第 ${index + 1} 段原始 MD5 必须正好是 16 字节。`);
    }
    concatenated.set(part, index * 16);
  });
  return concatenated;
}

/**
 * 由各段原始 16 字节 MD5 计算常见 S3 multipart ETag：
 * MD5(concat(raw MD5 each)) + '-' + partCount。
 */
export function multipartETagFromRawParts(parts: readonly Uint8Array[]): string {
  const concatenated = concatenateRawMd5Parts(parts);
  return `${md5BytesHex(concatenated)}-${parts.length}`;
}

/** 按 partSize 切分字节并计算各段 MD5；最后一段可以较小，不额外加入空段。 */
export function computeMultipartSummary(
  data: Uint8Array,
  partSize: number,
): MultipartSummary {
  if (!(Number.isSafeInteger(partSize) && partSize > 0)) {
    throw new Error('分段大小必须是正整数。');
  }
  if (data.length === 0) {
    throw new Error('空文件不能生成 S3 multipart ETag；普通单段 MD5/SHA 仍可计算。');
  }

  const parts: MultipartPartDigest[] = [];
  const rawParts: Uint8Array[] = [];
  for (let offset = 0, index = 0; offset < data.length; offset += partSize, index += 1) {
    const end = Math.min(offset + partSize, data.length);
    const part = data.subarray(offset, end);
    const md5 = md5BytesHex(part);
    rawParts.push(hexToBytes(md5));
    parts.push({ index: index + 1, byteLength: part.byteLength, md5 });
  }

  return {
    digest: multipartETagFromRawParts(rawParts),
    partCount: parts.length,
    partSize,
    parts,
  };
}

export async function generateETag(
  data: Uint8Array,
  algorithm: HashAlgorithm,
  options: { weak?: boolean; multipart?: boolean; partSize?: number } = {},
): Promise<GeneratedETag> {
  const weak = options.weak ?? false;
  const multipartEnabled = options.multipart ?? false;

  if (multipartEnabled) {
    if (algorithm !== 'MD5') {
      throw new Error('S3 multipart 规则只支持 MD5(拼接各段原始 MD5)，请将算法切回 MD5。');
    }
    const multipart = computeMultipartSummary(data, options.partSize ?? 8 * 1024 * 1024);
    return {
      etag: formatETag(multipart.digest, weak),
      opaque: multipart.digest,
      weak,
      algorithm,
      multipart,
    };
  }

  const opaque = await digestHex(algorithm, data);
  return {
    etag: formatETag(opaque, weak),
    opaque,
    weak,
    algorithm,
    multipart: null,
  };
}
