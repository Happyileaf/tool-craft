import { describe, expect, it } from 'vitest';

import { DEFAULT_OPTIONS, NormalizeRuleEnum } from '../constants';
import { normalizeText } from './punctuation';

/** 仅启用指定规则的开关集合 */
function optionsFor(rules: NormalizeRuleEnum[]): typeof DEFAULT_OPTIONS {
  const enabled = new Set(rules);
  return {
    [NormalizeRuleEnum.QUOTES]: enabled.has(NormalizeRuleEnum.QUOTES),
    [NormalizeRuleEnum.DASHES]: enabled.has(NormalizeRuleEnum.DASHES),
    [NormalizeRuleEnum.ELLIPSIS]: enabled.has(NormalizeRuleEnum.ELLIPSIS),
    [NormalizeRuleEnum.REPEATED]: enabled.has(NormalizeRuleEnum.REPEATED),
    [NormalizeRuleEnum.CJK_SPACING]: enabled.has(NormalizeRuleEnum.CJK_SPACING),
    [NormalizeRuleEnum.CAPITALIZE]: enabled.has(NormalizeRuleEnum.CAPITALIZE),
  };
}

describe('normalizeText 直引号配对弯引号', () => {
  it('双引号按开合状态配对', () => {
    const result = normalizeText(
      'He said "hello"',
      optionsFor([NormalizeRuleEnum.QUOTES]),
    );
    expect(result.output).toBe('He said “hello”');
    expect(result.stats[NormalizeRuleEnum.QUOTES]).toBe(2);
  });

  it('单引号独立配对且不与双引号互相干扰', () => {
    const result = normalizeText(
      `嵌套 'hi' 与 "ok"`,
      optionsFor([NormalizeRuleEnum.QUOTES]),
    );
    expect(result.output).toBe('嵌套 ‘hi’ 与 “ok”');
    expect(result.stats[NormalizeRuleEnum.QUOTES]).toBe(4);
  });

  it('换行不重置开合状态', () => {
    const result = normalizeText(
      '"第一行\n第二行"',
      optionsFor([NormalizeRuleEnum.QUOTES]),
    );
    expect(result.output).toBe('“第一行\n第二行”');
  });
});

describe('normalizeText 连字符', () => {
  it('独立的 -- 与 --- 分别替换为 en/em dash', () => {
    const en = normalizeText('a -- b', optionsFor([NormalizeRuleEnum.DASHES]));
    expect(en.output).toBe('a – b');
    expect(en.stats[NormalizeRuleEnum.DASHES]).toBe(1);

    const em = normalizeText('a --- b', optionsFor([NormalizeRuleEnum.DASHES]));
    expect(em.output).toBe('a — b');
    expect(em.stats[NormalizeRuleEnum.DASHES]).toBe(1);
  });

  it('连写词中的连字符保持不变', () => {
    const result = normalizeText('foo-bar', optionsFor([NormalizeRuleEnum.DASHES]));
    expect(result.output).toBe('foo-bar');
    expect(result.stats[NormalizeRuleEnum.DASHES]).toBe(0);
  });

  it('行首行尾的独立连字符也能替换', () => {
    const result = normalizeText('-- a', optionsFor([NormalizeRuleEnum.DASHES]));
    expect(result.output).toBe('– a');
  });
});

describe('normalizeText 省略号', () => {
  it('3 个及以上连续点压成一个省略号', () => {
    expect(
      normalizeText('wait...', optionsFor([NormalizeRuleEnum.ELLIPSIS])).output,
    ).toBe('wait…');
    expect(
      normalizeText('wait......', optionsFor([NormalizeRuleEnum.ELLIPSIS])).output,
    ).toBe('wait…');
  });

  it('每段连续点只统计一次替换', () => {
    const result = normalizeText(
      'a... b...',
      optionsFor([NormalizeRuleEnum.ELLIPSIS]),
    );
    expect(result.output).toBe('a… b…');
    expect(result.stats[NormalizeRuleEnum.ELLIPSIS]).toBe(2);
  });

  it('单个或两个点不受影响', () => {
    const result = normalizeText('1.5..', optionsFor([NormalizeRuleEnum.ELLIPSIS]));
    expect(result.output).toBe('1.5..');
    expect(result.stats[NormalizeRuleEnum.ELLIPSIS]).toBe(0);
  });
});

describe('normalizeText 重复标点清理', () => {
  it('中文句末标点最多保留 2 个', () => {
    const result = normalizeText(
      'Hello!!!',
      optionsFor([NormalizeRuleEnum.REPEATED]),
    );
    expect(result.output).toBe('Hello!!');
    expect(result.stats[NormalizeRuleEnum.REPEATED]).toBe(1);
  });

  it('其余标点连续出现时压缩为 1 个', () => {
    const result = normalizeText('a,,,b', optionsFor([NormalizeRuleEnum.REPEATED]));
    expect(result.output).toBe('a,b');
    expect(result.stats[NormalizeRuleEnum.REPEATED]).toBe(2);
  });

  it('不同标点相邻不合并', () => {
    const result = normalizeText('真的吗？！', optionsFor([NormalizeRuleEnum.REPEATED]));
    expect(result.output).toBe('真的吗？！');
    expect(result.stats[NormalizeRuleEnum.REPEATED]).toBe(0);
  });

  it('连续 4 个中文句号压缩为 2 个', () => {
    const result = normalizeText('嗯。。。。', optionsFor([NormalizeRuleEnum.REPEATED]));
    expect(result.output).toBe('嗯。。');
    expect(result.stats[NormalizeRuleEnum.REPEATED]).toBe(2);
  });
});

describe('normalizeText 中英文交界空格', () => {
  it('中文与拉丁字母/数字之间自动补空格', () => {
    const result = normalizeText(
      '你好world',
      optionsFor([NormalizeRuleEnum.CJK_SPACING]),
    );
    expect(result.output).toBe('你好 world');
    expect(result.stats[NormalizeRuleEnum.CJK_SPACING]).toBe(1);
  });

  it('已有空格不重复添加', () => {
    const result = normalizeText(
      '你好 world',
      optionsFor([NormalizeRuleEnum.CJK_SPACING]),
    );
    expect(result.output).toBe('你好 world');
    expect(result.stats[NormalizeRuleEnum.CJK_SPACING]).toBe(0);
  });

  it('拉丁字母与数字内部不补空格，双向交界都处理', () => {
    const result = normalizeText(
      'abc123 测试321xyz',
      optionsFor([NormalizeRuleEnum.CJK_SPACING]),
    );
    expect(result.output).toBe('abc123 测试 321xyz');
  });
});

describe('normalizeText 句首大写', () => {
  it('英文句末标点后的首个字母大写', () => {
    const result = normalizeText(
      'hello. world! ok? yes',
      optionsFor([NormalizeRuleEnum.CAPITALIZE]),
    );
    expect(result.output).toBe('hello. World! Ok? Yes');
    expect(result.stats[NormalizeRuleEnum.CAPITALIZE]).toBe(3);
  });

  it('默认关闭时不生效', () => {
    expect(DEFAULT_OPTIONS[NormalizeRuleEnum.CAPITALIZE]).toBe(false);
    const result = normalizeText('hello. world', { ...DEFAULT_OPTIONS });
    expect(result.output).toContain('hello. world');
  });
});

describe('normalizeText 开关与统计', () => {
  it('关闭某规则后对应规则不生效且 stats 为 0', () => {
    // 仅启用引号规则后再关闭，其余规则保持关闭，避免跨规则干扰断言
    const result = normalizeText('say "x"', {
      ...optionsFor([]),
      [NormalizeRuleEnum.QUOTES]: false,
    });
    expect(result.output).toBe('say "x"');
    expect(result.stats[NormalizeRuleEnum.QUOTES]).toBe(0);

    const enabled = normalizeText('say "x"', optionsFor([NormalizeRuleEnum.QUOTES]));
    expect(enabled.output).toBe('say “x”');
    expect(enabled.stats[NormalizeRuleEnum.QUOTES]).toBe(2);
  });

  it('totalReplacements 等于各规则命中数之和', () => {
    const result = normalizeText(
      'He said "hi"... 你好world',
      { ...DEFAULT_OPTIONS, [NormalizeRuleEnum.CAPITALIZE]: false },
    );
    const sum = Object.values(result.stats).reduce((acc, value) => acc + value, 0);
    expect(result.totalReplacements).toBe(sum);
    expect(result.totalReplacements).toBeGreaterThan(0);
  });

  it('空文本原样返回且无替换', () => {
    const result = normalizeText('', { ...DEFAULT_OPTIONS });
    expect(result.output).toBe('');
    expect(result.totalReplacements).toBe(0);
  });

  it('全部规则默认开启时多规则协同处理', () => {
    const result = normalizeText('He said "hello" ... 你好world!!!', {
      ...DEFAULT_OPTIONS,
    });
    expect(result.output).toContain('“hello”');
    expect(result.output).toContain('…');
    expect(result.output).toContain('你好 world');
    // 三个感叹号按句末白名单压缩为两个
    expect(result.output).toContain('!!');
    expect(result.output.endsWith('!!')).toBe(true);
  });
});
