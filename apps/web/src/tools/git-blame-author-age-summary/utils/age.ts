import type { AgeBucketId } from './types';

const DAY_SECONDS = 86_400;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface ReferenceDay {
  day: number;
  date: string;
  invalid: boolean;
}

/** 将 YYYY-MM-DD 转为 UTC 日历日序号，避免本地时区造成天级偏差。 */
export function parseReferenceDate(value: string): number | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) {
    return null;
  }
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(timestamp / 1000 / DAY_SECONDS);
}

export function resolveReferenceDay(
  referenceDate?: string | null,
  nowMs = Date.now(),
): ReferenceDay {
  const selected = referenceDate?.trim() ?? '';
  if (selected) {
    const day = parseReferenceDate(selected);
    if (day !== null) return { day, date: selected, invalid: false };
  }
  const now = new Date(nowMs);
  const day = Math.floor(nowMs / 1000 / DAY_SECONDS);
  return {
    day,
    date: now.toISOString().slice(0, 10),
    invalid: selected !== '',
  };
}

/** ageDays 是作者日期与分析日期之间的 UTC 日历日差，未来时间按 0 天处理。 */
export function getAgeDays(authorTime: number, referenceDay: number): number {
  const authorDay = Math.floor(authorTime / DAY_SECONDS);
  return Math.max(0, referenceDay - authorDay);
}

export function getAgeBucketId(ageDays: number | null): AgeBucketId {
  if (ageDays === null) return 'unknown';
  if (ageDays <= 30) return '0-30';
  if (ageDays <= 90) return '31-90';
  if (ageDays <= 365) return '91-365';
  if (ageDays < 1095) return '366-1095';
  return 'over-1095';
}

export const AGE_BUCKET_RANGES: Record<
  Exclude<AgeBucketId, 'unknown'>,
  { minDays: number; maxDays: number | null }
> = {
  '0-30': { minDays: 0, maxDays: 30 },
  '31-90': { minDays: 31, maxDays: 90 },
  '91-365': { minDays: 91, maxDays: 365 },
  '366-1095': { minDays: 366, maxDays: 1094 },
  'over-1095': { minDays: 1095, maxDays: null },
};
