import { md5BytesHex } from './md5Bytes';

/**
 * 文件校验和支持的哈希算法，枚举值与 WebCrypto digest 接受的算法名保持一致
 */
export enum ChecksumAlgorithm {
  /** RFC 1321 消息摘要，输出 128 位，本地手写实现（WebCrypto 不支持 MD5） */
  MD5 = 'MD5',
  /** 第一代安全哈希算法，输出 160 位 */
  SHA1 = 'SHA-1',
  /** 当前主流安全哈希算法，输出 256 位 */
  SHA256 = 'SHA-256',
  /** 高安全级哈希算法，输出 512 位 */
  SHA512 = 'SHA-512',
}

/**
 * 各算法的摘要位长，取值依据标准定义的输出长度
 */
export const ALGORITHM_BITS: Record<ChecksumAlgorithm, number> = {
  [ChecksumAlgorithm.MD5]: 128,
  [ChecksumAlgorithm.SHA1]: 160,
  [ChecksumAlgorithm.SHA256]: 256,
  [ChecksumAlgorithm.SHA512]: 512,
};

/**
 * 单条文件哈希结果
 */
export interface ChecksumResult {
  /** 产生该结果的算法 */
  algorithm: ChecksumAlgorithm;
  /** 小写十六进制哈希值 */
  value: string;
  /** 摘要位长 */
  bits: number;
}

/**
 * 期望值与实际摘要的比对结论
 */
export interface MatchResult {
  /** 用户提供的期望值归一化后是否为空（为空则不进行比对） */
  hasExpected: boolean;
  /** 归一化后的期望值（小写、去空白） */
  expected: string;
  /** 实际计算值 */
  actual: string;
  /** 是否一致；无期望值时为 null */
  matched: boolean | null;
}

/**
 * 将 ArrayBuffer 形式的摘要转换为小写十六进制字符串
 *
 * @param buffer - WebCrypto 输出的摘要缓冲区
 * @returns 小写十六进制字符串
 */
function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 计算单个算法对给定字节的摘要；MD5 走本地实现，其余走 WebCrypto subtle.digest
 *
 * @param algorithm - 哈希算法
 * @param data - 文件字节内容
 * @returns 该算法的校验和结果
 */
export async function digestBytes(
  algorithm: ChecksumAlgorithm,
  data: Uint8Array,
): Promise<ChecksumResult> {
  const bits = ALGORITHM_BITS[algorithm];
  if (algorithm === ChecksumAlgorithm.MD5) {
    return { algorithm, value: md5BytesHex(data), bits };
  }
  const digest = await crypto.subtle.digest(
    { name: algorithm },
    data.buffer as ArrayBuffer,
  );
  return { algorithm, value: bufferToHex(digest), bits };
}

/**
 * 一次性计算文件在全部四种算法下的校验和，算法顺序固定
 *
 * @param data - 文件字节内容
 * @returns 四种算法的校验和结果数组
 */
export async function computeFileChecksums(
  data: Uint8Array,
): Promise<ChecksumResult[]> {
  const algorithms = Object.values(ChecksumAlgorithm);
  return Promise.all(
    algorithms.map((algorithm) => digestBytes(algorithm, data)),
  );
}

/**
 * 归一化用户粘贴的期望值：去除全部空白并转小写，便于容忍大小写与换行差异
 *
 * @param raw - 原始期望值文本
 * @returns 归一化后的十六进制字符串
 */
export function normalizeHash(raw: string): string {
  return raw.replace(/\s+/g, '').toLowerCase();
}

/**
 * 比对期望值与实际摘要，空期望值返回 matched=null 表示不参与比对
 *
 * @param expectedRaw - 用户粘贴的期望值原文
 * @param actual - 实际计算出的小写十六进制摘要
 * @returns 比对结论
 */
export function compareChecksum(
  expectedRaw: string,
  actual: string,
): MatchResult {
  const expected = normalizeHash(expectedRaw);
  if (expected === '') {
    return { hasExpected: false, expected, actual, matched: null };
  }
  return {
    hasExpected: true,
    expected,
    actual,
    matched: expected === actual.toLowerCase(),
  };
}

/**
 * 将字节数格式化为带单位的人类可读文件大小（二进制 1024 进制）
 *
 * @param bytes - 文件字节数
 * @returns 如 "1.50 KB" 的格式化字符串
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 ? 0 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}
