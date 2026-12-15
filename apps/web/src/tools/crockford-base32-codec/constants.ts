/**
 * Crockford Base32 编解码工具内常量
 */

/** 编解码方向 */
export enum CodecModeEnum {
  /** 文本编码为 Crockford Base32 */
  ENCODE = 'encode',
  /** Crockford Base32 解码为文本 */
  DECODE = 'decode',
}

/** 编解码方向选择项数据源 */
export const MODE_OPTIONS: { label: string; value: CodecModeEnum }[] = [
  { label: '编码（文本 → Crockford Base32）', value: CodecModeEnum.ENCODE },
  { label: '解码（Crockford Base32 → 文本）', value: CodecModeEnum.DECODE },
];

/** 编码方向的默认示例文本 */
export const DEFAULT_TEXT = 'foobar';

/** 解码方向的默认示例（小写 + 易混字符 + 连字符的混合输入） */
export const DEFAULT_ENCODED = 'csqp-yrk1e8';

/** 解码方向启用 check symbol 时的默认示例（由示例文本编码并追加校验符得到） */
export const DEFAULT_ENCODED_WITH_CHECK = 'CSQPYRK1E8R';

/** 主字母表说明文案 */
export const ALPHABET_TEXT = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** check symbol 扩展字符集说明文案 */
export const CHECK_SYMBOL_TEXT = '*~$=U';
