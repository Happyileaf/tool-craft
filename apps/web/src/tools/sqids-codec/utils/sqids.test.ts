import { describe, it, expect } from 'vitest';
import { DEFAULT_ALPHABET, Sqids } from './sqids';

describe('Sqids 基础编解码（对照 sqids.org 官方 v0.3 向量）', () => {
  it('单个数字往返一致', () => {
    const sqids = new Sqids();
    const id = sqids.encode([12345]);
    expect(id.length).toBeGreaterThan(0);
    expect(sqids.decode(id)).toEqual([12345]);
  });

  it('多个数字往返一致且顺序保持', () => {
    const sqids = new Sqids();
    const numbers = [1, 2, 3, 42, 1000000];
    expect(sqids.decode(sqids.encode(numbers))).toEqual(numbers);
  });

  it('包含 0 的数组往返一致', () => {
    const sqids = new Sqids();
    expect(sqids.encode([0])).toBe('bM');
    expect(sqids.decode('bM')).toEqual([0]);
    expect(sqids.encode([0, 0, 0])).toBe('jfwVp0');
    expect(sqids.decode('jfwVp0')).toEqual([0, 0, 0]);
  });

  it('空数组编码为空串、空串解码为空数组', () => {
    const sqids = new Sqids();
    expect(sqids.encode([])).toBe('');
    expect(sqids.decode('')).toEqual([]);
  });

  it('官方默认向量：encode([1]) = Uk', () => {
    const sqids = new Sqids();
    expect(sqids.encode([1])).toBe('Uk');
    expect(sqids.decode('Uk')).toEqual([1]);
  });

  it('官方默认向量：encode([1, 2, 3]) = 86Rf07', () => {
    const sqids = new Sqids();
    expect(sqids.encode([1, 2, 3])).toBe('86Rf07');
    expect(sqids.decode('86Rf07')).toEqual([1, 2, 3]);
  });
});

describe('最小长度', () => {
  it('输出长度不小于 minLength 且仍可正确解码', () => {
    const sqids = new Sqids({ minLength: 10 });
    const id = sqids.encode([1, 2, 3]);
    expect(id.length).toBeGreaterThanOrEqual(10);
    expect(sqids.decode(id)).toEqual([1, 2, 3]);
  });

  it('自然长度已超过 minLength 时不强行截断', () => {
    const sqids = new Sqids({ minLength: 3 });
    const id = sqids.encode([99999999]);
    expect(sqids.decode(id)).toEqual([99999999]);
    expect(id.length).toBeGreaterThanOrEqual(3);
  });

  it('minLength 越界抛错', () => {
    expect(() => new Sqids({ minLength: -1 })).toThrow('最小长度');
    expect(() => new Sqids({ minLength: 256 })).toThrow('最小长度');
  });
});

describe('自定义字母表', () => {
  it('使用自定义字母表时输出仅含该字母表字符', () => {
    const sqids = new Sqids({
      alphabet: '0123456789abcdefghij',
    });
    const id = sqids.encode([42, 43]);
    expect(id).toMatch(/^[0-9a-j]+$/);
    expect(sqids.decode(id)).toEqual([42, 43]);
  });

  it('不同字母表对同一输入产生不同编码', () => {
    const a = new Sqids({ alphabet: DEFAULT_ALPHABET });
    const b = new Sqids({
      alphabet: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    });
    expect(a.encode([777])).not.toBe(b.encode([777]));
    expect(b.decode(b.encode([777]))).toEqual([777]);
  });

  it('字母表含重复字符抛错', () => {
    expect(() => new Sqids({ alphabet: 'aabcdefghijklmnopq' })).toThrow('重复');
  });

  it('字母表短于 3 字符抛错', () => {
    expect(() => new Sqids({ alphabet: 'ab' })).toThrow('长度至少为 3');
  });
});

describe('输入校验与安全性', () => {
  it('负数抛错', () => {
    const sqids = new Sqids();
    expect(() => sqids.encode([-1])).toThrow('仅支持');
  });

  it('被篡改、含字母表外字符的 id 解码为空数组', () => {
    const sqids = new Sqids({ alphabet: '0123456789abcdefghij' });
    expect(sqids.decode('zzz!')).toEqual([]);
  });

  it('大量随机整数往返一致', () => {
    const sqids = new Sqids();
    const samples = Array.from({ length: 50 }, (_, index) =>
      Math.floor(Math.random() * 1_000_000) + index,
    );
    expect(sqids.decode(sqids.encode(samples))).toEqual(samples);
  });

  it('默认输出不命中内置黑名单', () => {
    const sqids = new Sqids();
    for (let i = 0; i < 200; i += 1) {
      const id = sqids.encode([i, i + 1]);
      expect(id).not.toMatch(/(ass|sex|shit|fuck)/i);
    }
  });
});
