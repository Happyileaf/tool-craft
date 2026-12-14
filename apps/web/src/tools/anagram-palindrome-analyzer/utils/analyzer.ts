/**
 * 变位词与回文分析纯函数集合，不依赖 DOM 与 React；
 * 所有运算基于字母排序签名、字母计数表与区间 DP 完成
 */

/** 变位词分组中的一组数据 */
export interface AnagramGroup {
  /** 变位词签名：小写字母排序结果 */
  signature: string;
  /** 组内原始单词（保持输入顺序） */
  words: string[];
  /** 组内单词数量 */
  count: number;
}

/** 变位词分组结果 */
export interface AnagramResult {
  /** 含两个及以上单词的变位词组，按签名字典序排列 */
  groups: AnagramGroup[];
  /** 没有变位词的单词（所在组仅 1 个单词） */
  singles: string[];
}

/** 通配匹配结果，附匹配过程说明所需数据 */
export interface BagMatchResult {
  /** 候选词能否由字母袋组成 */
  canForm: boolean;
  /** 候选词含有的字母总数 */
  candidateLength: number;
  /** 字母袋中实义字母数量 */
  letterCount: number;
  /** 字母袋中通配符数量 */
  wildcardCount: number;
  /** 实义字母不足以覆盖、需要通配补足的字母个数 */
  wildcardUsed: number;
  /** 无法满足时的原因（canForm 为 true 时为空串） */
  reason: string;
}

/**
 * 提取字符串中的小写字母（a-z），其余字符全部丢弃
 *
 * @param input - 原始文本
 * @returns 仅含小写字母的字符串
 */
export function extractLetters(input: string): string {
  return input.toLowerCase().replace(/[^a-z]/g, '');
}

/**
 * 计算变位词签名：转小写、仅保留 a-z 后按字母排序；
 * 签名相同的单词互为变位词
 *
 * @param word - 原始单词
 * @returns 排序后的字母签名
 */
export function anagramSignature(word: string): string {
  return extractLetters(word).split('').sort().join('');
}

/**
 * 把原始输入切分为单词：换行、逗号与空白均可作为分隔符，空段自动丢弃
 *
 * @param raw - TextArea 原始文本
 * @returns 切分后的单词数组（保留原始大小写用于展示）
 */
export function splitWords(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter((token) => token !== '');
}

/**
 * 对一组单词按变位词签名分组；只含 1 个单词的组单独归入 singles
 *
 * @param raw - TextArea 原始文本
 * @returns 多词组与无变位词单词
 */
export function groupAnagrams(raw: string): AnagramResult {
  const words = splitWords(raw);
  const bucket = new Map<string, string[]>();
  for (const word of words) {
    const signature = anagramSignature(word);
    const list = bucket.get(signature);
    if (list) {
      list.push(word);
    } else {
      bucket.set(signature, [word]);
    }
  }

  const groups: AnagramGroup[] = [];
  const singles: string[] = [];
  for (const [signature, groupWords] of bucket) {
    if (groupWords.length === 1) {
      singles.push(groupWords[0] as string);
    } else {
      groups.push({ signature, words: groupWords, count: groupWords.length });
    }
  }
  groups.sort((a, b) => a.signature.localeCompare(b.signature));
  return { groups, singles };
}

/**
 * 统计字符串中每个小写字母的出现次数
 *
 * @param letters - 仅含字母的字符串
 * @returns 字母到频次的映射
 */
function countLetters(letters: string): Map<string, number> {
  const counter = new Map<string, number>();
  for (const char of letters) {
    counter.set(char, (counter.get(char) ?? 0) + 1);
  }
  return counter;
}

/**
 * 通配匹配：判断候选词能否由字母袋组成；
 * 字母袋中的 ? 为通配符，每个可补任意一个字母，候选词比字母袋长则直接失败
 *
 * @param lettersWithWildcards - 字母袋，可含 ? 通配符
 * @param candidate - 候选词
 * @returns 布尔判定结果
 */
export function canFormFromBag(lettersWithWildcards: string, candidate: string): boolean {
  return analyzeBagMatch(lettersWithWildcards, candidate).canForm;
}

/**
 * 通配匹配的详细分析，供 UI 输出 true/false 与匹配说明
 *
 * @param lettersWithWildcards - 字母袋，可含 ? 通配符
 * @param candidate - 候选词
 * @returns 匹配结果与缺口统计
 */
export function analyzeBagMatch(
  lettersWithWildcards: string,
  candidate: string,
): BagMatchResult {
  const bagLetters = extractLetters(lettersWithWildcards);
  const wildcardCount = (lettersWithWildcards.match(/\?/g) ?? []).length;
  const candidateLetters = extractLetters(candidate);

  const base: BagMatchResult = {
    canForm: false,
    candidateLength: candidateLetters.length,
    letterCount: bagLetters.length,
    wildcardCount,
    wildcardUsed: 0,
    reason: '',
  };

  if (candidateLetters === '') {
    return { ...base, reason: '候选词为空或不含字母，无法匹配' };
  }
  if (candidateLetters.length > bagLetters.length + wildcardCount) {
    return {
      ...base,
      reason: `候选词需要 ${candidateLetters.length} 个字母，字母袋仅提供 ${bagLetters.length + wildcardCount} 个`,
    };
  }

  const bagCounter = countLetters(bagLetters);
  let wildcardUsed = 0;
  for (const [char, needed] of countLetters(candidateLetters)) {
    const shortage = needed - (bagCounter.get(char) ?? 0);
    if (shortage > 0) {
      wildcardUsed += shortage;
    }
  }

  if (wildcardUsed > wildcardCount) {
    return {
      ...base,
      wildcardUsed,
      reason: `还缺 ${wildcardUsed - wildcardCount} 个字母，通配符只有 ${wildcardCount} 个`,
    };
  }
  return { ...base, canForm: true, wildcardUsed };
}

/**
 * 单词级回文判断：忽略大小写后，反转字符串与自身相等
 *
 * @param input - 原始输入
 * @returns 是否为回文；空串返回 false
 */
export function isWordPalindrome(input: string): boolean {
  const normalized = input.trim().toLowerCase();
  if (normalized === '') {
    return false;
  }
  return normalized === normalized.split('').reverse().join('');
}

/**
 * 句子级回文判断：忽略大小写，剥离所有非字母数字字符与空白后再判断回文
 *
 * @param input - 原始句子
 * @returns 是否为回文；剥离后无有效字符返回 false
 */
export function isSentencePalindrome(input: string): boolean {
  const normalized = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalized === '') {
    return false;
  }
  return normalized === normalized.split('').reverse().join('');
}

/**
 * 判断字符串能否通过重新排列组成回文：
 * 忽略大小写并仅统计字母，奇数频次的字母至多 1 个时可行
 *
 * @param input - 原始输入
 * @returns 是否可重排为回文；不含任何字母时返回 false
 */
export function canBeRearrangedToPalindrome(input: string): boolean {
  const letters = extractLetters(input);
  if (letters === '') {
    return false;
  }
  let oddCount = 0;
  for (const frequency of countLetters(letters).values()) {
    if (frequency % 2 === 1) {
      oddCount += 1;
    }
  }
  return oddCount <= 1;
}

/**
 * 最长回文子序列（LPS）长度，区间 DP，O(n²)：
 * dp[i][j] 表示子串 s[i..j] 内最长回文子序列长度；
 * 两端字符相等时 dp[i][j] = dp[i+1][j-1] + 2，
 * 否则取去掉一端后的较大值 dp[i+1][j] 与 dp[i][j-1]
 *
 * @param chars - 已归一化的字符数组
 * @returns LPS 长度
 */
function longestPalindromicSubsequence(chars: string[]): number {
  const n = chars.length;
  if (n === 0) {
    return 0;
  }
  const dp: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    (dp[i] as number[])[i] = 1;
  }
  // len 为子串长度，从长度 2 起逐层扩大区间
  for (let len = 2; len <= n; len += 1) {
    for (let i = 0; i <= n - len; i += 1) {
      const j = i + len - 1;
      const row = dp[i] as number[];
      if (chars[i] === chars[j]) {
        const inner = len === 2 ? 0 : ((dp[i + 1] as number[])[j - 1] as number);
        row[j] = inner + 2;
      } else {
        row[j] = Math.max(
          (dp[i + 1] as number[])[j] as number,
          row[j - 1] as number,
        );
      }
    }
  }
  return (dp[0] as number[])[n - 1] as number;
}

/**
 * 最少插入次数使其成为回文：n − 最长回文子序列长度，
 * LPS 部分无需处理，其余字符逐个插入对称位置即可
 *
 * @param input - 原始输入
 * @returns 最少插入次数；空串返回 0
 */
export function minInsertionsToPalindrome(input: string): number {
  const chars = extractLetters(input).split('');
  return chars.length - longestPalindromicSubsequence(chars);
}
