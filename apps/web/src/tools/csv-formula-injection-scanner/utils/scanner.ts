/**
 * CSV 公式注入潜在风险扫描。
 *
 * 解析器保留 RFC 4180 风格的引号、转义引号和字段内换行，并记录每条记录的
 * 物理起始行。扫描只读取单元格文本，不执行公式，也不改写原始内容。
 */

export const FORMULA_PREFIXES = ['=', '+', '-', '@'] as const;

export type FormulaPrefix = (typeof FORMULA_PREFIXES)[number];
export type PrefixFilter = FormulaPrefix | 'all';

export interface ParsedRecord {
  cells: string[];
  /** 记录起始物理行号，从 1 开始；字段内换行会影响后续记录的行号。 */
  physicalLine: number;
  /** 逻辑记录序号，从 1 开始，包含表头。 */
  recordNumber: number;
}

export interface CsvFormatWarning {
  physicalLine: number;
  recordNumber: number;
  message: string;
}

export interface CsvColumn {
  /** 从 0 开始的列索引。 */
  index: number;
  /** 从 1 开始的列序号。 */
  ordinal: number;
  /** 用于界面展示的列名；无表头或空表头时使用列序号。 */
  name: string;
  /** 第一行中的原始表头；无表头时为空字符串。 */
  rawName: string;
  ignored: boolean;
}

export interface ScannedCell {
  /** 逻辑记录序号，包含表头。 */
  recordNumber: number;
  /** 数据行序号：表头为 0，首条数据为 1；无表头时首条记录为 1。 */
  rowNumber: number;
  /** 记录起始物理行号。 */
  physicalLine: number;
  /** 从 1 开始的列序号。 */
  column: number;
  columnName: string;
  /** CSV 解析后的原始字段值，不做 trim、清洗或公式转义。 */
  value: string;
  matchedPrefix: FormulaPrefix | null;
  /** 命中前跳过的 Unicode 空白和 ASCII 控制字符数量。 */
  leadingIgnoredCharacters: number;
  /** 规范化检测过程及“需人工确认”的说明；未命中时为 null。 */
  normalizationReason: string | null;
  needsReview: boolean;
}

export interface ScanSummary {
  recordCount: number;
  dataRowCount: number;
  columnCount: number;
  scannedCells: number;
  riskCount: number;
  riskRecordCount: number;
  riskColumnCount: number;
  prefixCounts: Record<FormulaPrefix, number>;
}

export interface ScanResult {
  isEmpty: boolean;
  hasHeader: boolean;
  records: ParsedRecord[];
  columns: CsvColumn[];
  cells: ScannedCell[];
  warnings: CsvFormatWarning[];
  summary: ScanSummary;
}

export interface ScanOptions {
  hasHeader?: boolean;
  /** 需要完全忽略的列序号（从 1 开始），按位置而不是列名匹配。 */
  ignoredColumns?: number[];
}

export interface CellFilterOptions {
  search?: string;
  prefix?: PrefixFilter;
  risksOnly?: boolean;
}

class CsvSyntaxError extends Error {
  constructor(
    readonly line: number,
    readonly column: number,
    reason: string,
  ) {
    super(`第 ${line} 行第 ${column} 列：${reason}`);
    this.name = 'CsvSyntaxError';
  }
}

function isLeadingIgnoredCharacter(char: string): boolean {
  const code = char.charCodeAt(0);
  return (
    code <= 0x1f ||
    code === 0x7f ||
    code === 0xfeff ||
    /^\p{White_Space}$/u.test(char)
  );
}

/**
 * 检查规范化开头是否为 =、+、-、@。
 * 仅跳过开头的 Unicode 空白（含 U+FEFF）与 ASCII 控制字符（00–1F、7F）。
 */
export function matchFormulaPrefix(value: string): {
  prefix: FormulaPrefix;
  leadingIgnoredCharacters: number;
} | null {
  let index = 0;
  let leadingIgnoredCharacters = 0;
  while (index < value.length) {
    const char = String.fromCodePoint(value.codePointAt(index) ?? 0);
    if (!isLeadingIgnoredCharacter(char)) break;
    index += char.length;
    leadingIgnoredCharacters += 1;
  }

  const first = value[index];
  if (first === undefined || !FORMULA_PREFIXES.includes(first as FormulaPrefix)) {
    return null;
  }
  return {
    prefix: first as FormulaPrefix,
    leadingIgnoredCharacters,
  };
}

function scanRecords(input: string): ParsedRecord[] {
  const records: ParsedRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let physicalLine = 1;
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
    records.push({
      cells,
      physicalLine: recordLine,
      recordNumber: records.length + 1,
    });
    cells = [];
    started = false;
    recordLine = physicalLine;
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
          physicalLine += 1;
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
      if (char === ',') {
        finishField();
        started = true;
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && input[index + 1] === '\n') index += 1;
        physicalLine += 1;
        finishRecord();
        recordLine = physicalLine;
      } else {
        throw new CsvSyntaxError(
          physicalLine,
          cells.length + 1,
          '闭合双引号后存在多余字符；请检查字段内引号是否写成 ""',
        );
      }
      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        quoted = true;
        started = true;
      } else {
        throw new CsvSyntaxError(
          physicalLine,
          cells.length + 1,
          '未加引号的字段中不能出现双引号；含逗号、换行或双引号的字段应使用双引号包裹',
        );
      }
    } else if (char === ',') {
      finishField();
      started = true;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      physicalLine += 1;
      finishRecord();
      recordLine = physicalLine;
    } else {
      field += char;
      if (char !== ' ' && char !== '\t') started = true;
    }
  }

  if (quoted) {
    throw new CsvSyntaxError(
      recordLine,
      cells.length + 1,
      `存在未闭合的双引号（截至物理第 ${physicalLine} 行）`,
    );
  }

  // 末尾换行已经结束记录；不再额外制造一条空记录。
  if (started || field.length > 0 || cells.length > 0) {
    finishRecord();
  }

  return records;
}

function makeColumnName(
  rawHeader: string,
  ordinal: number,
  duplicateHeaders: Map<string, number>,
): string {
  const header = rawHeader.trim();
  if (!header) return `列 ${ordinal}`;
  if ((duplicateHeaders.get(header) ?? 0) > 1) {
    return `${header}（第 ${ordinal} 列）`;
  }
  return header;
}

function buildSummary(
  records: ParsedRecord[],
  hasHeader: boolean,
  columnCount: number,
  cells: ScannedCell[],
): ScanSummary {
  const riskCells = cells.filter((cell) => cell.matchedPrefix !== null);
  const riskRecords = new Set(riskCells.map((cell) => cell.recordNumber));
  const riskColumns = new Set(riskCells.map((cell) => cell.column));
  const prefixCounts: Record<FormulaPrefix, number> = {
    '=': 0,
    '+': 0,
    '-': 0,
    '@': 0,
  };
  for (const cell of riskCells) prefixCounts[cell.matchedPrefix!] += 1;

  return {
    recordCount: records.length,
    dataRowCount: Math.max(0, records.length - (hasHeader ? 1 : 0)),
    columnCount,
    scannedCells: cells.length,
    riskCount: riskCells.length,
    riskRecordCount: riskRecords.size,
    riskColumnCount: riskColumns.size,
    prefixCounts,
  };
}

/** 解析并扫描 CSV；空文本或仅含空白/BOM 的文本返回 isEmpty，不构造虚假单元格。 */
export function scanCsv(input: string, options: ScanOptions = {}): ScanResult {
  const hasHeader = options.hasHeader ?? true;
  const text = input.replace(/^\uFEFF/, '');
  if (text.trim().length === 0) {
    return {
      isEmpty: true,
      hasHeader,
      records: [],
      columns: [],
      cells: [],
      warnings: [],
      summary: {
        recordCount: 0,
        dataRowCount: 0,
        columnCount: 0,
        scannedCells: 0,
        riskCount: 0,
        riskRecordCount: 0,
        riskColumnCount: 0,
        prefixCounts: { '=': 0, '+': 0, '-': 0, '@': 0 },
      },
    };
  }

  const records = scanRecords(text);
  const columnCount = records.reduce((maximum, record) => Math.max(maximum, record.cells.length), 0);
  const expectedColumnCount = records[0]?.cells.length ?? columnCount;
  const warnings: CsvFormatWarning[] = [];

  for (const record of records) {
    if (record.cells.length === expectedColumnCount) continue;
    warnings.push({
      physicalLine: record.physicalLine,
      recordNumber: record.recordNumber,
      message:
        `第 ${record.physicalLine} 行（逻辑记录 ${record.recordNumber}）列数不一致：` +
        `首条记录为 ${expectedColumnCount} 列，本记录实际为 ${record.cells.length} 列；仍扫描其中已有单元格`,
    });
  }

  const headerCells = hasHeader ? records[0]?.cells ?? [] : [];
  const headerCounts = new Map<string, number>();
  for (const rawHeader of headerCells) {
    const header = rawHeader.trim();
    if (header) headerCounts.set(header, (headerCounts.get(header) ?? 0) + 1);
  }

  const ignoredOrdinals = new Set(options.ignoredColumns ?? []);
  const columns: CsvColumn[] = Array.from({ length: columnCount }, (_, index) => {
    const ordinal = index + 1;
    const rawName = headerCells[index] ?? '';
    return {
      index,
      ordinal,
      name: hasHeader ? makeColumnName(rawName, ordinal, headerCounts) : `列 ${ordinal}`,
      rawName,
      ignored: ignoredOrdinals.has(ordinal),
    };
  });

  const cells: ScannedCell[] = [];
  for (const record of records) {
    // 表头也参与扫描，其 rowNumber=0 明确区别于数据行。
    const rowNumber = hasHeader ? record.recordNumber - 1 : record.recordNumber;
    record.cells.forEach((value, index) => {
      const column = columns[index]!;
      if (column.ignored) return;
      const match = matchFormulaPrefix(value);
      let normalizationReason: string | null = null;
      if (match) {
        normalizationReason =
          match.leadingIgnoredCharacters > 0
            ? `开头跳过 ${match.leadingIgnoredCharacters} 个 Unicode 空白/BOM 或 ASCII 控制字符后命中“${match.prefix}”；此类前置字符可能绕过仅检查首字符的规则。前缀命中不等于已确认恶意，需人工确认。`
            : `规范化开头后直接命中“${match.prefix}”。该结果为潜在风险，不等于已确认恶意，需人工确认。`;
      }
      cells.push({
        recordNumber: record.recordNumber,
        rowNumber,
        physicalLine: record.physicalLine,
        column: column.ordinal,
        columnName: column.name,
        value,
        matchedPrefix: match?.prefix ?? null,
        leadingIgnoredCharacters: match?.leadingIgnoredCharacters ?? 0,
        normalizationReason,
        needsReview: match !== null,
      });
    });
  }

  return {
    isEmpty: false,
    hasHeader,
    records,
    columns,
    cells,
    warnings,
    summary: buildSummary(records, hasHeader, columnCount, cells),
  };
}

/** 搜索原始内容和列名，并按前缀及“仅看风险”过滤；不修改扫描结果。 */
export function filterCells(cells: ScannedCell[], options: CellFilterOptions = {}): ScannedCell[] {
  const query = (options.search ?? '').trim().toLocaleLowerCase();
  const prefix = options.prefix ?? 'all';
  const risksOnly = options.risksOnly ?? false;

  return cells.filter((cell) => {
    if (risksOnly && cell.matchedPrefix === null) return false;
    if (prefix !== 'all' && cell.matchedPrefix !== prefix) return false;
    if (
      query &&
      !cell.value.toLocaleLowerCase().includes(query) &&
      !cell.columnName.toLocaleLowerCase().includes(query)
    ) {
      return false;
    }
    return true;
  });
}

export interface RiskGroup {
  key: string;
  physicalLine: number;
  recordNumber: number;
  rowNumber: number;
  count: number;
  prefixes: FormulaPrefix[];
}

/** 按逻辑记录聚合当前风险集合，用于行汇总。 */
export function groupRisksByRecord(cells: ScannedCell[]): RiskGroup[] {
  const groups = new Map<number, RiskGroup>();
  for (const cell of cells) {
    if (!cell.needsReview) continue;
    let group = groups.get(cell.recordNumber);
    if (!group) {
      group = {
        key: `record-${cell.recordNumber}`,
        physicalLine: cell.physicalLine,
        recordNumber: cell.recordNumber,
        rowNumber: cell.rowNumber,
        count: 0,
        prefixes: [],
      };
      groups.set(cell.recordNumber, group);
    }
    group.count += 1;
    if (!group.prefixes.includes(cell.matchedPrefix!)) {
      group.prefixes.push(cell.matchedPrefix!);
    }
  }
  return [...groups.values()];
}

export interface ColumnRiskGroup {
  column: number;
  columnName: string;
  count: number;
  recordCount: number;
  prefixes: FormulaPrefix[];
}

/** 按列序号聚合当前风险集合，用于列汇总。 */
export function groupRisksByColumn(cells: ScannedCell[]): ColumnRiskGroup[] {
  const groups = new Map<number, ColumnRiskGroup & { records: Set<number> }>();
  for (const cell of cells) {
    if (!cell.needsReview) continue;
    let group = groups.get(cell.column);
    if (!group) {
      group = {
        column: cell.column,
        columnName: cell.columnName,
        count: 0,
        recordCount: 0,
        prefixes: [],
        records: new Set<number>(),
      };
      groups.set(cell.column, group);
    }
    group.count += 1;
    group.records.add(cell.recordNumber);
    if (!group.prefixes.includes(cell.matchedPrefix!)) {
      group.prefixes.push(cell.matchedPrefix!);
    }
  }
  return [...groups.values()]
    .map(({ records, ...group }) => ({ ...group, recordCount: records.size }))
    .sort((left, right) => left.column - right.column);
}

/** 生成不含时间等易变字段的 JSON 报告；只导出传入的可见结果。 */
export function serializeReport(result: ScanResult, visibleCells: ScannedCell[]): string {
  return JSON.stringify(
    {
      tool: 'csv-formula-injection-scanner',
      disclaimer: 'Matched cells are potential risks requiring manual review, not confirmed malware. Unmatched cells are not guaranteed safe.',
      rule: 'Strip leading Unicode whitespace (including U+FEFF) and ASCII control characters (00-1F, 7F), then test for =, +, - or @.',
      hasHeader: result.hasHeader,
      summary: result.summary,
      warnings: result.warnings,
      findings: visibleCells,
    },
    null,
    2,
  );
}
