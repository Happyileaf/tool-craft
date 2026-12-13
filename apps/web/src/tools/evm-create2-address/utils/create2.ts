import { keccak256 } from './keccak256';

/** 地址字节长度 */
const ADDRESS_BYTES = 20;

/** salt 字节长度 */
const SALT_BYTES = 32;

/** CREATE2 预置前缀 0xff */
const CREATE2_PREFIX = 0xff;

/** 十六进制字母（小写），EIP-55 编码时需要判断 */
const HEX_LETTERS = new Set(['a', 'b', 'c', 'd', 'e', 'f']);

export interface Create2Result {
  /** 不带 0x 前缀的小写 40 位合约地址 hex */
  address: string;
  /** 带 0x 前缀的 EIP-55 混合大小写校验和地址 */
  checksumAddress: string;
  /** initcode 的 keccak256（小写 hex） */
  initCodeHash: string;
  /** 完整 preimage（0xff ++ deployer ++ salt ++ initcodeHash）的 keccak256（小写 hex） */
  preimageHash: string;
  /** 实际参与计算的 32 字节 salt（小写 hex，便于核对补齐方式） */
  normalizedSalt: string;
}

/**
 * 把任意大小写、可含 0x 前缀的 hex 字符串解析为字节数组。
 *
 * @param hex - 输入 hex
 * @returns 字节数组
 * @throws 含非 hex 字符或奇数长度时抛错
 */
export function hexToBytes(hex: string): Uint8Array {
  const cleaned = hex.trim().replace(/^0[xX]/, '').replace(/\s+/g, '');
  if (cleaned.length === 0) {
    return new Uint8Array(0);
  }
  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(cleaned)) {
    throw new Error('十六进制格式非法：需为偶数个 0-9a-f 字符');
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** 字节数组转小写 hex（不带 0x 前缀） */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 解析 salt：支持 0x 十六进制（按 32 字节右侧对齐补齐）或十进制数字（转为 32 字节大端）。
 *
 * @param raw - 用户输入的 salt
 * @returns 固定 32 字节 salt
 */
export function parseSalt(raw: string): Uint8Array {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('请输入 salt');
  }

  // 含 0x 前缀或纯 hex 字母时按十六进制处理；否则按十进制
  const isHex = /^0[xX]/.test(trimmed) || /[a-fA-F]/.test(trimmed);
  let value: bigint;
  if (isHex) {
    const body = trimmed.replace(/^0[xX]/, '');
    if (!/^[0-9a-fA-F]+$/.test(body)) {
      throw new Error('salt 十六进制含非法字符');
    }
    value = BigInt('0x' + body);
  } else {
    if (!/^[0-9]+$/.test(trimmed)) {
      throw new Error('salt 十进制只能包含数字');
    }
    value = BigInt(trimmed);
  }

  if (value < BigInt(0)) {
    throw new Error('salt 不能为负数');
  }
  if (value >= BigInt(1) << BigInt(SALT_BYTES * 8)) {
    throw new Error('salt 超出 32 字节范围（uint256 上界）');
  }

  const bytes = new Uint8Array(SALT_BYTES);
  let remaining = value;
  for (let i = SALT_BYTES - 1; i >= 0; i -= 1) {
    bytes[i] = Number(remaining & BigInt(0xff));
    remaining >>= BigInt(8);
  }
  return bytes;
}

/**
 * 对 20 字节地址计算 EIP-55 校验和形式。
 *
 * @param addressBytes - 20 字节地址
 * @returns 带 0x 前缀的混合大小写地址
 */
export function toChecksumAddress(addressBytes: Uint8Array): string {
  const lowerHex = bytesToHex(addressBytes);
  const hash = bytesToHex(keccak256(new TextEncoder().encode(lowerHex)));
  let checksum = '0x';
  for (let i = 0; i < lowerHex.length; i += 1) {
    const char = lowerHex[i]!;
    if (HEX_LETTERS.has(char) && Number.parseInt(hash[i]!, 16) >= 8) {
      checksum += char.toUpperCase();
    } else {
      checksum += char;
    }
  }
  return checksum;
}

/**
 * 依据 EIP-1014 计算 CREATE2 确定性合约地址。
 *
 * @param deployer - 部署者地址（20 字节，可含 0x、任意大小写）
 * @param salt - 32 字节 salt（hex 或十进制）
 * @param initCode - 初始化字节码（可含 constructor 参数，hex）
 * @returns 合约地址与各中间哈希
 */
export function computeCreate2(
  deployer: string,
  salt: string,
  initCode: string,
): Create2Result {
  const deployerBytes = hexToBytes(deployer);
  if (deployerBytes.length !== ADDRESS_BYTES) {
    throw new Error(
      `deployer 地址长度非法：应为 ${ADDRESS_BYTES} 字节（40 位 hex），实际为 ${deployerBytes.length} 字节`,
    );
  }

  const saltBytes = parseSalt(salt);

  const initCodeBytes = hexToBytes(initCode);
  if (initCodeBytes.length === 0) {
    throw new Error('initcode 不能为空');
  }

  const initCodeHashBytes = keccak256(initCodeBytes);

  // preimage = 0xff ++ deployer(20) ++ salt(32) ++ keccak256(initcode)(32)，共 85 字节
  const preimage = new Uint8Array(1 + ADDRESS_BYTES + SALT_BYTES + 32);
  let cursor = 0;
  preimage[cursor] = CREATE2_PREFIX;
  cursor += 1;
  preimage.set(deployerBytes, cursor);
  cursor += ADDRESS_BYTES;
  preimage.set(saltBytes, cursor);
  cursor += SALT_BYTES;
  preimage.set(initCodeHashBytes, cursor);

  const preimageHashBytes = keccak256(preimage);
  const addressBytes = preimageHashBytes.slice(preimageHashBytes.length - ADDRESS_BYTES);

  const address = bytesToHex(addressBytes);
  return {
    address,
    checksumAddress: toChecksumAddress(addressBytes),
    initCodeHash: bytesToHex(initCodeHashBytes),
    preimageHash: bytesToHex(preimageHashBytes),
    normalizedSalt: bytesToHex(saltBytes),
  };
}
