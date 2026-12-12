import { describe, it, expect } from 'vitest';
import { namehash, normalizeName, ZERO_NODE_HEX } from './namehash';
import { keccak256Hex } from './keccak256';
import { EIP137_VECTORS, KECCAK_EMPTY, SAMPLE_NAME } from '../constants';

describe('keccak256 implementation sanity', () => {
  it('matches the standard empty-input digest', () => {
    expect(keccak256Hex('')).toBe(KECCAK_EMPTY);
  });

  it('matches the known keccak256("abc") vector', () => {
    expect(keccak256Hex('abc')).toBe(
      '0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
    );
  });
});

describe('namehash EIP-137 official vectors', () => {
  it.each(EIP137_VECTORS)('namehash("$name")', ({ name, node }) => {
    const result = namehash(name);
    expect(result.ok).toBe(true);
    expect(result.node).toBe(node);
  });

  it('returns the all-zero node for the root (empty name)', () => {
    expect(namehash('').node).toBe(ZERO_NODE_HEX);
    expect(namehash('   ').node).toBe(ZERO_NODE_HEX);
  });
});

describe('namehash multi-level recursion', () => {
  it('computes sub.foo.eth as keccak256(namehash(foo.eth) || keccak256("sub"))', () => {
    const parent = namehash('foo.eth');
    const child = namehash('sub.foo.eth');
    expect(child.ok).toBe(true);
    expect(child.steps).toHaveLength(3);
    // 第一级展开应等于父域 foo.eth 的 node
    expect(child.steps[1]!.node).toBe(parent.node);
    // 最终一级的 label 为 sub
    expect(child.steps[2]!.label).toBe('sub');
  });

  it('exposes every label hash and cumulative node in steps', () => {
    const result = namehash(SAMPLE_NAME);
    expect(result.steps.map((s) => s.label)).toEqual(['eth', 'foo']);
    expect(result.steps[0]!.labelHash).toBe(keccak256Hex('eth'));
    expect(result.steps[1]!.labelHash).toBe(keccak256Hex('foo'));
  });
});

describe('namehash normalization', () => {
  it('lowercases mixed-case input', () => {
    expect(namehash('FOO.ETH').node).toBe(namehash('foo.eth').node);
    expect(namehash('Foo.Eth').node).toBe(namehash('foo.eth').node);
  });

  it('ignores leading and trailing dots', () => {
    expect(namehash('.foo.eth.').node).toBe(namehash('foo.eth').node);
    expect(namehash('foo.eth.').node).toBe(namehash('foo.eth').node);
  });

  it('applies NFKC compatibility normalization', () => {
    // U+212A（Kelvin 符号）NFKC 后为大写 K，再小写为 k
    expect(namehash('k.eth').node).toBe(namehash('\u212a.eth').node);
  });

  it('rejects empty labels from consecutive dots', () => {
    const result = namehash('a..eth');
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(/空标签/);
  });

  it('warns on zero-width characters', () => {
    const result = namehash('foo\u200d.eth');
    expect(result.warnings.some((w) => w.includes('零宽'))).toBe(true);
  });
});

describe('normalizeName', () => {
  it('splits into ordered labels', () => {
    expect(normalizeName('sub.foo.eth').labels).toEqual(['sub', 'foo', 'eth']);
  });

  it('returns empty label list for the root', () => {
    expect(normalizeName('').labels).toEqual([]);
  });
});
