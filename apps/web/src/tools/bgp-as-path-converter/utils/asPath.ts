/**
 * BGP AS 路径表示法转换器（RFC 5396 / RFC 6793）
 *
 * 覆盖：
 * - 单个 ASN 的 ASPLAIN（十进制）与 ASDOT（high.low）互转，含 2/4 字节边界
 * - AS_PATH 文本解析与规范化，支持 AS_SEQUENCE 有序段与 AS_SET 无序集合 { }
 * - 路径段的 2 字节 / 4 字节 ASN 编码可行性提示
 */

/** 2 字节 ASN 上限 */
export const ASN_16BIT_MAX = 0xffff;
/** 4 字节 ASN 上限 */
export const ASN_32BIT_MAX = 0xffffffff;
/** ASDOT 表示中高低 16 位的除数 */
export const ASDOT_BASE = 0x10000;

/** AS_PATH 段类型 */
export type AsSegmentType = 'sequence' | 'set';

/** 解析后的 AS_PATH 段 */
export interface AsSegment {
  type: AsSegmentType;
  asns: number[];
}

/** 单个 ASN 记号解析结果 */
export interface AsnNotation {
  /** 规范化 32 位数值 */
  value: number;
  /** 是否使用点分写法 */
  isDot: boolean;
  /** 高 16 位（点分时有效） */
  high: number;
  /** 低 16 位 */
  low: number;
}

/** 解析 32 位无符号整数（拒绝负数、小数与越界） */
function parseUint32(token: string): number | null {
  if (!/^\d+$/.test(token)) {
    return null;
  }
  const value = Number(token);
  if (!Number.isSafeInteger(value) || value > ASN_32BIT_MAX) {
    return null;
  }
  return value;
}

/**
 * 解析单个 ASN 记号，同时接受 ASPLAIN（65536）与 ASDOT（1.0）
 * 2 字节段（0–65535）即使写成 0.65535 也合法
 */
export function parseAsn(token: string): AsnNotation | null {
  const trimmed = token.trim();
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 2) {
      return null;
    }
    const high = parseUint32(parts[0] ?? '');
    const low = parseUint32(parts[1] ?? '');
    if (high === null || low === null || high > 0xffff || low > 0xffff) {
      return null;
    }
    const value = high * ASDOT_BASE + low;
    return { value, isDot: true, high, low };
  }
  const value = parseUint32(trimmed);
  if (value === null) {
    return null;
  }
  return { value, isDot: false, high: Math.floor(value / ASDOT_BASE), low: value % ASDOT_BASE };
}

/** 数值转 ASPLAIN 字符串 */
export function toAsplain(value: number): string {
  return String(value >>> 0);
}

/** 数值转 ASDOT 字符串（2 字节 ASN 不加点） */
export function toAsdot(value: number): string {
  const normalized = value >>> 0;
  if (normalized <= ASN_16BIT_MAX) {
    return String(normalized);
  }
  const high = Math.floor(normalized / ASDOT_BASE);
  const low = normalized % ASDOT_BASE;
  return `${high}.${low}`;
}

/** 判断 ASN 是否可用 2 字节编码 */
export function is16Bit(value: number): boolean {
  return value <= ASN_16BIT_MAX;
}

/** 路径中每个 ASN 的编码信息 */
export interface AsnEncodingInfo {
  value: number;
  asplain: string;
  asdot: string;
  /** 2 字节可编码（含 AS23456 保留值 65535 的提示） */
  fits16Bit: boolean;
  /** RFC 6793 4 字节可编码 */
  fits32Bit: boolean;
  reservedAsTrans: boolean;
}

/** 生成单个 ASN 的双写法与编码信息 */
export function describeAsn(value: number): AsnEncodingInfo {
  const normalized = value >>> 0;
  return {
    value: normalized,
    asplain: toAsplain(normalized),
    asdot: toAsdot(normalized),
    fits16Bit: normalized <= ASN_16BIT_MAX,
    fits32Bit: normalized <= ASN_32BIT_MAX,
    reservedAsTrans: normalized === ASN_16BIT_MAX,
  };
}

/**
 * 解析 AS_PATH 文本
 *
 * 约定：花括号 `{ }` 表示 AS_SET（无序），其余空白分隔的记号按出现顺序组成 AS_SEQUENCE；
 * 允许嵌套写法 `65001 { 1.0 65002 } 65003`，括号必须成对且不允许嵌套花括号。
 */
export function parseAsPath(input: string): { value: AsSegment[] | null; error: string | null } {
  const text = input.trim();
  if (text === '') {
    return { value: null, error: '请输入至少一个 ASN' };
  }
  // 词法切分：把花括号视为独立记号
  const tokens = text.match(/[{}]|\S+/g);
  if (!tokens) {
    return { value: null, error: '无法解析输入' };
  }
  const segments: AsSegment[] = [];
  let sequenceBuffer: number[] = [];
  let setBuffer: number[] = [];
  let inSet = false;

  const flushSequence = () => {
    if (sequenceBuffer.length > 0) {
      segments.push({ type: 'sequence', asns: sequenceBuffer });
      sequenceBuffer = [];
    }
  };

  for (const token of tokens) {
    if (token === '{') {
      if (inSet) {
        return { value: null, error: 'AS_SET 不能嵌套：花括号出现嵌套' };
      }
      flushSequence();
      inSet = true;
      setBuffer = [];
      continue;
    }
    if (token === '}') {
      if (!inSet) {
        return { value: null, error: '存在多余的右花括号 }' };
      }
      if (setBuffer.length === 0) {
        return { value: null, error: 'AS_SET 花括号内至少需要一个 ASN' };
      }
      segments.push({ type: 'set', asns: setBuffer });
      setBuffer = [];
      inSet = false;
      continue;
    }
    const parsed = parseAsn(token);
    if (!parsed) {
      return { value: null, error: `无法解析 ASN 记号: ${token}` };
    }
    if (inSet) {
      setBuffer.push(parsed.value);
    } else {
      sequenceBuffer.push(parsed.value);
    }
  }
  if (inSet) {
    return { value: null, error: 'AS_SET 缺少闭合花括号 }' };
  }
  flushSequence();
  if (segments.length === 0) {
    return { value: null, error: '请输入至少一个 ASN' };
  }
  return { value: segments, error: null };
}

/** 序列化 AS_PATH，notation 选择 ASPLAIN 或 ASDOT */
export function formatAsPath(segments: AsSegment[], notation: 'asplain' | 'asdot'): string {
  const formatter = (value: number) => (notation === 'asplain' ? toAsplain(value) : toAsdot(value));
  return segments
    .map((segment) => {
      const body = segment.asns.map(formatter).join(' ');
      return segment.type === 'set' ? `{ ${body} }` : body;
    })
    .join(' ');
}

/** 扁平化路径中的全部 ASN（AS_SET 内的成员同样纳入），用于统计与编码检查 */
export function flattenAsns(segments: AsSegment[]): number[] {
  return segments.flatMap((segment) => segment.asns);
}

/** 路径级统计信息 */
export interface AsPathStats {
  totalAsns: number;
  sequenceCount: number;
  setCount: number;
  /** 超出 2 字节范围、需要 4 字节 ASN 能力的 ASN 数量 */
  require32BitCount: number;
  /** 命中保留 AS_TRANS（23456/65535）的数量 */
  asTransCount: number;
  /** 去重后的 ASN 数量 */
  uniqueCount: number;
}

/** 计算路径统计信息 */
export function summarizeAsPath(segments: AsSegment[]): AsPathStats {
  const all = flattenAsns(segments);
  return {
    totalAsns: all.length,
    sequenceCount: segments.filter((s) => s.type === 'sequence').length,
    setCount: segments.filter((s) => s.type === 'set').length,
    require32BitCount: all.filter((v) => !is16Bit(v)).length,
    asTransCount: all.filter((v) => v === ASN_16BIT_MAX).length,
    uniqueCount: new Set(all).size,
  };
}

/** 转换入口：输入文本 → 两种写法输出 + 每 ASN 详情 + 统计 */
export interface ConversionResult {
  segments: AsSegment[];
  asplain: string;
  asdot: string;
  details: AsnEncodingInfo[];
  stats: AsPathStats;
}

/** 一次性完成解析与双写法转换 */
export function convertAsPath(input: string): { value: ConversionResult | null; error: string | null } {
  const parsed = parseAsPath(input);
  if (!parsed.value || parsed.error) {
    return { value: null, error: parsed.error };
  }
  const segments = parsed.value;
  return {
    value: {
      segments,
      asplain: formatAsPath(segments, 'asplain'),
      asdot: formatAsPath(segments, 'asdot'),
      details: flattenAsns(segments).map(describeAsn),
      stats: summarizeAsPath(segments),
    },
    error: null,
  };
}
