import { describe, it, expect } from 'vitest';
import {
  computeCreate2,
  hexToBytes,
  bytesToHex,
  parseSalt,
  toChecksumAddress,
} from './create2';

const ZERO_ADDRESS = '0x' + '0'.repeat(40);
const ZERO_SALT = '0x' + '0'.repeat(64);

/**
 * EIP-1014 官方示例向量（已用独立 keccak256 实现复算确认）。
 * 地址断言用小写形式，避免与 EIP-55 大小写展示耦合。
 */
describe('CREATE2 地址推导（EIP-1014 官方向量）', () => {
  it('例 0：零地址 + 零 salt + initcode 0x00', () => {
    const result = computeCreate2(ZERO_ADDRESS, ZERO_SALT, '0x00');
    expect(result.address).toBe('4d1a2e2bb4f88f0250f26ffff098b0b30b26bf38');
    expect(result.checksumAddress).toBe(
      '0x4D1A2e2bB4F88F0250f26Ffff098B0b30B26BF38',
    );
  });

  it('例 1：零地址 + 零 salt + initcode 0xdeadbeef', () => {
    const result = computeCreate2(ZERO_ADDRESS, ZERO_SALT, '0xdeadbeef');
    expect(result.address).toBe('70f2b2914a2a4b783faefb75f459a580616fcb5e');
    expect(result.checksumAddress).toBe(
      '0x70f2b2914A2a4b783FaEFb75f459A580616Fcb5e',
    );
  });

  it('确定性：相同输入两次结果一致，输出恰为 20 字节', () => {
    const a = computeCreate2(
      '0x' + 'ab'.repeat(20),
      '0x' + '01'.repeat(32),
      '0x60806040',
    );
    const b = computeCreate2(
      '0x' + 'ab'.repeat(20),
      '0x' + '01'.repeat(32),
      '0x60806040',
    );
    expect(a.address).toBe(b.address);
    expect(a.address).toHaveLength(40);
  });

  it('deployer 大小写不影响结果', () => {
    const lower = computeCreate2('0x' + 'ab'.repeat(20), ZERO_SALT, '0x00');
    const upper = computeCreate2('0x' + 'AB'.repeat(20), ZERO_SALT, '0x00');
    expect(lower.address).toBe(upper.address);
  });
});

describe('salt 解析', () => {
  it('十六进制 salt 右侧对齐补齐到 32 字节', () => {
    const bytes = parseSalt('0xcafe');
    expect(bytes).toHaveLength(32);
    expect(bytesToHex(bytes)).toBe('0'.repeat(60) + 'cafe');
  });

  it('十进制 salt 按 uint256 大端编码', () => {
    const bytes = parseSalt('123');
    expect(bytes).toHaveLength(32);
    // 123 = 0x7b，落在最后一个字节
    expect(bytes[31]).toBe(0x7b);
    expect(bytes.slice(0, 31).every((v) => v === 0)).toBe(true);
  });

  it('零 salt 两种写法等价', () => {
    expect(bytesToHex(parseSalt('0'))).toBe('0'.repeat(64));
    expect(bytesToHex(parseSalt(ZERO_SALT))).toBe('0'.repeat(64));
  });

  it('超过 32 字节范围抛错', () => {
    const tooBig = '0x' + 'f'.repeat(64); // 2^256 - 1 实际合法，再加一位越界
    expect(() => parseSalt('0x1' + '0'.repeat(64))).toThrow('32 字节');
    expect(tooBig.length).toBe(66);
  });

  it('空 salt 抛错', () => {
    expect(() => parseSalt('   ')).toThrow('salt');
  });
});

describe('EIP-55 校验和输出', () => {
  it('对例 0 地址生成正确的混合大小写', () => {
    const result = computeCreate2(ZERO_ADDRESS, ZERO_SALT, '0x00');
    // 校验和地址转回小写应等于原始地址
    expect(result.checksumAddress.toLowerCase().slice(2)).toBe(result.address);
    expect(result.checksumAddress.startsWith('0x')).toBe(true);
  });

  it('toChecksumAddress 对全零地址保持全小写数字', () => {
    expect(toChecksumAddress(new Uint8Array(20))).toBe('0x' + '0'.repeat(40));
  });
});

describe('中间哈希与边界校验', () => {
  it('暴露 initcode hash、preimage hash 与规范化 salt', () => {
    const result = computeCreate2(ZERO_ADDRESS, '0xcafe', '0xdeadbeef');
    expect(result.initCodeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.preimageHash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.normalizedSalt).toBe('0'.repeat(60) + 'cafe');
    // 地址 = preimage hash 末 20 字节
    expect(result.address).toBe(result.preimageHash.slice(24));
  });

  it('deployer 长度非法抛错并提示实际字节数', () => {
    expect(() => computeCreate2('0x1234', ZERO_SALT, '0x00')).toThrow('deployer');
  });

  it('initcode 为空抛错', () => {
    expect(() => computeCreate2(ZERO_ADDRESS, ZERO_SALT, '')).toThrow('initcode');
  });

  it('initcode 含非 hex 字符抛错', () => {
    expect(() => computeCreate2(ZERO_ADDRESS, ZERO_SALT, '0xzz')).toThrow('十六进制');
  });
});

describe('字节与 hex 互转', () => {
  it('hexToBytes 容忍空白与 0x 前缀、奇数长度抛错', () => {
    expect(Array.from(hexToBytes('0x dead beef'))).toEqual([0xde, 0xad, 0xbe, 0xef]);
    expect(() => hexToBytes('0xabc')).toThrow('十六进制');
  });

  it('bytesToHex 正确补零', () => {
    expect(bytesToHex(Uint8Array.from([0, 15, 255, 16]))).toBe('000fff10');
  });
});
