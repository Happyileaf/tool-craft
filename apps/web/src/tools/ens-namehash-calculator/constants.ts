/** ENS Namehash 工具的静态常量与示例 */

/** 默认示例域名 */
export const SAMPLE_NAME = 'foo.eth';

/**
 * EIP-137 官方测试向量
 *
 * 来源：EIP-137 附录实现示例（eth-ens namehash）
 */
export const EIP137_VECTORS: Array<{ name: string; node: string }> = [
  {
    name: '',
    node: '0x0000000000000000000000000000000000000000000000000000000000000000',
  },
  {
    name: 'eth',
    node: '0x93cdeb708b7545dc668eb9280176169d1c33cfd8ed6f04690a0bcc88a93fc4ae',
  },
  {
    name: 'foo.eth',
    node: '0xde9b09fd7c5f901e23a3f19fecc54828e9c848539801e86591bd9801b019f84f',
  },
];

/** keccak256 空串摘要（标准向量，用于校验哈希实现） */
export const KECCAK_EMPTY =
  '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470';
