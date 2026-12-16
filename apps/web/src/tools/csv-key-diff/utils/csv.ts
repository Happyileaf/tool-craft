/**
 * 基于主键的 CSV 对比核心：RFC 4180 解析、结构校验、复合键对齐、筛选与导出。
 * 所有函数均为纯函数，不依赖运行时 DOM，也不会发起网络请求。
 */

/** 列分隔符；auto 根据候选分隔符的表头与数据行一致性选择 */
export type CsvDelimiter = 'auto' | ',' | ';' | '\t' | '|';

/** 差异状态 */
export type DiffStatus = 'added' | 'removed' | 'modified' | 'unchanged';

/** 状态筛选，all 表示全部四类 */
export type DiffStatusFilter = 'all' | DiffStatus;

/** CSV 表，行号通过 WeakMap 关联，不改变对外的 headers / rows 结构 */
export interface CsvTable {
  headers: string[];
  rows: string[][];
}

/** 单个字段的旧值与新值 */
export interface FieldChange {
  column: string;
  /** 设计约定的旧值字段，与 oldValue 相同 */
  old: string;
  /** 设计约定的新值字段，与 newValue 相同 */
  new: string;
  oldValue: string;
  newValue: string;
}

/** 一条按主键对齐后的行差异 */
export interface DiffEntry {
  status: DiffStatus;
  /** 便于展示与搜索的复合主键文本 */
  key: string;
  /** 按所选主键顺序排列的原始主键值 */
  keyValues: string[];
  /** 无歧义的内部复合键序列化结果 */
  keyId: string;
  /** 修改行仅含发生变化的比较列；新增 / 删除含全部非主键交集列 */
  changes: FieldChange[];
  oldRow: Record<string, string> | null;
  newRow: Record<string, string> | null;
  oldLine: number | null;
  newLine: number | null;
}

/** 四类行数量 */
export interface DiffSummary {
  added: number;
  removed: number;
  modified: number;
  unchanged: number;
}

/** 完整对比结果；出现校验错误时不会返回部分结果 */
export interface DiffResult {
  keyColumns: string[];
  compareColumns: string[];
  commonColumns: string[];
  summary: DiffSummary;
  entries: DiffEntry[];
}

/** 对比选项 */
export interface CompareOptions {
  /** 复合主键列，至少一列，且必须同时存在于新旧表头 */
  keyColumns?: string[];
  /** keyColumns 的简写别名 */
  keys?: string[];
  /** 参与修改比较的列；省略时使用除主键外的全部交集列，显式传 [] 表示不比较任何字段 */
  compareColumns?: string[];
  /** 旧文件在错误信息中的名称 */
  oldLabel?: string;
  /** 新文件在错误信息中的名称 */
  newLabel?: string;
}

/** 从 CSV 文本直接对比时的选项 */
export interface CompareCsvOptions extends CompareOptions {
  delimiter?: CsvDelimiter;
  oldDelimiter?: CsvDelimiter;
  newDelimiter?: CsvDelimiter;
}

/** 筛选选项；search 对复合主键做不区分大小写的包含匹配 */
export interface DiffFilterOptions {
  status?: DiffStatusFilter;
  search?: string;
}

/** 扁平化的差异导出记录 */
export interface DiffExportRow {
  change_type: Exclude<DiffStatus, 'unchanged'>;
  key: string;
  field: string;
  old_value: string;
  new_value: string;
  status: Exclude<DiffStatus, 'unchanged'>;
  column: string;
  oldValue: string;
  newValue: string;
}

interface ParsedRecord {
  cells: string[];
  line: number;
  /** 本行是否出现过字段内容、引号或分隔符；用于区分真正的空行 */
  started: boolean;
}

const CANDIDATE_DELIMITERS: Array<Exclude<CsvDelimiter, 'auto'>> = [',', ';', '\t', '|'];
const rowLineNumbers = new WeakMap<CsvTable, number[]>();

/**
 * 检测实际分隔符：优先选择表头列数更多的候选，其次选择数据行列数更一致的候选。
 *
 * @param text - 已去除 BOM 的 CSV 原文
 * @returns 探测到的分隔符，无法区分时默认逗号
 */
export function detectDelimiter(text: string): Exclude<CsvDelimiter, 'auto'> {
  let best: Exclude<CsvDelimiter, 'auto'> = ',';
  let bestHeaderCount = 1;
  let bestMatchingRows = -1;
  let bestTotalRows = 0;

  for (const candidate of CANDIDATE_DELIMITERS) {
    try {
      const records = scanRecords(text, candidate);
      const headerCount = records[0]?.cells.length ?? 1;
      const dataRecords = records.slice(1);
      const matchingRows = dataRecords.filter(
        (record) => record.cells.length === headerCount,
      ).length;
      const consistent = dataRecords.every((record) => record.cells.length === headerCount);
      const bestConsistent = bestTotalRows === 0 || bestMatchingRows === bestTotalRows;

      const betterHeader = headerCount > bestHeaderCount;
      const betterConsistency =
        headerCount === bestHeaderCount &&
        dataRecords.length > 0 &&
        consistent &&
        !bestConsistent;
      const betterMatchCount =
        headerCount === bestHeaderCount &&
        consistent === bestConsistent &&
        matchingRows > bestMatchingRows;

      if (betterHeader || betterConsistency || betterMatchCount) {
        best = candidate;
        bestHeaderCount = headerCount;
        bestMatchingRows = matchingRows;
        bestTotalRows = dataRecords.length;
      }
    } catch {
      // 错误分隔符可能把引号解析为未闭合状态；忽略该候选，继续尝试其他分隔符。
    }
  }

  return best;
}

/**
 * 扫描 CSV 记录，保留每条记录的起始物理行号。
 * 支持双引号、"" 转义、字段内换行以及 LF / CRLF / CR。
 */
function scanRecords(input: string, delimiter: Exclude<CsvDelimiter, 'auto'>): ParsedRecord[] {
  const records: ParsedRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let line = 1;
  let recordLine = 1;
  let started = false;
  let quoted = false;
  let closedQuote = false;

  const finishField = () => {
    cells.push(field);
    field = '';
    closedQuote = false;
  };

  const finishRecord = () => {
    finishField();
    records.push({ cells, line: recordLine, started });
    cells = [];
    started = false;
    recordLine = line;
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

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
        throw new Error(`第 ${recordLine} 行：闭合引号后存在多余字符`);
      }
      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        quoted = true;
        started = true;
      } else {
        throw new Error(`第 ${recordLine} 行：未加引号的字段中不能出现双引号`);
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
    throw new Error(`第 ${recordLine} 行：存在未闭合的双引号`);
  }

  // 文件末尾换行已经产生记录，且没有新字段时不再补一条空记录。
  if (started || field.length > 0 || cells.length > 0) {
    finishRecord();
  }

  return records;
}

/**
 * 解析 CSV 并校验表头及每行列数。仅忽略文件末尾换行产生的一条空记录，
 * 其余空行按实际列数参与校验。
 *
 * @param text - CSV 原文
 * @param delimiter - 分隔符，默认自动探测
 * @param source - 错误信息中的文件标签
 * @returns 表头与数据行
 */
export function parseCsv(
  text: string,
  delimiter: CsvDelimiter = 'auto',
  source = 'CSV',
): CsvTable {
  const input = text.replace(/^\uFEFF/, '');
  if (input.trim().length === 0) {
    throw new Error(`${source} 第 1 行：内容为空`);
  }

  const separator = delimiter === 'auto' ? detectDelimiter(input) : delimiter;
  let records: ParsedRecord[];
  try {
    records = scanRecords(input, separator);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'CSV 解析失败';
    throw new Error(`${source} ${reason}`);
  }
  if (records.length === 0) {
    throw new Error(`${source} 第 1 行：内容为空`);
  }

  const [headerRecord, ...dataRecords] = records;
  if (!headerRecord) {
    throw new Error(`${source} 第 1 行缺少表头`);
  }

  const table: CsvTable = {
    headers: headerRecord.cells,
    rows: dataRecords.map((record) => record.cells),
  };
  rowLineNumbers.set(
    table,
    dataRecords.map((record) => record.line),
  );
  validateCsvTable(table, source);
  return table;
}

/** 取得数据行在原 CSV 中的起始行号；手动构造的表按无多行字段处理。 */
export function getCsvRowLine(table: CsvTable, rowIndex: number): number {
  return rowLineNumbers.get(table)?.[rowIndex] ?? rowIndex + 2;
}

/**
 * 校验表头非空、不重复以及所有数据行列数一致。
 *
 * @param table - 已解析的 CSV 表
 * @param source - 错误信息中的文件标签
 */
export function validateCsvTable(table: CsvTable, source = 'CSV'): void {
  if (table.headers.length === 0) {
    throw new Error(`${source} 第 1 行：表头不能为空`);
  }

  const seen = new Set<string>();
  table.headers.forEach((header, index) => {
    if (header.trim().length === 0) {
      throw new Error(`${source} 第 1 行第 ${index + 1} 列：表头不能为空`);
    }
    const normalized = header.trim();
    if (seen.has(normalized)) {
      throw new Error(`${source} 第 1 行：表头「${normalized}」重复`);
    }
    seen.add(normalized);
  });

  table.rows.forEach((row, index) => {
    if (row.length !== table.headers.length) {
      throw new Error(
        `${source} 第 ${getCsvRowLine(table, index)} 行：列数不一致，` +
          `期望 ${table.headers.length} 列，实际 ${row.length} 列`,
      );
    }
  });
}

/**
 * 按共有表头顺序寻找能同时唯一标识新旧 CSV 行的最小列前缀。
 * 所有前缀都重复时返回第一列，由比较流程报告重复主键。
 */
export function suggestKeyColumns(
  oldTable: CsvTable,
  newTable: CsvTable,
  commonColumns: string[],
): string[] {
  if (commonColumns.length === 0) {
    return [];
  }

  const tables = [oldTable, newTable];
  const headerIndexes = tables.map(
    (table) => new Map(table.headers.map((header, index) => [header, index])),
  );
  const serializedPrefixes = tables.map((table) => table.rows.map(() => ''));

  for (const [index, column] of commonColumns.entries()) {
    tables.forEach((table, tableIndex) => {
      const columnIndex = headerIndexes[tableIndex]?.get(column);
      serializedPrefixes[tableIndex]?.forEach((prefix, rowIndex) => {
        const value = columnIndex === undefined ? '' : table.rows[rowIndex]?.[columnIndex] ?? '';
        serializedPrefixes[tableIndex]![rowIndex] = `${prefix}${JSON.stringify(value)};`;
      });
    });

    const uniqueInBoth = serializedPrefixes.every(
      (prefixes) => new Set(prefixes).size === prefixes.length,
    );
    if (uniqueInBoth) {
      return commonColumns.slice(0, index + 1);
    }
  }

  return [commonColumns[0] as string];
}

function selectKeyColumns(commonColumns: string[], options: CompareOptions): string[] {
  const requested = options.keyColumns ?? options.keys ?? [];
  const oldLabel = options.oldLabel ?? '旧 CSV';
  const newLabel = options.newLabel ?? '新 CSV';

  if (commonColumns.length === 0) {
    throw new Error(`${oldLabel}与${newLabel} 第 1 行没有共有表头，无法选择主键`);
  }
  if (requested.length === 0) {
    throw new Error(
      `${oldLabel}与${newLabel} 第 1 行：请至少选择一个主键列，共有列均可作为主键`,
    );
  }

  const seen = new Set<string>();
  for (const column of requested) {
    if (seen.has(column)) {
      throw new Error(`主键列「${column}」重复选择`);
    }
    seen.add(column);
    if (!commonColumns.includes(column)) {
      throw new Error(
        `${oldLabel}与${newLabel} 第 1 行：主键列「${column}」必须同时存在且不能重复`,
      );
    }
  }

  return [...requested];
}

function selectCompareColumns(
  commonColumns: string[],
  keyColumns: string[],
  options: CompareOptions,
): string[] {
  const requested = options.compareColumns;
  const candidates = requested ?? commonColumns.filter((column) => !keyColumns.includes(column));
  const keySet = new Set(keyColumns);
  const seen = new Set<string>();

  for (const column of candidates) {
    if (seen.has(column)) {
      throw new Error(`比较字段「${column}」重复选择`);
    }
    seen.add(column);
    if (keySet.has(column)) {
      throw new Error(`主键列「${column}」不能同时作为比较字段`);
    }
    if (!commonColumns.includes(column)) {
      throw new Error(`比较字段「${column}」必须是新旧 CSV 的共有表头（第 1 行）`);
    }
  }

  return [...candidates];
}

function makeRowRecord(headers: string[], row: string[]): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((header, index) => {
    record[header] = row[index] ?? '';
  });
  return record;
}

function formatKey(keyColumns: string[], keyValues: string[]): string {
  if (keyColumns.length === 1) {
    return keyValues[0] ?? '';
  }
  return keyColumns.map((column, index) => `${column}=${keyValues[index] ?? ''}`).join(' | ');
}

interface IndexedRow {
  keyId: string;
  keyValues: string[];
  row: string[];
  line: number;
}

function indexRowsByKey(
  table: CsvTable,
  keyColumns: string[],
  source: string,
): Map<string, IndexedRow> {
  const headerIndexes = keyColumns.map((column) => table.headers.indexOf(column));
  const indexed = new Map<string, IndexedRow>();

  table.rows.forEach((row, rowIndex) => {
    const line = getCsvRowLine(table, rowIndex);
    const keyValues = headerIndexes.map((index) => row[index] ?? '');
    const emptyIndex = keyValues.findIndex((value) => value.trim().length === 0);
    if (emptyIndex >= 0) {
      throw new Error(
        `${source} 第 ${line} 行：主键「${keyColumns[emptyIndex] ?? ''}」不能为空`,
      );
    }

    const keyId = JSON.stringify(keyValues);
    const duplicate = indexed.get(keyId);
    if (duplicate) {
      throw new Error(
        `${source} 第 ${line} 行：主键「${formatKey(keyColumns, keyValues)}」重复，` +
          `首次出现在第 ${duplicate.line} 行`,
      );
    }
    indexed.set(keyId, { keyId, keyValues, row, line });
  });

  return indexed;
}

function buildAllFieldChanges(
  commonColumns: string[],
  keySet: Set<string>,
  oldRow: Record<string, string> | null,
  newRow: Record<string, string> | null,
): FieldChange[] {
  return commonColumns
    .filter((column) => !keySet.has(column))
    .map((column) => ({
      column,
      old: oldRow?.[column] ?? '',
      new: newRow?.[column] ?? '',
      oldValue: oldRow?.[column] ?? '',
      newValue: newRow?.[column] ?? '',
    }));
}

/**
 * 按复合键 Map 对齐新旧表并生成完整差异。
 * 任一输入存在空键或重复键时直接抛错，不返回部分统计。
 */
export function compareCsvTables(
  oldTable: CsvTable,
  newTable: CsvTable,
  options: CompareOptions = {},
): DiffResult {
  const oldLabel = options.oldLabel ?? '旧 CSV';
  const newLabel = options.newLabel ?? '新 CSV';
  validateCsvTable(oldTable, oldLabel);
  validateCsvTable(newTable, newLabel);

  const newHeaderSet = new Set(newTable.headers);
  const commonColumns = oldTable.headers.filter((header) => newHeaderSet.has(header));
  const keyColumns = selectKeyColumns(commonColumns, options);
  const compareColumns = selectCompareColumns(commonColumns, keyColumns, options);
  const keySet = new Set(keyColumns);

  const oldRows = indexRowsByKey(oldTable, keyColumns, oldLabel);
  const newRows = indexRowsByKey(newTable, keyColumns, newLabel);

  const keyIds = new Set<string>([...oldRows.keys(), ...newRows.keys()]);
  const entries: DiffEntry[] = [];
  const summary: DiffSummary = { added: 0, removed: 0, modified: 0, unchanged: 0 };

  const sortedKeyIds = [...keyIds].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

  for (const keyId of sortedKeyIds) {
    const oldEntry = oldRows.get(keyId);
    const newEntry = newRows.get(keyId);
    const keyValues = oldEntry?.keyValues ?? newEntry?.keyValues ?? [];
    const key = formatKey(keyColumns, keyValues);

    if (!oldEntry && newEntry) {
      const newRow = makeRowRecord(newTable.headers, newEntry.row);
      entries.push({
        status: 'added',
        key,
        keyValues,
        keyId,
        changes: buildAllFieldChanges(commonColumns, keySet, null, newRow),
        oldRow: null,
        newRow,
        oldLine: null,
        newLine: newEntry.line,
      });
      summary.added += 1;
      continue;
    }

    if (oldEntry && !newEntry) {
      const oldRow = makeRowRecord(oldTable.headers, oldEntry.row);
      entries.push({
        status: 'removed',
        key,
        keyValues,
        keyId,
        changes: buildAllFieldChanges(commonColumns, keySet, oldRow, null),
        oldRow,
        newRow: null,
        oldLine: oldEntry.line,
        newLine: null,
      });
      summary.removed += 1;
      continue;
    }

    if (!oldEntry || !newEntry) {
      continue;
    }

    const oldRow = makeRowRecord(oldTable.headers, oldEntry.row);
    const newRow = makeRowRecord(newTable.headers, newEntry.row);
    const changes: FieldChange[] = [];
    for (const column of compareColumns) {
      const oldValue = oldRow[column] ?? '';
      const newValue = newRow[column] ?? '';
      if (oldValue !== newValue) {
        changes.push({ column, old: oldValue, new: newValue, oldValue, newValue });
      }
    }

    const status: DiffStatus = changes.length > 0 ? 'modified' : 'unchanged';
    summary[status] += 1;
    entries.push({
      status,
      key,
      keyValues,
      keyId,
      changes,
      oldRow,
      newRow,
      oldLine: oldEntry.line,
      newLine: newEntry.line,
    });
  }

  return { keyColumns, compareColumns, commonColumns, summary, entries };
}

/** 解析新旧 CSV 文本后按主键对比，解析和校验错误均带新旧文件标签。 */
export function compareCsv(
  oldText: string,
  newText: string,
  options: CompareCsvOptions = {},
): DiffResult {
  const oldLabel = options.oldLabel ?? '旧 CSV';
  const newLabel = options.newLabel ?? '新 CSV';
  const oldTable = parseCsv(
    oldText,
    options.oldDelimiter ?? options.delimiter ?? 'auto',
    oldLabel,
  );
  const newTable = parseCsv(
    newText,
    options.newDelimiter ?? options.delimiter ?? 'auto',
    newLabel,
  );
  return compareCsvTables(oldTable, newTable, { ...options, oldLabel, newLabel });
}

/** 按状态与主键关键字筛选差异；筛选只影响展示与导出，不改变原结果。 */
export function filterDiffEntries(
  entries: DiffEntry[],
  options: DiffFilterOptions = {},
): DiffEntry[] {
  const status = options.status ?? 'all';
  const query = (options.search ?? '').trim().toLocaleLowerCase();
  return entries.filter((entry) => {
    if (status !== 'all' && entry.status !== status) {
      return false;
    }
    if (
      query.length > 0 &&
      !entry.keyValues.some((value) => value.toLocaleLowerCase().includes(query))
    ) {
      return false;
    }
    return true;
  });
}

/** 统计一组差异的四类数量。 */
export function summarizeEntries(entries: DiffEntry[]): DiffSummary {
  const summary: DiffSummary = { added: 0, removed: 0, modified: 0, unchanged: 0 };
  for (const entry of entries) {
    summary[entry.status] += 1;
  }
  return summary;
}

/** CSV 字段转义：包含逗号、双引号、CR/LF 时使用双引号包裹，内部双引号双写。 */
export function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** 将差异行展开为字段级导出记录；未变行不导出。 */
export function buildDiffExportRows(entries: DiffEntry[]): DiffExportRow[] {
  const rows: DiffExportRow[] = [];
  for (const entry of entries) {
    if (entry.status === 'unchanged') {
      continue;
    }
    for (const change of entry.changes) {
      rows.push({
        change_type: entry.status,
        key: entry.key,
        field: change.column,
        old_value: change.oldValue,
        new_value: change.newValue,
        status: entry.status,
        column: change.column,
        oldValue: change.oldValue,
        newValue: change.newValue,
      });
    }
  }
  return rows;
}

/** 生成字段级差异 CSV，同时提供 snake_case 主列与设计约定的 camelCase 兼容列。 */
export function buildDiffCsv(entries: DiffEntry[]): string {
  const header = [
    'change_type',
    'key',
    'field',
    'old_value',
    'new_value',
    'status',
    'column',
    'oldValue',
    'newValue',
  ];
  const lines = [header.join(',')];
  for (const row of buildDiffExportRows(entries)) {
    lines.push(
      [
        row.change_type,
        row.key,
        row.field,
        row.old_value,
        row.new_value,
        row.status,
        row.column,
        row.oldValue,
        row.newValue,
      ]
        .map(escapeCsvField)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** JSON 导出结构；summary 对应当前筛选结果，overallSummary 为全量统计。 */
export interface DiffJsonExport {
  keyColumns: string[];
  keys: string[];
  compareColumns: string[];
  summary: DiffSummary;
  added: DiffEntry[];
  removed: DiffEntry[];
  modified: DiffEntry[];
}

/** 生成可重新 JSON.parse 的差异报告，只包含传入（当前筛选）的新增 / 删除 / 修改。 */
export function buildDiffJson(result: DiffResult, filteredEntries?: DiffEntry[]): string {
  const entries = filteredEntries ?? result.entries;
  const payload: DiffJsonExport = {
    keyColumns: result.keyColumns,
    keys: result.keyColumns,
    compareColumns: result.compareColumns,
    summary: summarizeEntries(entries),
    added: entries.filter((entry) => entry.status === 'added'),
    removed: entries.filter((entry) => entry.status === 'removed'),
    modified: entries.filter((entry) => entry.status === 'modified'),
  };
  return JSON.stringify(payload, null, 2);
}

/** 生成便于复制的中文摘要。 */
export function buildSummaryText(result: DiffResult): string {
  const { summary } = result;
  return [
    'CSV 主键对比摘要',
    `主键：${result.keyColumns.join(', ')}`,
    `比较字段：${result.compareColumns.length > 0 ? result.compareColumns.join(', ') : '（不比较字段）'}`,
    `新增：${summary.added}`,
    `删除：${summary.removed}`,
    `修改：${summary.modified}`,
    `未变：${summary.unchanged}`,
  ].join('\n');
}
