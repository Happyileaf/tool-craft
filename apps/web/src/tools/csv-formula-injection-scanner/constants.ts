import type { ScanLimits } from './utils/types';

export const TOOL_NAME = 'CSV 公式注入扫描器';

export const DEFAULT_SAMPLE = `name,note,phone,amount,date,formula
Alice,"普通文本, 逗号",+8613800138000,-123,-2026-12-18,=CMD("calc")
Bob,"他说 ""你好""",@SUM(A1:A3),-1.5,-2026/12/18,+1+1
Carol,"第一行
第二行",-hello,-10%,2026-12-18,  =1+1`;

export const DEFAULT_LIMITS: ScanLimits = {
  maxFileBytes: 10 * 1024 * 1024,
  maxCharacters: 5_000_000,
  maxRows: 50_000,
  maxColumns: 500,
  maxCells: 1_000_000,
  maxFindings: 5_000,
  previewCharacters: 160,
};

export const PAGE_SIZE_OPTIONS = [20, 50, 100];
