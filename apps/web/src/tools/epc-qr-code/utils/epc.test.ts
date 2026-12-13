import { describe, it, expect } from 'vitest';
import {
  EUR_CURRENCY,
  MAX_AMOUNT,
  SAMPLE_FIELDS,
  formatAmount,
  generateEpc,
  isValidBic,
  isValidIban,
  parseEpc,
  sanitizeField,
} from './epc';

describe('isValidIban ISO 7064 mod 97', () => {
  it('EPC 指南示例 IBAN 合法', () => {
    expect(isValidIban('DE89370400440532013000')).toBe(true);
  });

  it('带空格的 IBAN 规范化后合法', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
  });

  it('小写 IBAN 合法', () => {
    expect(isValidIban('de89370400440532013000')).toBe(true);
  });

  it('篡改校验位后不合法', () => {
    expect(isValidIban('DE88370400440532013000')).toBe(false);
  });

  it('结构非法返回 false', () => {
    expect(isValidIban('12DE370400440532013000')).toBe(false);
    expect(isValidIban('DE8')).toBe(false);
    expect(isValidIban('DE89370400440532013000123456789012345678')).toBe(false);
  });
});

describe('isValidBic ISO 9362', () => {
  it('8 位与 11 位 BIC 合法', () => {
    expect(isValidBic('COBADEFF')).toBe(true);
    expect(isValidBic('COBADEFFXXX')).toBe(true);
  });

  it('非法长度与字符拒绝', () => {
    expect(isValidBic('COBADE')).toBe(false);
    expect(isValidBic('COBADEFFXX')).toBe(false);
  });
});

describe('sanitizeField / formatAmount', () => {
  it('移除换行并修剪', () => {
    expect(sanitizeField('  hello\nworld  ')).toBe('hello world');
  });

  it('金额格式化', () => {
    expect(formatAmount(123.45)).toBe('EUR123.45');
    expect(formatAmount(0)).toBe('');
    expect(formatAmount(-5)).toBe('');
    expect(formatAmount(1)).toBe('EUR1.00');
  });
});

describe('generateEpc 负载生成', () => {
  it('样例字段生成 12 行 BCD 负载', () => {
    const result = generateEpc(SAMPLE_FIELDS);
    expect(result.errors).toEqual([]);
    expect(result.payload).not.toBeNull();
    const lines = result.payload!.split('\n');
    expect(lines).toHaveLength(12);
    expect(lines[0]).toBe('BCD');
    expect(lines[1]).toBe('002');
    expect(lines[2]).toBe('1');
    expect(lines[3]).toBe('SCT');
    expect(lines[4]).toBe(''); // 002 可省略 BIC
    expect(lines[5]).toBe('Franz Mustermann');
    expect(lines[6]).toBe('DE89370400440532013000');
    expect(lines[7]).toBe('EUR123.45');
    expect(lines[10]).toBe('Invoice 12345');
  });

  it('版本 001 缺少 BIC 报错', () => {
    const result = generateEpc({ ...SAMPLE_FIELDS, version: '001', bic: '' });
    expect(result.errors.some((e) => e.includes('BIC'))).toBe(true);
    expect(result.payload).toBeNull();
  });

  it('版本 001 带合法 BIC 通过', () => {
    const result = generateEpc({ ...SAMPLE_FIELDS, version: '001', bic: 'COBADEFF' });
    expect(result.errors).toEqual([]);
    expect(result.payload!.split('\n')[4]).toBe('COBADEFF');
  });

  it('必填缺失与 IBAN 非法报错', () => {
    expect(generateEpc({ ...SAMPLE_FIELDS, name: '   ' }).errors.length).toBeGreaterThan(0);
    expect(generateEpc({ ...SAMPLE_FIELDS, iban: 'DE00000000000000000000' }).errors.length).toBeGreaterThan(0);
  });

  it('参考号与汇款文本互斥校验', () => {
    const result = generateEpc({
      ...SAMPLE_FIELDS,
      creditorReference: 'RF18539007547034',
      remittanceText: 'Invoice',
    });
    expect(result.errors.some((e) => e.includes('二选一'))).toBe(true);
  });

  it('用途代码须为 4 位、金额上界校验', () => {
    expect(generateEpc({ ...SAMPLE_FIELDS, purpose: 'TOOLONG' }).errors.length).toBeGreaterThan(0);
    expect(generateEpc({ ...SAMPLE_FIELDS, amount: MAX_AMOUNT + 1 }).errors.length).toBeGreaterThan(0);
  });

  it('金额为 0 时金额段留空并给出警告', () => {
    const result = generateEpc({ ...SAMPLE_FIELDS, amount: 0 });
    expect(result.errors).toEqual([]);
    expect(result.payload!.split('\n')[7]).toBe('');
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(EUR_CURRENCY).toBe('EUR');
  });
});

describe('parseEpc 负载解析与往返', () => {
  it('解析生成的负载并还原字段', () => {
    const payload = generateEpc(SAMPLE_FIELDS).payload!;
    const parsed = parseEpc(payload);
    expect(parsed.errors).toEqual([]);
    expect(parsed.fields).toMatchObject({
      version: '002',
      bic: '',
      name: 'Franz Mustermann',
      iban: 'DE89370400440532013000',
      amount: 123.45,
      remittanceText: 'Invoice 12345',
    });
  });

  it('生成-解析往返幂等', () => {
    const payload = generateEpc(SAMPLE_FIELDS).payload!;
    const reparsed = parseEpc(payload);
    const regenerated = generateEpc(reparsed.fields!);
    expect(regenerated.payload).toBe(payload);
  });

  it('CRLF 换行被规范化', () => {
    const payload = generateEpc(SAMPLE_FIELDS).payload!.replace(/\n/g, '\r\n');
    expect(parseEpc(payload).fields?.name).toBe('Franz Mustermann');
  });

  it('错误头与字段不足报错', () => {
    expect(parseEpc('XYZ\n002\n1\nSCT').errors.length).toBeGreaterThan(0);
    expect(parseEpc('BCD\n003\n1\nSCT').errors.some((e) => e.includes('版本'))).toBe(true);
    expect(parseEpc('BCD\n002\n2\nSCT').errors.some((e) => e.includes('UTF-8'))).toBe(true);
    expect(parseEpc('BCD\n002\n1\nXXX').errors.some((e) => e.includes('SCT'))).toBe(true);
    expect(parseEpc('BCD\n002\n1\nSCT\nBIC\nName').errors.some((e) => e.includes('12 行'))).toBe(true);
  });

  it('金额段格式错误报错', () => {
    const lines = generateEpc(SAMPLE_FIELDS).payload!.split('\n');
    lines[7] = 'EUR12.3';
    expect(parseEpc(lines.join('\n')).errors.some((e) => e.includes('金额段'))).toBe(true);
  });
});
