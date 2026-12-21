/**
 * CSV 分组汇总核心：分组键保留原始文本，数值聚合明确区分空值与非数值。
 * 不依赖 DOM；解析复用 csv-profile，CSV 转义与序列化复用 csv-split-merge。
 */

import {
  parseCsv,
  type ParsedCsv,
  type ProfileLimits,
} from '../../csv-profile/utils/profile';
import { serializeCsv } from '../../csv-split-merge/utils/csv';

export type AggregateFunction =
  | 'count'
  | 'countNotEmpty'
  | 'sum'
  | 'avg'
  | 'min'
  | 'max';

export type NumericAggregateFunction = 'sum' | 'avg' | 'min' | 'max';
export type SortDirection = 'asc' | 'desc';

export interface AggregateMetricSpec {
  column: string;
  fn: AggregateFunction;
}

export interface AggregateConfig {
  groupColumns: string[];
  metrics: AggregateMetricSpec[];
}

export interface SortSpec {
  /** group:从 0 开始的分组序号、recordCount 或 metric:从 0 开始的聚合序号 */
  key: string;
  direction: SortDirection;
}

export interface AggregateOptions {
  source?: string;
  limits?: Partial<ProfileLimits>;
  sort?: SortSpec | null;
}

export interface AggregateValueResult {
  value: number | null;
  /** 对 count 而言为组内全部行数；其他聚合为实际参与计算的值数量 */
  validCount: number;
  /** 数值聚合包含空字符串和纯空白；非空计数只排除空字符串 */
  emptyCount: number;
  invalidCount: number;
  /** 因空值或非数值而未参与计算的数量 */
  skippedCount: number;
  /** 求和或均值溢出时为 true，对应 value 为 null */
  overflow: boolean;
}

export interface AggregateRow {
  /** 由原始分组值生成的稳定唯一键，不用于展示 */
  key: string;
  groupValues: string[];
  recordCount: number;
  values: AggregateValueResult[];
}

export interface MetricSummary extends AggregateMetricSpec {
  label: string;
  validCount: number;
  emptyCount: number;
  invalidCount: number;
  skippedCount: number;
  overflow: boolean;
}

export interface AggregateSummary {
  /** 输入数据行数，不含表头 */
  inputRows: number;
  /** 严格校验通过并实际进入分组的数据行数 */
  validRows: number;
  groupCount: number;
  /** 不同数值目标列的合计，避免同一列配置多个函数时重复计数 */
  numericColumns: number;
  validNumericValues: number;
  emptyNumericValues: number;
  invalidNumericValues: number;
  skippedNumericValues: number;
}

export interface AggregateResult {
  headers: string[];
  delimiter: ParsedCsv['delimiter'];
  groupColumns: string[];
  metrics: MetricSummary[];
  rows: AggregateRow[];
  summary: AggregateSummary;
  sort: SortSpec | null;
}

export interface ResultColumn {
  key: string;
  title: string;
  kind: 'group' | 'recordCount' | 'value' | 'empty' | 'invalid';
  groupIndex?: number;
  metricIndex?: number;
}

export interface ExportTable {
  columns: ResultColumn[];
  rows: string[][];
  content: string;
}

interface MetricAccumulator {
  validCount: number;
  emptyCount: number;
  invalidCount: number;
  sum: number;
  mean: number;
  min: number;
  max: number;
  sumOverflow: boolean;
  meanOverflow: boolean;
}

interface GroupAccumulator {
  groupValues: string[];
  recordCount: number;
  metrics: MetricAccumulator[];
}

type NumericClassification =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  | { kind: 'valid'; value: number };

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export const AGGREGATE_FUNCTIONS: AggregateFunction[] = [
  'count',
  'countNotEmpty',
  'sum',
  'avg',
  'min',
  'max',
];

export const NUMERIC_AGGREGATE_FUNCTIONS: NumericAggregateFunction[] = [
  'sum',
  'avg',
  'min',
  'max',
];

export const AGGREGATE_FN_LABELS: Record<AggregateFunction, string> = {
  count: '计数',
  countNotEmpty: '非空计数',
  sum: '求和',
  avg: '均值',
  min: '最小值',
  max: '最大值',
};

export const MAX_GROUP_COLUMNS = 3;

export function isNumericAggregate(
  fn: AggregateFunction,
): fn is NumericAggregateFunction {
  return NUMERIC_AGGREGATE_FUNCTIONS.includes(fn as NumericAggregateFunction);
}

/** 数值解析前去除首尾空白；空串和纯空白归为空值，其他不可解析文本归为非数值。 */
export function classifyNumericValue(rawValue: string): NumericClassification {
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return { kind: 'empty' };
  }
  if (!NUMBER_PATTERN.test(trimmed)) {
    return { kind: 'invalid' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return { kind: 'invalid' };
  }
  return { kind: 'valid', value };
}

export function metricLabel(column: string, fn: AggregateFunction): string {
  return `${column}_${AGGREGATE_FN_LABELS[fn]}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function validateConfig(headers: string[], config: AggregateConfig): void {
  if (!config.groupColumns || config.groupColumns.length === 0) {
    throw new Error('请至少选择 1 个分组字段');
  }
  if (config.groupColumns.length > MAX_GROUP_COLUMNS) {
    throw new Error(`最多选择 ${MAX_GROUP_COLUMNS} 个分组字段`);
  }
  if (new Set(config.groupColumns).size !== config.groupColumns.length) {
    throw new Error('分组字段不能重复选择');
  }
  for (const column of config.groupColumns) {
    if (!headers.includes(column)) {
      throw new Error(
        `分组字段「${column}」不存在；可用列：${headers.join('、')}`,
      );
    }
  }

  if (!config.metrics || config.metrics.length === 0) {
    throw new Error('请至少添加 1 个聚合项');
  }

  const seen = new Set<string>();
  config.metrics.forEach((metric, index) => {
    if (!AGGREGATE_FUNCTIONS.includes(metric.fn)) {
      throw new Error(`第 ${index + 1} 个聚合项使用了不支持的聚合方式`);
    }
    if (!headers.includes(metric.column)) {
      throw new Error(
        `第 ${index + 1} 个聚合项的目标列「${metric.column}」不存在；可用列：${headers.join('、')}`,
      );
    }
    const identity = `${metric.column}\u0000${metric.fn}`;
    if (seen.has(identity)) {
      throw new Error(
        `聚合项「${metricLabel(metric.column, metric.fn)}」重复，请修改或移除重复项`,
      );
    }
    seen.add(identity);
  });
}

function createMetricAccumulator(): MetricAccumulator {
  return {
    validCount: 0,
    emptyCount: 0,
    invalidCount: 0,
    sum: 0,
    mean: 0,
    min: Number.POSITIVE_INFINITY,
    max: Number.NEGATIVE_INFINITY,
    sumOverflow: false,
    meanOverflow: false,
  };
}

function createGroup(
  groupValues: string[],
  metricCount: number,
): GroupAccumulator {
  return {
    groupValues,
    recordCount: 0,
    metrics: Array.from({ length: metricCount }, createMetricAccumulator),
  };
}

function accumulateMetric(
  accumulator: MetricAccumulator,
  rawValue: string,
  fn: AggregateFunction,
  recordCount: number,
): void {
  if (fn === 'count') {
    accumulator.validCount = recordCount;
    return;
  }

  if (fn === 'countNotEmpty') {
    if (rawValue.length === 0) {
      accumulator.emptyCount += 1;
    } else {
      accumulator.validCount += 1;
    }
    return;
  }

  const classified = classifyNumericValue(rawValue);
  if (classified.kind === 'empty') {
    accumulator.emptyCount += 1;
    return;
  }
  if (classified.kind === 'invalid') {
    accumulator.invalidCount += 1;
    return;
  }

  const numeric = classified.value;
  accumulator.validCount += 1;
  accumulator.min = Math.min(accumulator.min, numeric);
  accumulator.max = Math.max(accumulator.max, numeric);

  if (!accumulator.sumOverflow) {
    const nextSum = accumulator.sum + numeric;
    if (Number.isFinite(nextSum)) {
      accumulator.sum = nextSum;
    } else {
      accumulator.sumOverflow = true;
    }
  }

  if (!accumulator.meanOverflow) {
    // 增量均值并先除以 n，避免先求极大总和再除法导致溢出。
    const count = accumulator.validCount;
    const nextMean =
      accumulator.mean + numeric / count - accumulator.mean / count;
    if (Number.isFinite(nextMean)) {
      accumulator.mean = nextMean;
    } else {
      accumulator.meanOverflow = true;
    }
  }
}

function finalizeMetric(
  accumulator: MetricAccumulator,
  fn: AggregateFunction,
  recordCount: number,
): AggregateValueResult {
  const skippedCount =
    fn === 'count'
      ? 0
      : fn === 'countNotEmpty'
        ? accumulator.emptyCount
        : accumulator.emptyCount + accumulator.invalidCount;

  let value: number | null = null;
  let overflow = false;

  if (fn === 'count') {
    value = recordCount;
  } else if (fn === 'countNotEmpty') {
    value = accumulator.validCount;
  } else if (accumulator.validCount > 0) {
    if (fn === 'sum') {
      overflow = accumulator.sumOverflow;
      value = overflow ? null : accumulator.sum;
    } else if (fn === 'avg') {
      overflow = accumulator.meanOverflow;
      value = overflow ? null : accumulator.mean;
    } else if (fn === 'min') {
      value = accumulator.min;
    } else {
      value = accumulator.max;
    }
  }

  return {
    value,
    validCount:
      fn === 'count' || fn === 'countNotEmpty'
        ? accumulator.validCount || (fn === 'count' ? recordCount : 0)
        : accumulator.validCount,
    emptyCount: accumulator.emptyCount,
    invalidCount: accumulator.invalidCount,
    skippedCount,
    overflow,
  };
}

function parseSortKey(
  key: string,
  row: AggregateRow,
): string | number | null {
  if (key === 'recordCount') {
    return row.recordCount;
  }
  if (key.startsWith('group:')) {
    const index = Number(key.slice('group:'.length));
    return row.groupValues[index] ?? null;
  }
  if (key.startsWith('metric:')) {
    const index = Number(key.slice('metric:'.length));
    return row.values[index]?.value ?? null;
  }
  return null;
}

/** 稳定排序：比较结果为 0 时保持首次出现顺序；空聚合值始终排在最后。 */
export function sortAggregateRows(
  rows: readonly AggregateRow[],
  sort: SortSpec | null | undefined,
): AggregateRow[] {
  if (!sort) {
    return [...rows];
  }
  const direction = sort.direction === 'desc' ? -1 : 1;
  return [...rows].sort((left, right) => {
    const leftValue = parseSortKey(sort.key, left);
    const rightValue = parseSortKey(sort.key, right);
    if (leftValue === null && rightValue === null) {
      return 0;
    }
    if (leftValue === null) {
      return 1;
    }
    if (rightValue === null) {
      return -1;
    }
    let comparison: number;
    if (typeof leftValue === 'number' && typeof rightValue === 'number') {
      comparison = leftValue - rightValue;
    } else {
      comparison = compareText(String(leftValue), String(rightValue));
    }
    return comparison === 0 ? 0 : comparison * direction;
  });
}

function summarize(
  inputRows: number,
  rows: AggregateRow[],
  metrics: MetricSummary[],
  groupCount: number,
): AggregateSummary {
  const numericColumnIndexes = new Set(
    metrics
      .filter((metric) => isNumericAggregate(metric.fn))
      .map((metric) => metric.column),
  );

  let validNumericValues = 0;
  let emptyNumericValues = 0;
  let invalidNumericValues = 0;
  for (const column of numericColumnIndexes) {
    const metricIndex = metrics.findIndex(
      (metric) => metric.column === column && isNumericAggregate(metric.fn),
    );
    const totals = rows.reduce(
      (sum, row) => {
        const value = row.values[metricIndex]!;
        sum.valid += value.validCount;
        sum.empty += value.emptyCount;
        sum.invalid += value.invalidCount;
        return sum;
      },
      { valid: 0, empty: 0, invalid: 0 },
    );
    validNumericValues += totals.valid;
    emptyNumericValues += totals.empty;
    invalidNumericValues += totals.invalid;
  }

  return {
    inputRows,
    validRows: inputRows,
    groupCount,
    numericColumns: numericColumnIndexes.size,
    validNumericValues,
    emptyNumericValues,
    invalidNumericValues,
    skippedNumericValues: emptyNumericValues + invalidNumericValues,
  };
}

/** 对已通过 parseCsv 校验的数据执行分组聚合。 */
export function aggregateParsedCsv(
  parsed: ParsedCsv,
  config: AggregateConfig,
  options: Pick<AggregateOptions, 'sort'> = {},
): AggregateResult {
  validateConfig(parsed.headers, config);
  if (parsed.rows.length === 0) {
    throw new Error('CSV 第 1 行后没有数据行，无法生成聚合结果');
  }

  const groupIndexes = config.groupColumns.map((column) =>
    parsed.headers.indexOf(column),
  );
  const metricIndexes = config.metrics.map((metric) =>
    parsed.headers.indexOf(metric.column),
  );
  const groups = new Map<string, GroupAccumulator>();

  for (const row of parsed.rows) {
    const groupValues = groupIndexes.map((index) => row[index]!);
    const groupKey = JSON.stringify(groupValues);
    let group = groups.get(groupKey);
    if (!group) {
      group = createGroup(groupValues, config.metrics.length);
      groups.set(groupKey, group);
    }
    group.recordCount += 1;

    config.metrics.forEach((metric, metricIndex) => {
      accumulateMetric(
        group.metrics[metricIndex]!,
        row[metricIndexes[metricIndex]!]!,
        metric.fn,
        group.recordCount,
      );
    });
  }

  const rows: AggregateRow[] = [...groups.values()].map((group) => ({
    key: JSON.stringify(group.groupValues),
    groupValues: group.groupValues,
    recordCount: group.recordCount,
    values: group.metrics.map((accumulator, index) =>
      finalizeMetric(
        accumulator,
        config.metrics[index]!.fn,
        group.recordCount,
      ),
    ),
  }));

  const metrics: MetricSummary[] = config.metrics.map((metric, index) => {
    const totals = rows.reduce(
      (sum, row) => {
        const value = row.values[index]!;
        sum.valid += value.validCount;
        sum.empty += value.emptyCount;
        sum.invalid += value.invalidCount;
        sum.skipped += value.skippedCount;
        sum.overflow ||= value.overflow;
        return sum;
      },
      { valid: 0, empty: 0, invalid: 0, skipped: 0, overflow: false },
    );

    if (isNumericAggregate(metric.fn) && totals.valid === 0) {
      throw new Error(
        `聚合项「${metricLabel(metric.column, metric.fn)}」没有任何可解析的有限数值；请更换目标列或改用计数/非空计数，未生成零值汇总`,
      );
    }

    return {
      ...metric,
      label: metricLabel(metric.column, metric.fn),
      validCount: totals.valid,
      emptyCount: totals.empty,
      invalidCount: totals.invalid,
      skippedCount: totals.skipped,
      overflow: totals.overflow,
    };
  });

  const summary = summarize(parsed.rows.length, rows, metrics, groups.size);
  const sort = options.sort ?? null;
  const sortedRows = sortAggregateRows(rows, sort);

  return {
    headers: parsed.headers,
    delimiter: parsed.delimiter,
    groupColumns: [...config.groupColumns],
    metrics,
    rows: sortedRows,
    summary,
    sort,
  };
}

/** 解析并聚合单个 CSV；表头、重复表头、列数异常和上限错误会直接抛出。 */
export function aggregateCsv(
  text: string,
  config: AggregateConfig,
  options: AggregateOptions = {},
): AggregateResult {
  const parsed = parseCsv(text, {
    source: options.source ?? 'CSV',
    limits: options.limits,
  });
  return aggregateParsedCsv(parsed, config, { sort: options.sort });
}

/** 找出至少包含一个有限可解析数值的列，供界面限制数值函数选择。 */
export function findNumericColumns(parsed: ParsedCsv): string[] {
  return parsed.headers.filter((_, columnIndex) =>
    parsed.rows.some(
      (row) => classifyNumericValue(row[columnIndex] ?? '').kind === 'valid',
    ),
  );
}

/** 构造导出列。数值与非空计数的跳过数量按组随行导出，计数没有跳过列。 */
export function getExportColumns(result: AggregateResult): ResultColumn[] {
  const columns: ResultColumn[] = result.groupColumns.map((title, index) => ({
    key: `group:${index}`,
    title,
    kind: 'group',
    groupIndex: index,
  }));
  columns.push({ key: 'recordCount', title: '记录数', kind: 'recordCount' });

  result.metrics.forEach((metric, metricIndex) => {
    columns.push({
      key: `metric:${metricIndex}`,
      title: metric.label,
      kind: 'value',
      metricIndex,
    });
    if (metric.fn !== 'count') {
      columns.push({
        key: `metric:${metricIndex}:empty`,
        title: `${metric.label}_空值跳过`,
        kind: 'empty',
        metricIndex,
      });
    }
    if (isNumericAggregate(metric.fn)) {
      columns.push({
        key: `metric:${metricIndex}:invalid`,
        title: `${metric.label}_非数值跳过`,
        kind: 'invalid',
        metricIndex,
      });
    }
  });

  return columns;
}

function exportCell(
  row: AggregateRow,
  column: ResultColumn,
): string | number | null {
  if (column.kind === 'group') {
    return row.groupValues[column.groupIndex!] ?? '';
  }
  if (column.kind === 'recordCount') {
    return row.recordCount;
  }
  const metric = row.values[column.metricIndex!]!;
  if (column.kind === 'value') {
    // null 导出为空单元格/JSON null，不能写成 0、NaN 或 Infinity。
    return metric.value;
  }
  if (column.kind === 'empty') {
    return metric.emptyCount;
  }
  return metric.invalidCount;
}

/**
 * 生成当前排序下的全部结果；rows 参数可传入当前排序后的完整行集合。
 * 数值使用未经小数位格式化的原始计算结果，null 输出为空字符串。
 */
export function buildCsvExport(
  result: AggregateResult,
  rows: readonly AggregateRow[] = result.rows,
): ExportTable {
  const columns = getExportColumns(result);
  const tableRows = rows.map((row) =>
    columns.map((column) => {
      const cell = exportCell(row, column);
      return cell === null ? '' : String(cell);
    }),
  );
  return {
    columns,
    rows: tableRows,
    content: serializeCsv([
      columns.map((column) => column.title),
      ...tableRows,
    ]),
  };
}

/** JSON 包含 metadata 与当前排序下的全部行对象；数值同样不做展示性四舍五入。 */
export function buildJsonExport(
  result: AggregateResult,
  rows: readonly AggregateRow[] = result.rows,
  sort: SortSpec | null = result.sort,
): string {
  const columns = getExportColumns(result);
  const rowObjects = rows.map((row) =>
    Object.fromEntries(
      columns.map((column) => [column.title, exportCell(row, column)]),
    ),
  );

  return JSON.stringify(
    {
      metadata: {
        groupColumns: result.groupColumns,
        sort,
        ...result.summary,
        metrics: result.metrics.map((metric) => ({
          column: metric.column,
          fn: metric.fn,
          label: metric.label,
          validCount: metric.validCount,
          emptyCount: metric.emptyCount,
          invalidCount: metric.invalidCount,
          skippedCount: metric.skippedCount,
          overflow: metric.overflow,
        })),
      },
      rows: rowObjects,
    },
    null,
    2,
  );
}

/** 仅用于界面展示；导出不经过此函数。 */
export function formatAggregateNumber(
  value: number | null,
  maxFractionDigits: number,
  integer = false,
): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return value.toLocaleString('zh-CN', {
    maximumFractionDigits: integer ? 0 : maxFractionDigits,
  });
}
