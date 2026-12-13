/**
 * BGP AS 路径表示法转换纯函数模块。
 *
 * 依据：
 * - RFC 5396《Textual Representation of AS Numbers》：ASPLAIN 与 ASDOT 两种文本写法、AS_SET 花括号。
 * - RFC 6793《BGP Support for Four-Octet AS Number Space》：4 字节 ASN 在 2 字节 AS_PATH 中
 *   以保留 AS 23456（AS_TRANS）拆为 high16 / low16 的过渡编码。
 *
 * 全部为确定性纯函数，不依赖浏览器 API，便于单测覆盖。
 */

/** 32 位 ASN 最大值（RFC 6793） */
export const ASN32_MAX = 0xffffffff;
/** 16 位 ASN 最大值 */
export const ASN16_MAX = 0xffff;
/** RFC 6793 保留的过渡 AS（AS_TRANS） */
export const AS_TRANS = 23456;
/** 2 字节 / 4 字节 AS 段的类型码（RFC 4271 / RFC 6793） */
export const AS_SEQUENCE_TYPE = 1;
export const AS_SET_TYPE = 2;
export const AS4_SEQUENCE_TYPE = 17;
export const AS4_SET_TYPE = 18;

/** AS 路径段：有序序列或无序集合 */
export interface AsSegment {
  /** 段类型：sequence 有序 / set 无序 */
  kind: 'sequence' | 'set';
  /** 段内 ASN（规范化为 32 位整数） */
  asns: number[];
}

/** 单个 ASN 的表示法转换结果 */
export interface AsnNotation {
  /** 32 位数值 */
  value: number;
  /** ASPLAIN 写法：纯十进制，如 65546 */
  asplain: string;
  /** ASDOT 写法：65535 以内为纯十进制，否则 high16.low16，如 1.10 */
  asdot: string;
  /** 高 16 位 */
  high16: number;
  /** 低 16 位 */
  low16: number;
  /** 是否为 4 字节 ASN（> 65535） */
  is32Bit: boolean;
}

/** 2 字节过渡编码后的单段 */
export interface EncodedSegment {
  /** 段类型：sequence / set */
  kind: 'sequence' | 'set';
  /** 编码后的 16 位值序列（4 字节 ASN 展开为 AS_TRANS + low16） */
  values: number[];
}

/** 解析结果 */
export interface ParseResult {
  /** 规范化后的路径段；非法时为空数组 */
  segments: AsSegment[];
  /** 阻断性错误描述 */
  errors: string[];
}

/**
 * 解析单个 ASN 文本（ASPLAIN 或 ASDOT 写法）为 32 位整数。
 *
 * @param token - 形如 "65546"（ASPLAIN）或 "1.10"（ASDOT）的文本
 * @returns ASN 数值；非法返回 null
 */
export function parseAsn(token: string): number | null {
  const trimmed = token.trim();
  if (trimmed === '' || /[^0-9.]/.test(trimmed)) {
    return null;
  }
  const parts = trimmed.split('.');
  if (parts.length === 1) {
    if (!/^\d+$/.test(parts[0]!)) {
      return null;
    }
    const value = Number(parts[0]);
    return Number.isInteger(value) && value >= 0 && value <= ASN32_MAX ? value : null;
  }
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') {
    return null;
  }
  const high = Number(parts[0]);
  const low = Number(parts[1]);
  if (!Number.isInteger(high) || !Number.isInteger(low) || high < 0 || low < 0) {
    return null;
  }
  // ASDOT 的 high16 必须非零（high=0 时本就该用纯十进制写法），且两段均不超过 16 位
  if (high === 0 || high > ASN16_MAX || low > ASN16_MAX) {
    return null;
  }
  return high * 65536 + low;
}

/**
 * 由 32 位 ASN 计算 ASPLAIN / ASDOT 表示与高低字。
 *
 * @param value - 32 位 ASN
 * @returns 表示法结果；越界返回 null
 */
export function toNotation(value: number): AsnNotation | null {
  if (!Number.isInteger(value) || value < 0 || value > ASN32_MAX) {
    return null;
  }
  const high16 = Math.floor(value / 65536);
  const low16 = value % 65536;
  const is32Bit = value > ASN16_MAX;
  return {
    value,
    asplain: String(value),
    asdot: is32Bit ? `${high16}.${low16}` : String(value),
    high16,
    low16,
    is32Bit,
  };
}

/**
 * 解析整条 AS_PATH 文本，支持空格分隔的有序序列与花括号包裹的 AS_SET。
 * 例：`65001 65002 {65003 65004} 1.10`
 *
 * @param raw - 用户原始输入
 * @returns 规范化路径段与错误信息
 */
export function parseAsPath(raw: string): ParseResult {
  const errors: string[] = [];
  const segments: AsSegment[] = [];
  const text = raw.trim();
  if (text === '') {
    return { segments, errors: ['输入为空，请提供至少一个 ASN'] };
  }

  // 词法：花括号作为独立 token，其余按空白切分
  const tokens = text.replace(/\{/g, ' { ').replace(/\}/g, ' } ').split(/\s+/).filter(Boolean);
  let index = 0;
  let pending: number[] = [];

  const flushSequence = () => {
    if (pending.length > 0) {
      segments.push({ kind: 'sequence', asns: pending });
      pending = [];
    }
  };

  while (index < tokens.length) {
    const token = tokens[index]!;
    if (token === '}') {
      errors.push(`位置 ${index}：出现多余的右花括号 "}"`);
      index += 1;
      continue;
    }
    if (token === '{') {
      flushSequence();
      const setValues: number[] = [];
      index += 1;
      let closed = false;
      while (index < tokens.length) {
        const inner = tokens[index]!;
        if (inner === '}') {
          closed = true;
          index += 1;
          break;
        }
        if (inner === '{') {
          errors.push(`位置 ${index}：AS_SET 内不允许嵌套花括号`);
          index += 1;
          continue;
        }
        const value = parseAsn(inner);
        if (value === null) {
          errors.push(`无法识别的 ASN："${inner}"（应为 0–4294967295 的 ASPLAIN 或 high16.low16 ASDOT）`);
        } else {
          setValues.push(value);
        }
        index += 1;
      }
      if (!closed) {
        errors.push('AS_SET 缺少闭合的右花括号 "}"');
      }
      if (setValues.length > 0) {
        segments.push({ kind: 'set', asns: setValues });
      }
      continue;
    }
    const value = parseAsn(token);
    if (value === null) {
      errors.push(`无法识别的 ASN："${token}"（应为 0–4294967295 的 ASPLAIN 或 high16.low16 ASDOT）`);
    } else {
      pending.push(value);
    }
    index += 1;
  }
  flushSequence();

  if (segments.length === 0 && errors.length === 0) {
    errors.push('未解析出任何有效 ASN');
  }
  return { segments, errors };
}

/**
 * 把规范化路径段渲染为指定表示法文本。
 *
 * @param segments - 路径段
 * @param notation - 'asplain' 或 'asdot'
 * @returns 文本表示
 */
export function formatAsPath(
  segments: ReadonlyArray<AsSegment>,
  notation: 'asplain' | 'asdot',
): string {
  return segments
    .map((segment) => {
      const body = segment.asns
        .map((asn) => {
          const info = toNotation(asn);
          return info === null ? String(asn) : notation === 'asplain' ? info.asplain : info.asdot;
        })
        .join(' ');
      return segment.kind === 'set' ? `{${body}}` : body;
    })
    .join(' ');
}

/**
 * 将路径编码为 2 字节 AS_PATH（RFC 6793 过渡方案）：
 * 4 字节 ASN（>65535）展开为 AS_TRANS(23456) + low16 两个 16 位值。
 *
 * @param segments - 规范化路径段
 * @returns 编码后的段
 */
export function encode16Bit(segments: ReadonlyArray<AsSegment>): EncodedSegment[] {
  return segments.map((segment) => ({
    kind: segment.kind,
    values: segment.asns.flatMap((asn) =>
      asn > ASN16_MAX ? [AS_TRANS, asn & ASN16_MAX] : [asn],
    ),
  }));
}

/**
 * 渲染 2 字节编码的十六进制转储风格文本（每段标注类型与长度）。
 *
 * @param encoded - 编码后的段
 * @returns 多行可读文本
 */
export function describe16Bit(encoded: ReadonlyArray<EncodedSegment>): string {
  return encoded
    .map((segment) => {
      const typeCode = segment.kind === 'sequence' ? AS_SEQUENCE_TYPE : AS_SET_TYPE;
      const hexValues = segment.values.map((value) => value.toString(16).toUpperCase().padStart(4, '0'));
      return `type=${segment.kind}(${typeCode}) len=${segment.values.length}: ${hexValues.join(' ')}`;
    })
    .join('\n');
}

/** 默认样例：含 4 字节 ASN 与 AS_SET 的路径 */
export const DEFAULT_ASPATH_INPUT = '65001 65002 {65003 65004} 1.10';
