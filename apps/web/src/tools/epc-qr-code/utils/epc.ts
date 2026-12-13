/**
 * EPC QR Code（SEPA Credit Transfer）负载生成与解析纯函数模块。
 *
 * 依据 European Payments Council《Quick Response Code: Guidelines to Enable
 * Data Capture for the Initiation of a SEPA Credit Transfer》（EPC069-19）。
 * 负载为换行分隔的固定字段序列，BCD 头标识，UTF-8、错误纠正等级 M。
 *
 * 全部为确定性纯函数，不依赖浏览器 API，便于单测覆盖。
 */

/** BCD 服务标签（固定） */
export const SERVICE_TAG = 'BCD';
/** 版本：001 与 002（002 起 BIC 可选） */
export type EpcVersion = '001' | '002';
/** 字符集标识：1=UTF-8（本工具仅支持 UTF-8） */
export const UTF8_CHARSET = '1';
/** 识别码（固定 SCT） */
export const SCT_IDENTIFICATION = 'SCT';
/** 默认版本 */
export const DEFAULT_VERSION: EpcVersion = '002';
/** 默认币种（欧元） */
export const EUR_CURRENCY = 'EUR';
/** EPC 允许的最大金额（含），单位欧元 */
export const MAX_AMOUNT = 999999999.99;

/** EPC 表单字段 */
export interface EpcFields {
  /** 版本 001 / 002 */
  version: EpcVersion;
  /** BIC（001 必填 8 或 11 位；002 可空） */
  bic: string;
  /** 收款人姓名（必填，最长 70） */
  name: string;
  /** 收款人 IBAN（必填，最长 34） */
  iban: string;
  /** 金额，单位欧元；0 表示留空由付款人填写 */
  amount: number;
  /** 用途代码（可选，4 位，如 SALA） */
  purpose: string;
  /** 收款人参考号（可选，最长 35，与 remittanceText 二选一） */
  creditorReference: string;
  /** 汇款信息自由文本（可选，最长 140，与 creditorReference 二选一） */
  remittanceText: string;
  /** 付款人信息（可选，最长 70） */
  remitterInfo: string;
}

/** 生成 / 解析结果 */
export interface EpcResult {
  /** 生成的负载文本；失败时为 null */
  payload: string | null;
  /** 解析还原的字段；仅解析场景填充 */
  fields?: EpcFields;
  /** 阻断性错误 */
  errors: string[];
  /** 非阻断性警告 */
  warnings: string[];
}

/**
 * 去掉字段内的换行（负载以换行作为字段分隔符）并修剪首尾空白。
 *
 * @param value - 原始字段
 * @returns 单行安全文本
 */
export function sanitizeField(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * 按 ISO 13616 / mod 97-10 校验 IBAN：移动前 4 位到末尾、字母转数字后对 97 取模等于 1。
 *
 * @param raw - IBAN 文本
 * @returns 是否合法
 */
export function isValidIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(iban) || iban.length < 4 || iban.length > 34) {
    return false;
  }
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let numeric = '';
  for (const char of rearranged) {
    if (char >= 'A' && char <= 'Z') {
      numeric += String(char.charCodeAt(0) - 55); // A=10 ... Z=35
    } else if (char >= '0' && char <= '9') {
      numeric += char;
    } else {
      return false;
    }
  }
  // 分段取模，避免超长整数精度问题
  let remainder = 0;
  for (const digit of numeric) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/**
 * 校验 BIC（ISO 9362）：8 或 11 位，字母数字结构。
 *
 * @param raw - BIC 文本
 * @returns 是否合法
 */
export function isValidBic(raw: string): boolean {
  const bic = raw.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic);
}

/**
 * 把金额格式化为 EPC 的 EUR 金额段（如 EUR123.45）；0 返回空串。
 *
 * @param amount - 欧元金额
 * @returns 金额段文本
 */
export function formatAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return '';
  }
  return `${EUR_CURRENCY}${amount.toFixed(2)}`;
}

/**
 * 生成 EPC SCT 负载。
 *
 * @param input - 表单字段
 * @returns 负载文本与错误 / 警告
 */
export function generateEpc(input: EpcFields): EpcResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const version: EpcVersion = input.version === '001' ? '001' : '002';

  const bic = sanitizeField(input.bic).toUpperCase();
  const name = sanitizeField(input.name);
  const iban = sanitizeField(input.iban).toUpperCase().replace(/\s+/g, '');
  const purpose = sanitizeField(input.purpose).toUpperCase();
  const creditorReference = sanitizeField(input.creditorReference);
  const remittanceText = sanitizeField(input.remittanceText);
  const remitterInfo = sanitizeField(input.remitterInfo);

  if (version === '001' && !isValidBic(bic)) {
    errors.push('版本 001 要求填写合法的 8 或 11 位 BIC');
  }
  if (bic !== '' && !isValidBic(bic)) {
    errors.push('BIC 格式不合法（应为 8 或 11 位字母数字）');
  }
  if (name === '') {
    errors.push('收款人姓名必填');
  } else if (name.length > 70) {
    errors.push('收款人姓名最长 70 字符');
  }
  if (iban === '') {
    errors.push('收款人 IBAN 必填');
  } else if (!isValidIban(iban)) {
    errors.push('IBAN 未通过 ISO 7064 mod 97 校验或长度不合法');
  }
  if (input.amount < 0 || !Number.isFinite(input.amount)) {
    errors.push('金额不能为负或非有限数');
  } else if (input.amount > MAX_AMOUNT) {
    errors.push(`金额不能超过 ${MAX_AMOUNT} 欧元`);
  }
  if (purpose !== '' && !/^[A-Z0-9]{4}$/.test(purpose)) {
    errors.push('用途代码必须为 4 位字母数字（如 SALA）');
  }
  if (creditorReference !== '' && remittanceText !== '') {
    errors.push('收款人参考号与汇款信息文本只能二选一填写');
  }
  if (creditorReference.length > 35) {
    errors.push('收款人参考号最长 35 字符');
  }
  if (remittanceText.length > 140) {
    errors.push('汇款信息最长 140 字符');
  }
  if (remitterInfo.length > 70) {
    errors.push('付款人信息最长 70 字符');
  }
  if (version === '002' && bic === '') {
    warnings.push('版本 002 已省略 BIC（仅适用于 SEPA 区内可按 IBAN 路由的转账）');
  }
  if (input.amount === 0) {
    warnings.push('未指定金额，付款人需在银行 App 中手动填写');
  }

  if (errors.length > 0) {
    return { payload: null, errors, warnings };
  }

  const lines = [
    SERVICE_TAG,
    version,
    UTF8_CHARSET,
    SCT_IDENTIFICATION,
    bic,
    name,
    iban,
    formatAmount(input.amount),
    purpose,
    creditorReference,
    remittanceText,
    remitterInfo,
  ];
  return { payload: lines.join('\n'), errors, warnings };
}

/**
 * 解析 EPC SCT 负载回结构化字段。
 *
 * @param raw - 负载文本
 * @returns 解析结果
 */
export function parseEpc(raw: string): EpcResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  // 仅统一换行并去除前置空白行；不能 trim 或去尾部换行，否则末尾空字段（如 remitterInfo）会丢失
  const text = raw.replace(/\r\n?/g, '\n').replace(/^\n+/, '');
  if (text.trim() === '') {
    return { payload: null, errors: ['输入为空，请粘贴 EPC QR 负载文本'], warnings };
  }
  const lines = text.split('\n');
  if (lines[0] !== SERVICE_TAG) {
    errors.push(`服务标签必须为 BCD，实际为 "${lines[0]}"`);
  }
  const version = lines[1] === '001' ? '001' : lines[1] === '002' ? '002' : null;
  if (version === null) {
    errors.push(`版本字段必须为 001 或 002，实际为 "${lines[1] ?? ''}"`);
  }
  if (lines[2] !== UTF8_CHARSET) {
    errors.push(`字符集标识必须为 1（UTF-8），实际为 "${lines[2] ?? ''}"`);
  }
  if (lines[3] !== SCT_IDENTIFICATION) {
    errors.push(`识别码必须为 SCT，实际为 "${lines[3] ?? ''}"`);
  }
  if (lines.length < 12) {
    errors.push(`字段数不足：EPC 负载至少 12 行，实际 ${lines.length} 行`);
  }
  if (errors.length > 0) {
    return { payload: null, errors, warnings };
  }

  const amountSegment = lines[7] ?? '';
  let amount = 0;
  if (amountSegment !== '') {
    const match = /^EUR(\d+\.\d{2})$/.exec(amountSegment);
    if (!match) {
      errors.push(`金额段格式应为 EUR + 两位小数，实际为 "${amountSegment}"`);
    } else {
      amount = Number(match[1]);
    }
  }

  const fields: EpcFields = {
    version: version as EpcVersion,
    bic: lines[4] ?? '',
    name: lines[5] ?? '',
    iban: lines[6] ?? '',
    amount,
    purpose: lines[8] ?? '',
    creditorReference: lines[9] ?? '',
    remittanceText: lines[10] ?? '',
    remitterInfo: lines[11] ?? '',
  };

  if (fields.bic !== '' && !isValidBic(fields.bic)) {
    warnings.push(`BIC "${fields.bic}" 不符合 ISO 9362 格式`);
  }
  if (!isValidIban(fields.iban)) {
    warnings.push(`IBAN "${fields.iban}" 未通过 mod 97 校验`);
  }
  if (fields.creditorReference && fields.remittanceText) {
    warnings.push('参考号与汇款文本同时存在，EPC 规范要求二者只取其一');
  }
  return { payload: text, fields, errors, warnings };
}

/** 默认样例字段（EPC 指南风格的最小完整转账） */
export const SAMPLE_FIELDS: EpcFields = {
  version: '002',
  bic: '',
  name: 'Franz Mustermann',
  iban: 'DE89370400440532013000',
  amount: 123.45,
  purpose: '',
  creditorReference: '',
  remittanceText: 'Invoice 12345',
  remitterInfo: '',
};
