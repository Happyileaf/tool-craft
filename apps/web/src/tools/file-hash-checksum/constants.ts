import { ChecksumAlgorithm } from './utils/checksum';

/**
 * 算法选项数据，顺序与 ChecksumAlgorithm 枚举保持一致
 */
export const ALGORITHM_OPTIONS: ReadonlyArray<{
  label: string;
  value: ChecksumAlgorithm;
}> = [
  { label: 'MD5（128 位，兼容旧校验）', value: ChecksumAlgorithm.MD5 },
  { label: 'SHA-1（160 位）', value: ChecksumAlgorithm.SHA1 },
  { label: 'SHA-256（256 位，推荐）', value: ChecksumAlgorithm.SHA256 },
  { label: 'SHA-512（512 位，高安全）', value: ChecksumAlgorithm.SHA512 },
];

/**
 * 单次允许读取的最大文件体积（200 MB），超出提示改用本地命令行工具
 */
export const MAX_FILE_SIZE = 200 * 1024 * 1024;
