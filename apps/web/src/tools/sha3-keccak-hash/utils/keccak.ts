/**
 * Keccak-f[1600] 置换与 FIPS 202 海绵构造，零依赖纯函数实现。
 * 同时支持 NIST 标准化的 SHA-3（domain suffix 0x06）与以太坊使用的
 * 原始 Keccak（domain suffix 0x01），各提供 224/256/384/512 四种输出长度。
 * 全部运算使用 BigInt 处理 64 位 lane，逻辑直接对应 FIPS 202 伪代码。
 * 为兼容项目 ES2017 编译目标，全部 BigInt 均以 BigInt(...) 构造，不使用 bigint 字面量。
 */

/** Keccak-f[1600] 轮常数（FIPS 202 表 2，以十六进制字符串构造以规避 ES2017 字面量限制） */
const ROUND_CONSTANTS: bigint[] = [
  BigInt('0x0000000000000001'),
  BigInt('0x0000000000008082'),
  BigInt('0x800000000000808a'),
  BigInt('0x8000000080008000'),
  BigInt('0x000000000000808b'),
  BigInt('0x0000000080000001'),
  BigInt('0x8000000080008081'),
  BigInt('0x8000000000008009'),
  BigInt('0x000000000000008a'),
  BigInt('0x0000000000000088'),
  BigInt('0x0000000080008009'),
  BigInt('0x000000008000000a'),
  BigInt('0x000000008000808b'),
  BigInt('0x800000000000008b'),
  BigInt('0x8000000000008089'),
  BigInt('0x8000000000008003'),
  BigInt('0x8000000000008002'),
  BigInt('0x8000000000000080'),
  BigInt('0x000000000000800a'),
  BigInt('0x800000008000000a'),
  BigInt('0x8000000080008081'),
  BigInt('0x8000000000008080'),
  BigInt('0x0000000080000001'),
  BigInt('0x8000000080008008'),
];

/** 64 位掩码，保证 BigInt 运算始终回绕在 2^64 内 */
const MASK64 = BigInt('0xffffffffffffffff');

/** BigInt 形式的常量，供循环移位与按位与复用 */
const ONE = BigInt(1);
const SIXTY_FOUR = BigInt(64);
const BYTE_MASK = BigInt('0xff');

/** 24 轮 Keccak-f[1600] 置换，state 为 5×5 的 BigInt lane 数组 */
function keccakF(state: bigint[]): bigint[] {
  const rot = (value: bigint, offset: bigint): bigint =>
    ((value << offset) | (value >> (SIXTY_FOUR - offset))) & MASK64;

  for (let round = 0; round < 24; round += 1) {
    // θ 步
    const c = new Array<bigint>(5);
    for (let x = 0; x < 5; x += 1) {
      c[x] =
        state[x]! ^ state[x + 5]! ^ state[x + 10]! ^ state[x + 15]! ^ state[x + 20]!;
    }
    const d = new Array<bigint>(5);
    for (let x = 0; x < 5; x += 1) {
      d[x] = c[(x + 4) % 5]! ^ rot(c[(x + 1) % 5]!, ONE);
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        state[x + 5 * y]! ^= d[x]!;
      }
    }

    // ρ 与 π 步：旋转并置换 lane 位置
    let x = 1;
    let y = 0;
    let current = state[1]!;
    for (let t = 0; t < 24; t += 1) {
      const newY = (2 * x + 3 * y) % 5;
      const newX = y;
      const offset = BigInt(((t + 1) * (t + 2)) / 2) % SIXTY_FOUR;
      const temp = state[newX + 5 * newY]!;
      state[newX + 5 * newY] = rot(current, offset);
      current = temp;
      x = newX;
      y = newY;
    }

    // χ 步
    for (let row = 0; row < 5; row += 1) {
      const lane = new Array<bigint>(5);
      for (let col = 0; col < 5; col += 1) {
        lane[col] = state[col + 5 * row]!;
      }
      for (let col = 0; col < 5; col += 1) {
        state[col + 5 * row] =
          lane[col]! ^ ((~lane[(col + 1) % 5]! & lane[(col + 2) % 5]!) & MASK64);
      }
    }

    // ι 步
    state[0]! ^= ROUND_CONSTANTS[round]!;
  }
  return state;
}

/**
 * 海绵构造（sponge）：吸收输入字节并挤出指定长度摘要。
 *
 * @param message - 输入字节数组
 * @param rateBytes - 速率 r（字节），= (1600 - 2*安全强度) / 8
 * @param suffix - 域分隔后缀（SHA-3 为 0x06，原始 Keccak 为 0x01）
 * @param outputBytes - 摘要输出字节数
 * @returns 摘要字节数组
 */
function sponge(
  message: Uint8Array,
  rateBytes: number,
  suffix: number,
  outputBytes: number,
): Uint8Array {
  const state = new Array<bigint>(25).fill(BigInt(0));

  // 填充：pad10*1，并写入域分隔位
  const padded = padMessage(message, rateBytes, suffix);

  // 吸收阶段：按 rate 分块异或进 state
  for (let blockStart = 0; blockStart < padded.length; blockStart += rateBytes) {
    for (let i = 0; i < rateBytes; i += 1) {
      const laneIndex = Math.floor(i / 8);
      const byteIndex = i % 8;
      state[laneIndex]! ^= BigInt(padded[blockStart + i]!) << BigInt(byteIndex * 8);
    }
    keccakF(state);
  }

  // 挤出阶段：从 state 前缀连续取字节，不足再做置换
  const output: number[] = [];
  while (output.length < outputBytes) {
    for (let i = 0; i < rateBytes && output.length < outputBytes; i += 1) {
      const laneIndex = Math.floor(i / 8);
      const byteIndex = i % 8;
      output.push(Number((state[laneIndex]! >> BigInt(byteIndex * 8)) & BYTE_MASK));
    }
    if (output.length < outputBytes) {
      keccakF(state);
    }
  }
  return Uint8Array.from(output);
}

/**
 * 海绵填充：在消息后追加域分隔后缀与 pad10*1，使总长度为 rate 的整数倍。
 */
function padMessage(message: Uint8Array, rateBytes: number, suffix: number): Uint8Array {
  const capacity = rateBytes - (message.length % rateBytes);
  const padded = new Uint8Array(message.length + capacity);
  padded.set(message);
  // 域分隔后缀占据填充首字节低位，pad10*1 的首个 1 与其合并
  padded[message.length] = suffix;
  padded[padded.length - 1] = padded[padded.length - 1]! | 0x80;
  return padded;
}

/** 字节数组转小写十六进制字符串 */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** 支持的算法变体 */
export type KeccakVariant = 'sha3' | 'keccak';

/** 支持的输出位宽 */
export type KeccakBits = 224 | 256 | 384 | 512;

/**
 * 计算原始字节序列的 SHA-3 或原始 Keccak 摘要。
 *
 * @param input - 输入字节数组
 * @param bits - 输出位宽 224/256/384/512
 * @param variant - `sha3`（FIPS 202，后缀 0x06）或 `keccak`（原始，后缀 0x01）
 * @returns 小写十六进制摘要
 */
export function keccakHashBytes(
  input: Uint8Array,
  bits: KeccakBits,
  variant: KeccakVariant,
): string {
  const outputBytes = bits / 8;
  const rateBytes = (1600 - bits * 2) / 8;
  const suffix = variant === 'sha3' ? 0x06 : 0x01;
  const digest = sponge(input, rateBytes, suffix, outputBytes);
  return bytesToHex(digest);
}

/**
 * 计算 SHA-3 或原始 Keccak 摘要。
 *
 * @param message - 输入字符串（按 UTF-8 编码）
 * @param bits - 输出位宽 224/256/384/512
 * @param variant - `sha3`（FIPS 202，后缀 0x06）或 `keccak`（原始，后缀 0x01）
 * @returns 小写十六进制摘要
 */
export function keccakHash(
  message: string,
  bits: KeccakBits,
  variant: KeccakVariant,
): string {
  const input = new TextEncoder().encode(message);
  return keccakHashBytes(input, bits, variant);
}
