/** 默认输入文本 */
export const DEFAULT_TEXT = 'Hello, SHA-3!';

/** 输入编码方式 */
export type InputEncoding = 'text' | 'hex' | 'base64';

/** 输入编码选项 */
export const ENCODING_OPTIONS: { label: string; value: InputEncoding }[] = [
  { label: '文本 (UTF-8)', value: 'text' },
  { label: 'Hex 字节', value: 'hex' },
  { label: 'Base64', value: 'base64' },
];

/** 摘要算法定义：key 由变体与位宽拼成，供内部循环复用 */
export interface HashSpec {
  /** 唯一标识，用于 React key 与结果映射 */
  key: string;
  /** 展示名称 */
  label: string;
  /** 输出位宽 */
  bits: 224 | 256 | 384 | 512;
  /** FIPS 202 的 sha3 或以太坊原始 keccak */
  variant: 'sha3' | 'keccak';
}

/** 一次性计算并展示的全部摘要算法 */
export const HASH_SPECS: HashSpec[] = [
  { key: 'sha3-224', label: 'SHA3-224', bits: 224, variant: 'sha3' },
  { key: 'sha3-256', label: 'SHA3-256', bits: 256, variant: 'sha3' },
  { key: 'sha3-384', label: 'SHA3-384', bits: 384, variant: 'sha3' },
  { key: 'sha3-512', label: 'SHA3-512', bits: 512, variant: 'sha3' },
  { key: 'keccak-256', label: 'Keccak-256（以太坊）', bits: 256, variant: 'keccak' },
  { key: 'keccak-512', label: 'Keccak-512', bits: 512, variant: 'keccak' },
];
