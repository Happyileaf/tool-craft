/**
 * scrypt 密码派生函数的零依赖纯 TS 实现（RFC 7914）
 *
 * 组成：PBKDF2-HMAC-SHA256（RFC 7914 §6）→ scryptROMix（Salsa20/8 + BlockMix）
 * → 外层 PBKDF2-HMAC-SHA256 输出。另提供 PHC `$scrypt$` 字符串封装与校验。
 *
 * 性能提示：默认交互参数（N=16384, r=8, p=1）在主线程约数百毫秒，
 * 本工具将派生放入 Web Worker，避免阻塞界面。
 */

/** scrypt 输入参数 */
export interface ScryptParams {
  /** CPU/内存代价，必须是大于 1 的 2 的幂 */
  N: number;
  /** 块大小参数 */
  r: number;
  /** 并行度参数 */
  p: number;
  /** 输出密钥长度（字节） */
  keyLength: number;
}

/** scrypt 派生结果，包含盐、参数与派生密钥 */
export interface ScryptResult {
  salt: Uint8Array;
  params: ScryptParams;
  derivedKey: Uint8Array;
  /** PHC 格式字符串 `$scrypt$ln=..,r=..,p=..$salt$hash`（Base64 无填充） */
  phc: string;
}

/** 参数校验错误信息集合，合法时为空数组 */
export type ScryptErrors = string[];

// ---------- 基础工具 ----------

/** 按 RFC 4648 Base64 无填充编码（PHC 使用） */
export function base64UrlNoPadEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Base64（URL 安全，允许省略填充）解码 */
export function base64UrlNoPadDecode(text: string): Uint8Array {
  const standard = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** UTF-8 编码（TextEncoder 在浏览器与 Node 测试环境均可用） */
export function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** 字节数组转小写十六进制 */
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** 十六进制字符串转字节数组，非法输入返回 null */
export function fromHex(hex: string): Uint8Array | null {
  const trimmed = hex.trim().toLowerCase();
  if (trimmed.length % 2 !== 0 || /[^0-9a-f]/.test(trimmed)) {
    return null;
  }
  const bytes = new Uint8Array(trimmed.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** 加密安全随机字节生成 */
export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

// ---------- SHA-256 / HMAC-SHA256 / PBKDF2 ----------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

/** 单块 SHA-256 压缩，状态就地更新 */
function sha256Block(state: Uint32Array, block: Uint8Array, offset: number): void {
  const w = new Uint32Array(64);
  for (let i = 0; i < 16; i += 1) {
    const base = offset + i * 4;
    const b0 = block[base] ?? 0;
    const b1 = block[base + 1] ?? 0;
    const b2 = block[base + 2] ?? 0;
    const b3 = block[base + 3] ?? 0;
    w[i] = (b0 << 24) | (b1 << 16) | (b2 << 8) | b3;
  }
  for (let i = 16; i < 64; i += 1) {
    const w15 = w[i - 15] ?? 0;
    const w2 = w[i - 2] ?? 0;
    const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
    const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
    w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0;
  }

  let a = state[0] ?? 0;
  let b = state[1] ?? 0;
  let c = state[2] ?? 0;
  let d = state[3] ?? 0;
  let e = state[4] ?? 0;
  let f = state[5] ?? 0;
  let g = state[6] ?? 0;
  let h = state[7] ?? 0;
  for (let i = 0; i < 64; i += 1) {
    const k = SHA256_K[i] ?? 0;
    const wi = w[i] ?? 0;
    const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + s1 + ch + k + wi) >>> 0;
    const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (s0 + maj) >>> 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }

  state[0] = ((state[0] ?? 0) + a) >>> 0;
  state[1] = ((state[1] ?? 0) + b) >>> 0;
  state[2] = ((state[2] ?? 0) + c) >>> 0;
  state[3] = ((state[3] ?? 0) + d) >>> 0;
  state[4] = ((state[4] ?? 0) + e) >>> 0;
  state[5] = ((state[5] ?? 0) + f) >>> 0;
  state[6] = ((state[6] ?? 0) + g) >>> 0;
  state[7] = ((state[7] ?? 0) + h) >>> 0;
}

/** SHA-256，返回 32 字节摘要 */
export function sha256(message: Uint8Array): Uint8Array {
  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
    0x5be0cd19,
  ]);
  const bitLength = message.length * 8;
  const paddedLength = Math.ceil((message.length + 1 + 8) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    sha256Block(state, padded, offset);
  }
  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);
  for (let i = 0; i < 8; i += 1) {
    digestView.setUint32(i * 4, state[i] ?? 0);
  }
  return digest;
}

/** HMAC-SHA256（RFC 2104） */
export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  const normalizedKey = key.length > blockSize ? sha256(key) : key;
  const ipad = new Uint8Array(blockSize);
  const opad = new Uint8Array(blockSize);
  ipad.set(normalizedKey);
  opad.set(normalizedKey);
  for (let i = 0; i < blockSize; i += 1) {
    ipad[i] = (ipad[i] ?? 0) ^ 0x36;
    opad[i] = (opad[i] ?? 0) ^ 0x5c;
  }
  const inner = new Uint8Array(blockSize + message.length);
  inner.set(ipad);
  inner.set(message, blockSize);
  const innerDigest = sha256(inner);
  const outer = new Uint8Array(blockSize + 32);
  outer.set(opad);
  outer.set(innerDigest, blockSize);
  return sha256(outer);
}

/** PBKDF2-HMAC-SHA256（RFC 8018） */
export function pbkdf2HmacSha256(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLength: number,
): Uint8Array {
  const hashLength = 32;
  const blockCount = Math.ceil(keyLength / hashLength);
  const derived = new Uint8Array(blockCount * hashLength);
  for (let blockIndex = 1; blockIndex <= blockCount; blockIndex += 1) {
    const saltBlock = new Uint8Array(salt.length + 4);
    saltBlock.set(salt);
    new DataView(saltBlock.buffer).setUint32(salt.length, blockIndex);
    let u = hmacSha256(password, saltBlock);
    const t = new Uint8Array(u);
    for (let iter = 1; iter < iterations; iter += 1) {
      u = hmacSha256(password, u);
      for (let byte = 0; byte < hashLength; byte += 1) {
        t[byte] = (t[byte] ?? 0) ^ (u[byte] ?? 0);
      }
    }
    derived.set(t, (blockIndex - 1) * hashLength);
  }
  return derived.slice(0, keyLength);
}

// ---------- Salsa20/8 与 scrypt ROMix（RFC 7914 §3、§5） ----------

function rotl32(x: number, n: number): number {
  return (x << n) | (x >>> (32 - n));
}

/**
 * Salsa20 quarterround（RFC 7914 §3 公式 1–4）
 *
 * b ^= (a+d)<<<7；c ^= (b+a)<<<9；d ^= (c+b)<<<13；a ^= (d+c)<<<18
 */
function quarterRound(state: Uint32Array, a: number, b: number, c: number, d: number): void {
  const sa = () => state[a] ?? 0;
  const sb = () => state[b] ?? 0;
  const sc = () => state[c] ?? 0;
  const sd = () => state[d] ?? 0;
  state[b] = (sb() ^ rotl32((sa() + sd()) >>> 0, 7)) >>> 0;
  state[c] = (sc() ^ rotl32((sb() + sa()) >>> 0, 9)) >>> 0;
  state[d] = (sd() ^ rotl32((sc() + sb()) >>> 0, 13)) >>> 0;
  state[a] = (sa() ^ rotl32((sd() + sc()) >>> 0, 18)) >>> 0;
}

/** Salsa20/8 核心：对 64 字节块做 8 轮（4 双轮）变换，就地更新 */
function salsa208Core(input: Uint32Array, output: Uint32Array): void {
  const x = Uint32Array.from(input);
  for (let i = 0; i < 4; i += 1) {
    // 列轮（column round）
    quarterRound(x, 0, 4, 8, 12);
    quarterRound(x, 5, 9, 13, 1);
    quarterRound(x, 10, 14, 2, 6);
    quarterRound(x, 15, 3, 7, 11);
    // 行轮（row round）
    quarterRound(x, 0, 1, 2, 3);
    quarterRound(x, 5, 6, 7, 4);
    quarterRound(x, 10, 11, 8, 9);
    quarterRound(x, 15, 12, 13, 14);
  }
  for (let i = 0; i < 16; i += 1) {
    output[i] = ((x[i] ?? 0) + (input[i] ?? 0)) >>> 0;
  }
}

/** 字节块与小端 32 位字数组互转 */
function blockToWords(block: Uint8Array): Uint32Array {
  const words = new Uint32Array(block.length / 4);
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  for (let i = 0; i < words.length; i += 1) {
    words[i] = view.getUint32(i * 4, true);
  }
  return words;
}

function wordsToBlock(words: Uint32Array): Uint8Array {
  const block = new Uint8Array(words.length * 4);
  const view = new DataView(block.buffer);
  for (let i = 0; i < words.length; i += 1) {
    view.setUint32(i * 4, words[i] ?? 0, true);
  }
  return block;
}

function integerify(block: Uint8Array, r: number): number {
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  return view.getUint32((2 * r - 1) * 64, true);
}

function xorBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i += 1) {
    out[i] = (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return out;
}

/** scryptBlockMix（RFC 7914 §7），输入输出均为 128r 字节 */
function blockMix(input: Uint8Array, r: number): Uint8Array {
  const blockSize = 128 * r;
  let x: Uint8Array = input.slice(blockSize - 64);
  const b: Uint8Array[] = [];
  for (let i = 0; i < 2 * r; i += 1) {
    const block = input.slice(i * 64, (i + 1) * 64);
    const t = xorBytes(x, block);
    const outWords = new Uint32Array(16);
    salsa208Core(blockToWords(t), outWords);
    const y = wordsToBlock(outWords);
    b.push(y);
    x = y;
  }
  const output = new Uint8Array(blockSize);
  for (let i = 0; i < r; i += 1) {
    const even = b[i * 2];
    const odd = b[i * 2 + 1];
    if (even) {
      output.set(even, i * 64);
    }
    if (odd) {
      output.set(odd, blockSize / 2 + i * 64);
    }
  }
  return output;
}

/** scryptROMix（RFC 7914 §5） */
function romix(block: Uint8Array, N: number, r: number): Uint8Array {
  const v: Uint8Array[] = new Array(N);
  let current = block;
  for (let i = 0; i < N; i += 1) {
    v[i] = current;
    current = blockMix(current, r);
  }
  for (let i = 0; i < N; i += 1) {
    const j = integerify(current, r) & (N - 1);
    const candidate = v[j];
    if (!candidate) {
      throw new Error('scryptROMix 内部状态异常：查找块缺失');
    }
    current = blockMix(xorBytes(current, candidate), r);
  }
  return current;
}

// ---------- 参数校验与 scrypt 主流程 ----------

/** RFC 7914 §6 规定的参数上限 */
export const SCRYPT_LIMITS = {
  maxN: 0x40000000,
  maxR: 255,
  maxPLimitBase: 0x3fffffff,
  minKeyLength: 1,
  maxKeyLength: 1073741824,
  minSaltLength: 0,
  maxSaltLength: 1024,
} as const;

/** 校验 scrypt 参数，返回错误信息数组 */
export function validateScryptParams(
  params: ScryptParams,
  saltLength: number,
): ScryptErrors {
  const errors: string[] = [];
  const { N, r, p, keyLength } = params;
  if (!Number.isInteger(N) || N <= 1 || (N & (N - 1)) !== 0) {
    errors.push('N 必须是大于 1 的 2 的幂');
  }
  if (N > SCRYPT_LIMITS.maxN) {
    errors.push(`N 不能超过 ${SCRYPT_LIMITS.maxN}`);
  }
  if (!Number.isInteger(r) || r < 1 || r > SCRYPT_LIMITS.maxR) {
    errors.push(`r 必须是 1–${SCRYPT_LIMITS.maxR} 的整数`);
  }
  const pLimit = Math.floor(SCRYPT_LIMITS.maxPLimitBase / r);
  if (!Number.isInteger(p) || p < 1 || p > pLimit) {
    errors.push(`p 必须是 1–${pLimit} 的整数（受 r 约束）`);
  }
  if (128 * r * p > SCRYPT_LIMITS.maxPLimitBase) {
    errors.push('128·r·p 超过 RFC 7914 内存上限 2^30−1');
  }
  if (!Number.isInteger(keyLength) || keyLength < SCRYPT_LIMITS.minKeyLength || keyLength > SCRYPT_LIMITS.maxKeyLength) {
    errors.push(`keyLength 必须在 ${SCRYPT_LIMITS.minKeyLength}–${SCRYPT_LIMITS.maxKeyLength} 字节之间`);
  }
  if (saltLength > SCRYPT_LIMITS.maxSaltLength) {
    errors.push(`盐长度不能超过 ${SCRYPT_LIMITS.maxSaltLength} 字节`);
  }
  return errors;
}

/**
 * scrypt 主函数（RFC 7914 §6）
 *
 * @param password - 密码字节（通常为 UTF-8）
 * @param salt - 盐字节
 * @param params - N/r/p/keyLength
 * @returns 派生密钥字节
 */
export function scrypt(password: Uint8Array, salt: Uint8Array, params: ScryptParams): Uint8Array {
  const errors = validateScryptParams(params, salt.length);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  const { N, r, p, keyLength } = params;
  const blockSize = 128 * r;
  const b = pbkdf2HmacSha256(password, salt, 1, blockSize * p);
  const mixed = new Uint8Array(blockSize * p);
  for (let i = 0; i < p; i += 1) {
    const block = b.slice(i * blockSize, (i + 1) * blockSize);
    mixed.set(romix(block, N, r), i * blockSize);
  }
  return pbkdf2HmacSha256(password, mixed, 1, keyLength);
}

/**
 * 生成 scrypt 哈希并封装为 PHC 字符串
 *
 * @param password - 明文密码
 * @param salt - 盐字节（建议 16 字节随机）
 * @param params - N/r/p/keyLength
 */
export function hashScrypt(password: string, salt: Uint8Array, params: ScryptParams): ScryptResult {
  const passwordBytes = utf8Encode(password);
  const derivedKey = scrypt(passwordBytes, salt, params);
  const ln = Math.log2(params.N);
  const phc = [
    '$scrypt$',
    `ln=${ln},r=${params.r},p=${params.p}`,
    '$',
    base64UrlNoPadEncode(salt),
    '$',
    base64UrlNoPadEncode(derivedKey),
  ].join('');
  return { salt, params, derivedKey, phc };
}

/** PHC 解析结果 */
export interface ParsedPhc {
  params: ScryptParams;
  salt: Uint8Array;
  hash: Uint8Array;
}

/** 解析 PHC `$scrypt$` 字符串，格式非法时返回错误信息 */
export function parsePhc(phc: string): { value: ParsedPhc | null; error: string | null } {
  const parts = phc.split('$');
  // 首字符为 $，因此 parts[0] 为空串
  if (parts.length !== 5 || parts[1] !== 'scrypt' || parts[2] === '' || parts[3] === '' || parts[4] === '') {
    return { value: null, error: 'PHC 字符串格式应为 $scrypt$ln=..,r=..,p=..$salt$hash' };
  }
  const paramMap = new Map<string, number>();
  const paramSegment = parts[2] ?? '';
  for (const segment of paramSegment.split(',')) {
    const [key, rawValue] = segment.split('=');
    const num = Number(rawValue);
    if (!key || !Number.isInteger(num)) {
      return { value: null, error: `参数段无法解析: ${segment}` };
    }
    paramMap.set(key, num);
  }
  const ln = paramMap.get('ln');
  const r = paramMap.get('r');
  const p = paramMap.get('p');
  if (ln === undefined || r === undefined || p === undefined) {
    return { value: null, error: 'PHC 参数必须包含 ln、r、p' };
  }
  if (ln < 1 || ln > 31) {
    return { value: null, error: 'ln=log2(N) 必须在 1–31 之间' };
  }
  let salt: Uint8Array;
  let hash: Uint8Array;
  try {
    salt = base64UrlNoPadDecode(parts[3] ?? '');
    hash = base64UrlNoPadDecode(parts[4] ?? '');
  } catch {
    return { value: null, error: '盐或哈希的 Base64 编码非法' };
  }
  return {
    value: {
      params: { N: 2 ** ln, r, p, keyLength: hash.length },
      salt,
      hash,
    },
    error: null,
  };
}

/** 恒定时间字节比较，避免计时侧信道 */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/**
 * 校验明文密码与 PHC 哈希是否匹配
 *
 * @param password - 待校验明文密码
 * @param phc - 此前生成的 PHC 字符串
 */
export function verifyScrypt(password: string, phc: string): { valid: boolean; error: string | null } {
  const parsed = parsePhc(phc);
  if (!parsed.value || parsed.error) {
    return { valid: false, error: parsed.error };
  }
  const { params, salt, hash } = parsed.value;
  const paramErrors = validateScryptParams(params, salt.length);
  if (paramErrors.length > 0) {
    return { valid: false, error: paramErrors[0] ?? null };
  }
  const candidate = scrypt(utf8Encode(password), salt, params);
  return { valid: timingSafeEqual(candidate, hash), error: null };
}

/** 交互场景默认参数（RFC 7914 推荐交互式登录档位的轻量版，兼顾浏览器耗时） */
export const DEFAULT_PARAMS: ScryptParams = { N: 16384, r: 8, p: 1, keyLength: 32 };

/** 可选参数预设 */
export const PARAM_PRESETS: ReadonlyArray<{ name: string; params: ScryptParams }> = [
  { name: '轻量（N=2^14，交互测试）', params: { N: 16384, r: 8, p: 1, keyLength: 32 } },
  { name: '标准（N=2^15，r=8，p=1）', params: { N: 32768, r: 8, p: 1, keyLength: 32 } },
  { name: 'RFC 测试档（N=2^10，快速验证）', params: { N: 1024, r: 8, p: 1, keyLength: 64 } },
];
