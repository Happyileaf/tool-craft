/**
 * Crockford Base32 通用编解码纯函数实现，不依赖 DOM 与 React。
 *
 * 字母表为 0123456789ABCDEFGHJKMNPQRSTVWXYZ（不含 I/L/O/U），默认无 padding；
 * 解码时大小写不敏感，并做易混字符归一化（O→0、I/L→1），忽略连字符。
 * 可选末位 check symbol，扩展校验字符集为 37 个符号（基础 32 个 + *~$=U）。
 */

/** Crockford Base32 主字母表（32 个符号，索引即 5 位数值） */
export const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** check symbol 扩展字符集：在主字母表后追加 5 个符号，共 37 个，索引即校验值 */
export const CHECK_SYMBOL_ALPHABET = `${CROCKFORD_ALPHABET}*~$=U`;

/** 连字符（允许出现在输入中，解码时忽略） */
const HYPHEN = '-';

/** 空白字符 */
const WHITESPACE_PATTERN = /\s+/g;

/** 易混字符 / 小写字母的解码归一化映射 */
const NORMALIZE_MAP: Record<string, string> = {
  O: '0',
  I: '1',
  L: '1',
};

/** 编码选项 */
export interface EncodeOptions {
  /** 是否追加末位 check symbol，默认 false */
  checkSymbol?: boolean;
}

/** 归一化过程中触发的单条提示 */
export interface NormalizeNote {
  /** 归一化类型 */
  type: 'lowercase' | 'hyphen' | 'whitespace' | 'confusable';
  /** 人类可读的中文说明 */
  message: string;
  /** 原始输入中的位置（1 起） */
  position: number;
}

/** 解码结果 */
export interface DecodeResult {
  /** 解码成功时的 UTF-8 文本，失败为 null */
  text: string | null;
  /** 解码成功时的原始字节，失败为 null */
  bytes: Uint8Array | null;
  /** 失败时的中文错误信息，成功为 null */
  error: string | null;
  /** 归一化过程中产生的提示，无归一化时为空数组 */
  notes: NormalizeNote[];
}

/** 校验结果 */
export interface ValidateResult {
  /** 是否合法 */
  valid: boolean;
  /** 错误信息，合法时为 null */
  error: string | null;
}

/** 归一化结果 */
interface NormalizedInput {
  /** 归一化后的字符序列（不含连字符与空白） */
  chars: string[];
  /** 每个归一化字符在原始输入中的位置（1 起） */
  positions: number[];
  /** 归一化提示 */
  notes: NormalizeNote[];
}

// 预建主字母表字符 → 数值反查表
const VALUE_MAP: Record<string, number> = Object.fromEntries(
  [...CROCKFORD_ALPHABET].map((char, index) => [char, index]),
);

// 预建 check symbol 字符 → 校验值反查表
const CHECK_VALUE_MAP: Record<string, number> = Object.fromEntries(
  [...CHECK_SYMBOL_ALPHABET].map((char, index) => [char, index]),
);

/**
 * 对字节序列做 Crockford Base32 位编码（不含 check symbol）
 *
 * @param bytes - 待编码字节
 * @returns 无 padding 的 Crockford Base32 字符串
 */
export function encodeBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    return '';
  }

  let output = '';
  let buffer = 0;
  let bits = 0;

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += CROCKFORD_ALPHABET[(buffer >> bits) & 31] ?? '';
    }
    // 仅保留尚未输出的低位，避免长输入下 buffer 溢出
    buffer &= (1 << bits) - 1;
  }

  if (bits > 0) {
    output += CROCKFORD_ALPHABET[(buffer << (5 - bits)) & 31] ?? '';
  }

  return output;
}

/**
 * 计算 check symbol 校验值：把每个 5 位数据符号视为大整数的一位，
 * 以 37 为模做 Horner 累加（Crockford 规定的 check symbol 取模基数）
 *
 * @param dataSymbols - 数据部分的 5 位符号值数组
 * @returns 0–36 的校验值
 */
function computeCheckValue(dataSymbols: number[]): number {
  let remainder = 0;
  for (const value of dataSymbols) {
    remainder = (remainder * 32 + value) % 37;
  }
  return remainder;
}

/**
 * 将 UTF-8 文本编码为 Crockford Base32，默认无 padding
 *
 * @param text - 待编码文本，按 UTF-8 处理
 * @param options - 编码选项
 * @returns Crockford Base32 字符串（启用 check symbol 时末位为校验符）
 */
export function encodeCrockford(text: string, options: EncodeOptions = {}): string {
  const { checkSymbol = false } = options;
  const bytes = new TextEncoder().encode(text);
  const encoded = encodeBytes(bytes);

  if (!checkSymbol || encoded === '') {
    return encoded;
  }

  const dataValues = [...encoded].map((char) => VALUE_MAP[char] ?? 0);
  const checkValue = computeCheckValue(dataValues);
  return encoded + (CHECK_SYMBOL_ALPHABET[checkValue] ?? '');
}

/**
 * 归一化原始输入：去除连字符与空白、小写转大写、易混字符 O→0、I/L→1
 *
 * @param input - 原始输入字符串
 * @returns 归一化字符、原始位置与提示
 */
function normalizeInput(input: string): NormalizedInput {
  const chars: string[] = [];
  const positions: number[] = [];
  const notes: NormalizeNote[] = [];

  for (let index = 0; index < input.length; index += 1) {
    const original = input[index] ?? '';
    const position = index + 1;

    if (/\s/.test(original)) {
      notes.push({ type: 'whitespace', message: `位置 ${position} 的空白已忽略`, position });
      continue;
    }
    if (original === HYPHEN) {
      notes.push({ type: 'hyphen', message: `位置 ${position} 的连字符 “-” 已忽略`, position });
      continue;
    }

    const upper = original.toUpperCase();
    let normalized = upper;

    if (upper !== original) {
      notes.push({
        type: 'lowercase',
        message: `位置 ${position} 的小写字母 “${original}” 已转为大写 “${upper}”`,
        position,
      });
    }
    if (NORMALIZE_MAP[upper] !== undefined) {
      normalized = NORMALIZE_MAP[upper] ?? upper;
      notes.push({
        type: 'confusable',
        message: `位置 ${position} 的易混字符 “${original}” 已归一化为 “${normalized}”`,
        position,
      });
    }

    chars.push(normalized);
    positions.push(position);
  }

  return { chars, positions, notes };
}

/**
 * 将归一化后的 5 位数据符号解码为字节，并校验尾随位
 *
 * @param chars - 归一化字符序列
 * @param positions - 各字符在原始输入中的位置
 * @returns 解码字节或中文错误
 */
function symbolsToBytes(
  chars: string[],
  positions: number[],
): { bytes: Uint8Array } | { error: string } {
  let buffer = 0;
  let bits = 0;
  const bytes: number[] = [];

  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] ?? '';
    const value = VALUE_MAP[char];
    if (value === undefined) {
      return {
        error: `非法 Crockford Base32 字符 “${char}”（位置 ${positions[index] ?? 0}）`,
      };
    }
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }

  if (bits > 0) {
    if (buffer !== 0) {
      const lastIndex = chars.length - 1;
      return {
        error: `无效的尾随位：最后一个符号 “${chars[lastIndex] ?? ''}”（位置 ${
          positions[lastIndex] ?? 0
        }）的未用位必须全为 0`,
      };
    }
  }

  return { bytes: new Uint8Array(bytes) };
}

/**
 * 解码 Crockford Base32 字符串为 UTF-8 文本
 *
 * 解码规则：忽略连字符与空白；小写转大写；O→0、I/L→1 归一化；
 * 当 expectCheckSymbol 为 true 时，末位按 check symbol（含 *~$=U）校验。
 *
 * @param input - Crockford Base32 字符串
 * @param expectCheckSymbol - 是否要求末位 check symbol，默认 false
 * @returns 解码结果，含归一化提示或中文错误
 */
export function decodeCrockford(input: string, expectCheckSymbol = false): DecodeResult {
  const empty: DecodeResult = { text: '', bytes: new Uint8Array(), error: null, notes: [] };
  const { chars, positions, notes } = normalizeInput(input);

  if (chars.length === 0) {
    return empty;
  }

  let dataChars = chars;
  let dataPositions = positions;

  if (expectCheckSymbol) {
    if (chars.length === 1) {
      return {
        text: null,
        bytes: null,
        error: 'check symbol 不能单独出现：缺少数据部分，仅收到 1 个校验符',
        notes,
      };
    }
    const checkIndex = chars.length - 1;
    const checkChar = chars[checkIndex] ?? '';
    const checkValue = CHECK_VALUE_MAP[checkChar];
    if (checkValue === undefined) {
      return {
        text: null,
        bytes: null,
        error: `非法 check symbol 字符 “${checkChar}”（位置 ${
          positions[checkIndex] ?? 0
        }），校验符只允许主字母表与 *~$=U`,
        notes,
      };
    }
    dataChars = chars.slice(0, -1);
    dataPositions = positions.slice(0, -1);

    const dataValues: number[] = [];
    for (let index = 0; index < dataChars.length; index += 1) {
      const char = dataChars[index] ?? '';
      const value = VALUE_MAP[char];
      if (value === undefined) {
        return {
          text: null,
          bytes: null,
          error: `非法 Crockford Base32 字符 “${char}”（位置 ${
            dataPositions[index] ?? 0
          }）`,
          notes,
        };
      }
      dataValues.push(value);
    }

    const expected = computeCheckValue(dataValues);
    if (checkValue !== expected) {
      return {
        text: null,
        bytes: null,
        error: `check symbol 校验失败：末位 “${checkChar}”（位置 ${
          positions[checkIndex] ?? 0
        }）与数据不匹配，期望校验符 “${CHECK_SYMBOL_ALPHABET[expected] ?? ''}”`,
        notes,
      };
    }
  }

  const decoded = symbolsToBytes(dataChars, dataPositions);
  if ('error' in decoded) {
    return { text: null, bytes: null, error: decoded.error, notes };
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(decoded.bytes);
    return { text, bytes: decoded.bytes, error: null, notes };
  } catch {
    return {
      text: null,
      bytes: decoded.bytes,
      error: '解码字节不是合法的 UTF-8 序列，无法还原为文本',
      notes,
    };
  }
}

/**
 * 校验 Crockford Base32 字符串是否合法
 *
 * @param input - Crockford Base32 字符串
 * @param expectCheckSymbol - 是否要求末位 check symbol
 * @returns 校验结果
 */
export function validateCrockford(input: string, expectCheckSymbol = false): ValidateResult {
  const result = decodeCrockford(input, expectCheckSymbol);
  return { valid: result.error === null, error: result.error };
}

/**
 * 规范化 Crockford Base32 字符串：去空白与连字符、转大写、易混字符归一
 *
 * @param input - 原始字符串
 * @returns 规范化后的字符串
 */
export function normalizeCrockford(input: string): string {
  const { chars } = normalizeInput(input);
  return chars.join('');
}
