/**
 * EPC QR Code（SEPA 信用转账）负载生成与解析，依据 EPC069-12 Version 3.0
 *
 * 负载为 UTF-8、LF 行分隔的 12–13 行定序文本，本模块只负责文本负载，
 * 不生成二维码图像，避免引入额外依赖。
 */

/** EPC 负载服务标签头 */
export const EPC_SERVICE_TAG = 'BCD';
/** 支持的版本号 */
export const EPC_VERSIONS = ['001', '002'] as const;
/** 字符集编号 → Label */
export const EPC_CHARSET = {
  1: 'UTF-8',
  2: 'ISO-8859-1',
  3: 'ISO-8859-2',
  4: 'ISO-8859-4',
  5: 'ISO-8859-5',
  6: 'ISO-8859-7',
  7: 'ISO-8859-10',
  8: 'ISO-8859-15',
} as const;
/** 识别码（Identification Code）固定为 SCT */
export const EPC_IDENTIFICATION = 'SCT';
/** 行分隔符 */
export const EPC_LINE_SEP = '\n';

/** EPC 表单输入 */
export interface EpcFormInput {
  /** 版本 001 / 002 */
  version: '001' | '002';
  /** 字符集编号 1–8 */
  charset: number;
  /** 即时转账标志，仅版本 002 合法：INST / 空串 */
  instant?: string;
  /** 收款人 BIC（版本 001 必填，002 可空），8 或 11 位 */
  bic: string;
  /** 收款人名称，最长 70 */
  beneficiaryName: string;
  /** 收款人 IBAN，最长 34 */
  beneficiaryIban: string;
  /** 金额，可选；格式 EUR<数字>，如 EUR123.45 */
  amount: string;
  /** 目的端 BIC（可选，最长 70，实际保留字段） */
  purpose: string;
  /** 汇款人参考（结构化），最长 35 */
  remittanceRef: string;
  /** 汇款信息（非结构化文本），最长 140 */
  remittanceText: string;
  /** 备注信息，最长 70 */
  note: string;
}

/** 解析后的 EPC 负载 */
export interface EpcPayload {
  serviceTag: string;
  version: string;
  charset: number;
  instant: string;
  identification: string;
  bic: string;
  beneficiaryName: string;
  beneficiaryIban: string;
  amount: string;
  purpose: string;
  remittanceRef: string;
  remittanceText: string;
  note: string;
}

/** 校验结果 */
export interface EpcValidation {
  errors: string[];
  warnings: string[];
}

/** 去除首尾空格并统一为大写（用于 BIC/IBAN 等代码字段） */
function normalizeCode(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

/** IBAN 宽松校验：长度 15–34、国家码两位字母 + 两位校验位 + 字母数字 */
export function isValidIban(iban: string): boolean {
  const normalized = normalizeCode(iban);
  return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(normalized) && normalized.length <= 34;
}

/** BIC 校验：8 或 11 位，字母数字（SWIFT BIC 允许数字出现在后段） */
export function isValidBic(bic: string): boolean {
  if (bic === '') {
    return true;
  }
  const normalized = normalizeCode(bic);
  return /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(normalized);
}

/** 金额字符串校验：EUR 后接整数部分最多 12 位、小数 0–2 位 */
export function isValidAmount(amount: string): boolean {
  if (amount === '') {
    return true;
  }
  return /^EUR\d{1,12}(\.\d{1,2})?$/.test(amount.trim().toUpperCase());
}

/**
 * 校验表单输入，返回错误（阻断生成）与警告（可生成但不推荐）
 */
export function validateEpcInput(input: EpcFormInput): EpcValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!EPC_VERSIONS.includes(input.version)) {
    errors.push('版本号必须为 001 或 002');
  }
  if (!(input.charset in EPC_CHARSET)) {
    errors.push('字符集编号必须在 1–8 之间');
  }
  if (input.version === '001' && input.instant && input.instant !== '') {
    errors.push('即时转账标志仅在版本 002 中允许');
  }
  if (input.version === '002' && input.instant && input.instant !== '' && input.instant !== 'INST') {
    errors.push('即时转账标志只能为 INST 或留空');
  }
  if (input.version === '001' && normalizeCode(input.bic) === '') {
    errors.push('版本 001 要求必须填写收款人 BIC');
  }
  if (!isValidBic(input.bic)) {
    errors.push('BIC 必须为 8 或 11 位字母数字（或在版本 002 留空）');
  }
  if (input.beneficiaryName.trim() === '') {
    errors.push('收款人名称不能为空');
  }
  if (input.beneficiaryName.length > 70) {
    errors.push('收款人名称不能超过 70 字符');
  }
  if (!isValidIban(input.beneficiaryIban)) {
    errors.push('IBAN 格式不合法：需两位国家码 + 两位校验位，总长 15–34');
  }
  if (!isValidAmount(input.amount)) {
    errors.push('金额格式应为 EUR 加数字，例如 EUR123.45（小数至多两位）');
  }
  if (input.purpose.length > 70) {
    errors.push('目的端字段不能超过 70 字符');
  }
  if (input.remittanceRef.length > 35) {
    errors.push('结构化汇款参考不能超过 35 字符');
  }
  if (input.remittanceText.length > 140) {
    errors.push('汇款信息不能超过 140 字符');
  }
  if (input.note.length > 70) {
    errors.push('备注不能超过 70 字符');
  }
  if (input.remittanceRef.trim() !== '' && input.remittanceText.trim() !== '') {
    errors.push('结构化汇款参考与非结构化汇款信息不能同时填写（规范只允许其一）');
  }
  if (input.version === '002' && normalizeCode(input.bic) === '') {
    warnings.push('版本 002 允许 BIC 留空，但部分收款行可能仍要求提供 BIC');
  }
  if (input.amount.trim() === '') {
    warnings.push('未填写金额，扫码后需付款人手动输入');
  }
  return { errors, warnings };
}

/**
 * 生成 EPC 负载文本（LF 分隔）
 * 校验失败时返回错误，不产出负载
 */
export function generateEpcPayload(
  input: EpcFormInput,
): { value: string | null; errors: string[]; warnings: string[] } {
  const { errors, warnings } = validateEpcInput(input);
  if (errors.length > 0) {
    return { value: null, errors, warnings };
  }
  const commonLines = [
    EPC_IDENTIFICATION,
    normalizeCode(input.bic),
    input.beneficiaryName.trim(),
    normalizeCode(input.beneficiaryIban),
    input.amount.trim().toUpperCase(),
    input.purpose.trim(),
    input.remittanceRef.trim(),
    input.remittanceText.trim(),
    input.note.trim(),
  ];
  // 版本 001 共 12 行（无即时转账标志行）；版本 002 共 13 行
  const headerLines =
    input.version === '002'
      ? [EPC_SERVICE_TAG, input.version, String(input.charset), input.instant ?? '']
      : [EPC_SERVICE_TAG, input.version, String(input.charset)];
  const lines = [...headerLines, ...commonLines];
  return { value: lines.join(EPC_LINE_SEP), errors, warnings };
}

/**
 * 解析 EPC 负载文本，校验结构与定序
 */
export function parseEpcPayload(text: string): {
  value: EpcPayload | null;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const lines = normalized.split('\n');

  if (lines.length < 12 || lines.length > 13) {
    return {
      value: null,
      errors: [`EPC 负载应为 12（v001）或 13（v002）行，实际为 ${lines.length} 行`],
      warnings,
    };
  }
  const serviceTag = lines[0] ?? '';
  const version = lines[1] ?? '';
  const charsetRaw = lines[2] ?? '';
  let cursor = 3;
  let instant = '';
  if (lines.length === 13) {
    instant = lines[3] ?? '';
    cursor = 4;
  }
  const identification = lines[cursor] ?? '';
  const bic = lines[cursor + 1] ?? '';
  const beneficiaryName = lines[cursor + 2] ?? '';
  const beneficiaryIban = lines[cursor + 3] ?? '';
  const amount = lines[cursor + 4] ?? '';
  const purpose = lines[cursor + 5] ?? '';
  const remittanceRef = lines[cursor + 6] ?? '';
  const remittanceText = lines[cursor + 7] ?? '';
  const note = lines[cursor + 8] ?? '';

  if (serviceTag !== EPC_SERVICE_TAG) {
    errors.push(`服务标签必须为 BCD，实际为 ${serviceTag || '空'}`);
  }
  if (!EPC_VERSIONS.includes(version as '001' | '002')) {
    errors.push(`版本号必须为 001 或 002，实际为 ${version || '空'}`);
  }
  const charset = Number(charsetRaw);
  if (!Number.isInteger(charset) || !(charset in EPC_CHARSET)) {
    errors.push(`字符集编号必须在 1–8，实际为 ${charsetRaw || '空'}`);
  }
  if (identification !== EPC_IDENTIFICATION) {
    errors.push(`识别码必须为 SCT，实际为 ${identification || '空'}`);
  }
  if (version === '002' && instant !== '' && instant !== 'INST') {
    errors.push('版本 002 的即时转账标志只能为 INST 或空');
  }
  if (version === '001' && bic === '') {
    errors.push('版本 001 的 BIC 不能为空');
  }
  if (bic !== '' && !isValidBic(bic)) {
    errors.push('BIC 必须为 8 或 11 位字母数字');
  }
  if (beneficiaryName === '') {
    errors.push('收款人名称不能为空');
  }
  if (beneficiaryName.length > 70) {
    errors.push('收款人名称超过 70 字符');
  }
  if (!isValidIban(beneficiaryIban)) {
    errors.push('IBAN 格式不合法或长度超出 34');
  }
  if (amount !== '' && !isValidAmount(amount)) {
    errors.push('金额格式应为 EUR 加数字，例如 EUR123.45');
  }
  if (remittanceRef !== '' && remittanceText !== '') {
    errors.push('结构化汇款参考与非结构化汇款信息不能同时存在');
  }
  if (remittanceRef.length > 35) {
    errors.push('结构化汇款参考超过 35 字符');
  }
  if (remittanceText.length > 140) {
    errors.push('汇款信息超过 140 字符');
  }
  if (amount === '') {
    warnings.push('负载未包含金额，扫码后需手动输入');
  }

  if (errors.length > 0) {
    return { value: null, errors, warnings };
  }
  return {
    value: {
      serviceTag,
      version,
      charset,
      instant,
      identification,
      bic,
      beneficiaryName,
      beneficiaryIban,
      amount,
      purpose,
      remittanceRef,
      remittanceText,
      note,
    },
    errors,
    warnings,
  };
}

/** 构造一份合规的默认表单，便于界面初始化 */
export function createDefaultInput(): EpcFormInput {
  return {
    version: '002',
    charset: 1,
    instant: '',
    bic: '',
    beneficiaryName: '',
    beneficiaryIban: '',
    amount: '',
    purpose: '',
    remittanceRef: '',
    remittanceText: '',
    note: '',
  };
}
