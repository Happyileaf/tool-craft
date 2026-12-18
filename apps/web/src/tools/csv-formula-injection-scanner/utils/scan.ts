import { DEFAULT_LIMITS } from '../constants';
import { iterateCsvRecords } from './csv';
import { detectFormulaInjection, visibleCharacter } from './detect';
import type {
  CsvColumn,
  ParsedCsvRecord,
  RiskFinding,
  ScanLimits,
  ScanOptions,
  ScanResult,
  ScanStats,
  ScannedRow,
} from './types';

export class ScanLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScanLimitError';
  }
}

export function normalizeLimits(limits: Partial<ScanLimits> = {}): ScanLimits {
  return { ...DEFAULT_LIMITS, ...limits };
}

export function assertInputWithinLimits(input: string, limits: ScanLimits): void {
  if (input.length > limits.maxCharacters) {
    throw new ScanLimitError(
      `CSV 为 ${input.length.toLocaleString()} 个字符，超过 ${limits.maxCharacters.toLocaleString()} 字符上限。请拆分文件后重试。`,
    );
  }
}

export function assertFileSizeWithinLimits(bytes: number, limits: ScanLimits): void {
  if (bytes > limits.maxFileBytes) {
    throw new ScanLimitError(
      `文件为 ${(bytes / 1024 / 1024).toFixed(2)} MiB，超过 ${(limits.maxFileBytes / 1024 / 1024).toFixed(0)} MiB 上限。请拆分文件后重试。`,
    );
  }
}

export function columnLetter(index: number): string {
  let value = index + 1;
  let result = '';
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

export function makePreview(
  value: string,
  maxCharacters: number,
): { text: string; truncated: boolean } {
  const truncated = value.length > maxCharacters;
  const slice = truncated ? value.slice(0, maxCharacters) : value;
  let text = '';
  for (const char of slice) {
    const code = char.charCodeAt(0);
    const special =
      code < 0x20 || (code >= 0x7f && code <= 0x9f) || [0x200b, 0x200c, 0x200d, 0x2060, 0xfeff].includes(code);
    text += special ? visibleCharacter(char) : char;
  }
  return { text: truncated ? `${text}…` : text, truncated };
}

function emptyStats(): ScanStats {
  return {
    dataRows: 0,
    cells: 0,
    nonEmptyCells: 0,
    riskCells: 0,
    findings: 0,
    highRisk: 0,
    mediumRisk: 0,
    lowRisk: 0,
    mismatchedWidthRows: 0,
  };
}

function normalizeOptions(options: boolean | ScanOptions | undefined): {
  hasHeader: boolean;
  limits: Partial<ScanLimits>;
} {
  if (typeof options === 'boolean') return { hasHeader: options, limits: {} };
  return { hasHeader: options?.hasHeader ?? true, limits: options?.limits ?? {} };
}

export function scanCsv(input: string, options: boolean | ScanOptions = {}): ScanResult {
  const normalized = normalizeOptions(options);
  const limits = normalizeLimits(normalized.limits);
  const hasHeader = normalized.hasHeader;
  assertInputWithinLimits(input, limits);

  const stats = emptyStats();
  const warnings: string[] = [];
  const columns: CsvColumn[] = [];
  const rows: ScannedRow[] = [];
  const findings: RiskFinding[] = [];
  let expectedColumnCount = 0;
  let maxColumnCount = 0;
  let headerRecord: ParsedCsvRecord | null = null;
  let firstDataWidth = 0;
  let findingsTruncated = false;

  const ensureColumns = (count: number) => {
    while (columns.length < count) {
      const index = columns.length;
      columns.push({
        index,
        name: columnLetter(index),
        sourceHeader: '',
        letter: columnLetter(index),
      });
    }
  };

  iterateCsvRecords(input, (record) => {
    if (record.blank) return;

    if (hasHeader && !headerRecord) {
      headerRecord = record;
      expectedColumnCount = record.values.length;
      maxColumnCount = expectedColumnCount;
      if (expectedColumnCount > limits.maxColumns) {
        throw new ScanLimitError(
          `表头有 ${expectedColumnCount} 列，超过 ${limits.maxColumns} 列上限。请转置或拆分后重试。`,
        );
      }
      ensureColumns(expectedColumnCount);
      record.values.forEach((header, index) => {
        columns[index]!.sourceHeader = header;
      });
      return;
    }

    if (stats.dataRows === 0 && !hasHeader) {
      firstDataWidth = record.values.length;
      expectedColumnCount = firstDataWidth;
      if (firstDataWidth > limits.maxColumns) {
        throw new ScanLimitError(
          `首条数据有 ${firstDataWidth} 列，超过 ${limits.maxColumns} 列上限。请拆分后重试。`,
        );
      }
    }

    if (stats.dataRows >= limits.maxRows) {
      throw new ScanLimitError(
        `数据行超过 ${limits.maxRows.toLocaleString()} 行上限。请拆分文件后重试。`,
      );
    }

    const width = record.values.length;
    maxColumnCount = Math.max(maxColumnCount, width);
    if (width > limits.maxColumns) {
      throw new ScanLimitError(
        `第 ${stats.dataRows + 1} 条数据有 ${width} 列，超过 ${limits.maxColumns} 列上限。`,
      );
    }
    if (stats.cells + width > limits.maxCells) {
      throw new ScanLimitError(
        `数据单元格超过 ${limits.maxCells.toLocaleString()} 个上限（不含表头）。请拆分文件后重试。`,
      );
    }

    stats.dataRows += 1;
    stats.cells += width;
    if (width !== expectedColumnCount) stats.mismatchedWidthRows += 1;

    const rowNumber = stats.dataRows;
    const rowFindingIds: number[] = [];
    const riskColumns = new Set<number>();
    let rowRiskCount = 0;
    let rowHighRiskCount = 0;

    record.values.forEach((value, columnIndex) => {
      if (value.length > 0) stats.nonEmptyCells += 1;
      const match = detectFormulaInjection(value);
      if (!match) return;

      stats.riskCells += 1;
      stats.findings += 1;
      rowRiskCount += 1;
      riskColumns.add(columnIndex);
      if (match.level === 'high') {
        stats.highRisk += 1;
        rowHighRiskCount += 1;
      } else if (match.level === 'medium') {
        stats.mediumRisk += 1;
      } else {
        stats.lowRisk += 1;
      }

      if (findings.length >= limits.maxFindings) {
        findingsTruncated = true;
        return;
      }

      const valuePreview = makePreview(value, limits.previewCharacters);
      const rawPreview = makePreview(record.raw, limits.previewCharacters * 2);
      const finding: RiskFinding = {
        id: stats.findings,
        rowNumber,
        dataRowNumber: rowNumber,
        recordNumber: record.recordNumber,
        physicalStartLine: record.physicalStartLine,
        startOffset: record.startOffset,
        columnIndex,
        columnNumber: columnIndex + 1,
        columnLetter: columnLetter(columnIndex),
        columnName: columns[columnIndex]?.name ?? columnLetter(columnIndex),
        valuePreview: valuePreview.text,
        valueTruncated: valuePreview.truncated,
        rawPreview: rawPreview.text,
        rawTruncated: rawPreview.truncated,
        ...match,
      };
      findings.push(finding);
      rowFindingIds.push(finding.id);
    });

    const rawPreview = makePreview(record.raw, limits.previewCharacters * 2);
    rows.push({
      rowNumber,
      dataRowNumber: rowNumber,
      recordNumber: record.recordNumber,
      physicalStartLine: record.physicalStartLine,
      startOffset: record.startOffset,
      columnCount: width,
      rawPreview: rawPreview.text,
      rawTruncated: rawPreview.truncated,
      riskCount: rowRiskCount,
      highRiskCount: rowHighRiskCount,
      riskColumns: [...riskColumns],
      findingIds: rowFindingIds,
    });
  });

  ensureColumns(maxColumnCount);

  if (hasHeader && headerRecord) {
    const occurrences = new Map<string, number>();
    columns.forEach((column, index) => {
      const source = headerRecord?.values[index] ?? '';
      column.sourceHeader = source;
      const base = source.trim() || column.letter;
      const occurrence = (occurrences.get(base) ?? 0) + 1;
      occurrences.set(base, occurrence);
      column.name = occurrence === 1 ? base : `${base} (${column.letter})`;
    });
  } else {
    columns.forEach((column) => {
      column.name = column.letter;
    });
  }

  for (const finding of findings) {
    finding.columnName = columns[finding.columnIndex]?.name ?? finding.columnLetter;
  }

  if (stats.dataRows === 0) {
    warnings.push(hasHeader ? '未发现表头之后的数据行；表头本身不作为数据单元格扫描。' : 'CSV 中没有可扫描的数据行。');
  }
  if (stats.mismatchedWidthRows > 0) {
    warnings.push(
      `${stats.mismatchedWidthRows} 行的列数与${hasHeader ? '表头' : '首条数据'}不同；已按实际列位置扫描，缺失位置不补空、多余列仍会检查。`,
    );
  }
  if (maxColumnCount > expectedColumnCount && expectedColumnCount > 0) {
    warnings.push(`发现超出初始列数的内容，筛选器已扩展到 ${maxColumnCount} 列。`);
  }
  if (findingsTruncated) {
    warnings.push(
      `风险明细仅保留前 ${limits.maxFindings.toLocaleString()} 条，但汇总计数覆盖全部数据。导出也只包含这些已保留明细；请拆分文件后重新扫描以获取完整报告。`,
    );
  }

  return {
    columns,
    rows,
    findings,
    stats,
    hasHeader,
    expectedColumnCount,
    findingsTruncated,
    warnings,
  };
}
