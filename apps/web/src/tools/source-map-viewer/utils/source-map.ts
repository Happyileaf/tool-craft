/**
 * Source Map 结构解析与 mappings 状态机纯函数
 *
 * mappings 以 ";" 分行（对应生成代码行，内部 0-based），
 * 行内以 "," 分段；段内为 1、4 或 5 个 VLQ 增量值，
 * 分别累计到生成列、source 索引、原始行、原始列、name 索引。
 */
import { decodeSegmentValues } from './vlq';

/** 单个解码后的映射条目 */
export interface MappingEntry {
  /** 生成行（0-based） */
  generatedLine: number;
  /** 生成列（0-based） */
  generatedColumn: number;
  /** source 索引；仅含 1 个字段的段为 null */
  sourceIndex: number | null;
  /** 原始行（0-based） */
  originalLine: number | null;
  /** 原始列（0-based） */
  originalColumn: number | null;
  /** name 索引；段不含第 5 字段时为 null */
  nameIndex: number | null;
}

/** Source Map 解析结果 */
export interface ParsedSourceMap {
  version: number;
  file: string | null;
  sourceRoot: string | null;
  sources: string[];
  sourcesContent: (string | null)[];
  names: string[];
  mappings: MappingEntry[];
  /** 解码是否因达到上限而截断 */
  truncated: boolean;
}

/** 单次解码的最大映射段数，防止超大 map 卡死页面 */
export const MAX_MAPPING_ENTRIES = 20000;

/**
 * 解码 mappings 字符串为映射条目数组
 *
 * @param mappings - 原始 mappings 文本
 * @param limit - 最大条目数
 * @returns 映射条目与是否截断
 */
export function decodeMappings(
  mappings: string,
  limit = MAX_MAPPING_ENTRIES,
): { entries: MappingEntry[]; truncated: boolean } {
  const entries: MappingEntry[] = [];
  // 五个累计量在分号（换行）之间保持，分号只重置生成列
  let generatedColumn = 0;
  let sourceIndex = 0;
  let originalLine = 0;
  let originalColumn = 0;
  let nameIndex = 0;
  let truncated = false;

  const lines = mappings.split(';');
  outer: for (let lineNo = 0; lineNo < lines.length; lineNo += 1) {
    const line = lines[lineNo];
    if (line === undefined) continue;
    // 每个新行（分号）生成列归零，其余累计量保持
    generatedColumn = 0;
    if (line.length === 0) continue;

    const segments = line.split(',');
    for (const segment of segments) {
      if (segment.length === 0) continue;
      const values = decodeSegmentValues(segment);
      if (values.length !== 1 && values.length !== 4 && values.length !== 5) {
        throw new Error(
          `第 ${lineNo + 1} 行映射段含 ${values.length} 个字段，合法数量为 1/4/5`,
        );
      }

      const first = values[0];
      if (first === undefined) {
        throw new Error('映射段缺少生成列字段');
      }
      generatedColumn += first;

      let entrySourceIndex: number | null = null;
      let entryOriginalLine: number | null = null;
      let entryOriginalColumn: number | null = null;
      let entryNameIndex: number | null = null;

      if (values.length >= 4) {
        const dSource = values[1];
        const dOrigLine = values[2];
        const dOrigCol = values[3];
        if (dSource === undefined || dOrigLine === undefined || dOrigCol === undefined) {
          throw new Error('映射段 source/原始位置字段不完整');
        }
        sourceIndex += dSource;
        originalLine += dOrigLine;
        originalColumn += dOrigCol;
        entrySourceIndex = sourceIndex;
        entryOriginalLine = originalLine;
        entryOriginalColumn = originalColumn;
      }

      if (values.length === 5) {
        const dName = values[4];
        if (dName === undefined) {
          throw new Error('映射段 name 字段缺失');
        }
        nameIndex += dName;
        entryNameIndex = nameIndex;
      }

      entries.push({
        generatedLine: lineNo,
        generatedColumn,
        sourceIndex: entrySourceIndex,
        originalLine: entryOriginalLine,
        originalColumn: entryOriginalColumn,
        nameIndex: entryNameIndex,
      });

      if (entries.length >= limit) {
        truncated = true;
        break outer;
      }
    }
  }

  return { entries, truncated };
}

/**
 * 解析并校验 Source Map JSON
 *
 * @param raw - map JSON 文本
 * @returns 结构化 map（含解码后的 mappings）
 * @throws 非 JSON、缺 version、mappings 非法或索引越界时抛带定位的错误
 */
export function parseSourceMap(raw: string): ParsedSourceMap {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error('Source Map 输入为空');
  }

  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch (caught) {
    throw new Error(`不是合法 JSON：${caught instanceof Error ? caught.message : '解析失败'}`);
  }
  if (typeof json !== 'object' || json === null) {
    throw new Error('Source Map 根节点必须是对象');
  }
  const obj = json as Record<string, unknown>;

  if (obj.version === undefined || obj.version === null) {
    throw new Error('缺少 version 字段');
  }
  const version = Number(obj.version);
  if (!Number.isInteger(version)) {
    throw new Error('version 必须是整数');
  }
  if (typeof obj.mappings !== 'string') {
    throw new Error('缺少字符串类型的 mappings 字段');
  }

  const sources = Array.isArray(obj.sources)
    ? obj.sources.map((s) => (s === null ? '' : String(s)))
    : [];
  const names = Array.isArray(obj.names) ? obj.names.map((n) => String(n)) : [];
  const sourcesContent = Array.isArray(obj.sourcesContent)
    ? obj.sourcesContent.map((c) => (c === null || c === undefined ? null : String(c)))
    : [];

  const { entries, truncated } = decodeMappings(obj.mappings);

  // 越界索引校验（仅对非截断部分）
  for (const entry of entries) {
    if (entry.sourceIndex !== null && (entry.sourceIndex < 0 || entry.sourceIndex >= sources.length)) {
      throw new Error(
        `生成位置 ${entry.generatedLine + 1}:${entry.generatedColumn} 的 source 索引 ${entry.sourceIndex} 越界（sources 共 ${sources.length} 项）`,
      );
    }
    if (entry.nameIndex !== null && (entry.nameIndex < 0 || entry.nameIndex >= names.length)) {
      throw new Error(
        `生成位置 ${entry.generatedLine + 1}:${entry.generatedColumn} 的 name 索引 ${entry.nameIndex} 越界（names 共 ${names.length} 项）`,
      );
    }
    if (entry.originalLine !== null && entry.originalLine < 0) {
      throw new Error('原始行累计量为负，mappings 可能已损坏');
    }
  }

  return {
    version,
    file: typeof obj.file === 'string' ? obj.file : null,
    sourceRoot: typeof obj.sourceRoot === 'string' ? obj.sourceRoot : null,
    sources,
    sourcesContent,
    names,
    mappings: entries,
    truncated,
  };
}

/**
 * 按生成行列查询最匹配的原始位置
 *
 * 约定：返回生成行相同、生成列不大于目标列的最后一个条目
 * （即该列位置实际生效的映射）。入参为 1-based 展示行号，内部转 0-based。
 *
 * @param map - 已解析的 map
 * @param generatedLine1 - 生成行（1-based）
 * @param generatedColumn1 - 生成列（1-based 展示，内部按 0-based 列匹配）
 * @returns 命中的映射条目；无匹配返回 null
 */
export function findOriginalPosition(
  map: ParsedSourceMap,
  generatedLine1: number,
  generatedColumn1: number,
): MappingEntry | null {
  const targetLine = generatedLine1 - 1;
  const targetColumn = generatedColumn1 - 1;
  let hit: MappingEntry | null = null;
  for (const entry of map.mappings) {
    if (entry.generatedLine > targetLine) break;
    if (entry.generatedLine === targetLine && entry.generatedColumn <= targetColumn) {
      hit = entry;
    }
  }
  return hit;
}
