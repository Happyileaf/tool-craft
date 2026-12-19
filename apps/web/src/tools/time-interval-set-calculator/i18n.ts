import { LanguageEnum } from '@/lib/i18n';
import type { GroupId, ParseErrorCode } from './utils/parser';
import type { OperationKey } from './utils/intervals';

const zh = {
  intro:
    '每行输入一个区间：开始ISO时间,结束ISO时间，也可用 Tab 分隔。所有区间按半开区间 [start, end) 计算。',
  privacy: '纯浏览器本地计算，不上传输入，也不使用时区数据库。',
  groupTitle: (group: GroupId) => `集合 ${group}`,
  inputPlaceholder:
    '2026-01-01T00:00:00Z,2026-01-01T02:00:00Z\n2026-01-01T03:00:00+08:00\t2026-01-01T04:00:00+08:00',
  lineHint: '空白行忽略；逗号两侧可留空格。不要使用空格分隔开始与结束时间。',
  loadSample: '载入示例',
  clear: '清空',
  errorsTitle: (count: number) => `${count} 行无效，这些行未参与计算`,
  errorItem: (group: GroupId, line: number, reason: string) =>
    `${group} 组 · 第 ${line} 行：${reason}`,
  errors: {
    separator: '每行必须且只能包含一个逗号或 Tab 分隔符',
    startDatetime: '开始时间必须是带 Z 或 ±HH:mm 的有效 ISO 8601 日期时间',
    endDatetime: '结束时间必须是带 Z 或 ±HH:mm 的有效 ISO 8601 日期时间',
    order: '结束时间必须大于开始时间',
  } satisfies Record<ParseErrorCode, string>,
  noValidInput: '两组均无有效区间。请修正标错行或输入至少一条有效区间；当前没有可计算的总覆盖范围。',
  stats: {
    validA: 'A 有效输入',
    validB: 'B 有效输入',
    normalizedA: 'A 合并后',
    normalizedB: 'B 合并后',
    coverage: 'A∪B 覆盖',
    gaps: '空档',
    intervals: (count: number) => `${count} 个区间`,
    duration: (value: string) => `总时长 ${value}`,
    invalid: (count: number) => `${count} 行错误`,
  },
  overallRange: (start: string, end: string) =>
    `总覆盖范围（全部有效输入的最小起点至最大终点）：${start} 至 ${end}；范围外不计空档。`,
  operationLabel: '展示运算',
  allOperations: '全部运算',
  resultsTitle: '区间结果',
  resultCount: (count: number) => `${count} 个区间`,
  resultDuration: (value: string) => `总时长 ${value}`,
  noResult: '该运算结果为空。',
  noGaps: '总覆盖范围内没有空档：A∪B 已完全覆盖该范围。',
  columns: {
    start: '开始（UTC）',
    end: '结束（UTC，不包含）',
    duration: '时长',
  },
  copyJson: '复制 JSON',
  downloadCsv: '下载 CSV',
  copySuccess: '已复制当前展示运算的 JSON',
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试',
  exportSuccess: 'CSV 已导出',
  operations: {
    aUnion: 'A 并集（合并）',
    bUnion: 'B 并集（合并）',
    intersection: 'A ∩ B（交集）',
    aMinusB: 'A − B（差集）',
    bMinusA: 'B − A（差集）',
    symmetricDifference: 'A △ B（对称差）',
    gaps: '总覆盖范围内空档',
  } satisfies Record<OperationKey, string>,
};

const en: typeof zh = {
  intro:
    'Enter one interval per line as start ISO datetime,end ISO datetime; Tab is also accepted. Every interval is half-open [start, end).',
  privacy: 'Calculation stays in your browser. Input is not uploaded and no timezone database is used.',
  groupTitle: (group: GroupId) => `Set ${group}`,
  inputPlaceholder:
    '2026-01-01T00:00:00Z,2026-01-01T02:00:00Z\n2026-01-01T03:00:00+08:00\t2026-01-01T04:00:00+08:00',
  lineHint: 'Blank lines are ignored; spaces around commas are fine. Do not separate start and end with a space.',
  loadSample: 'Load sample',
  clear: 'Clear',
  errorsTitle: (count: number) => `${count} invalid line(s) excluded from calculations`,
  errorItem: (group: GroupId, line: number, reason: string) =>
    `Group ${group}, line ${line}: ${reason}`,
  errors: {
    separator: 'Each line must contain exactly one comma or Tab separator',
    startDatetime: 'Start must be a valid ISO 8601 datetime with Z or ±HH:mm offset',
    endDatetime: 'End must be a valid ISO 8601 datetime with Z or ±HH:mm offset',
    order: 'End must be later than start',
  },
  noValidInput: 'Neither group contains a valid interval. Fix the reported lines or add one valid interval; there is no overall coverage range.',
  stats: {
    validA: 'Valid A inputs',
    validB: 'Valid B inputs',
    normalizedA: 'Merged A',
    normalizedB: 'Merged B',
    coverage: 'A∪B coverage',
    gaps: 'Gaps',
    intervals: (count: number) => `${count} interval(s)`,
    duration: (value: string) => `Total duration ${value}`,
    invalid: (count: number) => `${count} error line(s)`,
  },
  overallRange: (start: string, end: string) =>
    `Overall range (minimum start to maximum end across all valid inputs): ${start} to ${end}; gaps outside this range are excluded.`,
  operationLabel: 'Show operation',
  allOperations: 'All operations',
  resultsTitle: 'Interval results',
  resultCount: (count: number) => `${count} interval(s)`,
  resultDuration: (value: string) => `Total duration ${value}`,
  noResult: 'This operation returned no intervals.',
  noGaps: 'No gaps within the overall range: A∪B covers it completely.',
  columns: {
    start: 'Start (UTC)',
    end: 'End (UTC, exclusive)',
    duration: 'Duration',
  },
  copyJson: 'Copy JSON',
  downloadCsv: 'Download CSV',
  copySuccess: 'Copied JSON for the displayed operation(s)',
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  exportSuccess: 'CSV exported',
  operations: {
    aUnion: 'A union (merged)',
    bUnion: 'B union (merged)',
    intersection: 'A ∩ B (intersection)',
    aMinusB: 'A − B (difference)',
    bMinusA: 'B − A (difference)',
    symmetricDifference: 'A △ B (symmetric difference)',
    gaps: 'Gaps within overall coverage',
  },
};

const messages = {
  [LanguageEnum.ZH]: zh,
  [LanguageEnum.EN]: en,
} satisfies Record<LanguageEnum, typeof zh>;

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language === LanguageEnum.EN ? LanguageEnum.EN : LanguageEnum.ZH];
}
