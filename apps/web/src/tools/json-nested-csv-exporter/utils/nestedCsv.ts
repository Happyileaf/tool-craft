/**
 * 嵌套 JSON 记录展开与 CSV 序列化的零依赖纯函数。
 * 不依赖 DOM / React，所有输入均按已经解析的 JSON 数据处理。
 */

/** 导出的单行数据；null 与缺失路径最终都输出为空单元格 */
export type CsvRow = Record<string, string | number | boolean | null>;

/** 可选分隔符 */
export type CsvDelimiter = "," | ";" | "\t";

/** 非空对象数组：展开为多行，或整体保留为 JSON 单元格 */
export type ObjectArrayMode = "expand" | "json";

/** 防止展开结果失控的上限 */
export interface ExportLimits {
  /** 输入主记录数上限 */
  maxInputRecords: number;
  /** 每条主记录及全局展开后的数据行数上限 */
  maxExpandedRows: number;
  /** 按“展开行数 × 并集表头数”计算的单元格总数上限 */
  maxCells: number;
  /** 单个单元格序列化后的最大字符数 */
  maxCellLength: number;
  /** CSV 正文（含 BOM，不含预览组件额外内容）最大字符数 */
  maxCsvLength: number;
}

/** 转换选项 */
export interface ExportOptions {
  /** auto 自动查找；$ 表示根数组；其他值为点路径，如 data.items */
  dataPath?: string;
  /** 非空对象数组的处理方式，默认展开为多行 */
  arrayMode?: ObjectArrayMode;
  /** 字段分隔符，默认逗号 */
  delimiter?: string;
  /** 是否在 CSV 开头加入 UTF-8 BOM，默认 false */
  includeBom?: boolean;
  /** 覆盖部分上限 */
  limits?: Partial<ExportLimits>;
}

/** JSON 解析并选择主记录后的结果 */
export interface ParsedInput {
  records: Record<string, unknown>[];
  selectedPath: string;
}

/** 完整转换结果 */
export interface ConversionResult {
  csv: string;
  headers: string[];
  rows: CsvRow[];
  inputRecordCount: number;
  selectedPath: string;
}

/** 自动识别时的顶层数组字段优先级 */
export const AUTO_DATA_KEYS = ["data", "items", "list", "records"] as const;

export const DEFAULT_EXPORT_LIMITS: ExportLimits = {
  maxInputRecords: 10_000,
  maxExpandedRows: 50_000,
  maxCells: 500_000,
  maxCellLength: 1_000_000,
  maxCsvLength: 20_000_000,
};

const AUTO_PATH = "auto";
const ROOT_PATH = "$";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(row: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(row, key);
}

function createRow(): CsvRow {
  return Object.create(null) as CsvRow;
}

function cloneRow(row: CsvRow): CsvRow {
  return Object.assign(createRow(), row);
}

function resolveLimits(overrides?: Partial<ExportLimits>): ExportLimits {
  const limits = { ...DEFAULT_EXPORT_LIMITS, ...overrides };
  (Object.keys(DEFAULT_EXPORT_LIMITS) as (keyof ExportLimits)[]).forEach(
    (key) => {
      const value = limits[key];
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`上限 ${key} 必须是正整数`);
      }
    },
  );
  return limits;
}

function resolveArrayMode(mode: ObjectArrayMode | undefined): ObjectArrayMode {
  const value = mode ?? "expand";
  if (value !== "expand" && value !== "json") {
    throw new Error("对象数组处理方式只能是展开多行或 JSON 单元格");
  }
  return value;
}

function resolveDelimiter(delimiter: string | undefined): string {
  const value = delimiter ?? ",";
  if (value !== "," && value !== ";" && value !== "\t") {
    throw new Error("CSV 分隔符只能是逗号、分号或 Tab");
  }
  return value;
}

function joinPath(prefix: string, key: string): string {
  return prefix === "" ? key : `${prefix}.${key}`;
}

/**
 * 校验主记录全部为对象，避免把标量误当成一行记录。
 */
function assertMainRecords(
  records: unknown[],
  limits: ExportLimits,
): asserts records is Record<string, unknown>[] {
  if (records.length > limits.maxInputRecords) {
    throw new Error(
      `输入主记录数为 ${records.length}，超过上限 ${limits.maxInputRecords}；请缩小 JSON 范围，不会静默截断`,
    );
  }
  records.forEach((record, index) => {
    if (!isPlainObject(record)) {
      throw new Error(
        `第 ${index + 1} 条主记录不是对象；对象数组中的每一项都必须是 JSON 对象`,
      );
    }
  });
}

/**
 * 解析 dataPath。仅支持对象键点路径，不支持数组索引。
 */
function resolveExplicitPath(
  root: unknown,
  dataPath: string,
): { value: unknown; path: string } {
  const trimmed = dataPath.trim();
  if (trimmed === ROOT_PATH) {
    return { value: root, path: ROOT_PATH };
  }

  const path = trimmed.startsWith("$.") ? trimmed.slice(2) : trimmed;
  const segments = path.split(".");
  if (segments.some((segment) => segment.trim() === "")) {
    throw new Error(
      `数据路径 “${dataPath}” 含空片段，请使用 data.items 这样的点路径`,
    );
  }

  let current: unknown = root;
  for (const segment of segments) {
    if (!isPlainObject(current) || !hasOwn(current, segment)) {
      throw new Error(`数据路径 “${path}” 不存在或中途不是对象，请检查路径`);
    }
    current = current[segment];
  }
  return { value: current, path };
}

/**
 * 从根对象中选择记录数组。auto 仅检查 data/items/list/records 四个顶层键，
 * 按固定优先级选择第一个存在的数组，不做深层模糊搜索。
 */
function selectRecords(
  root: unknown,
  dataPath: string,
): { value: unknown[]; path: string } {
  const path = dataPath.trim() === "" ? AUTO_PATH : dataPath.trim();

  if (path === ROOT_PATH) {
    if (!Array.isArray(root)) {
      throw new Error(
        "根节点不是数组；请使用对象数组，或指定 data/items/list/records 数据路径",
      );
    }
    return { value: root, path: ROOT_PATH };
  }

  if (path !== AUTO_PATH) {
    const resolved = resolveExplicitPath(root, path);
    if (!Array.isArray(resolved.value)) {
      throw new Error(`数据路径 “${resolved.path}” 的值不是数组`);
    }
    return { value: resolved.value, path: resolved.path };
  }

  if (Array.isArray(root)) {
    return { value: root, path: ROOT_PATH };
  }
  if (isPlainObject(root)) {
    for (const key of AUTO_DATA_KEYS) {
      if (hasOwn(root, key) && Array.isArray(root[key])) {
        return { value: root[key] as unknown[], path: key };
      }
    }
  }

  throw new Error(
    "未找到记录数组：请输入对象数组，或包含 data/items/list/records 数组的对象，也可以手动指定数据路径",
  );
}

/**
 * 解析 JSON 文本并选择主记录数组。空白文本返回 null。
 */
export function parseInput(
  text: string,
  options: Pick<ExportOptions, "dataPath" | "limits"> = {},
): ParsedInput | null {
  const limits = resolveLimits(options.limits);
  let source = text;
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
  source = source.trim();
  if (source === "") return null;

  let root: unknown;
  try {
    root = JSON.parse(source);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`JSON 解析失败：${reason}`);
  }

  const selected = selectRecords(root, options.dataPath ?? AUTO_PATH);
  assertMainRecords(selected.value, limits);
  return { records: selected.value, selectedPath: selected.path };
}

function serializeLeaf(
  value: unknown,
  path: string,
  limits: ExportLimits,
): CsvRow[string] {
  let serialized: CsvRow[string];

  if (value === null || value === undefined) {
    serialized = null;
  } else if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    serialized = value;
  } else if (typeof value === "object") {
    try {
      serialized = JSON.stringify(value);
    } catch {
      throw new Error(`路径 “${path}” 的值无法序列化为 JSON`);
    }
  } else {
    throw new Error(`路径 “${path}” 含不支持的值类型 ${typeof value}`);
  }

  const length = serialized === null ? 0 : String(serialized).length;
  if (length > limits.maxCellLength) {
    throw new Error(
      `列 “${path}” 的序列化长度为 ${length}，超过单单元格上限 ${limits.maxCellLength}；不会静默截断`,
    );
  }
  return serialized;
}

function appendLeaf(
  row: CsvRow,
  path: string,
  value: unknown,
  limits: ExportLimits,
): void {
  if (hasOwn(row, path)) {
    throw new Error(
      `列路径 “${path}” 发生冲突：键名中的点号与嵌套对象展开得到相同路径，请重命名其中一个字段`,
    );
  }
  row[path] = serializeLeaf(value, path, limits);
}

function isExpandableObjectArray(
  value: unknown,
): value is Record<string, unknown>[] {
  return Array.isArray(value) && value.length > 0 && value.every(isPlainObject);
}

/**
 * 把一个对象的属性合并到当前行集合。普通嵌套对象继续下钻；
 * 非空且全为对象的数组逐项复制当前分支；其他数组作为叶子 JSON。
 */
function expandObject(
  record: Record<string, unknown>,
  prefix: string,
  baseRow: CsvRow,
  limits: ExportLimits,
  arrayMode: ObjectArrayMode,
): CsvRow[] {
  let rows = [baseRow];

  for (const [key, value] of Object.entries(record)) {
    const path = joinPath(prefix, key);
    const nextRows: CsvRow[] = [];
    let nextCellCount = 0;

    const appendProduced = (produced: CsvRow[]): void => {
      for (const producedRow of produced) {
        nextRows.push(producedRow);
        nextCellCount += Object.keys(producedRow).length;
      }
      if (nextRows.length > limits.maxExpandedRows) {
        throw new Error(
          `单条记录展开后至少有 ${nextRows.length} 行，超过上限 ${limits.maxExpandedRows}；请减少对象数组或其组合，不会静默截断`,
        );
      }
      if (nextCellCount > limits.maxCells) {
        throw new Error(
          `单条记录已生成至少 ${nextCellCount} 个单元格，超过上限 ${limits.maxCells}；请减少字段或展开组合，不会静默截断`,
        );
      }
    };

    for (const row of rows) {
      if (isPlainObject(value)) {
        if (Object.keys(value).length === 0) {
          appendLeaf(row, path, value, limits);
          appendProduced([row]);
        } else {
          appendProduced(expandObject(value, path, row, limits, arrayMode));
        }
      } else if (arrayMode === "expand" && isExpandableObjectArray(value)) {
        for (const item of value) {
          appendProduced(
            expandObject(item, path, cloneRow(row), limits, arrayMode),
          );
        }
      } else {
        appendLeaf(row, path, value, limits);
        appendProduced([row]);
      }
    }

    rows = nextRows;
  }

  return rows;
}

/**
 * 展开主记录。多个可展开对象数组按对象键遍历顺序做笛卡尔组合，
 * 即外层数组变化较慢、内层数组变化较快。
 */
export function expandRecords(
  records: Record<string, unknown>[],
  options: Pick<ExportOptions, "limits" | "arrayMode"> = {},
): CsvRow[] {
  const limits = resolveLimits(options.limits);
  const arrayMode = resolveArrayMode(options.arrayMode);
  assertMainRecords(records, limits);
  const rows: CsvRow[] = [];
  let populatedCellCount = 0;

  records.forEach((record, index) => {
    const expanded = expandObject(
      record,
      "",
      createRow(),
      limits,
      arrayMode,
    );
    if (rows.length + expanded.length > limits.maxExpandedRows) {
      throw new Error(
        `展开后的总行数超过上限 ${limits.maxExpandedRows}（处理到第 ${index + 1} 条主记录）；请减少记录或数组组合，不会静默截断`,
      );
    }
    for (const row of expanded) populatedCellCount += Object.keys(row).length;
    if (populatedCellCount > limits.maxCells) {
      throw new Error(
        `展开结果已包含 ${populatedCellCount} 个非空键值单元格，超过上限 ${limits.maxCells}；请减少记录、字段或展开组合，不会静默截断`,
      );
    }
    rows.push(...expanded);
  });

  return rows;
}

/** 按列首次出现顺序收集所有行的键并集 */
export function collectHeaders(rows: readonly CsvRow[]): string[] {
  const seen = new Set<string>();
  const headers: string[] = [];
  rows.forEach((row) => {
    Object.keys(row).forEach((key) => {
      if (!seen.has(key)) {
        seen.add(key);
        headers.push(key);
      }
    });
  });
  return headers;
}

function escapeField(value: string, delimiter: string): string {
  if (
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r")
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function cellText(value: CsvRow[string] | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

/**
 * 按 RFC 4180 规则序列化 CSV：仅在含分隔符、双引号或 CR/LF 时加引号，
 * 内部双引号写成两个双引号；记录之间使用 LF。
 */
export function toCsv(
  rows: readonly CsvRow[],
  options: ExportOptions = {},
): string {
  const limits = resolveLimits(options.limits);
  const delimiter = resolveDelimiter(options.delimiter);
  const headers = collectHeaders(rows);
  const cellCount = rows.length * headers.length;

  if (cellCount > limits.maxCells) {
    throw new Error(
      `预计输出 ${rows.length} 行 × ${headers.length} 列，共 ${cellCount} 个单元格，超过上限 ${limits.maxCells}；请减少字段、记录或展开组合，不会静默截断`,
    );
  }
  if (headers.length === 0) return "";

  const lines = [
    headers.map((header) => escapeField(header, delimiter)).join(delimiter),
  ];
  let csvLength = lines[0]?.length ?? 0;

  for (const row of rows) {
    const line = headers
      .map((header) => escapeField(cellText(row[header]), delimiter))
      .join(delimiter);
    csvLength += line.length + 1;
    if (csvLength > limits.maxCsvLength) {
      throw new Error(
        `CSV 正文长度超过上限 ${limits.maxCsvLength} 字符；请减少内容或拆分输入，不会静默截断`,
      );
    }
    lines.push(line);
  }

  const bom = options.includeBom ? "\uFEFF" : "";
  if (csvLength + bom.length > limits.maxCsvLength) {
    throw new Error(
      `CSV 正文长度超过上限 ${limits.maxCsvLength} 字符，不会静默截断`,
    );
  }
  return bom + lines.join("\n");
}

/**
 * 一步完成 JSON 解析、主记录选择、展开、表头收集与 CSV 序列化。
 * 空白输入返回 null；空数组等没有列的输入返回空 CSV 和空表头。
 */
export function convertJsonToCsv(
  text: string,
  options: ExportOptions = {},
): ConversionResult | null {
  const parsed = parseInput(text, options);
  if (!parsed) return null;

  const rows = expandRecords(parsed.records, {
    limits: options.limits,
    arrayMode: options.arrayMode,
  });
  const headers = collectHeaders(rows);
  const csv = toCsv(rows, options);
  return {
    csv,
    headers,
    rows,
    inputRecordCount: parsed.records.length,
    selectedPath: parsed.selectedPath,
  };
}
