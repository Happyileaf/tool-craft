import { describe, expect, it } from 'vitest';

import {
  anagramSignature,
  analyzeBagMatch,
  canBeRearrangedToPalindrome,
  canFormFromBag,
  extractLetters,
  groupAnagrams,
  isSentencePalindrome,
  isWordPalindrome,
  minInsertionsToPalindrome,
  splitWords,
} from './analyzer';

describe('anagramSignature / extractLetters', () => {
  it('转小写、仅保留字母并排序生成签名', () => {
    expect(anagramSignature('Listen')).toBe('eilnst');
    expect(anagramSignature('SILENT!')).toBe('eilnst');
    expect(anagramSignature('hello')).toBe('ehllo');
  });

  it('无字母输入得到空签名', () => {
    expect(extractLetters('123 !!!')).toBe('');
    expect(anagramSignature('123')).toBe('');
  });
});

describe('splitWords', () => {
  it('支持换行、逗号与空白混合分隔', () => {
    expect(splitWords('listen silent,enlist\n  hello ')).toEqual([
      'listen',
      'silent',
      'enlist',
      'hello',
    ]);
  });

  it('空输入返回空数组', () => {
    expect(splitWords('')).toEqual([]);
    expect(splitWords('  \n , ')).toEqual([]);
  });
});

describe('groupAnagrams', () => {
  it('listen / silent / enlist 同组，hello 单独成组', () => {
    const result = groupAnagrams('listen\nsilent\nenlist\nhello');
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.words).toEqual(['listen', 'silent', 'enlist']);
    expect(result.groups[0]?.count).toBe(3);
    expect(result.groups[0]?.signature).toBe('eilnst');
    expect(result.singles).toEqual(['hello']);
  });

  it('全部无变位词时分组为空、单词进入 singles', () => {
    const result = groupAnagrams('abc, def, ghi');
    expect(result.groups).toEqual([]);
    expect(result.singles).toEqual(['abc', 'def', 'ghi']);
  });

  it('空输入返回空结果', () => {
    expect(groupAnagrams('')).toEqual({ groups: [], singles: [] });
  });
});

describe('canFormFromBag', () => {
  it('字母袋恰好覆盖候选词', () => {
    expect(canFormFromBag('listen', 'silent')).toBe(true);
    expect(canFormFromBag('LISTEN', 'Silent')).toBe(true);
  });

  it('通配符补足缺口字母', () => {
    // list?? 用两个通配补 e、n
    expect(canFormFromBag('list??', 'listen')).toBe(true);
    expect(canFormFromBag('???', 'abc')).toBe(true);
  });

  it('字母或通配不足时返回 false', () => {
    expect(canFormFromBag('abc', 'abcd')).toBe(false);
    expect(canFormFromBag('a?', 'abb')).toBe(false);
    expect(canFormFromBag('abc', 'abcc')).toBe(false);
  });

  it('候选词为空返回 false', () => {
    expect(canFormFromBag('abc', '')).toBe(false);
  });

  it('analyzeBagMatch 给出缺口与通配用量', () => {
    const matched = analyzeBagMatch('list??', 'listen');
    expect(matched.canForm).toBe(true);
    expect(matched.wildcardUsed).toBe(2);
    expect(matched.wildcardCount).toBe(2);

    const failed = analyzeBagMatch('abc', 'abcd');
    expect(failed.canForm).toBe(false);
    expect(failed.reason).not.toBe('');
  });
});

describe('isWordPalindrome', () => {
  it('忽略大小写判断单词回文', () => {
    expect(isWordPalindrome('racecar')).toBe(true);
    expect(isWordPalindrome('RaceCar')).toBe(true);
    expect(isWordPalindrome('hello')).toBe(false);
  });

  it('空串返回 false', () => {
    expect(isWordPalindrome('')).toBe(false);
    expect(isWordPalindrome('   ')).toBe(false);
  });
});

describe('isSentencePalindrome', () => {
  it('忽略大小写、标点与空白判断句子回文', () => {
    expect(isSentencePalindrome('A man, a plan, a canal: Panama')).toBe(true);
    expect(isSentencePalindrome('No lemon, no melon')).toBe(true);
    expect(isSentencePalindrome('hello world')).toBe(false);
  });

  it('无有效字符时返回 false', () => {
    expect(isSentencePalindrome('--- 123 ???')).toBe(false);
  });
});

describe('canBeRearrangedToPalindrome', () => {
  it('奇数频次字母不超过 1 个即可重排为回文', () => {
    expect(canBeRearrangedToPalindrome('aabb')).toBe(true);
    expect(canBeRearrangedToPalindrome('abc')).toBe(false);
    expect(canBeRearrangedToPalindrome('racecar')).toBe(true);
  });

  it('不含字母时返回 false', () => {
    expect(canBeRearrangedToPalindrome('123 456')).toBe(false);
  });
});

describe('minInsertionsToPalindrome', () => {
  it('锚定教科书向量', () => {
    expect(minInsertionsToPalindrome('ab')).toBe(1);
    expect(minInsertionsToPalindrome('aaa')).toBe(0);
    // leetcode：n=8，LPS="ete" 长度 3，8-3=5
    expect(minInsertionsToPalindrome('leetcode')).toBe(5);
    // abcda：LPS="aba"/"aca" 长度 3，5-3=2
    expect(minInsertionsToPalindrome('abcda')).toBe(2);
  });

  it('本身为回文时无需插入，空串为 0', () => {
    expect(minInsertionsToPalindrome('racecar')).toBe(0);
    expect(minInsertionsToPalindrome('')).toBe(0);
  });

  it('忽略大小写与非字母字符', () => {
    expect(minInsertionsToPalindrome('Ab!')).toBe(1);
  });
});
