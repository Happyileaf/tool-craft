import { describe, it, expect } from 'vitest';
import {
  sanitize,
  computeCpfCheckDigits,
  computeCnpjCheckDigits,
  formatCpf,
  formatCnpj,
  validateTaxId,
  validateBatch,
} from './cpfCnpj';

describe('computeCpfCheckDigits', () => {
  it('matches known CPF vectors', () => {
    expect(computeCpfCheckDigits('529982247')).toBe('25');
    expect(computeCpfCheckDigits('123456789')).toBe('09');
    expect(computeCpfCheckDigits('357347390')).toBe('30');
  });
});

describe('computeCnpjCheckDigits', () => {
  it('matches known CNPJ vectors', () => {
    expect(computeCnpjCheckDigits('112223330001')).toBe('81');
    expect(computeCnpjCheckDigits('123456780001')).toBe('95');
  });
});

describe('sanitize and format', () => {
  it('strips mask symbols and whitespace', () => {
    expect(sanitize('529.982.247-25')).toBe('52998224725');
    expect(sanitize(' 11.222.333/0001-81 ')).toBe('11222333000181');
  });

  it('formats CPF and CNPJ masks', () => {
    expect(formatCpf('52998224725')).toBe('529.982.247-25');
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81');
  });
});

describe('validateTaxId CPF', () => {
  it('accepts a valid masked CPF', () => {
    const result = validateTaxId('529.982.247-25');
    expect(result.valid).toBe(true);
    expect(result.type).toBe('CPF');
    expect(result.digits).toBe('52998224725');
    expect(result.formatted).toBe('529.982.247-25');
    expect(result.reason).toBeNull();
  });

  it('accepts a bare valid CPF', () => {
    const result = validateTaxId('12345678909');
    expect(result.valid).toBe(true);
    expect(result.checkDigits).toBe('09');
  });

  it('rejects a tampered check digit and reports the correct one', () => {
    const result = validateTaxId('52998224726');
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/校验位不正确/);
    expect(result.reason).toContain('25');
  });

  it('rejects repeated-digit sequences even if the math aligns', () => {
    const result = validateTaxId('11111111111');
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/全部相同数字/);
  });

  it('rejects wrong length and non-numeric noise', () => {
    expect(validateTaxId('1234567890').reason).toMatch(/长度非法/);
    expect(validateTaxId('123456789012').reason).toMatch(/长度非法/);
  });

  it('returns a non-error empty result for blank input', () => {
    const result = validateTaxId('   ');
    expect(result.valid).toBe(false);
    expect(result.reason).toBeNull();
  });
});

describe('validateTaxId CNPJ', () => {
  it('accepts a valid masked CNPJ and splits base/branch', () => {
    const result = validateTaxId('11.222.333/0001-81');
    expect(result.valid).toBe(true);
    expect(result.type).toBe('CNPJ');
    expect(result.formatted).toBe('11.222.333/0001-81');
    expect(result.base).toBe('11222333');
    expect(result.branch).toBe('0001');
    expect(result.checkDigits).toBe('81');
  });

  it('rejects a tampered CNPJ check digit', () => {
    const result = validateTaxId('11222333000100');
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/校验位不正确/);
    expect(result.reason).toContain('81');
  });

  it('rejects an all-zero CNPJ', () => {
    const result = validateTaxId('00000000000000');
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/全部相同数字/);
  });

  it('rejects wrong length', () => {
    expect(validateTaxId('1122233300018').reason).toMatch(/长度非法/);
    expect(validateTaxId('112223330001810').reason).toMatch(/长度非法/);
  });
});

describe('validateBatch', () => {
  it('validates each non-empty line with line numbers', () => {
    const items = validateBatch('529.982.247-25\n\n11.222.333/0001-81\nbad');
    expect(items).toHaveLength(3);
    const [first, second, third] = items;
    expect(first?.line).toBe(1);
    expect(first?.valid).toBe(true);
    expect(second?.line).toBe(3);
    expect(second?.valid).toBe(true);
    expect(second?.type).toBe('CNPJ');
    expect(third?.line).toBe(4);
    expect(third?.valid).toBe(false);
    expect(third?.reason).toMatch(/长度非法/);
  });

  it('returns no items for empty input', () => {
    expect(validateBatch('')).toEqual([]);
    expect(validateBatch('\n  \n')).toEqual([]);
  });
});
