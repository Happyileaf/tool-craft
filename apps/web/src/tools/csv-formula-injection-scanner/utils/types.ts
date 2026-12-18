export type RiskLevel = 'high' | 'medium' | 'low';

export type RiskReasonCode =
  | 'formula_equals'
  | 'formula_plus'
  | 'formula_minus'
  | 'formula_at'
  | 'leading_control';

export interface ScanLimits {
  /** 本地文件字节数上限；粘贴文本使用 maxCharacters。 */
  maxFileBytes: number;
  maxCharacters: number;
  maxRows: number;
  maxColumns: number;
  /** 数据单元格上限，不含表头。 */
  maxCells: number;
  /** 最多保留的风险明细条数；风险总数仍会完整统计。 */
  maxFindings: number;
  previewCharacters: number;
}

export interface ParsedCsvRecord {
  /** 从 1 开始的逻辑记录序号，包含表头、跳过的空行。 */
  recordNumber: number;
  /** 从 1 开始的物理起始行，引号内换行计入。 */
  physicalStartLine: number;
  /** 从 0 开始的字符偏移。 */
  startOffset: number;
  values: string[];
  /** 不含记录末尾 CRLF/LF/CR 的原始文本。 */
  raw: string;
  blank: boolean;
}

export interface CsvParseError {
  message: string;
  physicalLine: number;
  offset: number;
}

export interface CsvColumn {
  /** 从 0 开始的列索引。 */
  index: number;
  /** 优先使用表头；空表头使用 A、B、…。 */
  name: string;
  /** 首行原始表头，没有表头或表头为空时为空字符串。 */
  sourceHeader: string;
  /** 1 起始的电子表格列标。 */
  letter: string;
}

export interface RiskMatch {
  level: RiskLevel;
  reasonCode: RiskReasonCode;
  reason: string;
  /** 实际触发字符；普通空白跳过之后才可能是 =、+、-、@。 */
  trigger: string;
  /** 触发字符的可见形式，例如 \t、\r、\n。 */
  triggerLabel: string;
  /** 首个触发字符在原单元格中的 0 基索引。 */
  triggerIndex: number;
  /** 跳过的普通前导空格数。 */
  leadingSpaces: number;
  /** 是否因前导控制字符而报告，而非控制字符后的公式符号。 */
  controlPrefix: boolean;
}

export interface RiskFinding extends RiskMatch {
  id: number;
  /** 数据行从 1 开始，不含表头与空行。 */
  rowNumber: number;
  /** 同 rowNumber。 */
  dataRowNumber: number;
  recordNumber: number;
  physicalStartLine: number;
  /** 原始 CSV 中的 0 基字符偏移。 */
  startOffset: number;
  /** 从 0 开始。 */
  columnIndex: number;
  /** 从 1 开始，便于直接对照电子表格。 */
  columnNumber: number;
  columnLetter: string;
  columnName: string;
  /** 脱敏只做控制字符可视化；这是截断后的值，不是完整原值。 */
  valuePreview: string;
  valueTruncated: boolean;
  rawPreview: string;
  rawTruncated: boolean;
}

export interface ScannedRow {
  rowNumber: number;
  dataRowNumber: number;
  recordNumber: number;
  physicalStartLine: number;
  columnCount: number;
  rawPreview: string;
  rawTruncated: boolean;
  riskCount: number;
  highRiskCount: number;
  riskColumns: number[];
  findingIds: number[];
}

export interface ScanStats {
  /** 实际处理的数据行数，不含表头与完全空白的记录。 */
  dataRows: number;
  cells: number;
  nonEmptyCells: number;
  riskCells: number;
  findings: number;
  highRisk: number;
  mediumRisk: number;
  lowRisk: number;
  mismatchedWidthRows: number;
}

export interface ScanResult {
  columns: CsvColumn[];
  rows: ScannedRow[];
  /** 仅包含保留下来的明细，数量可能小于 stats.findings。 */
  findings: RiskFinding[];
  stats: ScanStats;
  hasHeader: boolean;
  expectedColumnCount: number;
  findingsTruncated: boolean;
  warnings: string[];
}

export type ScanRequest =
  | {
      id: number;
      input: string;
      hasHeader: boolean;
      limits?: Partial<ScanLimits>;
    }
  | {
      id: number;
      input: string;
      options?: ScanOptions;
      limits?: Partial<ScanLimits>;
    };

export interface ScanOptions {
  hasHeader?: boolean;
  limits?: Partial<ScanLimits>;
}

export interface ScanResponse {
  id: number;
  result?: ScanResult;
  error?: string;
}

export interface FindingFilters {
  query: string;
  /** all 或列索引字符串。 */
  column: string;
  riskOnly: boolean;
}
