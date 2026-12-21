export const INSTRUCTION_CATEGORIES = [
  'base',
  'run',
  'copyAdd',
  'workdir',
  'env',
  'cmdEntrypoint',
  'other',
] as const;

export type InstructionCategory = (typeof INSTRUCTION_CATEGORIES)[number];
export type InputFormat = 'jsonl' | 'array' | 'empty';
export type SortOrder = 'sizeDesc' | 'sizeAsc' | 'original' | 'createdAtDesc' | 'createdAtAsc';

export interface HistoryRecord {
  key: string;
  line: number | null;
  arrayIndex: number | null;
  createdBy: string;
  id: string;
  createdAt: string;
  created: string;
  comment: string;
  tags: string[];
  sizeRaw: string;
  sizeBytes: number | null;
  sizeError: string | null;
  category: InstructionCategory;
  raw: Record<string, unknown>;
}

export interface ParseIssue {
  severity: 'error' | 'warning';
  line: number | null;
  arrayIndex: number | null;
  message: string;
  raw?: string;
}

export interface ParseResult {
  format: InputFormat;
  totalLines: number;
  blankLines: number;
  records: HistoryRecord[];
  issues: ParseIssue[];
  errorCount: number;
  warningCount: number;
}

export interface CategoryStat {
  category: InstructionCategory;
  count: number;
  sizeBytes: number;
  knownSizeCount: number;
  unknownSizeCount: number;
  share: number;
}

export interface AnalysisSummary {
  recordCount: number;
  nonzeroCount: number;
  zeroCount: number;
  knownSizeCount: number;
  unknownSizeCount: number;
  totalBytes: number;
  maxRecord: HistoryRecord | null;
  maxShare: number;
  categories: CategoryStat[];
}

export interface Analysis {
  parse: ParseResult;
  summary: AnalysisSummary;
}

export interface HistoryFilters {
  query: string;
  nonzeroOnly: boolean;
  sort: SortOrder;
}

const UNIT_FACTORS: Record<string, number> = {
  b: 1,
  k: 1000,
  kb: 1000,
  kib: 1024,
  m: 1000 ** 2,
  mb: 1000 ** 2,
  mib: 1024 ** 2,
  g: 1000 ** 3,
  gb: 1000 ** 3,
  gib: 1024 ** 3,
  t: 1000 ** 4,
  tb: 1000 ** 4,
  tib: 1024 ** 4,
};

const DECIMAL_UNITS = ['B', 'kB', 'MB', 'GB', 'TB'] as const;

/**
 * 解析 Docker history 的 Size。kB/MB/GB 明确采用十进制；KiB/MiB/GiB 采用二进制。
 */
export function parseSize(input: string): number {
  const text = input.trim();
  const match = text.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*([a-zA-Z]*)$/);
  if (!match) {
    throw new Error('无法识别 Size，示例：0B、1.23MB、45.6kB、2MiB');
  }

  const value = Number(match[1]);
  const factor = UNIT_FACTORS[(match[2] || 'B').toLowerCase()];
  if (!Number.isFinite(value) || value < 0 || factor === undefined) {
    throw new Error('Size 必须是非负数值，并使用 B/kB/MB/GB/TB 或 KiB/MiB/GiB/TiB 单位');
  }

  const bytes = value * factor;
  if (!Number.isFinite(bytes)) throw new Error('Size 数值超出可计算范围');
  return bytes;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '未知';
  if (bytes === 0) return '0 B';

  const unitIndex = Math.max(
    0,
    Math.min(
      DECIMAL_UNITS.length - 1,
      Math.floor(Math.log(bytes) / Math.log(1000)),
    ),
  );
  const value = bytes / 1000 ** unitIndex;
  const digits = value >= 100 ? 1 : 2;
  const rounded = Number(value.toFixed(digits));
  return `${rounded} ${DECIMAL_UNITS[unitIndex]}`;
}

export function formatPercent(share: number | null | undefined): string {
  if (share === null || share === undefined || !Number.isFinite(share)) return '—';
  return `${(share * 100).toFixed(2)}%`;
}

function textValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function normalizeTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((tag) => {
      if (typeof tag === 'string' && tag.trim()) return [tag.trim()];
      if (typeof tag === 'number') return [String(tag)];
      return [];
    });
  }
  if (typeof value === 'string') {
    return value
      .split(/[,;]+/)
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
  return [];
}

function extractInstruction(createdBy: string): { instruction: string; wasNop: boolean } {
  let text = createdBy.trim();
  const nopMatch = text.match(/#\(nop\)\s*/i);
  const wasNop = nopMatch !== null;

  if (nopMatch?.index !== undefined) {
    text = text.slice(nopMatch.index + nopMatch[0].length).trim();
  } else {
    const shell =
      text.match(/^(?:\/bin\/(?:ba|z|ash)?sh|\/bin\/bash)\s+(?:-c\s+)?([\s\S]*)$/i) ??
      text.match(/^cmd(?:\.exe)?\s+\/c\s+([\s\S]*)$/i) ??
      text.match(/^powershell(?:\.exe)?\s+-c\s+([\s\S]*)$/i);
    if (shell?.[1]) text = shell[1].trim();
  }

  return { instruction: text, wasNop };
}

/**
 * 将 history CreatedBy 归一到指令类别。基础层只能根据 FROM/rootfs 特征启发式识别；
 * 普通 shell 命令没有 RUN 前缀时按 RUN 处理，无法识别的 #(nop) 指令归入其他。
 */
export function classifyCreatedBy(createdBy: string): InstructionCategory {
  if (!createdBy.trim()) return 'other';

  const { instruction, wasNop } = extractInstruction(createdBy);
  if (!instruction) return 'other';

  if (/^FROM\b/i.test(instruction)) return 'base';
  if (
    /^(?:ADD|COPY)\b(?=[\s\S]*(?:\brootfs\b|\bfile:))[\s\S]*(?:\bin\s+\/|\/)\s*$/i.test(
      instruction,
    )
  ) {
    return 'base';
  }

  const keyword = instruction.match(/^([A-Za-z]+)\b/)?.[1]?.toUpperCase();
  switch (keyword) {
    case 'RUN':
      return 'run';
    case 'COPY':
    case 'ADD':
      return 'copyAdd';
    case 'WORKDIR':
      return 'workdir';
    case 'ENV':
      return 'env';
    case 'CMD':
    case 'ENTRYPOINT':
      return 'cmdEntrypoint';
    default:
      return wasNop || keyword === undefined ? 'other' : 'run';
  }
}

interface Location {
  line: number | null;
  arrayIndex: number | null;
}

function normalizeRecord(
  raw: Record<string, unknown>,
  location: Location,
  issues: ParseIssue[],
): HistoryRecord {
  const sizeRaw = typeof raw.Size === 'string' ? raw.Size : '';
  let sizeBytes: number | null = null;
  let sizeError: string | null = null;

  if (raw.Size !== undefined && raw.Size !== null && typeof raw.Size !== 'string') {
    sizeError = 'Size 不是字符串';
    issues.push({
      severity: 'warning',
      ...location,
      message: `${sizeError}，未计入总和；请使用 "1.23MB" 这样的字符串`,
    });
  } else if (sizeRaw.trim()) {
    try {
      sizeBytes = parseSize(sizeRaw);
    } catch (error) {
      sizeError = error instanceof Error ? error.message : 'Size 无法解析';
      issues.push({
        severity: 'warning',
        ...location,
        message: `Size「${sizeRaw}」未计入总和：${sizeError}`,
      });
    }
  }

  const createdAt = textValue(raw.CreatedAt);
  const created = textValue(raw.Created);

  return {
    key:
      location.arrayIndex === null
        ? `line-${location.line}`
        : `array-${location.arrayIndex}`,
    line: location.line,
    arrayIndex: location.arrayIndex,
    createdBy: textValue(raw.CreatedBy),
    id: textValue(raw.ID ?? raw.Id),
    createdAt,
    created,
    comment: textValue(raw.Comment),
    tags: normalizeTags(raw.Tags),
    sizeRaw,
    sizeBytes,
    sizeError,
    category: classifyCreatedBy(textValue(raw.CreatedBy)),
    raw,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 解析 docker history JSON Lines；首个非空字符为 [ 时按普通 JSON 数组整体解析。 */
export function parseDockerHistory(input: string): ParseResult {
  const text = input.replace(/^\uFEFF/, '');
  const logicalText = text.replace(/\r?\n$/, '');
  const lines = logicalText.split(/\r?\n/);
  const nonBlankLines = lines.filter((line) => line.trim().length > 0);
  const blankLines = lines.length - nonBlankLines.length;
  const firstNonBlank = nonBlankLines[0]?.trim() ?? '';

  const base = {
    totalLines: lines.length,
    blankLines,
    records: [] as HistoryRecord[],
    issues: [] as ParseIssue[],
  };

  if (!firstNonBlank) {
    return { ...base, format: 'empty', errorCount: 0, warningCount: 0 };
  }

  if (firstNonBlank.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('顶层 JSON 不是数组');

      parsed.forEach((item, arrayIndex) => {
        const location = { line: null, arrayIndex };
        if (!isRecord(item)) {
          base.issues.push({
            severity: 'error',
            ...location,
            message: `数组第 ${arrayIndex + 1} 项必须是 JSON 对象`,
          });
          return;
        }
        base.records.push(normalizeRecord(item, location, base.issues));
      });

      const errorCount = base.issues.filter((issue) => issue.severity === 'error').length;
      return {
        ...base,
        format: 'array',
        errorCount,
        warningCount: base.issues.length - errorCount,
      };
    } catch (error) {
      const message = errorMessage(error);
      const lineMatch = message.match(/line\s+(\d+)\s+column/i);
      const line = lineMatch?.[1] ? Number(lineMatch[1]) : 1;
      base.issues.push({
        severity: 'error',
        line,
        arrayIndex: null,
        message: `JSON 数组解析失败：${message}。请检查逗号、引号和括号；数组需整体合法。`,
      });
      return { ...base, format: 'array', errorCount: 1, warningCount: 0 };
    }
  }

  lines.forEach((line, lineIndex) => {
    if (!line.trim()) return;
    const lineNumber = lineIndex + 1;
    const location = { line: lineNumber, arrayIndex: null };
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      base.issues.push({
        severity: 'error',
        ...location,
        message: `JSON 解析失败：${errorMessage(error)}`,
        raw: line,
      });
      return;
    }

    if (!isRecord(parsed)) {
      base.issues.push({
        severity: 'error',
        ...location,
        message: '当前行必须是 JSON 对象，不能是数组、数字、字符串或 null',
        raw: line,
      });
      return;
    }

    base.records.push(normalizeRecord(parsed, location, base.issues));
  });

  const errorCount = base.issues.filter((issue) => issue.severity === 'error').length;
  return {
    ...base,
    format: 'jsonl',
    errorCount,
    warningCount: base.issues.length - errorCount,
  };
}

export function summarizeHistory(records: HistoryRecord[]): AnalysisSummary {
  const totalBytes = records.reduce((sum, record) => sum + (record.sizeBytes ?? 0), 0);
  const knownSizeCount = records.filter((record) => record.sizeBytes !== null).length;
  const maxRecord = records.reduce<HistoryRecord | null>((max, record) => {
    if (record.sizeBytes === null) return max;
    if (max?.sizeBytes === null || max === null || record.sizeBytes > max.sizeBytes) {
      return record;
    }
    return max;
  }, null);

  const categories = INSTRUCTION_CATEGORIES.map((category) => {
    const items = records.filter((record) => record.category === category);
    const size = items.reduce((sum, record) => sum + (record.sizeBytes ?? 0), 0);
    const knownSizeCountInCategory = items.filter(
      (record) => record.sizeBytes !== null,
    ).length;
    return {
      category,
      count: items.length,
      sizeBytes: size,
      knownSizeCount: knownSizeCountInCategory,
      unknownSizeCount: items.length - knownSizeCountInCategory,
      share: totalBytes > 0 ? size / totalBytes : 0,
    };
  });

  return {
    recordCount: records.length,
    nonzeroCount: records.filter((record) => (record.sizeBytes ?? 0) > 0).length,
    zeroCount: records.filter((record) => record.sizeBytes === 0).length,
    knownSizeCount,
    unknownSizeCount: records.length - knownSizeCount,
    totalBytes,
    maxRecord,
    maxShare: totalBytes > 0 && maxRecord?.sizeBytes !== null && maxRecord !== null
      ? maxRecord.sizeBytes / totalBytes
      : 0,
    categories,
  };
}

function originalOrder(record: HistoryRecord): number {
  return record.arrayIndex ?? record.line ?? 0;
}

function createdTimestamp(record: HistoryRecord): number | null {
  const raw = record.createdAt || record.created;
  if (!raw) return null;

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return null;
    const millis = raw.length > 12 ? value : value * 1000;
    return Number.isFinite(millis) ? millis : null;
  }

  const dockerDate = raw.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)\s+([+-])(\d{2})(\d{2})(?:\s+[A-Za-z]+)?$/,
  );
  const normalized = dockerDate
    ? `${dockerDate[1]}T${dockerDate[2]}${dockerDate[3]}${dockerDate[4]}:${dockerDate[5]}`
    : raw;
  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? null : timestamp;
}

function compareCreatedAt(a: HistoryRecord, b: HistoryRecord, descending: boolean): number {
  const aTime = createdTimestamp(a);
  const bTime = createdTimestamp(b);
  if (aTime === null && bTime === null) return originalOrder(a) - originalOrder(b);
  if (aTime === null) return 1;
  if (bTime === null) return -1;
  const difference = descending ? bTime - aTime : aTime - bTime;
  return difference || originalOrder(a) - originalOrder(b);
}

export function filterAndSortRecords(
  records: HistoryRecord[],
  filters: HistoryFilters,
): HistoryRecord[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const filtered = records.filter((record) => {
    if (filters.nonzeroOnly && (record.sizeBytes === null || record.sizeBytes === 0)) {
      return false;
    }
    if (!query) return true;
    return [
      record.createdBy,
      record.id,
      record.createdAt,
      record.created,
      record.comment,
      record.sizeRaw,
      record.category,
      ...record.tags,
    ].some((value) => value.toLocaleLowerCase().includes(query));
  });

  return filtered.sort((a, b) => {
    switch (filters.sort) {
      case 'sizeAsc':
        if (a.sizeBytes === null && b.sizeBytes === null) return originalOrder(a) - originalOrder(b);
        if (a.sizeBytes === null) return 1;
        if (b.sizeBytes === null) return -1;
        return a.sizeBytes - b.sizeBytes || originalOrder(a) - originalOrder(b);
      case 'createdAtDesc':
        return compareCreatedAt(a, b, true);
      case 'createdAtAsc':
        return compareCreatedAt(a, b, false);
      case 'original':
        return originalOrder(a) - originalOrder(b);
      case 'sizeDesc':
      default:
        if (a.sizeBytes === null && b.sizeBytes === null) return originalOrder(a) - originalOrder(b);
        if (a.sizeBytes === null) return 1;
        if (b.sizeBytes === null) return -1;
        return b.sizeBytes - a.sizeBytes || originalOrder(a) - originalOrder(b);
    }
  });
}

/** 全局大小名次（按降序、同尺寸保持原始顺序）；未知尺寸不参与排名。 */
export function getSizeRankMap(records: HistoryRecord[]): Map<string, number> {
  const ranks = new Map<string, number>();
  const sorted = [...records]
    .filter((record) => record.sizeBytes !== null)
    .sort(
      (a, b) =>
        (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0) || originalOrder(a) - originalOrder(b),
    );
  sorted.forEach((record, index) => ranks.set(record.key, index + 1));
  return ranks;
}
