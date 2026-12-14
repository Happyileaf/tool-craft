/**
 * 巴西 CPF / CNPJ 税务号码校验与格式化（零依赖纯函数）
 *
 * CPF（个人，11 位）与 CNPJ（企业，14 位）末两位均为模 11 加权校验位；
 * 本模块只做算法合法性校验，不联网、不验证税号真实归属。
 * 不触碰 DOM 与 React，错误以结果对象返回而非抛出。
 */

export type TaxIdType = 'CPF' | 'CNPJ';

export interface TaxIdResult {
  /** 原始输入（保留用户排版） */
  raw: string;
  /** 自动识别出的类型；长度无法判定时为 null */
  type: TaxIdType | null;
  /** 清洗掩码后的纯数字串 */
  digits: string;
  /** 是否合法 */
  valid: boolean;
  /** 失败原因；合法或空行时为 null */
  reason: string | null;
  /** 掩码格式化结果；无法格式化时为 null */
  formatted: string | null;
  /** CNPJ 基座号（前 8 位）；非 CNPJ 时为 null */
  base: string | null;
  /** CNPJ 分支机构号（第 9–12 位）；非 CNPJ 时为 null */
  branch: string | null;
  /** 校验位（末 2 位）；长度不足时为 null */
  checkDigits: string | null;
}

/** 去除输入中除数字外的所有字符（掩码符号 . - / 与空白一并清洗） */
export function sanitize(input: string): string {
  return input.replace(/\D/g, '');
}

/** 全部数字相同（如 111…、000…），属官方明确拒绝的明显非法序列 */
function isRepeatedSequence(digits: string): boolean {
  if (digits.length === 0) {
    return false;
  }
  const first = digits.charAt(0);
  return digits.split('').every((ch) => ch === first);
}

/**
 * 计算 CPF 两位校验位。body 为前 9 位数字串。
 * 第一轮权重 10..2，第二轮把首位校验位纳入后权重 11..2；模 11 余 <2 时校验位为 0。
 */
export function computeCpfCheckDigits(body: string): string {
  const digits = body.split('').map(Number);
  let firstSum = 0;
  for (let i = 0; i < 9; i += 1) {
    firstSum += (digits[i] ?? 0) * (10 - i);
  }
  const d1 = firstSum % 11 < 2 ? 0 : 11 - (firstSum % 11);

  let secondSum = 0;
  for (let i = 0; i < 9; i += 1) {
    secondSum += (digits[i] ?? 0) * (11 - i);
  }
  secondSum += d1 * 2;
  const d2 = secondSum % 11 < 2 ? 0 : 11 - (secondSum % 11);

  return `${d1}${d2}`;
}

/**
 * 计算 CNPJ 两位校验位。body 为前 12 位数字串。
 * 两轮权重分别为 5..2 循环与 6..2 循环；模 11 余 <2 时校验位为 0。
 */
export function computeCnpjCheckDigits(body: string): string {
  const digits = body.split('').map(Number);
  const firstWeights = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const firstSum = digits.reduce(
    (acc, value, index) => acc + value * (firstWeights[index] ?? 0),
    0,
  );
  const d1 = firstSum % 11 < 2 ? 0 : 11 - (firstSum % 11);

  const secondWeights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const withFirst = [...digits, d1];
  const secondSum = withFirst.reduce(
    (acc, value, index) => acc + value * (secondWeights[index] ?? 0),
    0,
  );
  const d2 = secondSum % 11 < 2 ? 0 : 11 - (secondSum % 11);

  return `${d1}${d2}`;
}

/** 按 CPF 掩码 000.000.000-00 格式化 11 位数字串 */
export function formatCpf(digits: string): string {
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

/** 按 CNPJ 掩码 00.000.000/0001-00 格式化 14 位数字串 */
export function formatCnpj(digits: string): string {
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(
    8,
    12,
  )}-${digits.slice(12, 14)}`;
}

/** 单条税号校验：自动按长度识别 CPF（11）/ CNPJ（14），逐条返回结构化结论 */
export function validateTaxId(input: string): TaxIdResult {
  const raw = input;
  const trimmed = input.trim();
  const digits = sanitize(trimmed);

  const base: TaxIdResult = {
    raw,
    type: null,
    digits,
    valid: false,
    reason: null,
    formatted: null,
    base: null,
    branch: null,
    checkDigits: null,
  };

  if (trimmed === '') {
    return { ...base, reason: null };
  }

  if (digits.length !== 11 && digits.length !== 14) {
    return {
      ...base,
      reason: `长度非法：清洗后为 ${digits.length} 位，CPF 须 11 位、CNPJ 须 14 位`,
    };
  }

  const type: TaxIdType = digits.length === 11 ? 'CPF' : 'CNPJ';
  const withType = { ...base, type, checkDigits: digits.slice(-2) };

  if (isRepeatedSequence(digits)) {
    return {
      ...withType,
      reason: `${type} 不能为全部相同数字的序列（${digits}）`,
    };
  }

  const body = digits.slice(0, digits.length - 2);
  const expected =
    type === 'CPF' ? computeCpfCheckDigits(body) : computeCnpjCheckDigits(body);
  const given = digits.slice(-2);

  if (given !== expected) {
    return {
      ...withType,
      reason: `校验位不正确：末两位为 ${given}，正确应为 ${expected}`,
    };
  }

  const formatted = type === 'CPF' ? formatCpf(digits) : formatCnpj(digits);

  return {
    ...withType,
    valid: true,
    formatted,
    base: type === 'CNPJ' ? digits.slice(0, 8) : null,
    branch: type === 'CNPJ' ? digits.slice(8, 12) : null,
  };
}

export interface BatchItem extends TaxIdResult {
  /** 所在输入行号（从 1 开始） */
  line: number;
}

/** 多行批量校验：每行一个税号，空行跳过，逐条保留结论 */
export function validateBatch(input: string): BatchItem[] {
  const lines = input.split('\n');
  const items: BatchItem[] = [];
  lines.forEach((line, index) => {
    if (line.trim() === '') {
      return;
    }
    items.push({ line: index + 1, ...validateTaxId(line) });
  });
  return items;
}
