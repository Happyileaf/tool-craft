import type { RiskMatch } from './types';

const NEGATIVE_NUMBER =
  /^-(?:(?:\d+)|(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?)|(?:\d*\.\d+)|(?:\d+\.\d+))(?:[eE][+-]?\d+)?%?$/;
const YEAR_FIRST_DATE =
  /^-(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const DAY_FIRST_DATE = /^-(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/;
const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]);

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function validDateParts(year: number, month: number, day: number): boolean {
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

function isNegativeDate(value: string): boolean {
  const yearFirst = value.match(YEAR_FIRST_DATE);
  if (yearFirst) {
    const year = Number(yearFirst[1]);
    const month = Number(yearFirst[2]);
    const day = Number(yearFirst[3]);
    if (!validDateParts(year, month, day)) return false;
    if (yearFirst[4] === undefined) return true;
    const hour = Number(yearFirst[4]);
    const minute = Number(yearFirst[5]);
    const second = Number(yearFirst[6] ?? 0);
    return hour <= 23 && minute <= 59 && second <= 59;
  }

  const dayFirst = value.match(DAY_FIRST_DATE);
  if (!dayFirst) return false;
  const first = Number(dayFirst[1]);
  const second = Number(dayFirst[2]);
  let year = Number(dayFirst[3]);
  if (year < 100) year += 2000;
  // 同时接受日/月/年与月/日/年，二者至少一种是有效日期。
  return (
    validDateParts(year, second, first) || validDateParts(year, first, second)
  );
}

export function isSafeNegativeValue(rawValue: string): boolean {
  const value = rawValue.replace(/^ +| +$/g, '');
  return NEGATIVE_NUMBER.test(value) || isNegativeDate(value);
}

export function visibleCharacter(char: string): string {
  const code = char.charCodeAt(0);
  if (char === '\t') return '\\t';
  if (char === '\r') return '\\r';
  if (char === '\n') return '\\n';
  if (char === '\0') return '\\0';
  if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || ZERO_WIDTH.has(code)) {
    return `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return char;
}

function isObfuscationPrefix(char: string): boolean {
  const code = char.charCodeAt(0);
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    ZERO_WIDTH.has(code) ||
    /^\s$/u.test(char)
  );
}

export function detectFormulaInjection(value: string): RiskMatch | null {
  let triggerIndex = 0;
  while (value[triggerIndex] === ' ') triggerIndex += 1;
  if (triggerIndex >= value.length) return null;

  const char = value[triggerIndex]!;
  const leadingSpaces = triggerIndex;

  if (char !== ' ' && isObfuscationPrefix(char)) {
    const label = visibleCharacter(char);
    return {
      level: 'high',
      reasonCode: 'leading_control',
      reason: `前导不可见字符 ${label} 可能隐藏后续公式或绕过人工检查；请查看原单元格。`,
      trigger: char,
      triggerLabel: label,
      triggerIndex,
      leadingSpaces,
      controlPrefix: true,
    };
  }

  if (!['=', '+', '-', '@'].includes(char)) return null;
  if (char === '-' && isSafeNegativeValue(value.slice(triggerIndex))) return null;

  if (char === '+') {
    const numericLike = /^\+[\d.,]+(?:[eE][+-]?\d+)?%?$/.test(
      value.slice(triggerIndex).trim(),
    );
    return {
      level: numericLike ? 'medium' : 'high',
      reasonCode: 'formula_plus',
      reason: numericLike
        ? '+ 开头的数字或电话样式文本仍可能被部分表格软件解释为公式；如为号码请前置文本单引号。'
        : '+ 是公式触发字符，可能执行算术表达式、函数或外部引用。',
      trigger: char,
      triggerLabel: char,
      triggerIndex,
      leadingSpaces,
      controlPrefix: false,
    };
  }

  const reasonByChar = {
    '=': '= 是公式起始字符，可能执行函数、外部链接或 DDE 命令。',
    '-': '- 可被表格软件视为公式起始；仅完整的普通负数、百分比和日期形态被排除。',
    '@': '@ 可能触发函数、动态数组或旧式表格公式引用。',
  } as const;

  return {
    level: 'high',
    reasonCode:
      char === '=' ? 'formula_equals' : char === '-' ? 'formula_minus' : 'formula_at',
    reason: reasonByChar[char as '=' | '-' | '@'],
    trigger: char,
    triggerLabel: char,
    triggerIndex,
    leadingSpaces,
    controlPrefix: false,
  };
}
