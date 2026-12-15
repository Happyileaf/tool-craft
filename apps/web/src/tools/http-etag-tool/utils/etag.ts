/**
 * HTTP ETag 生成、条件请求判定与 S3 分段 ETag 的纯函数集合。
 * 判定规则遵循 RFC 9110 §8.8.3（ETag）与 §13.1（条件请求）：
 * 强比较要求两侧均为强验证器且 opaque-tag 逐字符相同；弱比较剥除 W/ 后比较 opaque-tag。
 * MD5 为本目录内置纯实现，SHA-1 / SHA-256 走 Web Crypto；全程本地运算，不发起网络请求。
 */
import { bytesToHex, md5Bytes, md5Hex } from './md5';

/** ETag 摘要算法 */
export type ETagAlgorithm = 'md5' | 'sha1' | 'sha256';

/** 验证器强度 */
export type ETagStrength = 'strong' | 'weak';

/** 结构化的 ETag 验证器 */
export interface ParsedETag {
  /** 是否为弱验证器（带 W/ 前缀） */
  weak: boolean;
  /** 去掉引号与 W/ 后的 opaque-tag 原文 */
  opaque: string;
}

/** 条件请求判定结果 */
export interface ConditionalResult {
  /** 前置条件是否通过 */
  passed: boolean;
  /** 人类可读的判定结论与 HTTP 语义提示 */
  message: string;
}

/** 条件头解析结果 */
interface HeaderParseResult {
  /** 通配符 * */
  wildcard: boolean;
  /** 解析出的 ETag 列表 */
  etags: ParsedETag[];
  /** 格式错误说明，合法时为 null */
  error: string | null;
}

/** 算法 → Web Crypto 名称映射（MD5 走内置实现，不在此表） */
const SUBTLE_ALGORITHM: Partial<Record<ETagAlgorithm, string>> = {
  sha1: 'SHA-1',
  sha256: 'SHA-256',
};

/**
 * 计算正文在指定算法下的小写十六进制裸摘要
 *
 * @param body - 响应正文字符串（UTF-8 编码）
 * @param algorithm - 摘要算法
 * @returns 十六进制摘要
 */
export async function computeDigest(
  body: string,
  algorithm: ETagAlgorithm,
): Promise<string> {
  if (algorithm === 'md5') {
    return md5Hex(body);
  }
  const subtleName = SUBTLE_ALGORITHM[algorithm];
  if (!subtleName) {
    throw new Error(`不支持的摘要算法：${algorithm}`);
  }
  const buffer = await crypto.subtle.digest(
    subtleName,
    new TextEncoder().encode(body),
  );
  return bytesToHex(new Uint8Array(buffer));
}

/**
 * 生成完整 ETag 验证器与裸摘要
 *
 * @param body - 响应正文
 * @param algorithm - 摘要算法
 * @param strength - 强验证器或弱验证器
 * @returns 裸摘要与带引号的完整 ETag
 */
export async function generateETag(
  body: string,
  algorithm: ETagAlgorithm,
  strength: ETagStrength,
): Promise<{ digest: string; etag: string }> {
  const digest = await computeDigest(body, algorithm);
  return { digest, etag: formatETag(digest, strength) };
}

/**
 * 按强度把 opaque-tag 包装为完整 ETag 文本
 *
 * @param opaque - 裸摘要或任意 opaque-tag
 * @param strength - 强 / 弱
 * @returns 形如 "hex" 或 W/"hex" 的验证器
 */
export function formatETag(opaque: string, strength: ETagStrength): string {
  const quoted = `"${opaque}"`;
  return strength === 'weak' ? `W/${quoted}` : quoted;
}

/**
 * 解析单个 ETag 文本为结构化验证器
 *
 * @param raw - 原始 ETag 文本
 * @returns 结构化 ETag
 * @throws 缺引号、空 opaque-tag 或存在多余字符时抛出错误
 */
export function parseETag(raw: string): ParsedETag {
  const text = raw.trim();
  const weakMatch = text.match(/^W\/"(.*)"$/i);
  if (weakMatch) {
    const opaque = weakMatch[1] ?? '';
    if (opaque === '') {
      throw new Error('ETag 的 opaque-tag 不能为空');
    }
    return { weak: true, opaque };
  }
  const strongMatch = text.match(/^"(.*)"$/);
  if (strongMatch) {
    const opaque = strongMatch[1] ?? '';
    if (opaque === '') {
      throw new Error('ETag 的 opaque-tag 不能为空');
    }
    return { weak: false, opaque };
  }
  throw new Error(`ETag 格式非法（须用双引号包裹，弱验证器加 W/ 前缀）：${raw}`);
}

/**
 * 强比较：两侧都必须是强验证器，且 opaque-tag 逐字符相同（RFC 9110 §8.8.3.2）
 *
 * @param left - 第一个 ETag 文本
 * @param right - 第二个 ETag 文本
 * @returns 是否强比较相等
 */
export function strongCompare(left: string, right: string): boolean {
  const a = parseETag(left);
  const b = parseETag(right);
  return !a.weak && !b.weak && a.opaque === b.opaque;
}

/**
 * 弱比较：剥除 W/ 差异后比较 opaque-tag（RFC 9110 §8.8.3.2）
 *
 * @param left - 第一个 ETag 文本
 * @param right - 第二个 ETag 文本
 * @returns 是否弱比较相等
 */
export function weakCompare(left: string, right: string): boolean {
  const a = parseETag(left);
  const b = parseETag(right);
  return a.opaque === b.opaque;
}

/**
 * 解析 If-Match / If-None-Match 条件头，支持通配符星号与逗号分隔多值
 *
 * @param header - 条件头原始值
 * @returns 通配标记、ETag 列表与错误信息
 */
export function parseConditionalHeader(header: string): HeaderParseResult {
  const trimmed = header.trim();
  if (trimmed === '') {
    return { wildcard: false, etags: [], error: '条件头为空' };
  }
  if (trimmed === '*') {
    return { wildcard: true, etags: [], error: null };
  }

  const etags: ParsedETag[] = [];
  const parts = trimmed.split(',').map((part) => part.trim()).filter(Boolean);
  for (const part of parts) {
    try {
      etags.push(parseETag(part));
    } catch (caught) {
      return {
        wildcard: false,
        etags: [],
        error: caught instanceof Error ? caught.message : '条件头格式非法',
      };
    }
  }
  if (etags.length === 0) {
    return { wildcard: false, etags: [], error: '条件头未包含有效 ETag' };
  }
  return { wildcard: false, etags, error: null };
}

/**
 * 判定 If-Match：通配符在资源存在时通过；否则任一 ETag 与当前 ETag 强比较命中即通过
 *
 * @param currentETag - 资源当前 ETag
 * @param header - If-Match 头原始值
 * @param resourceExists - 资源是否存在（通配符语义依赖此项）
 * @returns 判定结果
 */
export function evaluateIfMatch(
  currentETag: string,
  header: string,
  resourceExists = true,
): ConditionalResult {
  let current: ParsedETag;
  try {
    current = parseETag(currentETag);
  } catch (caught) {
    return {
      passed: false,
      message: caught instanceof Error ? caught.message : '当前 ETag 非法',
    };
  }

  const parsed = parseConditionalHeader(header);
  if (parsed.error) {
    return { passed: false, message: `If-Match ${parsed.error}` };
  }
  if (parsed.wildcard) {
    return resourceExists
      ? { passed: true, message: 'If-Match: * 且资源存在，前置条件通过' }
      : {
          passed: false,
          message: 'If-Match: * 但资源不存在，前置条件失败（应返回 412）',
        };
  }

  const matched = parsed.etags.some(
    (candidate) =>
      !candidate.weak && !current.weak && candidate.opaque === current.opaque,
  );
  return matched
    ? { passed: true, message: 'If-Match 命中强匹配 ETag，前置条件通过' }
    : {
        passed: false,
        message: 'If-Match 未命中任何 ETag，前置条件失败（应返回 412 Precondition Failed）',
      };
}

/**
 * 判定 If-None-Match：通配符在资源存在时失败；否则任一 ETag 弱比较命中即失败
 *
 * @param currentETag - 资源当前 ETag
 * @param header - If-None-Match 头原始值
 * @param resourceExists - 资源是否存在（通配符语义依赖此项）
 * @returns 判定结果
 */
export function evaluateIfNoneMatch(
  currentETag: string,
  header: string,
  resourceExists = true,
): ConditionalResult {
  let current: ParsedETag;
  try {
    current = parseETag(currentETag);
  } catch (caught) {
    return {
      passed: false,
      message: caught instanceof Error ? caught.message : '当前 ETag 非法',
    };
  }

  const parsed = parseConditionalHeader(header);
  if (parsed.error) {
    return { passed: false, message: `If-None-Match ${parsed.error}` };
  }
  if (parsed.wildcard) {
    return resourceExists
      ? {
          passed: false,
          message: 'If-None-Match: * 且资源存在，前置条件失败（GET 应返回 304，写请求应返回 412）',
        }
      : { passed: true, message: 'If-None-Match: * 且资源不存在，前置条件通过' };
  }

  const matched = parsed.etags.some(
    (candidate) => candidate.opaque === current.opaque,
  );
  return matched
    ? {
        passed: false,
        message: 'If-None-Match 命中 ETag（弱比较），前置条件失败（GET/HEAD 应返回 304 Not Modified）',
      }
    : { passed: true, message: 'If-None-Match 未命中，前置条件通过，可正常返回 200' };
}

/**
 * 计算 AWS S3 风格分段上传 ETag：每段单独 MD5，拼接各段原始摘要后再取 MD5，附分段数
 *
 * @param parts - 各分段的原始字节（S3 在字节层面切分，与字符编码无关）
 * @returns 形如 hex-段数 的 S3 ETag；单段时退化为普通 MD5（无 -1 后缀）
 */
export function computeS3MultipartETag(parts: Uint8Array[]): {
  etag: string;
  partCount: number;
  singlePart: boolean;
} {
  const validParts = parts.filter((part) => part.length > 0);
  if (validParts.length === 0) {
    throw new Error('至少需要一个非空分段');
  }

  if (validParts.length === 1) {
    return {
      etag: bytesToHex(md5Bytes(validParts[0] ?? new Uint8Array())),
      partCount: 1,
      singlePart: true,
    };
  }

  const concatenated = new Uint8Array(validParts.length * 16);
  validParts.forEach((part, index) => {
    concatenated.set(md5Bytes(part), index * 16);
  });

  const finalDigest = bytesToHex(md5Bytes(concatenated));
  return {
    etag: `${finalDigest}-${validParts.length}`,
    partCount: validParts.length,
    singlePart: false,
  };
}

/**
 * 按固定字节大小把完整正文切分为 S3 分段（UTF-8 字节层面切分）
 *
 * @param body - 完整正文字符串
 * @param partSize - 每段字节数，须为正整数
 * @returns 切分后的分段字节数组
 */
export function splitIntoParts(body: string, partSize: number): Uint8Array[] {
  if (!Number.isInteger(partSize) || partSize <= 0) {
    throw new Error('分段大小必须为正整数（字节）');
  }
  const bytes = new TextEncoder().encode(body);
  if (bytes.length === 0) {
    return [];
  }
  const parts: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.length; offset += partSize) {
    parts.push(bytes.subarray(offset, Math.min(offset + partSize, bytes.length)));
  }
  return parts;
}

/**
 * 把多行文本按行拆为独立分段字节（每行一个分段，忽略空行）
 *
 * @param multiline - 多行分段内容
 * @returns 各行的 UTF-8 字节数组
 */
export function parseMultilineParts(multiline: string): Uint8Array[] {
  const encoder = new TextEncoder();
  return multiline
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .map((line) => encoder.encode(line));
}
