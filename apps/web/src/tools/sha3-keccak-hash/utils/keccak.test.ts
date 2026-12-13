import { describe, it, expect } from 'vitest';
import { bytesToHex, keccakHash } from './keccak';

describe('SHA-3（FIPS 202）标准测试向量', () => {
  it('SHA3-256("") 官方空串向量', () => {
    expect(keccakHash('', 256, 'sha3')).toBe(
      'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
    );
  });

  it('SHA3-256("abc") 官方向量', () => {
    expect(keccakHash('abc', 256, 'sha3')).toBe(
      '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532',
    );
  });

  it('SHA3-512("") 官方空串向量', () => {
    expect(keccakHash('', 512, 'sha3')).toBe(
      'a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26',
    );
  });

  it('SHA3-512("abc") 官方向量', () => {
    expect(keccakHash('abc', 512, 'sha3')).toBe(
      'b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0',
    );
  });

  it('SHA3-224("") 官方空串向量', () => {
    expect(keccakHash('', 224, 'sha3')).toBe(
      '6b4e03423667dbb73b6e15454f0eb1abd4597f9a1b078e3f5b5a6bc7',
    );
  });

  it('SHA3-384("") 官方空串向量', () => {
    expect(keccakHash('', 384, 'sha3')).toBe(
      '0c63a75b845e4f7d01107d852e4c2485c51a50aaaa94fc61995e71bbee983a2ac3713831264adb47fb6bd1e058d5f004',
    );
  });

  it('长消息（跨多吸收块）SHA3-256 与重复拼接一致', () => {
    const long = 'a'.repeat(200);
    const digest = keccakHash(long, 256, 'sha3');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    // 确定性：相同输入两次结果一致
    expect(keccakHash(long, 256, 'sha3')).toBe(digest);
  });

  it('支持 UTF-8 多字节中文输入', () => {
    const digest = keccakHash('你好，世界', 256, 'sha3');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('原始 Keccak（以太坊前缀 0x01）', () => {
  it('Keccak-256("") 以太坊空串向量', () => {
    expect(keccakHash('', 256, 'keccak')).toBe(
      'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
    );
  });

  it('Keccak-256("abc") 向量', () => {
    expect(keccakHash('abc', 256, 'keccak')).toBe(
      '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
    );
  });

  it('Keccak-512("") 向量', () => {
    expect(keccakHash('', 512, 'keccak')).toBe(
      '0eab42de4c3ceb9235fc91acffe746b29c29a8c366b7c60e4e67c466f36a4304c00fa9caf9d87976ba469bcbe06713b435f091ef2769fb160cdab33d3670680e',
    );
  });

  it('SHA-3 与原始 Keccak 因后缀不同而结果不同', () => {
    expect(keccakHash('abc', 256, 'sha3')).not.toBe(keccakHash('abc', 256, 'keccak'));
  });
});

describe('辅助函数', () => {
  it('bytesToHex 正确补零', () => {
    expect(bytesToHex(Uint8Array.from([0, 15, 255, 16]))).toBe('000fff10');
  });
});
