import type { FieldFilters, FieldType } from './utils/ndjson';

/** 输入规模上限；超过后直接报错，不截断解析。 */
export const INPUT_LIMITS = {
  maxLines: 200_000,
  maxCharacters: 20_000_000,
} as const;

/** 首版示例：覆盖缺失、null、多类型、新增和首末对象差异。 */
export const DEFAULT_SAMPLE_INPUT = `{"id":1,"event":"start","status":200,"user":{"id":7},"tags":["a"],"note":null}
{"id":2,"event":"progress","status":"ok","duration":12.5,"tags":["b"]}
{"id":3,"event":"finish","status":500,"duration":8.2,"trace_id":"abc","note":"done"}`;

export const INPUT_ROWS = 9;
export const FIELD_PAGE_SIZE = 20;
export const ERROR_PAGE_SIZE = 10;
export const CSV_FILE_NAME = 'ndjson-field-report.csv';
export const JSON_FILE_NAME = 'ndjson-field-report.json';

export const FIELD_TYPES: readonly FieldType[] = [
  'string',
  'number',
  'boolean',
  'object',
  'array',
];

export const TYPE_LABELS: Record<FieldType, string> = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  object: 'object',
  array: 'array',
};

export const TYPE_COLORS: Record<FieldType, string> = {
  string: 'default',
  number: 'blue',
  boolean: 'green',
  object: 'purple',
  array: 'cyan',
};

export const TYPE_OPTIONS = [
  { value: 'all', label: '全部非 null 类型' },
  ...FIELD_TYPES.map((type) => ({ value: type, label: `含 ${type}` })),
];

export const DRIFT_OPTIONS = [
  { value: 'all', label: '全部漂移状态' },
  { value: 'drifted', label: '仅类型发生变化' },
  { value: 'stable', label: '仅类型未变化' },
];

export const SORT_OPTIONS = [
  { value: 'missingRateDesc', label: '缺失率从高到低' },
  { value: 'missingRateAsc', label: '缺失率从低到高' },
  { value: 'occurrencesDesc', label: '出现次数从多到少' },
  { value: 'occurrencesAsc', label: '出现次数从少到多' },
  { value: 'nameAsc', label: '字段名 A → Z' },
  { value: 'nameDesc', label: '字段名 Z → A' },
];

export const DEFAULT_FIELD_FILTERS: FieldFilters = {
  query: '',
  type: 'all',
  drift: 'all',
  sort: 'missingRateDesc',
};
