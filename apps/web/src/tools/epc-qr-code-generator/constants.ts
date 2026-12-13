/**
 * EPC QR Code SEPA 负载工具的静态选项与预设
 */

/** 版本选项 */
export const VERSION_OPTIONS: ReadonlyArray<{ label: string; value: '001' | '002' }> = [
  { label: '002（推荐，支持 BIC 留空与即时转账）', value: '002' },
  { label: '001（旧版，BIC 必填，12 行）', value: '001' },
];

/** 字符集选项（EPC069-12 编号） */
export const CHARSET_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '1 — UTF-8（推荐）', value: 1 },
  { label: '2 — ISO-8859-1', value: 2 },
  { label: '3 — ISO-8859-2', value: 3 },
  { label: '4 — ISO-8859-4', value: 4 },
  { label: '5 — ISO-8859-5', value: 5 },
  { label: '6 — ISO-8859-7', value: 6 },
  { label: '7 — ISO-8859-10', value: 7 },
  { label: '8 — ISO-8859-15', value: 8 },
];

/** 即时转账选项 */
export const INSTANT_OPTIONS: ReadonlyArray<{ label: string; value: string }> = [
  { label: '普通 SEPA 转账（留空）', value: '' },
  { label: 'INST 即时 SEPA 转账', value: 'INST' },
];

/** 表单示例预设 */
export const SAMPLE_FORM = {
  version: '002' as const,
  charset: 1,
  instant: '',
  bic: 'BHBLDEHHXXX',
  beneficiaryName: 'Franz Mustermann',
  beneficiaryIban: 'DE71110220330123456789',
  amount: 'EUR123.45',
  purpose: '',
  remittanceRef: '',
  remittanceText: 'Invoice 1/2026',
  note: 'Customer 123',
};

/** 解析页占位示例 */
export const SAMPLE_PAYLOAD = [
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
