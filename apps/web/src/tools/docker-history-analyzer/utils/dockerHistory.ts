/**
 * docker history JSON 解析、体积换算、指令分类与聚合（零依赖纯函数）。
 *
 * 输入支持：
 *   1. `docker history --no-trunc --format '{{json .}}'` 输出的 JSON Lines；
 *   2. 单个 JSON 数组（也支持单个 JSON 对象）。
 *
 * 注意：Size 是 Docker 已经格式化后的人类可读字符串，换算得到的是近似字节数；
 * history 总和不等于镜像压缩大小，也不代表扣除共享层后的实际磁盘占用。
 */

export const INSTRUCTION_TYPES = [
  'RUN',
  'COPY',
  'ADD',
  'WORKDIR',
  'ENV',
  'CMD',
  'ENTRYPOINT',
  '其他',
] as const;

export type InstructionType = (typeof INSTRUCTION_TYPES)[number];
export type SizeStatus = 'valid' | 'zero' | 'missing' | 'invalid';
export type HistoryFormat = 'empty' | 'jsonl' | 'array' | 'object';
export type SortField = 'order' | 'size' | 'time';
export type SortDirection = 'asc' | 'desc';
export type SizeFilter = 'all' | 'nonzero' | 'zero' | 'unknown';

export interface HistoryLayer {
  /** 仅用于 React key 与稳定排序，不代表 Docker layer digest */
  key: string;
  /** 原始记录顺序，从 0 开始 */
  index: number;
  /** 原始记录序号，从 1 开始 */
  position: number;
  /** JSONL 输入中的物理行号；JSON 数组内无法直接对应时为 null */
  lineNumber: number | null;
  id: string;
  createdBy: string;
  instruction: InstructionType;
  /** Size 字段原文；字段缺失时为 null */
  sizeRaw: string | null;
  /** 换算后的近似字节数；缺失或非法时为 null */
  bytes: number | null;
  sizeStatus: SizeStatus;
  createdAtRaw: string | null;
  createdAtMs: number | null;
  createdAtIso: string | null;
  comment: string | null;
  tags: string[];
}

export type DiagnosticCode =
  | 'invalid-json'
  | 'invalid-record'
  | 'missing-size'
  | 'invalid-size';

export interface HistoryDiagnostic {
  code: DiagnosticCode;
  message: string;
  lineNumber: number | null;
  /** 1 起始的记录序号；JSON 解析错误没有记录序号 */
  position: number | null;
  raw?: string;
}

export interface ParseHistoryResult {
  layers: HistoryLayer[];
  diagnostics: HistoryDiagnostic[];
  format: HistoryFormat;
}

export interface InstructionAggregate {
  type: InstructionType;
  count: number;
  nonzeroCount: number;
  bytes: number;
}

export interface HistorySummary {
  totalLayers: number;
  nonzeroLayers: number;
  zeroLayers: number;
  unknownSizeLayers: number;
  invalidSizeLayers: number;
  validSizeLayers: number;
  totalBytes: number;
  /** 所有已知大小层中的最大值；没有任何已知大小时为 null */
  maxBytes: number | null;
  largestLayer: HistoryLayer | null;
  byType: Record<InstructionType, InstructionAggregate>;
  typeDistribution: InstructionAggregate[];
}

export interface FilterLayersOptions {
  query?: string;
  instruction?: InstructionType | 'ALL';
  sizeFilter?: SizeFilter;
  /** 兼容只需要“仅非零”的调用方；与 sizeFilter 同时传时 sizeFilter 优先 */
  nonzeroOnly?: boolean;
}

const SIZE_FACTORS: Record<string, number> = {
  B: 1,
  BYTE: 1,
  BYTES: 1,
  KB: 1000,
  K: 1000,
  MB: 1000 ** 2,
  M: 1000 ** 2,
  GB: 1000 ** 3,
  G: 1000 ** 3,
  TB: 1000 ** 4,
  T: 1000 ** 4,
  PB: 1000 ** 5,
  P: 1000 ** 5,
  KIB: 1024,
  MIB: 1024 ** 2,
  GIB: 1024 ** 3,
  TIB: 1024 ** 4,
  PIB: 1024 ** 5,
};

const INSTRUCTION_COLORS: Record<InstructionType, string> = {
  RUN: 'blue',
  COPY: 'cyan',
  ADD: 'geekblue',
  WORKDIR: 'purple',
  ENV: 'gold',
  CMD: 'green',
  ENTRYPOINT: 'volcano',
  其他: 'default',
};

export function instructionColor(type: InstructionType): string {
  return INSTRUCTION_COLORS[type];
}

/**
 * 将 Docker history 的 Size 原文换算为近似字节数。
 * 支持 0B、12.3MB、1.5 GiB、512kB、纯数字字节及千分位；非法或负数抛错。
 */
export function parseSize(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      throw new Error(`大小数值非法：${String(input)}`);
    }
    return Math.round(input);
  }

  const normalized = input.trim().replace(/,/g, '');
  if (normalized === '') {
    throw new Error('大小为空');
  }
  const match = /^\+?(\d+(?:\.\d*)?|\.\d+)\s*([A-Za-z]*)$/.exec(normalized);
  if (!match?.[1]) {
    throw new Error(`无法识别大小：${input}`);
  }
  const value = Number(match[1]);
  const unitRaw = (match[2] ?? '').toUpperCase();
  const factor = unitRaw === '' ? 1 : SIZE_FACTORS[unitRaw];
  if (!Number.isFinite(value) || factor === undefined) {
    throw new Error(`无法识别大小单位：${input}`);
  }
  const bytes = value * factor;
  if (!Number.isFinite(bytes)) {
    throw new Error(`大小超出可表示范围：${input}`);
  }
  return Math.round(bytes);
}

/** 字节数格式化为易读的十进制单位（与 Docker 的 kB/MB 写法一致）。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  const units = ['kB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes / 1000;
  let unitIndex = 0;
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000;
    unitIndex += 1;
  }
  const rounded = Math.round(value * 100) / 100;
  return `${rounded} ${units[unitIndex]}`;
}

/** 占比以 0–1 返回；总大小为 0 或大小未知时返回 0。 */
export function getSizeShare(bytes: number | null, totalBytes: number): number {
  if (bytes === null || bytes <= 0 || totalBytes <= 0) return 0;
  return bytes / totalBytes;
}

/**
 * 解析 Created 字段。Docker 常见值如：
 *   2024-01-02T03:04:05.123456789Z
 *   2024-01-02 03:04:05 +0000 UTC
 * 秒 / 毫秒级 Unix 时间戳也可宽容处理；无法解析时返回 null。
 */
export function parseCreatedAt(value: unknown): {
  raw: string | null;
  ms: number | null;
  iso: string | null;
} {
  if (value === null || value === undefined || value === '') {
    return { raw: null, ms: null, iso: null };
  }

  const raw = typeof value === 'string' ? value.trim() : String(value);
  if (raw === '') return { raw: null, ms: null, iso: null };

  let ms: number;
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) return { raw, ms: null, iso: null };
    ms = Math.abs(numeric) >= 100_000_000_000 ? numeric : numeric * 1000;
  } else {
    let normalized = raw
      .replace(/^(\d{4}-\d{2}-\d{2})\s+(?=\d{2}:\d{2}:\d{2})/, '$1T')
      .replace(/\s+UTC$/i, '')
      .replace(/\s+(?=[+-]\d{2}:?\d{2}$)/, '')
      .replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
      .replace(/\.(\d{3})\d+(?=(?:Z|[+-]\d{2}:?\d{2})?$)/, '.$1');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(normalized)) {
      normalized += 'Z';
    }
    ms = Date.parse(normalized);
  }

  if (!Number.isFinite(ms)) return { raw, ms: null, iso: null };
  return { raw, ms, iso: new Date(ms).toISOString() };
}

/** 识别 #(nop) 指令、/bin/sh -c 形式及直接书写的 Dockerfile 指令。 */
export function classifyInstruction(createdBy: string): InstructionType {
  const original = createdBy.trim();
  if (!original) return '其他';

  const nop = /#\(nop\)\s*/i.exec(original);
  if (nop?.index !== undefined) {
    const candidate = original.slice(nop.index + nop[0].length).trimStart();
    return matchInstruction(candidate);
  }

  if (/^(?:\/bin\/(?:ba)?sh\s+-c\s+|cmd(?:\.exe)?\s+\/[sS]\s+\/[cC]\s+|powershell(?:\.exe)?\s+(?:-Command|-c)\s+)/i.test(original)) {
    return 'RUN';
  }

  return matchInstruction(original);
}

function matchInstruction(command: string): InstructionType {
  const match = /^([A-Za-z]+)(?=\s|$)/.exec(command.trim());
  const keyword = match?.[1]?.toUpperCase();
  switch (keyword) {
    case 'RUN':
    case 'COPY':
    case 'ADD':
    case 'WORKDIR':
    case 'ENV':
    case 'CMD':
    case 'ENTRYPOINT':
      return keyword;
    default:
      return '其他';
  }
}

type UnknownRecord = Record<string, unknown>;

const FIELD_ALIASES: Record<'id' | 'createdBy' | 'size' | 'createdAt' | 'comment' | 'tags', string[]> = {
  id: ['ID', 'Id', 'LayerId'],
  createdBy: ['CreatedBy', 'Command', 'Created_By'],
  size: ['Size', 'LayerSize'],
  createdAt: ['CreatedAt', 'Created', 'Date', 'Timestamp'],
  comment: ['Comment'],
  tags: ['Tags', 'Tag'],
};

function normalizeFieldName(name: string): string {
  return name.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function getField(record: UnknownRecord, field: keyof typeof FIELD_ALIASES): unknown {
  const aliases = FIELD_ALIASES[field].map(normalizeFieldName);
  for (const [key, value] of Object.entries(record)) {
    if (aliases.includes(normalizeFieldName(key))) return value;
  }
  return undefined;
}

function textValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

function tagsValue(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => textValue(item)).filter((item): item is string => item !== null);
  }
  const text = textValue(value);
  if (!text) return [];
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeLayer(
  value: unknown,
  index: number,
  lineNumber: number | null,
  diagnostics: HistoryDiagnostic[],
): HistoryLayer | null {
  if (!isRecord(value)) {
    diagnostics.push({
      code: 'invalid-record',
      message: '该记录不是 JSON 对象，已跳过',
      lineNumber,
      position: index + 1,
    });
    return null;
  }

  const createdBy = textValue(getField(value, 'createdBy')) ?? '';
  const id = textValue(getField(value, 'id')) ?? '';
  const comment = textValue(getField(value, 'comment'));
  const createdAt = parseCreatedAt(getField(value, 'createdAt'));
  const sizeValue = getField(value, 'size');
  const sizeRaw = textValue(sizeValue);

  let bytes: number | null = null;
  let sizeStatus: SizeStatus;
  if (sizeRaw === null) {
    sizeStatus = 'missing';
    diagnostics.push({
      code: 'missing-size',
      message: `第 ${index + 1} 条记录缺少 Size，无法计入总大小`,
      lineNumber,
      position: index + 1,
    });
  } else {
    try {
      bytes = parseSize(sizeValue as string | number);
      sizeStatus = bytes === 0 ? 'zero' : 'valid';
    } catch (error) {
      sizeStatus = 'invalid';
      diagnostics.push({
        code: 'invalid-size',
        message: `第 ${index + 1} 条记录的 Size 非法：${sizeRaw}（${error instanceof Error ? error.message : String(error)}）`,
        lineNumber,
        position: index + 1,
        raw: sizeRaw,
      });
    }
  }

  return {
    key: `${lineNumber ?? 'array'}-${index}`,
    index,
    position: index + 1,
    lineNumber,
    id,
    createdBy,
    instruction: classifyInstruction(createdBy),
    sizeRaw,
    bytes,
    sizeStatus,
    createdAtRaw: createdAt.raw,
    createdAtMs: createdAt.ms,
    createdAtIso: createdAt.iso,
    comment,
    tags: tagsValue(getField(value, 'tags')),
  };
}

function appendRecords(
  values: unknown[],
  startIndex: number,
  lineNumber: number | null,
  layers: HistoryLayer[],
  diagnostics: HistoryDiagnostic[],
): void {
  values.forEach((value, offset) => {
    const index = startIndex + offset;
    const layer = normalizeLayer(value, index, lineNumber, diagnostics);
    if (layer) layers.push(layer);
  });
}

/** 解析 JSON Lines / JSON 数组；坏行或坏 Size 不会中断其他记录的分析。 */
export function parseHistoryInput(input: string): ParseHistoryResult {
  const source = input.replace(/^\uFEFF/, '').trim();
  if (!source) return { layers: [], diagnostics: [], format: 'empty' };

  const diagnostics: HistoryDiagnostic[] = [];
  const layers: HistoryLayer[] = [];

  try {
    const whole: unknown = JSON.parse(source);
    if (Array.isArray(whole)) {
      appendRecords(whole, 0, null, layers, diagnostics);
      return { layers, diagnostics, format: 'array' };
    }
    if (isRecord(whole)) {
      appendRecords([whole], 0, null, layers, diagnostics);
      return { layers, diagnostics, format: 'object' };
    }
    return {
      layers: [],
      diagnostics: [
        {
          code: 'invalid-record',
          message: 'JSON 顶层必须是对象或对象数组',
          lineNumber: 1,
          position: null,
        },
      ],
      format: 'object',
    };
  } catch {
    // 整段不是合法 JSON 时，继续按 JSON Lines 逐行解析。
  }

  const lines = source.split(/\r?\n/);
  let recordIndex = 0;
  lines.forEach((line, lineIndex) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const lineNumber = lineIndex + 1;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const values = Array.isArray(parsed) ? parsed : [parsed];
      appendRecords(values, recordIndex, lineNumber, layers, diagnostics);
      recordIndex += values.length;
    } catch (error) {
      diagnostics.push({
        code: 'invalid-json',
        message: `第 ${lineNumber} 行不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
        lineNumber,
        position: null,
        raw: line,
      });
    }
  });

  return { layers, diagnostics, format: 'jsonl' };
}

/** 单次遍历汇总层数、大小和指令分布；重复 ID 不去重。 */
export function summarizeLayers(layers: HistoryLayer[]): HistorySummary {
  const byType = Object.fromEntries(
    INSTRUCTION_TYPES.map((type) => [type, { type, count: 0, nonzeroCount: 0, bytes: 0 }]),
  ) as Record<InstructionType, InstructionAggregate>;

  let nonzeroLayers = 0;
  let zeroLayers = 0;
  let unknownSizeLayers = 0;
  let invalidSizeLayers = 0;
  let validSizeLayers = 0;
  let totalBytes = 0;
  let largestLayer: HistoryLayer | null = null;

  for (const layer of layers) {
    const aggregate = byType[layer.instruction];
    aggregate.count += 1;

    if (layer.bytes === null) {
      unknownSizeLayers += 1;
      if (layer.sizeStatus === 'invalid') invalidSizeLayers += 1;
      continue;
    }

    validSizeLayers += 1;
    totalBytes += layer.bytes;
    aggregate.bytes += layer.bytes;

    if (layer.bytes > 0) {
      nonzeroLayers += 1;
      aggregate.nonzeroCount += 1;
    } else {
      zeroLayers += 1;
    }

    if (largestLayer === null || layer.bytes > (largestLayer.bytes ?? 0)) {
      largestLayer = layer;
    }
  }

  return {
    totalLayers: layers.length,
    nonzeroLayers,
    zeroLayers,
    unknownSizeLayers,
    invalidSizeLayers,
    validSizeLayers,
    totalBytes,
    maxBytes: largestLayer?.bytes ?? null,
    largestLayer,
    byType,
    typeDistribution: INSTRUCTION_TYPES.map((type) => byType[type])
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || INSTRUCTION_TYPES.indexOf(a.type) - INSTRUCTION_TYPES.indexOf(b.type)),
  };
}

function matchesQuery(layer: HistoryLayer, query: string): boolean {
  if (!query) return true;
  const haystack = [
    layer.id,
    layer.createdBy,
    layer.instruction,
    layer.comment,
    layer.sizeRaw,
    ...layer.tags,
  ]
    .filter((item): item is string => Boolean(item))
    .join('\n')
    .toLocaleLowerCase();
  return haystack.includes(query);
}

/** 搜索、指令类型和大小状态过滤；不改变原始顺序。 */
export function filterLayers(layers: HistoryLayer[], options: FilterLayersOptions): HistoryLayer[] {
  const query = (options.query ?? '').trim().toLocaleLowerCase();
  const instruction = options.instruction ?? 'ALL';
  const sizeFilter = options.sizeFilter ?? (options.nonzeroOnly ? 'nonzero' : 'all');

  return layers.filter((layer) => {
    if (instruction !== 'ALL' && layer.instruction !== instruction) return false;
    if (!matchesQuery(layer, query)) return false;
    if (sizeFilter === 'nonzero' && !(layer.bytes !== null && layer.bytes > 0)) return false;
    if (sizeFilter === 'zero' && layer.bytes !== 0) return false;
    if (sizeFilter === 'unknown' && layer.bytes !== null) return false;
    return true;
  });
}

/** 排序时未知大小 / 无效时间始终排在末尾，同值保持原始 history 顺序。 */
export function sortLayers(
  layers: HistoryLayer[],
  field: SortField = 'order',
  direction: SortDirection = 'asc',
): HistoryLayer[] {
  const factor = direction === 'desc' ? -1 : 1;
  return [...layers].sort((a, b) => {
    if (field === 'size') {
      if (a.bytes === null && b.bytes !== null) return 1;
      if (a.bytes !== null && b.bytes === null) return -1;
      if (a.bytes !== null && b.bytes !== null && a.bytes !== b.bytes) {
        return (a.bytes - b.bytes) * factor;
      }
    } else if (field === 'time') {
      if (a.createdAtMs === null && b.createdAtMs !== null) return 1;
      if (a.createdAtMs !== null && b.createdAtMs === null) return -1;
      if (a.createdAtMs !== null && b.createdAtMs !== null && a.createdAtMs !== b.createdAtMs) {
        return (a.createdAtMs - b.createdAtMs) * factor;
      }
    } else if (a.index !== b.index) {
      return (a.index - b.index) * factor;
    }
    return a.index - b.index;
  });
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 导出当前筛选结果；占比仍相对整份 history 的已知大小总和。 */
export function layersToCsv(layers: HistoryLayer[], totalBytes: number): string {
  const headers = [
    'position',
    'lineNumber',
    'id',
    'instruction',
    'createdBy',
    'sizeRaw',
    'bytesApprox',
    'sharePercent',
    'createdAt',
    'tags',
    'comment',
  ];
  const rows = layers.map((layer) =>
    [
      layer.position,
      layer.lineNumber,
      layer.id,
      layer.instruction,
      layer.createdBy,
      layer.sizeRaw,
      layer.bytes,
      (getSizeShare(layer.bytes, totalBytes) * 100).toFixed(4),
      layer.createdAtIso ?? layer.createdAtRaw,
      layer.tags.join('; '),
      layer.comment,
    ]
      .map(csvCell)
      .join(','),
  );
  return [headers.join(','), ...rows].join('\r\n');
}

export function layersToJson(layers: HistoryLayer[]): string {
  return JSON.stringify(layers, null, 2);
}
