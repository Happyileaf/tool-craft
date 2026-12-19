export type GroupId = 'A' | 'B';

export type ParseErrorCode =
  | 'separator'
  | 'startDatetime'
  | 'endDatetime'
  | 'order';

export interface TimeInterval {
  /** UTC Unix 毫秒时间戳，包含起点 */
  start: number;
  /** UTC Unix 毫秒时间戳，不包含终点 */
  end: number;
}

export interface IntervalInputError {
  group: GroupId;
  /** 原始文本中的从 1 开始行号 */
  line: number;
  code: ParseErrorCode;
}

export interface GroupParseResult {
  intervals: TimeInterval[];
  errors: IntervalInputError[];
  /** 非空输入行数 */
  nonEmptyLines: number;
}

export interface ParseResult {
  A: GroupParseResult;
  B: GroupParseResult;
}

const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
}

function hasRealCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) {
    return false;
  }
  const maxDay =
    month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
  return day <= maxDay;
}

/**
 * 解析带显式时区的 ISO 日期时间，并校验 Date.parse 会自动进位的非法日期与时刻。
 * 仅支持到毫秒的小数秒；输出统一使用 Unix 毫秒时间戳。
 */
export function parseIsoDatetime(value: string): number | null {
  const match = ISO_DATETIME_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  const timezone = match[8]!;

  if (
    !hasRealCalendarDate(year, month, day) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  if (timezone !== 'Z') {
    const offsetHour = Number(timezone.slice(1, 3));
    const offsetMinute = Number(timezone.slice(4, 6));
    if (offsetHour > 23 || offsetMinute > 59) {
      return null;
    }
  }

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/** 解析一组逐行区间；空白行忽略，错误行不会进入有效区间。 */
export function parseIntervalGroup(text: string, group: GroupId): GroupParseResult {
  const intervals: TimeInterval[] = [];
  const errors: IntervalInputError[] = [];
  let nonEmptyLines = 0;

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      return;
    }
    nonEmptyLines += 1;
    const lineNumber = index + 1;
    const fields = line.split(/[,\t]/);
    if (fields.length !== 2) {
      errors.push({ group, line: lineNumber, code: 'separator' });
      return;
    }

    const start = parseIsoDatetime(fields[0]!.trim());
    if (start === null) {
      errors.push({ group, line: lineNumber, code: 'startDatetime' });
      return;
    }

    const end = parseIsoDatetime(fields[1]!.trim());
    if (end === null) {
      errors.push({ group, line: lineNumber, code: 'endDatetime' });
      return;
    }

    if (end <= start) {
      errors.push({ group, line: lineNumber, code: 'order' });
      return;
    }

    intervals.push({ start, end });
  });

  return { intervals, errors, nonEmptyLines };
}

export function parseIntervalInputs(textA: string, textB: string): ParseResult {
  return {
    A: parseIntervalGroup(textA, 'A'),
    B: parseIntervalGroup(textB, 'B'),
  };
}

export function formatUtcIso(timestamp: number): string {
  return new Date(timestamp).toISOString();
}
