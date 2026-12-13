/**
 * Sqids 短 ID 编解码，零依赖纯函数实现，严格移植 sqids.org 官方 JavaScript
 * 参考算法（v0.3.x，Hashids 的现代后继）。把一个或多个非负整数编码为短字符串，
 * 并可无损解码；支持自定义字母表、最小长度与黑名单（blocklist）过滤。
 */
import { SQIDS_DEFAULT_BLOCKLIST } from './blocklist';

/** Sqids 官方默认字母表（小写 + 大写 + 数字，共 62 字符） */
export const DEFAULT_ALPHABET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** 官方默认最小长度 */
export const DEFAULT_MIN_LENGTH = 0;

/** 官方最小长度上限 */
const MIN_LENGTH_LIMIT = 255;

/** Sqids 编解码选项 */
export interface SqidsOptions {
  /** 自定义字母表，至少 3 个唯一的单字节字符 */
  alphabet?: string;
  /** 输出最小长度，范围 0–255，默认 0 */
  minLength?: number;
  /** 自定义黑名单；不传则使用官方内置 560 条黑名单 */
  blocklist?: Set<string>;
}

/**
 * Sqids 编解码器。逐行对齐官方参考实现的 encode / decode / shuffle /
 * blocklist 逻辑，仅在错误信息上做中文化，保证与官方测试向量完全一致。
 */
export class Sqids {
  private readonly alphabet: string;
  private readonly minLength: number;
  private readonly blocklist: Set<string>;

  constructor(options: SqidsOptions = {}) {
    const alphabet = options.alphabet ?? DEFAULT_ALPHABET;
    const minLength = options.minLength ?? DEFAULT_MIN_LENGTH;
    const blocklist = options.blocklist ?? SQIDS_DEFAULT_BLOCKLIST;

    // 官方用 Blob 字节长度判断多字节字符；这里以 UTF-8 编码长度等价校验
    if (new TextEncoder().encode(alphabet).length !== alphabet.length) {
      throw new Error('字母表不能包含多字节字符');
    }
    if (alphabet.length < 3) {
      throw new Error('字母表长度至少为 3');
    }
    if (new Set(alphabet).size !== alphabet.length) {
      throw new Error('字母表不能包含重复字符');
    }
    if (typeof minLength !== 'number' || minLength < 0 || minLength > MIN_LENGTH_LIMIT) {
      throw new Error(`最小长度必须在 0 到 ${MIN_LENGTH_LIMIT} 之间`);
    }

    // 仅保留字符全部落在当前字母表内、且长度 >=3 的黑名单词
    const filteredBlocklist = new Set<string>();
    const alphabetChars = alphabet.toLowerCase().split('');
    for (const word of blocklist) {
      if (word.length >= 3) {
        const lower = word.toLowerCase();
        const wordChars = lower.split('');
        const intersection = wordChars.filter((char) => alphabetChars.includes(char));
        if (intersection.length === wordChars.length) {
          filteredBlocklist.add(lower);
        }
      }
    }

    this.alphabet = this.shuffle(alphabet);
    this.minLength = minLength;
    this.blocklist = filteredBlocklist;
  }

  /**
   * 官方确定性洗牌：基于两端字符码点的原地 Fisher–Yates 变体。
   *
   * @param alphabet - 字母表字符串
   * @returns 洗牌后的新字符串
   */
  private shuffle(alphabet: string): string {
    const chars = alphabet.split('');
    for (let i = 0, j = chars.length - 1; j > 0; i += 1, j -= 1) {
      const r =
        (i * j + chars[i]!.codePointAt(0)! + chars[j]!.codePointAt(0)!) % chars.length;
      [chars[i], chars[r]] = [chars[r]!, chars[i]!];
    }
    return chars.join('');
  }

  /** 按字母表把非负整数编码为字符串 */
  private toId(num: number, alphabet: string): string {
    const id: string[] = [];
    const chars = alphabet.split('');
    let result = num;
    do {
      id.unshift(chars[result % chars.length]!);
      result = Math.floor(result / chars.length);
    } while (result > 0);
    return id.join('');
  }

  /** 按字母表把字符串还原为非负整数 */
  private toNumber(id: string, alphabet: string): number {
    const chars = alphabet.split('');
    return id
      .split('')
      .reduce((acc, char) => acc * chars.length + chars.indexOf(char), 0);
  }

  /** 官方黑名单判定：短词精确匹配，含数字词边界匹配，纯字母词子串匹配 */
  private isBlockedId(id: string): boolean {
    const lower = id.toLowerCase();
    for (const word of this.blocklist) {
      if (word.length <= lower.length) {
        if (lower.length <= 3 || word.length <= 3) {
          if (lower === word) {
            return true;
          }
        } else if (/\d/.test(word)) {
          if (lower.startsWith(word) || lower.endsWith(word)) {
            return true;
          }
        } else if (lower.includes(word)) {
          return true;
        }
      }
    }
    return false;
  }

  /** 可编码的最大整数 */
  private maxValue(): number {
    return Number.MAX_SAFE_INTEGER;
  }

  /**
   * 把一组非负整数编码为 Sqid。空数组返回空串；命中黑名单自动换偏移重试。
   *
   * @param numbers - 非负整数数组
   * @returns Sqid 短字符串
   */
  encode(numbers: number[]): string {
    if (numbers.length === 0) {
      return '';
    }
    const inRange = numbers.filter((num) => num >= 0 && num <= this.maxValue());
    if (inRange.length !== numbers.length) {
      throw new Error(`仅支持编码 0 到 ${this.maxValue()} 之间的整数`);
    }
    return this.encodeNumbers(numbers);
  }

  /**
   * 官方编码主流程，increment 为命中黑名单后的重试偏移。
   */
  private encodeNumbers(numbers: number[], increment = 0): string {
    if (increment > this.alphabet.length) {
      throw new Error('已达到重新生成 ID 的最大尝试次数');
    }

    let offset =
      numbers.reduce(
        (acc, value, index) =>
          this.alphabet[value % this.alphabet.length]!.codePointAt(0)! + index + acc,
        numbers.length,
      ) % this.alphabet.length;
    offset = (offset + increment) % this.alphabet.length;

    let alphabet =
      this.alphabet.slice(offset) + this.alphabet.slice(0, offset);
    const prefix = alphabet.charAt(0);
    alphabet = alphabet.split('').reverse().join('');

    const result: string[] = [prefix];
    for (let i = 0; i !== numbers.length; i += 1) {
      const num = numbers[i]!;
      result.push(this.toId(num, alphabet.slice(1)));
      if (i < numbers.length - 1) {
        result.push(alphabet.slice(0, 1));
        alphabet = this.shuffle(alphabet);
      }
    }

    let id = result.join('');
    if (this.minLength > id.length) {
      id += alphabet.slice(0, 1);
      while (this.minLength - id.length > 0) {
        alphabet = this.shuffle(alphabet);
        id += alphabet.slice(0, Math.min(this.minLength - id.length, alphabet.length));
      }
    }

    if (this.isBlockedId(id)) {
      id = this.encodeNumbers(numbers, increment + 1);
    }
    return id;
  }

  /**
   * 把 Sqid 解码回非负整数数组。含字母表外字符等非法输入返回空数组。
   *
   * @param id - Sqid 字符串
   * @returns 还原出的非负整数数组
   */
  decode(id: string): number[] {
    const result: number[] = [];
    if (id === '') {
      return result;
    }

    const alphabetChars = this.alphabet.split('');
    for (const char of id.split('')) {
      if (!alphabetChars.includes(char)) {
        return result;
      }
    }

    const prefix = id.charAt(0);
    const offset = this.alphabet.indexOf(prefix);
    let alphabet =
      this.alphabet.slice(offset) + this.alphabet.slice(0, offset);
    alphabet = alphabet.split('').reverse().join('');

    let slicedId = id.slice(1);
    while (slicedId.length > 0) {
      const separator = alphabet.slice(0, 1);
      const chunks = slicedId.split(separator);
      if (chunks.length > 0) {
        if (chunks[0] === '') {
          return result;
        }
        result.push(this.toNumber(chunks[0]!, alphabet.slice(1)));
        if (chunks.length > 1) {
          alphabet = this.shuffle(alphabet);
        }
      }
      slicedId = chunks.slice(1).join(separator);
    }
    return result;
  }
}
