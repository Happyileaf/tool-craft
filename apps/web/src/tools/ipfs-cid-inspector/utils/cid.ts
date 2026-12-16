/**
 * CID 纯字节解析与 multibase 编解码。
 *
 * 支持 CIDv0（隐式 base58btc 的 dag-pb SHA-256 multihash）以及
 * base32lower / base32upper / base58btc / base16lower / base16upper 的 CIDv1。
 * 不访问网络，也不根据 digest 声称验证了任何内容。
 */

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE32_LOWER = "abcdefghijklmnopqrstuvwxyz234567";
const BASE32_UPPER = BASE32_LOWER.toUpperCase();

const BIGINT_ZERO = BigInt(0);
const BIGINT_ONE = BigInt(1);
const BIGINT_EIGHT = BigInt(8);
const BIGINT_SEVEN = BigInt(7);
const BIGINT_58 = BigInt(58);
const BIGINT_0X80 = BigInt(0x80);
const UINT64_MAX = (BIGINT_ONE << BigInt(64)) - BIGINT_ONE;
const DAG_PB_CODE = BigInt(0x70);
const SHA2_256_CODE = BigInt(0x12);

export const CONTENT_CODECS: Record<string, string> = {
  0x55: "raw",
  0x70: "dag-pb",
  0x71: "dag-cbor",
  0x0129: "dag-json",
};

export const MULTIHASH_CODES: Record<string, string> = {
  0x00: "identity",
  0x12: "sha2-256",
  0x13: "sha2-512",
  0xb220: "blake2b-256",
};

export const V1_BASES = [
  { prefix: "b", name: "base32lower" },
  { prefix: "B", name: "base32upper" },
  { prefix: "z", name: "base58btc" },
  { prefix: "f", name: "base16lower" },
  { prefix: "F", name: "base16upper" },
] as const;

export type V1BaseName = (typeof V1_BASES)[number]["name"];
export type V1BasePrefix = (typeof V1_BASES)[number]["prefix"];
export type MultibaseName = V1BaseName | "base58btc";

export interface MultibaseInfo {
  /** 显式 multibase 前缀；CIDv0 没有显式前缀，因此为 null */
  prefix: V1BasePrefix | null;
  name: MultibaseName;
  /** CIDv0 使用隐式 base58btc */
  implicit: boolean;
}

export interface CodeInfo {
  code: bigint;
  name: string;
  known: boolean;
}

export interface MultihashInfo extends CodeInfo {
  /** varint 中声明的 digest 字节数 */
  length: number;
  digest: Uint8Array;
  digestHex: string;
  /** 包含 hash code、长度与 digest 的完整 multihash 字节 */
  bytes: Uint8Array;
}

export interface ParsedCid {
  version: 0 | 1;
  multibase: MultibaseInfo;
  /** CIDv1 为去掉 multibase 前缀的字节；CIDv0 为原始 multihash 字节 */
  bytes: Uint8Array;
  codec: CodeInfo;
  multihash: MultihashInfo;
}

export interface CidParseResult {
  cid: ParsedCid | null;
  error: string | null;
}

export interface VarIntReadResult {
  value: bigint;
  /** 本次读取消费的字节数 */
  bytesRead: number;
}

function fail(message: string): never {
  throw new Error(message);
}

export function formatCode(value: bigint): string {
  const hex = value.toString(16);
  const width = Math.max(2, Math.ceil(hex.length / 2) * 2);
  return `0x${hex.padStart(width, "0")}`;
}

function codeInfo(value: bigint, names: Record<string, string>): CodeInfo {
  const name = names[value.toString()];
  return {
    code: value,
    name: name ?? `code ${formatCode(value)}`,
    known: name !== undefined,
  };
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function hexToBytes(input: string): Uint8Array {
  if (!/^[0-9a-fA-F]*$/.test(input)) {
    fail("十六进制只能包含 0-9、a-f、A-F");
  }
  if (input.length % 2 !== 0) {
    fail(`十六进制字符数必须为偶数，实际为 ${input.length}`);
  }
  const bytes = new Uint8Array(input.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(input.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** 编码无符号 LEB128 varint，接受 uint64 范围内的非负整数。 */
export function encodeVarInt(value: bigint | number): Uint8Array {
  const number = typeof value === "number" ? BigInt(value) : value;
  if (number < BIGINT_ZERO) {
    fail("VarInt 不能为负数");
  }
  if (number > UINT64_MAX) {
    fail("VarInt 超出 uint64 范围（最大 2^64-1）");
  }

  const output: number[] = [];
  let remaining = number;
  while (remaining >= BIGINT_0X80) {
    output.push(Number(remaining & BigInt(0x7f)) | 0x80);
    remaining >>= BIGINT_SEVEN;
  }
  output.push(Number(remaining));
  return Uint8Array.from(output);
}

/** 从指定偏移读取规范编码的无符号 varint，最多允许 10 字节。 */
export function decodeVarInt(bytes: Uint8Array, offset = 0): VarIntReadResult {
  if (offset === bytes.length) {
    fail(`VarInt 在字节偏移 ${offset} 处截断：缺少后续字节`);
  }
  if (offset < 0 || offset > bytes.length) {
    fail("VarInt 读取位置超出字节范围");
  }

  let value = BIGINT_ZERO;
  for (let index = 0; index < 10; index += 1) {
    const position = offset + index;
    if (position >= bytes.length) {
      fail(`VarInt 在字节偏移 ${offset} 处截断：续位仍为 1，但已没有后续字节`);
    }

    const byte = bytes[position] as number;
    const payload = byte & 0x7f;
    if (index === 9 && (byte & 0x80) !== 0) {
      fail("VarInt 超过 10 字节或超出 uint64 范围");
    }
    if (index === 9 && (payload & 0x7e) !== 0) {
      fail("VarInt 超出 uint64 范围：第 10 字节只能使用最低 1 位");
    }

    value |= BigInt(payload) << BigInt(index * 7);
    if ((byte & 0x80) === 0) {
      if (index > 0 && payload === 0) {
        fail(`VarInt 编码不规范：偏移 ${offset} 处存在可省略的前导零字节`);
      }
      return { value, bytesRead: index + 1 };
    }
  }

  return fail("VarInt 超过 10 字节或超出 uint64 范围");
}

/** RFC 4648 Base32，无 padding；字母表由大小写变体决定。 */
export function encodeBase32(
  bytes: Uint8Array,
  variant: "lower" | "upper" = "lower",
): string {
  const alphabet = variant === "upper" ? BASE32_UPPER : BASE32_LOWER;
  let output = "";
  let buffer = 0;
  let bits = 0;

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(buffer >> bits) & 31];
      buffer &= (1 << bits) - 1;
    }
  }
  if (bits > 0) {
    output += alphabet[(buffer << (5 - bits)) & 31];
  }
  return output;
}

/** 解码无 padding Base32；指定变体时拒绝另一大小写及混合大小写。 */
export function decodeBase32(
  input: string,
  variant?: "lower" | "upper",
): Uint8Array {
  if (input.length === 0) {
    fail("Base32 数据为空");
  }

  const chars = Array.from(input);
  const alphabet =
    variant === "lower"
      ? BASE32_LOWER
      : variant === "upper"
        ? BASE32_UPPER
        : BASE32_UPPER;

  chars.forEach((char, index) => {
    if (char === "=") {
      fail(`不支持 Base32 padding “=”（位置 ${index + 1}）；CID 不使用填充`);
    }
    const valid = variant
      ? alphabet.includes(char)
      : BASE32_UPPER.includes(char.toUpperCase());
    if (!valid) {
      const expected =
        variant === "lower"
          ? "小写 a-z2-7"
          : variant === "upper"
            ? "大写 A-Z2-7"
            : "A-Z2-7";
      fail(`非法 Base32 字符 “${char}”（位置 ${index + 1}），应为${expected}`);
    }
  });

  const remainder = chars.length % 8;
  if (remainder === 1 || remainder === 3 || remainder === 6) {
    fail(
      `Base32 长度非法：${chars.length} 个字符不能组成完整字节（末尾长度 ${remainder}）`,
    );
  }

  const output: number[] = [];
  let buffer = 0;
  let bits = 0;

  chars.forEach((char) => {
    const value = alphabet.indexOf(variant ? char : char.toUpperCase());
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  });

  if (bits > 0 && buffer !== 0) {
    fail("Base32 末尾存在非零填充位，字符可能已损坏或不是规范编码");
  }
  return Uint8Array.from(output);
}

export function encodeBase58Btc(bytes: Uint8Array): string {
  let leadingZeros = 0;
  while (leadingZeros < bytes.length && bytes[leadingZeros] === 0) {
    leadingZeros += 1;
  }

  let value = BIGINT_ZERO;
  for (const byte of bytes) {
    value = (value << BIGINT_EIGHT) | BigInt(byte);
  }

  let encoded = "";
  while (value > BIGINT_ZERO) {
    const remainder = Number(value % BIGINT_58);
    value /= BIGINT_58;
    encoded = BASE58_ALPHABET[remainder] + encoded;
  }
  return "1".repeat(leadingZeros) + encoded;
}

export function decodeBase58Btc(input: string): Uint8Array {
  if (input.length === 0) {
    fail("Base58BTC 数据为空");
  }

  const chars = Array.from(input);
  let value = BIGINT_ZERO;
  chars.forEach((char, index) => {
    const digit = BASE58_ALPHABET.indexOf(char);
    if (digit === -1) {
      fail(
        `非法 Base58BTC 字符 “${char}”（位置 ${index + 1}）；不能包含 0、O、I、l 或空白`,
      );
    }
    value = value * BIGINT_58 + BigInt(digit);
  });

  let leadingOnes = 0;
  while (leadingOnes < chars.length && chars[leadingOnes] === "1") {
    leadingOnes += 1;
  }

  const tail: number[] = [];
  while (value > BIGINT_ZERO) {
    tail.push(Number(value & BigInt(0xff)));
    value >>= BIGINT_EIGHT;
  }

  const bytes = new Uint8Array(leadingOnes + tail.length);
  tail.forEach((byte, index) => {
    bytes[leadingOnes + tail.length - 1 - index] = byte;
  });
  return bytes;
}

function baseInfo(
  prefix: MultibaseInfo["prefix"],
  name: MultibaseName,
  implicit = false,
): MultibaseInfo {
  return { prefix, name, implicit };
}

function parseMultihash(bytes: Uint8Array, offset: number): MultihashInfo {
  const codeResult = decodeVarInt(bytes, offset);
  const lengthOffset = offset + codeResult.bytesRead;
  const lengthResult = decodeVarInt(bytes, lengthOffset);
  const digestOffset = lengthOffset + lengthResult.bytesRead;
  const declaredLength = lengthResult.value;
  const remaining = bytes.length - digestOffset;

  if (declaredLength > BigInt(Number.MAX_SAFE_INTEGER)) {
    fail(`multihash 长度 ${declaredLength.toString()} 超出当前工具可处理范围`);
  }
  if (declaredLength > BigInt(remaining)) {
    fail(
      `multihash 长度不匹配：声明 digest 为 ${declaredLength.toString()} 字节，但只剩 ${remaining} 字节（数据被截断）`,
    );
  }
  if (declaredLength !== BigInt(remaining)) {
    fail(
      `multihash 长度不匹配：声明 digest 为 ${declaredLength.toString()} 字节，实际为 ${remaining} 字节`,
    );
  }

  const length = Number(declaredLength);
  const code = codeInfo(codeResult.value, MULTIHASH_CODES);
  const digest = bytes.slice(digestOffset, digestOffset + length);
  return {
    ...code,
    length,
    digest,
    digestHex: bytesToHex(digest),
    bytes: bytes.slice(offset, digestOffset + length),
  };
}

function parseV0(input: string): ParsedCid {
  if (input.length !== 46) {
    fail(
      `CIDv0 长度必须为 46 个字符（Qm + 44 位 Base58BTC），实际为 ${input.length} 个字符`,
    );
  }

  const bytes = decodeBase58Btc(input);
  if (bytes.length !== 34) {
    fail(`CIDv0 解码后必须为 34 字节，实际为 ${bytes.length} 字节`);
  }

  const multihash = parseMultihash(bytes, 0);
  if (multihash.code !== SHA2_256_CODE || multihash.length !== 32) {
    fail(
      `CIDv0 要求 sha2-256 (0x12) 且 digest 为 32 字节；当前为 ${multihash.name}、长度 ${multihash.length}`,
    );
  }

  return {
    version: 0,
    multibase: baseInfo(null, "base58btc", true),
    bytes,
    codec: { code: DAG_PB_CODE, name: "dag-pb", known: true },
    multihash,
  };
}

function decodeV1Body(prefix: V1BasePrefix, body: string): Uint8Array {
  if (body.length === 0) {
    fail(`multibase 前缀 “${prefix}” 后缺少 CID 数据`);
  }

  switch (prefix) {
    case "b":
      return decodeBase32(body, "lower");
    case "B":
      return decodeBase32(body, "upper");
    case "z":
      return decodeBase58Btc(body);
    case "f":
    case "F": {
      if (prefix === "f" && /[A-F]/.test(body)) {
        fail("base16lower (f) 只允许小写十六进制；大写请使用 F 前缀");
      }
      if (prefix === "F" && /[a-f]/.test(body)) {
        fail("base16upper (F) 只允许大写十六进制；小写请使用 f 前缀");
      }
      try {
        return hexToBytes(body);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        fail(
          `base16${prefix === "f" ? "lower" : "upper"} 解码失败：${message}`,
        );
      }
    }
  }
}

function parseV1(input: string, prefix: V1BasePrefix): ParsedCid {
  const bytes = decodeV1Body(prefix, input.slice(1));
  const versionResult = decodeVarInt(bytes, 0);
  if (versionResult.value !== BIGINT_ONE) {
    if (versionResult.value === BIGINT_ZERO) {
      fail(
        "原始字节中的 CID 版本为 0；CIDv0 应是 Qm 开头的 46 字符 Base58BTC 字符串，不能携带 00 版本前缀",
      );
    }
    fail(
      `不支持的 CID 版本：${versionResult.value.toString()}；本工具支持 CIDv0 与 CIDv1`,
    );
  }

  const codecOffset = versionResult.bytesRead;
  const codecResult = decodeVarInt(bytes, codecOffset);
  const multihashOffset = codecOffset + codecResult.bytesRead;
  if (multihashOffset >= bytes.length) {
    fail("CID 在 content codec 后缺少 multihash");
  }

  const codec = codeInfo(codecResult.value, CONTENT_CODECS);
  const multihash = parseMultihash(bytes, multihashOffset);
  const expectedEnd = multihashOffset + multihash.bytes.length;
  if (expectedEnd !== bytes.length) {
    fail(`CID 含有无法解释的尾部字节（偏移 ${expectedEnd} 之后）`);
  }

  const name = V1_BASES.find((item) => item.prefix === prefix)?.name;
  if (!name) {
    return fail(`未知 multibase 前缀：${prefix}`);
  }

  return {
    version: 1,
    multibase: baseInfo(prefix, name),
    bytes,
    codec,
    multihash,
  };
}

/** 解析并完整消费一个 CID；所有格式错误都会转换为具体中文说明。 */
export function parseCid(input: string): CidParseResult {
  const text = input.trim();
  if (text.length === 0) {
    return { cid: null, error: "请输入 CID 字符串（不能为空）" };
  }

  try {
    if (text.startsWith("Qm")) {
      return { cid: parseV0(text), error: null };
    }

    const prefix = Array.from(text)[0] as string;
    if (!V1_BASES.some((item) => item.prefix === prefix)) {
      return {
        cid: null,
        error: `不支持或无法识别的 multibase 前缀 “${prefix}”；CIDv1 支持 b、B、z、f、F，CIDv0 为 Qm 开头`,
      };
    }
    return { cid: parseV1(text, prefix as V1BasePrefix), error: null };
  } catch (error) {
    return {
      cid: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** 返回无 multibase 前缀的原始 CID 字节；CIDv0 返回其原始 multihash。 */
export function normalizeCidBytes(input: string): Uint8Array {
  const result = parseCid(input);
  if (!result.cid) {
    fail(result.error ?? "CID 解析失败");
  }
  return result.cid.bytes;
}

/** 生成 CIDv1 的无 multibase 前缀字节；合法 CIDv0 会补上 01 70。 */
export function toV1Bytes(cid: ParsedCid): Uint8Array {
  if (cid.version === 1) {
    return cid.bytes;
  }
  const bytes = new Uint8Array(2 + cid.bytes.length);
  bytes.set([0x01, 0x70], 0);
  bytes.set(cid.bytes, 2);
  return bytes;
}

export function encodeV1Base(cid: ParsedCid, name: V1BaseName): string {
  const bytes = toV1Bytes(cid);
  const prefix = V1_BASES.find((item) => item.name === name)?.prefix;
  if (!prefix) {
    fail(`不支持的 CIDv1 multibase：${name}`);
  }

  switch (name) {
    case "base32lower":
      return prefix + encodeBase32(bytes, "lower");
    case "base32upper":
      return prefix + encodeBase32(bytes, "upper");
    case "base58btc":
      return prefix + encodeBase58Btc(bytes);
    case "base16lower":
      return prefix + bytesToHex(bytes);
    case "base16upper":
      return prefix + bytesToHex(bytes).toUpperCase();
  }
}

/** CIDv1 转 CIDv0 仅适用于 dag-pb + sha2-256/32；否则返回全部不满足的原因。 */
export function toV0(cid: ParsedCid): {
  value: string | null;
  error: string | null;
} {
  if (cid.version === 0) {
    return { value: encodeBase58Btc(cid.bytes), error: null };
  }

  const reasons: string[] = [];
  if (cid.codec.code !== DAG_PB_CODE) {
    reasons.push(
      `content codec 必须为 dag-pb (0x70)，当前为 ${cid.codec.name} (${formatCode(cid.codec.code)})`,
    );
  }
  if (cid.multihash.code !== SHA2_256_CODE) {
    reasons.push(
      `multihash 必须为 sha2-256 (0x12)，当前为 ${cid.multihash.name} (${formatCode(cid.multihash.code)})`,
    );
  }
  if (cid.multihash.length !== 32) {
    reasons.push(
      `digest 长度必须为 32 字节，当前为 ${cid.multihash.length} 字节`,
    );
  }

  if (reasons.length > 0) {
    return {
      value: null,
      error: `无法转换为 CIDv0：${reasons.join("；")}`,
    };
  }
  return { value: encodeBase58Btc(cid.multihash.bytes), error: null };
}
