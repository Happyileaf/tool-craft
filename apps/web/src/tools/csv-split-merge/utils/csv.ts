/**
 * RFC 4180 CSV 解析、按数据行拆分、同构文件合并与统一序列化。
 * 仅使用字符串与数组，不依赖浏览器 DOM，所有数据均留在本地。
 */

export type CsvLineEnding = 'lf' | 'crlf';

export interface CsvOutputOptions {
  /** 记录之间的换行符，默认 CRLF；不会改写引号字段内部的换行 */
  lineEnding?: CsvLineEnding;
  /** 是否在输出开头添加一个 UTF-8 BOM，默认不添加 */
  includeBom?: boolean;
}

export interface CsvTable {
  headers: string[];
  rows: string[][];
}

export interface CsvFileInput {
  name: string;
  text: string;
}

export interface ParsedCsvFile {
  name: string;
  table: CsvTable;
  /** 解析时文件开头是否存在 UTF-8 BOM；手动构造时从 table 的解析记录读取 */
  hasBom?: boolean;
}

export interface SplitCsvOptions extends CsvOutputOptions {
  /** 错误信息中的来源名称，也用于默认分片文件名 */
  source?: string;
  /** 自定义下载文件名主体 */
  baseName?: string;
}

export interface CsvChunk {
  index: number;
  fileName: string;
  /** 该分片首条数据在原文件中的序号，从 1 开始；空分片不存在 */
  startRecord: number;
  /** 该分片末条数据在原文件中的序号，从 1 开始 */
  endRecord: number;
  rowCount: number;
  rows: string[][];
  content: string;
}

export interface SplitCsvResult {
  headers: string[];
  totalRows: number;
  rowsPerChunk: number;
  chunks: CsvChunk[];
}

export interface MergeCsvOptions extends CsvOutputOptions {
  /** 合并文件名主体，仅用于结果元数据，不改变内容 */
  baseName?: string;
}

export interface MergedCsvResult {
  headers: string[];
  rows: string[][];
  totalRows: number;
  content: string;
  files: Array<{ name: string; rowCount: number }>;
}

interface ParsedRecord {
  cells: string[];
  line: number;
  started: boolean;
}

const rowLineNumbers = new WeakMap<CsvTable, number[]>();
const tableBomStatus = new WeakMap<CsvTable, boolean>();

/** 解析得到的 table 是否带有文件头 BOM；手动构造的 table 视为无 BOM。 */
export function hasCsvBom(table: CsvTable): boolean {
  return tableBomStatus.get(table) ?? false;
}

function syntaxError(recordLine: number, reason: string): Error {
  return new Error(`第 ${recordLine} 行：${reason}`);
}

/**
 * 扫描逗号分隔的 RFC 4180 记录，保留每条记录起始物理行号。
 * 支持引号内逗号、CRLF/LF/CR、字段内换行及 "" 转义。
 */
function scanRecords(input: string): ParsedRecord[] {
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
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
        continue;
      }

      if (char === '\r' || char === '\n') {
        if (char === '\r' && input[index + 1] === '\n') {
          field += '\r\n';
          index += 1;
        } else {
          field += char;
        }
        line += 1;
      } else {
        field += char;
      }
      continue;
    }

    if (closedQuote) {
      if (char === ',') {
        finishField();
        started = true;
      } else if (char === '\r' || char === '\n') {
        if (char === '\r' && input[index + 1] === '\n') {
          index += 1;
        }
        line += 1;
        finishRecord();
      } else {
        throw syntaxError(recordLine, '闭合引号后只能紧跟逗号或换行，不能包含多余字符');
      }
      continue;
    }

    if (char === '"') {
      if (field.length !== 0) {
        throw syntaxError(recordLine, '未加引号的字段中不能出现双引号；如需引号请使用 "" 转义');
      }
      quoted = true;
      started = true;
    } else if (char === ',') {
      finishField();
      started = true;
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && input[index + 1] === '\n') {
        index += 1;
      }
      line += 1;
      finishRecord();
    } else {
      field += char;
      if (char !== ' ' && char !== '\t') {
        started = true;
      }
    }
  }

  if (quoted) {
    throw syntaxError(recordLine, '存在未闭合的双引号，请检查引号是否成对');
  }

  // 末尾换行已经生成记录时，不再额外补一条空记录。
  if (started || field.length > 0 || cells.length > 0 || closedQuote) {
    finishRecord();
  }

  return records;
}

/** 取得数据记录在原文件中的起始物理行号。 */
export function getCsvRowLine(table: CsvTable, rowIndex: number): number {
  return rowLineNumbers.get(table)?.[rowIndex] ?? rowIndex + 2;
}

/** 校验非空表头、重复表头以及每条数据记录的列数。 */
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
        `${source} 第 ${getCsvRowLine(table, index)} 行：列数异常，` +
          `期望 ${table.headers.length} 列，实际 ${row.length} 列`,
      );
    }
  });
}

/**
 * 解析 UTF-8 文本形式的逗号分隔 CSV。
 * 仅移除整个文件最前面的一个 BOM；其余表头字符原样保留，用于合并时精确比较。
 */
export function parseCsv(text: string, source = 'CSV'): CsvTable {
  const hasBom = text.startsWith('\uFEFF');
  const input = hasBom ? text.slice(1) : text;
  if (input.trim().length === 0) {
    throw new Error(`${source} 第 1 行：CSV 内容为空，请提供表头`);
  }

  let records: ParsedRecord[];
  try {
    records = scanRecords(input);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'CSV 语法错误';
    throw new Error(`${source} ${reason}`);
  }

  const headerRecord = records[0];
  if (!headerRecord) {
    throw new Error(`${source} 第 1 行：缺少表头`);
  }

  const table: CsvTable = {
    headers: headerRecord.cells,
    rows: records.slice(1).map((record) => record.cells),
  };
  rowLineNumbers.set(
    table,
    records.slice(1).map((record) => record.line),
  );
  tableBomStatus.set(table, hasBom);
  validateCsvTable(table, source);
  return table;
}

/** 将单个字段按 RFC 4180 规则转义。 */
export function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** 将记录数组序列化为统一的 RFC 4180 CSV，末尾保留换行。 */
export function serializeCsv(records: readonly string[][], options: CsvOutputOptions = {}): string {
  const lineEnding = options.lineEnding === 'lf' ? '\n' : '\r\n';
  const body = records
    .map((record) => record.map(escapeCsvField).join(','))
    .join(lineEnding);
  if (body.length === 0) {
    return options.includeBom ? '\uFEFF' : '';
  }
  return `${options.includeBom ? '\uFEFF' : ''}${body}${lineEnding}`;
}

/** 校验并规范化每片数据行数。 */
export function normalizeRowsPerChunk(value: number | string): number {
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw === '') {
    throw new Error('每片数据行数 N 不能为空，且必须是正整数');
  }
  const count = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new Error('每片数据行数 N 必须是正整数（大于 0 的安全整数），不能是 0、负数或小数');
  }
  return count;
}

/** 去除路径与非法文件名字符，并移除末尾 .csv 后缀。 */
export function getCsvFileBaseName(fileName: string | undefined, fallback = 'csv-split-merge'): string {
  const base = (fileName ?? '')
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.csv$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/[\s.]+$/g, '')
    .trim();
  return base || fallback;
}

/**
 * 按每 N 条数据记录拆分，每个分片都包含完整表头。
 * 总数据为零时返回空 chunks，不生成容易被误认为含数据的下载项。
 */
export function splitCsv(
  input: string | CsvTable,
  rowsPerChunk: number | string,
  options: SplitCsvOptions = {},
): SplitCsvResult {
  const count = normalizeRowsPerChunk(rowsPerChunk);
  const source = options.source ?? 'CSV';
  const table = typeof input === 'string' ? parseCsv(input, source) : input;
  if (typeof input !== 'string') {
    validateCsvTable(table, source);
  }

  const baseName = getCsvFileBaseName(options.baseName ?? options.source, 'csv-split-merge');
  const chunks: CsvChunk[] = [];

  for (let offset = 0; offset < table.rows.length; offset += count) {
    const rows = table.rows.slice(offset, offset + count);
    const index = chunks.length + 1;
    chunks.push({
      index,
      fileName: `${baseName}_part_${index}.csv`,
      startRecord: offset + 1,
      endRecord: offset + rows.length,
      rowCount: rows.length,
      rows,
      content: serializeCsv([table.headers, ...rows], options),
    });
  }

  return {
    headers: table.headers,
    totalRows: table.rows.length,
    rowsPerChunk: count,
    chunks,
  };
}

/** 校验已解析文件的表头是否与第一份逐列、逐字符完全一致。 */
export function validateMatchingHeaders(files: readonly ParsedCsvFile[]): void {
  const first = files[0];
  if (!first) {
    throw new Error('请至少添加 1 个 CSV 文件');
  }

  const firstHasBom = first.hasBom ?? hasCsvBom(first.table);
  files.slice(1).forEach((file) => {
    const expected = first.table.headers;
    const actual = file.table.headers;
    const actualHasBom = file.hasBom ?? hasCsvBom(file.table);
    if (actualHasBom !== firstHasBom) {
      throw new Error(
        `${file.name} 第 1 行：UTF-8 BOM 状态与第一份文件「${first.name}」不一致；` +
          '合并要求表头精确一致，包含文件头 BOM 是否存在',
      );
    }
    if (actual.length !== expected.length) {
      throw new Error(
        `${file.name} 第 1 行：表头与第一份文件「${first.name}」不一致，` +
          `期望 ${expected.length} 列，实际 ${actual.length} 列；已停止合并`,
      );
    }

    const mismatchIndex = actual.findIndex((header, index) => header !== expected[index]);
    if (mismatchIndex >= 0) {
      throw new Error(
        `${file.name} 第 1 行：表头与第一份文件「${first.name}」不一致，` +
          `第 ${mismatchIndex + 1} 列期望「${expected[mismatchIndex] ?? ''}」，` +
          `实际「${actual[mismatchIndex] ?? ''}」；表头必须逐列完全一致（含顺序、空白及 BOM 状态）`,
      );
    }
  });
}

/** 合并已解析文件，保留文件选择顺序及各文件中的数据记录顺序。 */
export function mergeParsedCsvFiles(
  files: readonly ParsedCsvFile[],
  options: MergeCsvOptions = {},
): MergedCsvResult {
  validateMatchingHeaders(files);
  const first = files[0]!;
  const rows: string[][] = [];
  const fileSummary: Array<{ name: string; rowCount: number }> = [];

  for (const file of files) {
    validateCsvTable(file.table, file.name);
    for (const row of file.table.rows) {
      rows.push(row);
    }
    fileSummary.push({ name: file.name, rowCount: file.table.rows.length });
  }

  return {
    headers: first.table.headers,
    rows,
    totalRows: rows.length,
    content: serializeCsv([first.table.headers, ...rows], options),
    files: fileSummary,
  };
}

/** 解析并按顺序合并多个 CSV；任一文件无效或表头不一致时不返回部分结果。 */
export function mergeCsvFiles(
  files: readonly CsvFileInput[],
  options: MergeCsvOptions = {},
): MergedCsvResult {
  const parsed = files.map((file) => ({
    name: file.name,
    table: parseCsv(file.text, file.name),
  }));
  return mergeParsedCsvFiles(parsed, options);
}
