/**
 * CSV 数据画像核心：RFC 4180 风格解析、结构校验、确定性类型推断与逐列聚合。
 * 所有输入均在本地内存中处理，不依赖 DOM 或网络。
 */

export type CsvDelimiter = 'auto' | ',' | ';' | '\t';
export type DataType = 'integer' | 'number' | 'boolean' | 'date' | 'string';
export type InferredType = DataType | 'mixed' | 'empty';

export interface ProfileLimits {
  /** 去除 BOM 后的最大字符数 */
  maxCharacters: number;
  /** 最大数据行数（不含表头，也含列数异常行） */
  maxRows: number;
  /** 表头与全部数据行合计的最大单元格数 */
  maxCells: number;
}

export const DEFAULT_PROFILE_LIMITS: ProfileLimits = {
  maxCharacters: 5_000_000,
  maxRows: 100_000,
  maxCells: 1_000_000,
};

export interface ParseCsvOptions {
  delimiter?: CsvDelimiter;
  source?: string;
  /** 默认 true；false 时保留异常行并在解析结果中报告，不抛出列数异常 */
  strict?: boolean;
  limits?: Partial<ProfileLimits>;
}

export interface ColumnAnomaly {
  /** 从 0 开始的数据行序号 */
  rowIndex: number;
  /** 原 CSV 中的起始物理行号，字段内换行会影响该值 */
  line: number;
  expectedColumns: number;
  actualColumns: number;
  missingColumns: string[];
  extraCellCount: number;
  message: string;
}

export interface ParsedCsv {
  headers: string[];
  /** 全部数据记录，包括非严格模式下的异常行 */
  rows: string[][];
  rowLines: number[];
  anomalies: ColumnAnomaly[];
  delimiter: Exclude<CsvDelimiter, 'auto'>;
}

export interface TopValue {
  value: string;
  count: number;
  /** 占该列非缺失值的比例，范围 0–1 */
  ratio: number;
}

export interface ColumnProfile {
  index: number;
  name: string;
  /** 参与列统计的有效数据行数；非严格模式下排除异常行 */
  total: number;
  missing: number;
  empty: number;
  whitespace: number;
  nonEmpty: number;
  /** missing / total；total 为 0 时返回 0 */
  missingRate: number;
  /** empty / total；total 为 0 时返回 0，空串是缺失的子集 */
  emptyRate: number;
  /** 非缺失原始值的精确种类数，不做 trim、大小写或数值归一化 */
  unique: number;
  type: InferredType;
  min: number | null;
  max: number | null;
  mean: number | null;
  dateMin: string | null;
  dateMax: string | null;
  topValues: TopValue[];
  samples: string[];
}

export interface DuplicateRow {
  line: number;
  firstLine: number;
}

export interface ProfileSummary {
  columnCount: number;
  /** 全部数据记录数（不含表头），包括非严格模式下的异常行 */
  totalRows: number;
  validRows: number;
  invalidRows: number;
  /** 首次出现之后的完全重复副本数，仅比较有效行 */
  duplicateRows: number;
  duplicateGroups: number;
  /** 属于重复组的全部行数，包括每组第一次出现的行 */
  rowsInDuplicateGroups: number;
}

export interface CsvProfileResult {
  summary: ProfileSummary;
  columns: ColumnProfile[];
  anomalies: ColumnAnomaly[];
  duplicateRows: DuplicateRow[];
  delimiter: Exclude<CsvDelimiter, 'auto'>;
  limits: ProfileLimits;
}

interface ParsedRecord {
  cells: string[];
  line: number;
  started: boolean;
}

interface ScanOptions {
  maxCells?: number;
  maxRows?: number;
}

class CsvScanError extends Error {
  constructor(
    readonly line: number,
    readonly column: number,
    readonly reason: string,
    readonly headers: string[] | null,
  ) {
    super(`第 ${line} 行第 ${column} 列：${reason}`);
    this.name = 'CsvScanError';
  }
}

class CsvLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvLimitError';
  }
}

interface ColumnAccumulator {
  missing: number;
  empty: number;
  whitespace: number;
  nonEmpty: number;
  values: Set<string>;
  counts: Map<string, number>;
  samples: string[];
  sampleSet: Set<string>;
  kinds: Set<DataType>;
  numericCount: number;
  min: number;
  max: number;
  mean: number;
  dateMinEpoch: number;
  dateMaxEpoch: number;
  dateMin: string | null;
  dateMax: string | null;
}

const CANDIDATE_DELIMITERS: Array<Exclude<CsvDelimiter, 'auto'>> = [',', ';', '\t'];
const DELIMITER_PRIORITY: Record<Exclude<CsvDelimiter, 'auto'>, number> = {
  ',': 0,
  ';': 1,
  '\t': 2,
};
const INTEGER_PATTERN = /^[+-]?(?:0|[1-9]\d*)$/;
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const BOOLEAN_PATTERN = /^(?:true|false)$/i;
const DATE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function scanRecords(
  input: string,
  delimiter: Exclude<CsvDelimiter, 'auto'>,
  limits: ScanOptions = {},
): ParsedRecord[] {
  const records: ParsedRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let line = 1;
  let recordLine = 1;
  let started = false;
  let quoted = false;
  let closedQuote = false;
  let totalCells = 0;
  let headerCells: string[] | null = null;

  const checkCellLimit = () => {
    totalCells += 1;
    if (limits.maxCells !== undefined && totalCells > limits.maxCells) {
      throw new CsvLimitError(
        `单元格数超过上限 ${limits.maxCells.toLocaleString('zh-CN')}；请拆分文件或提高处理上限，未生成部分统计`,
      );
    }
  };

  const finishField = () => {
    cells.push(field);
    checkCellLimit();
    field = '';
    closedQuote = false;
  };

  const finishRecord = () => {
    finishField();
    if (limits.maxRows !== undefined && records.length > 0) {
      const dataRowNumber = records.length;
      if (dataRowNumber > limits.maxRows) {
        throw new CsvLimitError(
          `数据行数超过上限 ${limits.maxRows.toLocaleString('zh-CN')}；请拆分文件，未静默截断或生成部分统计`,
        );
      }
    }
    if (records.length === 0) {
      headerCells = [...cells];
    }
    records.push({ cells, line: recordLine, started });
    cells = [];
    started = false;
    recordLine = line;
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;

    if (quoted) {
      started = true;
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        if (char === '\r' || char === '\n') {
          line += 1;
          if (char === '\r' && input[index + 1] === '\n') {
            field += '\r\n';
            index += 1;
          } else {
            field += char;
          }
        } else {
          field += char;
        }
      }
      continue;
    }

    if (closedQuote) {
      if (char === delimiter) {
        finishField();
        started = true;
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && input[index + 1] === '\n') {
          index += 1;
        }
        line += 1;
        finishRecord();
        recordLine = line;
      } else {
        throw new CsvScanError(
          recordLine,
          cells.length + 1,
          '闭合双引号后存在多余字符',
          headerCells,
        );
      }
      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        quoted = true;
        started = true;
      } else {
        throw new CsvScanError(
          recordLine,
          cells.length + 1,
          '未加引号的字段中不能出现双引号',
          headerCells,
        );
      }
    } else if (char === delimiter) {
      finishField();
      started = true;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') {
        index += 1;
      }
      line += 1;
      finishRecord();
      recordLine = line;
    } else {
      field += char;
      if (char !== ' ' && char !== '\t') {
        started = true;
      }
    }
  }

  if (quoted) {
    throw new CsvScanError(
      recordLine,
      cells.length + 1,
      '存在未闭合的双引号',
      headerCells,
    );
  }

  // 文件末尾的一个换行已经结束记录；没有新字段时不再补造空行。
  if (started || field.length > 0 || cells.length > 0) {
    finishRecord();
  }

  return records;
}

/**
 * 选择分隔符：先排除完全无法切出多列的候选，再比较数据行与表头的一致性、
 * 异常行和异常单元格数量，最后才比较表头列数。无法区分时按逗号、分号、Tab 回退。
 * 使用完整输入可避免采样恰好截断长引号字段而误判。
 */
export function detectDelimiter(
  text: string,
  limits: Partial<Pick<ProfileLimits, 'maxRows' | 'maxCells'>> = {},
): Exclude<CsvDelimiter, 'auto'> {
  const input = text.replace(/^\uFEFF/, '');
  let best = CANDIDATE_DELIMITERS[0]!;
  let bestScore: number[] = [];
  let bestFitsHeader = false;
  let firstLimitError: CsvLimitError | null = null;

  for (const candidate of CANDIDATE_DELIMITERS) {
    let records: ParsedRecord[];
    try {
      records = scanRecords(input, candidate, limits);
    } catch (error) {
      // 错误候选可能把内容解析为未闭合引号；忽略语法错误，继续评估其他候选。
      // 上限异常先保留：它可能只是错误分隔符切出了过多单元格。
      if (error instanceof CsvLimitError) {
        firstLimitError ??= error;
        continue;
      }
      if (!(error instanceof CsvScanError)) {
        throw error;
      }
      continue;
    }

    const headerCount = records[0]?.cells.length ?? 1;
    const dataRecords = records.slice(1);
    const hasMultipleCells = records.some((record) => record.cells.length > 1);
    let matchingRows = 0;
    let anomalousCells = 0;
    for (const record of dataRecords) {
      const difference = record.cells.length - headerCount;
      if (difference === 0) {
        matchingRows += 1;
      } else {
        anomalousCells += Math.abs(difference);
      }
    }
    const invalidRows = dataRecords.length - matchingRows;
    const allRowsMatch = dataRecords.length > 0 && invalidRows === 0 ? 1 : 0;
    const score = [
      // 完全没有切出多列的候选不参与结构优劣比较，否则它会凭“零异常”胜出。
      hasMultipleCells ? 1 : 0,
      allRowsMatch,
      -invalidRows,
      -anomalousCells,
      matchingRows,
      headerCount,
      -DELIMITER_PRIORITY[candidate],
    ];

    let better = false;
    for (let index = 0; index < score.length; index += 1) {
      const current = score[index]!;
      const previous = bestScore[index] ?? -Infinity;
      if (current !== previous) {
        better = current > previous;
        break;
      }
    }
    if (bestScore.length === 0 || better) {
      best = candidate;
      bestScore = score;
      bestFitsHeader =
        hasMultipleCells && (dataRecords.length === 0 || invalidRows === 0);
    }
  }

  // 只有存在能一致解释表头和全部数据行的候选时，才把其他候选触发的上限
  // 视为错误分隔符的副产品；否则真实超限必须明确报出，不能被语法错误吞掉。
  if (firstLimitError && !bestFitsHeader) {
    throw firstLimitError;
  }

  return best;
}

function makeAnomaly(
  record: ParsedRecord,
  rowIndex: number,
  headers: string[],
): ColumnAnomaly {
  const expectedColumns = headers.length;
  const actualColumns = record.cells.length;
  const missingColumns =
    actualColumns < expectedColumns ? headers.slice(actualColumns) : [];
  const extraCellCount = Math.max(0, actualColumns - expectedColumns);
  const detail =
    missingColumns.length > 0
      ? `缺少列：${missingColumns.map((name) => `「${name}」`).join('、')}`
      : `多出 ${extraCellCount} 个单元格（第 ${expectedColumns + 1} 列起无对应表头）；期望表头：${headers.join('、')}`;

  return {
    rowIndex,
    line: record.line,
    expectedColumns,
    actualColumns,
    missingColumns,
    extraCellCount,
    message:
      `第 ${record.line} 行：列数异常，期望 ${expectedColumns} 列，实际 ${actualColumns} 列；${detail}`,
  };
}

/** 解析、校验并定位 CSV；默认遇到首个列数异常即中止。 */
export function parseCsv(text: string, options: ParseCsvOptions = {}): ParsedCsv {
  const source = options.source ?? 'CSV';
  const strict = options.strict ?? true;
  const limits: ProfileLimits = { ...DEFAULT_PROFILE_LIMITS, ...options.limits };
  const input = text.replace(/^\uFEFF/, '');

  if (input.trim().length === 0) {
    throw new Error(`${source} 第 1 行：内容为空，请提供表头和至少一列`);
  }
  if (input.length > limits.maxCharacters) {
    throw new Error(
      `${source} 输入过大：最多支持 ${limits.maxCharacters.toLocaleString('zh-CN')} 个字符，当前为 ${input.length.toLocaleString('zh-CN')}；请拆分文件，未生成部分统计`,
    );
  }

  const delimiter = options.delimiter ?? 'auto';
  let separator: Exclude<CsvDelimiter, 'auto'>;
  let records: ParsedRecord[];
  try {
    separator =
      delimiter === 'auto'
        ? detectDelimiter(input, {
            maxCells: limits.maxCells,
            maxRows: limits.maxRows,
          })
        : delimiter;
    records = scanRecords(input, separator, {
      maxCells: limits.maxCells,
      maxRows: limits.maxRows,
    });
  } catch (error) {
    if (error instanceof CsvScanError) {
      const header = error.headers?.[error.column - 1]?.trim();
      const columnName = header ? `（列名「${header}」）` : '';
      throw new Error(
        `${source} 第 ${error.line} 行第 ${error.column} 列${columnName}：${error.reason}`,
      );
    }
    const reason = error instanceof Error ? error.message : 'CSV 解析失败';
    throw new Error(`${source} ${reason}`);
  }

  const headerRecord = records[0];
  if (!headerRecord) {
    throw new Error(`${source} 第 1 行：缺少表头`);
  }

  const rawHeaders = headerRecord.cells;
  const headers = rawHeaders.map((header) => header.trim());
  const seen = new Map<string, number>();
  headers.forEach((header, index) => {
    if (header.length === 0) {
      throw new Error(`${source} 第 1 行第 ${index + 1} 列：表头不能为空`);
    }
    const previousIndex = seen.get(header);
    if (previousIndex !== undefined) {
      throw new Error(
        `${source} 第 1 行：表头「${header}」重复（第 ${previousIndex + 1} 列与第 ${index + 1} 列）`,
      );
    }
    seen.set(header, index);
  });

  const dataRecords = records.slice(1);
  const anomalies = dataRecords
    .map((record, rowIndex) => ({ record, anomaly: makeAnomaly(record, rowIndex, headers) }))
    .filter(({ record }) => record.cells.length !== headers.length)
    .map(({ anomaly }) => anomaly);

  if (strict && anomalies[0]) {
    throw new Error(`${source} ${anomalies[0].message}`);
  }

  return {
    headers,
    rows: dataRecords.map((record) => record.cells),
    rowLines: dataRecords.map((record) => record.line),
    anomalies,
    delimiter: separator,
  };
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * 识别去除首尾空白后的单个非缺失值。
 * 整数不接受前导零（0、-0 除外）或超出安全整数范围；数值必须为有限 Number。
 * 布尔仅接受 true/false（忽略大小写）；日期支持 YYYY-MM-DD 和常见 ISO 日期时间。
 */
export function inferValueType(rawValue: string): DataType {
  const value = rawValue.trim();
  if (/^[+-]?0\d+$/.test(value)) {
    return 'string';
  }
  if (INTEGER_PATTERN.test(value)) {
    const number = Number(value);
    if (Number.isSafeInteger(number)) {
      return 'integer';
    }
    return 'string';
  }
  if (NUMBER_PATTERN.test(value) && Number.isFinite(Number(value))) {
    return 'number';
  }
  if (BOOLEAN_PATTERN.test(value)) {
    return 'boolean';
  }
  if (parseDateValue(value) !== null) {
    return 'date';
  }
  return 'string';
}

function parseDateValue(value: string): number | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] === undefined ? 0 : Number(match[4]);
  const minute = match[5] === undefined ? 0 : Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  if (
    year < 1000 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const fraction = (match[7] ?? '').slice(0, 3).padEnd(3, '0');
  const millisecond = fraction ? Number(fraction) : 0;
  let epoch = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const zone = match[8];
  if (zone && zone.toUpperCase() !== 'Z') {
    const zoneMatch = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
    if (!zoneMatch) {
      return null;
    }
    const offsetHour = Number(zoneMatch[2]);
    const offsetMinute = Number(zoneMatch[3]);
    if (offsetHour > 23 || offsetMinute > 59) {
      return null;
    }
    const offset = (offsetHour * 60 + offsetMinute) * 60_000;
    epoch += zoneMatch[1] === '+' ? -offset : offset;
  }
  return Number.isFinite(epoch) ? epoch : null;
}

function createAccumulator(): ColumnAccumulator {
  return {
    missing: 0,
    empty: 0,
    whitespace: 0,
    nonEmpty: 0,
    values: new Set(),
    counts: new Map(),
    samples: [],
    sampleSet: new Set(),
    kinds: new Set(),
    numericCount: 0,
    min: Number.POSITIVE_INFINITY,
    max: Number.NEGATIVE_INFINITY,
    mean: 0,
    dateMinEpoch: Number.POSITIVE_INFINITY,
    dateMaxEpoch: Number.NEGATIVE_INFINITY,
    dateMin: null,
    dateMax: null,
  };
}

function collectValue(accumulator: ColumnAccumulator, rawValue: string): void {
  if (rawValue.length === 0 || rawValue.trim().length === 0) {
    accumulator.missing += 1;
    if (rawValue.length === 0) {
      accumulator.empty += 1;
    } else {
      accumulator.whitespace += 1;
    }
    return;
  }

  accumulator.nonEmpty += 1;
  accumulator.values.add(rawValue);
  accumulator.counts.set(rawValue, (accumulator.counts.get(rawValue) ?? 0) + 1);
  if (!accumulator.sampleSet.has(rawValue) && accumulator.samples.length < 3) {
    accumulator.sampleSet.add(rawValue);
    accumulator.samples.push(rawValue);
  }

  const kind = inferValueType(rawValue);
  accumulator.kinds.add(kind);
  const trimmed = rawValue.trim();

  if (kind === 'integer' || kind === 'number') {
    const numeric = Number(trimmed);
    accumulator.numericCount += 1;
    accumulator.min = Math.min(accumulator.min, numeric);
    accumulator.max = Math.max(accumulator.max, numeric);
    // 增量均值并先除以 n，避免两个极大数求和时溢出。
    accumulator.mean += numeric / accumulator.numericCount - accumulator.mean / accumulator.numericCount;
  } else if (kind === 'date') {
    const epoch = parseDateValue(trimmed)!;
    if (epoch < accumulator.dateMinEpoch) {
      accumulator.dateMinEpoch = epoch;
      accumulator.dateMin = trimmed;
    }
    if (epoch > accumulator.dateMaxEpoch) {
      accumulator.dateMaxEpoch = epoch;
      accumulator.dateMax = trimmed;
    }
  }
}

function finalType(kinds: Set<DataType>, nonEmpty: number): InferredType {
  if (nonEmpty === 0) {
    return 'empty';
  }
  if (kinds.size === 1) {
    return kinds.values().next().value ?? 'string';
  }
  if (kinds.size === 2 && kinds.has('integer') && kinds.has('number')) {
    return 'number';
  }
  return 'mixed';
}

function finalizeColumn(
  name: string,
  index: number,
  total: number,
  accumulator: ColumnAccumulator,
): ColumnProfile {
  const type = finalType(accumulator.kinds, accumulator.nonEmpty);
  const numeric = type === 'integer' || type === 'number';
  const topValues = [...accumulator.counts.entries()]
    .map(([value, count]) => ({
      value,
      count,
      ratio: accumulator.nonEmpty === 0 ? 0 : count / accumulator.nonEmpty,
    }))
    .sort(
      (left, right) =>
        right.count - left.count || compareText(left.value, right.value),
    )
    .slice(0, 5);

  return {
    index,
    name,
    total,
    missing: accumulator.missing,
    empty: accumulator.empty,
    whitespace: accumulator.whitespace,
    nonEmpty: accumulator.nonEmpty,
    missingRate: total === 0 ? 0 : accumulator.missing / total,
    emptyRate: total === 0 ? 0 : accumulator.empty / total,
    unique: accumulator.values.size,
    type,
    min: numeric && accumulator.numericCount > 0 ? accumulator.min : null,
    max: numeric && accumulator.numericCount > 0 ? accumulator.max : null,
    mean: numeric && accumulator.numericCount > 0 ? accumulator.mean : null,
    dateMin: type === 'date' ? accumulator.dateMin : null,
    dateMax: type === 'date' ? accumulator.dateMax : null,
    topValues,
    samples: accumulator.samples,
  };
}

function serializedRow(row: string[]): string {
  return JSON.stringify(row);
}

/** 对已通过表头校验的 CSV 聚合；非严格模式下异常行不进入列统计与重复行比较。 */
export function buildProfile(parsed: ParsedCsv, limits: ProfileLimits): CsvProfileResult {
  const invalidIndexes = new Set(parsed.anomalies.map((anomaly) => anomaly.rowIndex));
  const validRowIndexes = parsed.rows
    .keys()
    .filter((rowIndex) => !invalidIndexes.has(rowIndex));
  const validRows = parsed.rows.length - invalidIndexes.size;
  const accumulators = parsed.headers.map(() => createAccumulator());
  const duplicateMap = new Map<
    string,
    { count: number; firstLine: number; lines: number[] }
  >();
  const duplicateRows: DuplicateRow[] = [];

  for (const rowIndex of validRowIndexes) {
    const row = parsed.rows[rowIndex]!;
    const line = parsed.rowLines[rowIndex] ?? rowIndex + 2;
    row.forEach((value, columnIndex) => {
      const accumulator = accumulators[columnIndex];
      if (accumulator) {
        collectValue(accumulator, value);
      }
    });

    const key = serializedRow(row);
    const existing = duplicateMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.lines.push(line);
      duplicateRows.push({ line, firstLine: existing.firstLine });
    } else {
      duplicateMap.set(key, { count: 1, firstLine: line, lines: [line] });
    }
  }

  const duplicateGroups = [...duplicateMap.values()].filter((group) => group.count > 1);
  const rowsInDuplicateGroups = duplicateGroups.reduce((sum, group) => sum + group.count, 0);

  return {
    summary: {
      columnCount: parsed.headers.length,
      totalRows: parsed.rows.length,
      validRows,
      invalidRows: invalidIndexes.size,
      duplicateRows: duplicateRows.length,
      duplicateGroups: duplicateGroups.length,
      rowsInDuplicateGroups,
    },
    columns: parsed.headers.map((name, index) =>
      finalizeColumn(name, index, validRows, accumulators[index]!),
    ),
    anomalies: parsed.anomalies,
    duplicateRows,
    delimiter: parsed.delimiter,
    limits,
  };
}

/** 解析并生成完整画像；任何解析、表头或严格模式列数错误都会直接抛出且不返回结果。 */
export function profileCsv(text: string, options: ParseCsvOptions = {}): CsvProfileResult {
  const limits: ProfileLimits = { ...DEFAULT_PROFILE_LIMITS, ...options.limits };
  const parsed = parseCsv(text, { ...options, limits });
  return buildProfile(parsed, limits);
}
