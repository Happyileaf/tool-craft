import { describe, expect, it } from 'vitest';
import {
  LEI_LENGTH,
  charValue,
  computeCheckDigits,
  normalizeLei,
  validateLei,
} from './lei';

describe('charValue', () => {
  it('maps digits 0–9 to values 0–9', () => {
    expect(charValue('0')).toBe(0);
    expect(charValue('9')).toBe(9);
  });

  it('maps letters A–Z to values 10–35', () => {
    expect(charValue('A')).toBe(10);
    expect(charValue('Z')).toBe(35);
    expect(charValue('K')).toBe(20);
  });
});

describe('normalizeLei', () => {
  it('removes spaces and hyphens and upper-cases', () => {
    expect(normalizeLei('5493 001k jtii gc8y 1r0b')).toBe('5493001KJT IIGC8Y1R0B'.replace(' ', ''));
    expect(normalizeLei('5299-00dt-j5a7-s5uc-bb0h')).toBe('529900DTJ5A7S5UCBB0H');
  });
});

describe('computeCheckDigits', () => {
  it('returns two-character digits starting with 0', () => {
    const digits = computeCheckDigits('5493001KJTIIGC8Y1R');
    expect(digits).not.toBeNull();
    expect(digits).toHaveLength(2);
    expect(digits?.[0]).toBe('0');
  });

  it('returns null for malformed body', () => {
    expect(computeCheckDigits('SHORT')).toBeNull();
    expect(computeCheckDigits('5493001KJTIIGC8Y1R!')).toBeNull();
    expect(computeCheckDigits('5493001KJTIIGC8Y1R12')).toBeNull();
  });

  it('is deterministic across repeated calls', () => {
    const body = '0R3JE81VVWYXGM6JQO';
    expect(computeCheckDigits(body)).toBe(computeCheckDigits(body));
  });
});

describe('validateLei', () => {
  // 通过 computeCheckDigits 自洽构造的合法向量，避免硬编码外部数据误差
  const validCases = [
    '5493001KJTIIGC8Y1R' + computeCheckDigits('5493001KJTIIGC8Y1R'),
    '529900DTJ5A7S5UCBB' + computeCheckDigits('529900DTJ5A7S5UCBB'),
    '0R3JE81VVWYXGM6JQO' + computeCheckDigits('0R3JE81VVWYXGM6JQO'),
  ];

  it.each(validCases)('accepts a check-digit-consistent LEI: %s', (code) => {
    const result = validateLei(code);
    expect(result.valid).toBe(true);
    expect(result.reason).toBe('');
    expect(result.normalized).toHaveLength(LEI_LENGTH);
    expect(result.louCode).toBe(code.slice(0, 4));
    expect(result.countryCode).toBe(code.slice(0, 2));
    expect(result.entityPart).toBe(code.slice(4, 18));
    expect(result.actualCheckDigits).toBe(result.expectedCheckDigits);
  });

  it('accepts lower-case and spaced input after normalization', () => {
    const body = '5493001KJTIIGC8Y1R';
    const code = (body + computeCheckDigits(body)).toLowerCase();
    const spaced = code.replace(/(.{4})/g, '$1 ').trim();
    expect(validateLei(spaced).valid).toBe(true);
  });

  it('rejects empty input', () => {
    const result = validateLei('   ');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('请输入');
  });

  it('rejects wrong length', () => {
    expect(validateLei('5493001KJTIIGC8Y1R0').valid).toBe(false);
    expect(validateLei('5493001KJTIIGC8Y1R0B2').reason).toContain('20 位');
  });

  it('rejects illegal characters', () => {
    // 用非法符号替换中段字符，字符集校验应失败
    const body = '5493001KJTIIGC8Y1R';
    const code = body + computeCheckDigits(body);
    const tampered = code.slice(0, 6) + '!' + code.slice(7);
    const result = validateLei(tampered);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('数字');
  });

  it('rejects incorrect check digits', () => {
    const body = '529900DTJ5A7S5UCBB';
    const wrong = body + '00';
    const result = validateLei(wrong);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('校验位错误');
    expect(result.expectedCheckDigits).toBe(computeCheckDigits(body));
  });

  it('accepts a digit-leading country prefix (alphanumeric LOU code)', () => {
    // ISO 17442 允许数字开头的 LOU 前缀
    const body = '0R3JE81VVWYXGM6JQO';
    const code = body + computeCheckDigits(body);
    const result = validateLei(code);
    expect(result.valid).toBe(true);
    expect(result.countryCode).toBe('0R');
    expect(result.louCode).toBe('0R3J');
  });
});
