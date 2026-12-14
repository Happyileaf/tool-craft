/**
 * 英文变位词与回文分析器工具内常量
 */

/** 回文分析层级 */
export enum PalindromeModeEnum {
  /** 单词级：忽略大小写后整体反转等于自身 */
  WORD = 'word',
  /** 句子级：忽略大小写、标点与空白后再判断回文 */
  SENTENCE = 'sentence',
}

/** 回文层级中文标签 */
export const PALINDROME_MODE_LABELS: Record<PalindromeModeEnum, string> = {
  [PalindromeModeEnum.WORD]: '单词级回文',
  [PalindromeModeEnum.SENTENCE]: '句子级回文（忽略大小写、标点与空白）',
};

/** 变位词输入区默认样例（每行一个单词） */
export const DEFAULT_WORDS_INPUT = 'listen\nsilent\nenlist\nhello\ninlets';

/** 通配模式默认字母袋 */
export const DEFAULT_BAG_INPUT = 'list??';

/** 通配模式默认候选词 */
export const DEFAULT_CANDIDATE_INPUT = 'listen';

/** 回文输入区默认样例 */
export const DEFAULT_PALINDROME_INPUT = 'A man, a plan, a canal: Panama';

/** 通配符字符，每个 ? 代表任意一个字母 */
export const WILDCARD_CHAR = '?';
