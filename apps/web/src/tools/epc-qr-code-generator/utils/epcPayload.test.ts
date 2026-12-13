import { describe, expect, it } from 'vitest';
import {
  EPC_IDENTIFICATION,
  EPC_SERVICE_TAG,
  createDefaultInput,
  generateEpcPayload,
  isValidAmount,
  isValidBic,
  isValidIban,
  parseEpcPayload,
  validateEpcInput,
  type EpcFormInput,
} from './epcPayload';

/** EPC069-12 附录示例（版本 002，13 行） */
const SAMPLE_V2 = [
  'BCD',
  '002',
  '1',
  '',
  'SCT',
  'BHBLDEHHXXX',
  'Franz Mustermann',
  'DE71110220330123456789',
  'EUR123.45',
  '',
  '',
  'Invoice 1/2026',
  'Customer 123',
].join('\n');

function baseInput(overrides: Partial<EpcFormInput> = {}): EpcFormInput {
  return {
    ...createDefaultInput(),
    beneficiaryName: 'Franz Mustermann',
    beneficiaryIban: 'DE71110220330123456789',
    bic: 'BHBLDEHHXXX',
    amount: 'EUR123.45',
    remittanceText: 'Invoice 1/2026',
    note: 'Customer 123',
    ...overrides,
  };
}

describe('字段级校验', () => {
  it('IBAN 合法与非法', () => {
    expect(isValidIban('DE71110220330123456789')).toBe(true);
    expect(isValidIban('GB82WEST12345698765432')).toBe(true);
    expect(isValidIban('de71 1102 2033 0123 4567 89')).toBe(true);
    expect(isValidIban('12DE71110220330123456789')).toBe(false);
    expect(isValidIban('DE71')).toBe(false);
  });

  it('BIC 8/11 位规则与空串放行', () => {
    expect(isValidBic('BHBLDEHH')).toBe(true);
    expect(isValidBic('BHBLDEHHXXX')).toBe(true);
    expect(isValidBic('')).toBe(true);
    expect(isValidBic('BHBL')).toBe(false);
    expect(isValidBic('BHBLDEHHXXXX')).toBe(false);
  });

  it('金额 EUR 格式', () => {
    expect(isValidAmount('EUR1')).toBe(true);
    expect(isValidAmount('EUR123.45')).toBe(true);
    expect(isValidAmount('eur0.5')).toBe(true);
    expect(isValidAmount('')).toBe(true);
    expect(isValidAmount('123.45')).toBe(false);
    expect(isValidAmount('EUR123.456')).toBe(false);
  });
});

describe('generateEpcPayload 生成', () => {
  it('生成与附录示例逐行一致（13 行 v002）', () => {
    const result = generateEpcPayload(baseInput());
    expect(result.errors).toEqual([]);
    expect(result.value).toBe(SAMPLE_V2);
    expect(result.value?.split('\n')).toHaveLength(13);
  });

  it('版本 001 输出 12 行且 BIC 必填', () => {
    const result = generateEpcPayload(baseInput({ version: '001' }));
    expect(result.value?.split('\n')).toHaveLength(12);
    expect(result.value?.startsWith(`${EPC_SERVICE_TAG}\n001\n1\n${EPC_IDENTIFICATION}\n`)).toBe(true);
    const missingBic = generateEpcPayload(baseInput({ version: '001', bic: '' }));
    expect(missingBic.value).toBeNull();
    expect(missingBic.errors.some((e) => e.includes('BIC'))).toBe(true);
  });

  it('INST 仅版本 002 允许', () => {
    expect(generateEpcPayload(baseInput({ instant: 'INST' })).errors).toEqual([]);
    const v1 = generateEpcPayload(baseInput({ version: '001', instant: 'INST' }));
    expect(v1.errors.some((e) => e.includes('即时转账'))).toBe(true);
  });

  it('两种汇款说明互斥', () => {
    const result = generateEpcPayload(
      baseInput({ remittanceRef: 'RF18539007547034', remittanceText: 'Invoice' }),
    );
    expect(result.value).toBeNull();
    expect(result.errors.some((e) => e.includes('不能同时'))).toBe(true);
  });

  it('空金额只产生警告不阻断', () => {
    const result = generateEpcPayload(baseInput({ amount: '' }));
    expect(result.value).not.toBeNull();
    expect(result.warnings.some((w) => w.includes('金额'))).toBe(true);
  });
});

describe('parseEpcPayload 解析', () => {
  it('解析附录示例并回读关键字段', () => {
    const result = parseEpcPayload(SAMPLE_V2);
    expect(result.errors).toEqual([]);
    expect(result.value?.serviceTag).toBe('BCD');
    expect(result.value?.version).toBe('002');
    expect(result.value?.charset).toBe(1);
    expect(result.value?.identification).toBe('SCT');
    expect(result.value?.bic).toBe('BHBLDEHHXXX');
    expect(result.value?.beneficiaryName).toBe('Franz Mustermann');
    expect(result.value?.beneficiaryIban).toBe('DE71110220330123456789');
    expect(result.value?.amount).toBe('EUR123.45');
    expect(result.value?.remittanceText).toBe('Invoice 1/2026');
    expect(result.value?.note).toBe('Customer 123');
  });

  it('兼容 CRLF 与版本 001 的 12 行结构', () => {
    const v1 = generateEpcPayload(baseInput({ version: '001' })).value ?? '';
    const crlf = v1.replace(/\n/g, '\r\n');
    const result = parseEpcPayload(crlf);
    expect(result.errors).toEqual([]);
    expect(result.value?.version).toBe('001');
  });

  it('往返一致：生成 → 解析 → 再生成', () => {
    const original = generateEpcPayload(baseInput({ instant: 'INST', remittanceRef: 'RF18539007547034', remittanceText: '' })).value ?? '';
    const parsed = parseEpcPayload(original);
    expect(parsed.errors).toEqual([]);
    const regenerated = generateEpcPayload({
      ...createDefaultInput(),
      version: parsed.value?.version as '001' | '002',
      charset: parsed.value?.charset ?? 1,
      instant: parsed.value?.instant ?? '',
      bic: parsed.value?.bic ?? '',
      beneficiaryName: parsed.value?.beneficiaryName ?? '',
      beneficiaryIban: parsed.value?.beneficiaryIban ?? '',
      amount: parsed.value?.amount ?? '',
      purpose: parsed.value?.purpose ?? '',
      remittanceRef: parsed.value?.remittanceRef ?? '',
      remittanceText: parsed.value?.remittanceText ?? '',
      note: parsed.value?.note ?? '',
    });
    expect(regenerated.value).toBe(original);
  });

  it('错误行数与错误服务标签被拒绝', () => {
    expect(parseEpcPayload('BCD\n002').errors[0]).toContain('行');
    const badTag = SAMPLE_V2.replace('BCD', 'XXX');
    expect(parseEpcPayload(badTag).errors.some((e) => e.includes('BCD'))).toBe(true);
  });

  it('非法 IBAN、金额与互斥字段被拒绝', () => {
    const badIban = SAMPLE_V2.replace('DE71110220330123456789', 'XX00BAD');
    expect(parseEpcPayload(badIban).errors.some((e) => e.includes('IBAN'))).toBe(true);
    const badAmount = SAMPLE_V2.replace('EUR123.45', 'USD100');
    expect(parseEpcPayload(badAmount).errors.some((e) => e.includes('金额'))).toBe(true);
  });
});

describe('validateEpcInput 长度约束', () => {
  it('超长字段报错', () => {
    const result = validateEpcInput(
      baseInput({ beneficiaryName: 'a'.repeat(71), note: 'b'.repeat(71), remittanceText: 'c'.repeat(141) }),
    );
    expect(result.errors.some((e) => e.includes('收款人名称'))).toBe(true);
    expect(result.errors.some((e) => e.includes('备注'))).toBe(true);
    expect(result.errors.some((e) => e.includes('汇款信息'))).toBe(true);
  });
});
