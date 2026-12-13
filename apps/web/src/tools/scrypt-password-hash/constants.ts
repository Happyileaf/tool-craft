/**
 * scrypt 密码哈希工具的静态选项
 */
import { DEFAULT_PARAMS, PARAM_PRESETS } from './utils/scrypt';

export { DEFAULT_PARAMS, PARAM_PRESETS };

/** 盐长度可选项（字节），RFC 7914 与业界实践普遍采用 16 字节 */
export const SALT_LENGTH_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '16 字节（推荐）', value: 16 },
  { label: '32 字节（高安全）', value: 32 },
  { label: '8 字节（测试）', value: 8 },
];

/** N（2 的幂）可选项，界面只暴露经过耗时评估的档位 */
export const N_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '2^14 = 16384（交互默认）', value: 16384 },
  { label: '2^15 = 32768（标准）', value: 32768 },
  { label: '2^10 = 1024（快速测试）', value: 1024 },
];

export const R_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: 'r = 8（推荐）', value: 8 },
  { label: 'r = 1（最小）', value: 1 },
];

export const P_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: 'p = 1', value: 1 },
  { label: 'p = 2', value: 2 },
];

export const KEY_LENGTH_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '32 字节（256 位，推荐）', value: 32 },
  { label: '64 字节（512 位）', value: 64 },
];
