/**
 * LEI（Legal Entity Identifier，全球法人识别编码）纯函数模块。
 *
 * LEI 依据 ISO 17442 定义，是长度固定 20 位的大写字母数字编码，结构为：
 *   - 第 1–4 位：LOU（Local Operating Unit）本地运营机构代码，其中前两位为
 *     字母型国家 / 地区码（字母 A–Z）；
 *   - 第 5–18 位：由 LOU 分配的实体标识部分（字母数字）；
 *   - 第 19–20 位：两位校验位，采用 ISO/IEC 7064 MOD 25-31（常称 Luhn mod-25）。
 *
 * 字符取值：数字 0–9 映射为 0–9，字母 A–Z 映射为 10–35（基数 26 上的「数码」）。
 * 校验位通过对前 18 位从右向左加权（权重 2、1 交替）求和，再以 26 为模反推，
 * 使整个 20 位编码的加权和能被 26 整除。所有函数均为确定性纯函数，不依赖浏览器 API。
 */

/** LEI 固定长度 */
export const LEI_LENGTH = 20;

/** 参与 Luhn mod-25 校验的前缀长度（前 18 位） */
export const LEI_BODY_LENGTH = 18;

/** 校验位采用的模 */
export const LEI_MODULUS = 26;

/** LEI 字符集：数字 + 大写字母 */
const LEI_CHAR_PATTERN = /^[0-9A-Z]+$/;

/** 大写字母数字的取值映射：0–9 → 0–9，A–Z → 10–35 */
export function charValue(char: string): number {
  const code = char.charCodeAt(0);
  if (char >= '0' && char <= '9') {
    return code - '0'.charCodeAt(0);
  }
  return code - 'A'.charCodeAt(0) + 10;
}

/**
 * 将任意输入规范化为机器格式：去除空白与连字符并转大写。
 *
 * @param input - 原始输入
 * @returns 规范化后的大写字符串
 */
export function normalizeLei(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

/**
 * 依据 ISO/IEC 7064 MOD 25-31 计算前 18 位对应的两位校验字符。
 *
 * 权重从最右侧（第 18 位）起依次为 2、1、2、1…… 交替；将每个字符取值
 * 乘以权重后，把乘积的各位数字（十进制）累加得到总和。校验位数值满足
 * `(sum + checkValue) mod 26 === 0`，再映射回单个字符作为第 20 位，
 * 第 19 位恒为 `0`（ISO 17442 规定双字符校验位的高位为 0）。
 *
 * @param body - 前 18 位（规范化后的大写字母数字）
 * @returns 两位校验字符（首位为 0），输入非法时返回 null
 */
export function computeCheckDigits(body: string): string | null {
  if (body.length !== LEI_BODY_LENGTH || !LEI_CHAR_PATTERN.test(body)) {
    return null;
  }
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    // 最右侧字符权重为 2，向左交替
    const weight = (body.length - i) % 2 === 0 ? 1 : 2;
    const product = charValue(body.charAt(i)) * weight;
    // 累加乘积的十进制各位数字，与标准 Luhn 双数处理一致
    sum += Math.floor(product / 10) + (product % 10);
  }
  const remainder = sum % LEI_MODULUS;
  const checkValue = (LEI_MODULUS - remainder) % LEI_MODULUS;
  return `0${valueToChar(checkValue)}`;
}

/** 将 0–35 的取值映射回单个字符（0–9 数字，10–35 字母） */
function valueToChar(value: number): string {
  if (value < 10) {
    return String(value);
  }
  return String.fromCharCode('A'.charCodeAt(0) + value - 10);
}

/** LEI 校验结果 */
export interface LeiValidationResult {
  /** 是否通过全部校验 */
  valid: boolean;
  /** 阻断性失败原因（通过时为空字符串） */
  reason: string;
  /** 规范化后的 20 位编码 */
  normalized: string;
  /** LOU 本地运营机构代码（前 4 位），无法解析时为 null */
  louCode: string | null;
  /** LOU 国家 / 地区码（前 2 位字母），无法解析时为 null */
  countryCode: string | null;
  /** 实体标识部分（第 5–18 位），无法解析时为 null */
  entityPart: string | null;
  /** 输入中实际携带的校验位（第 19–20 位），无法解析时为 null */
  actualCheckDigits: string | null;
  /** 依据前 18 位重新计算出的期望校验位，无法计算时为 null */
  expectedCheckDigits: string | null;
}

/**
 * 完整校验一个 LEI：长度、字符集、结构（前两位字母国家码）与 Luhn mod-25 校验位。
 *
 * @param input - 原始输入（可含空格 / 连字符 / 小写）
 * @returns 结构化校验结果
 */
export function validateLei(input: string): LeiValidationResult {
  const normalized = normalizeLei(input);
  const base: Omit<LeiValidationResult, 'valid' | 'reason'> = {
    normalized,
    louCode: null,
    countryCode: null,
    entityPart: null,
    actualCheckDigits: null,
    expectedCheckDigits: null,
  };

  if (normalized.length === 0) {
    return { ...base, valid: false, reason: '请输入 LEI 编码' };
  }
  if (normalized.length !== LEI_LENGTH) {
    return {
      ...base,
      valid: false,
      reason: `长度必须为 ${LEI_LENGTH} 位，当前为 ${normalized.length} 位`,
    };
  }
  if (!LEI_CHAR_PATTERN.test(normalized)) {
    return { ...base, valid: false, reason: '只能包含数字 0–9 与大写字母 A–Z' };
  }

  // ISO 17442：前两位为 LOU 国家 / 地区码，允许字母数字（数字开头的前缀合法，如 0R3J…）
  const countryCode = normalized.slice(0, 2);

  const louCode = normalized.slice(0, 4);
  const entityPart = normalized.slice(4, LEI_BODY_LENGTH);
  const actualCheckDigits = normalized.slice(LEI_BODY_LENGTH);
  const expectedCheckDigits = computeCheckDigits(normalized.slice(0, LEI_BODY_LENGTH));

  const structural = {
    louCode,
    countryCode,
    entityPart,
    actualCheckDigits,
    expectedCheckDigits,
  };

  if (actualCheckDigits !== expectedCheckDigits) {
    return {
      ...base,
      ...structural,
      valid: false,
      reason: `校验位错误：输入为 ${actualCheckDigits}，按 Luhn mod-25 应为 ${expectedCheckDigits}`,
    };
  }

  return { ...base, ...structural, valid: true, reason: '' };
}
