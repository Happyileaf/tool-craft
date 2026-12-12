import { describe, expect, it } from 'vitest';
import {
  generateDocblock,
  parseDocblock,
  parseSignature,
} from './jsdoc';

describe('parseSignature', () => {
  it('parses a typed function declaration', () => {
    const { signature, errors } = parseSignature(
      'function calculateTotal(items: CartItem[], taxRate: number): number',
    );
    expect(errors).toEqual([]);
    expect(signature?.name).toBe('calculateTotal');
    expect(signature?.isAsync).toBe(false);
    expect(signature?.params).toHaveLength(2);
    expect(signature?.params[0]).toMatchObject({ name: 'items', type: 'CartItem[]', optional: false, rest: false });
    expect(signature?.params[1]).toMatchObject({ name: 'taxRate', type: 'number' });
    expect(signature?.returnType).toBe('number');
  });

  it('parses async, optional, default and rest parameters', () => {
    const { signature } = parseSignature(
      'async function fetchData(url: string, retries: number = 3, ...handlers: Handler[]): Promise<Response>',
    );
    expect(signature?.isAsync).toBe(true);
    expect(signature?.name).toBe('fetchData');
    expect(signature?.returnType).toBe('Promise<Response>');
    const [url, retries, rest] = signature?.params ?? [];
    expect(url?.optional).toBe(false);
    expect(retries?.optional).toBe(true);
    expect(retries?.defaultValue).toBe('3');
    expect(rest?.rest).toBe(true);
    expect(rest?.name).toBe('handlers');
    expect(rest?.type).toBe('Handler[]');
  });

  it('parses an arrow function with generics', () => {
    const { signature } = parseSignature(
      'const unique = <T>(values: T[]): T[] =>',
    );
    expect(signature?.name).toBe('unique');
    expect(signature?.typeParams).toEqual(['T']);
    expect(signature?.params[0]?.name).toBe('values');
    expect(signature?.returnType).toBe('T[]');
  });

  it('parses a method shorthand and untyped parameters', () => {
    const { signature } = parseSignature('on(event, callback) {');
    expect(signature?.name).toBe('on');
    expect(signature?.params[0]?.type).toBe('*');
    expect(signature?.returnType).toBeNull();
  });

  it('keeps nested generic and object types intact', () => {
    const { signature } = parseSignature(
      'function map(input: Record<string, Array<number>>, opts: { deep: boolean }): Map<string, number>',
    );
    expect(signature?.params[0]?.type).toBe('Record<string, Array<number>>');
    expect(signature?.params[1]?.type).toBe('{ deep: boolean }');
    expect(signature?.returnType).toBe('Map<string, number>');
  });

  it('reports missing parentheses', () => {
    const result = parseSignature('const value = 42');
    expect(result.signature).toBeNull();
    expect(result.errors[0]).toContain('括号');
  });
});

describe('generateDocblock', () => {
  it('emits param and returns lines from a signature', () => {
    const { signature } = parseSignature(
      'function greet(name: string, loud?: boolean): string',
    );
    const doc = generateDocblock(signature as NonNullable<typeof signature>, {
      description: '向用户打招呼',
    });
    expect(doc.startsWith('/**')).toBe(true);
    expect(doc).toContain('向用户打招呼');
    expect(doc).toContain('@param {string} name -');
    expect(doc).toContain('@param {boolean} loud? -');
    expect(doc).toContain('@returns {string}');
    expect(doc.endsWith('*/')).toBe(true);
  });

  it('omits returns for void and marks rest params', () => {
    const { signature } = parseSignature('function log(...messages: string[]): void');
    const doc = generateDocblock(signature as NonNullable<typeof signature>);
    expect(doc).toContain('@param {string[]} ...messages -');
    expect(doc).not.toContain('@returns');
  });

  it('emits @template for generic type parameters and respects indent', () => {
    const { signature } = parseSignature('const first = <T, U>(list: T[], fallback: U): T =>');
    const doc = generateDocblock(signature as NonNullable<typeof signature>, { indent: 2 });
    expect(doc).toContain('  /**');
    expect(doc).toContain('@template T');
    expect(doc).toContain('@template U');
  });
});

describe('parseDocblock', () => {
  const block = `/**
 * Sums two numbers.
 *
 * @param {number} a - the first addend
 * @param {number} b - the second addend
 * @returns {number} the sum
 * @deprecated use addAll instead
 */`;

  it('extracts description and structured tags', () => {
    const parsed = parseDocblock(block);
    expect(parsed.description).toBe('Sums two numbers.');
    const paramTags = parsed.tags.filter((tag) => tag.tag === 'param');
    expect(paramTags).toHaveLength(2);
    expect(paramTags[0]?.paramName).toBe('a');
    expect(paramTags[0]?.paramType).toBe('number');
    expect(paramTags[0]?.text).toBe('the first addend');
    const returns = parsed.tags.find((tag) => tag.tag === 'returns');
    expect(returns?.paramType).toBe('number');
    expect(parsed.tags.some((tag) => tag.tag === 'deprecated')).toBe(true);
  });

  it('normalizes @return and @arg aliases', () => {
    const parsed = parseDocblock(`/**
 * @arg {string} x - value
 * @return {boolean} ok
 */`);
    expect(parsed.tags[0]?.tag).toBe('param');
    expect(parsed.tags[0]?.paramName).toBe('x');
    expect(parsed.tags[1]?.tag).toBe('returns');
    expect(parsed.tags[1]?.paramType).toBe('boolean');
  });

  it('round-trips a generated docblock back into tags', () => {
    const { signature } = parseSignature('function divide(a: number, b: number): number');
    const doc = generateDocblock(signature as NonNullable<typeof signature>);
    const parsed = parseDocblock(doc);
    expect(parsed.tags.filter((t) => t.tag === 'param')).toHaveLength(2);
    expect(parsed.tags.find((t) => t.tag === 'returns')?.paramType).toBe('number');
  });
});
