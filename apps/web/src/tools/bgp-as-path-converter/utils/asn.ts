/**
 * BGP AS 号与 AS_PATH 表示法转换的纯函数实现（RFC 5396 / RFC 6793 / RFC 6996 / RFC 5398）。
 *
 * ASN 数值范围 0–4294967295（32 位无符号）。两种文本表示：
 * - ASPLAIN：完整十进制，如 8065495
 * - ASDOT：<65536 的 ASN 用纯十进制，≥65536 用 “高 16 位.低 16 位”，如 123.4567
 * 换算公式：asplain = high × 65536 + low。
 * 全部为整数拆分 / 字符串解析确定性逻辑，零依赖。
 */

/** 32 位 ASN 最大值 2³²−1 */
export const ASN_MAX = 4294967295;

/** 16 位 ASN 最大值 2¹⁶−1 */
export const AS16_MAX = 65535;

/** RFC 6793 规定的过渡 AS_TRANS */
export const AS_TRANS = 23456;

/** ASN 分类标签键，供 UI 着色使用 */
export type AsnTagKey = 'reserved' | 'as-trans' | 'doc-private' | 'public';

export interface AsnTag {
  key: AsnTagKey;
  label: string;
}

/** 单个 ASN 的完整描述 */
export interface AsnInfo {
  /** ASPLAIN 十进制数值 */
  asplain: number;
  /** ASDOT 文本（<65536 不带点） */
  asdot: string;
  /** 是否为 4 字节 ASN（≥65536） */
  is4Byte: boolean;
  /** 区间分类 */
  tag: AsnTag;
}

/** AS_PATH 段类型：AS_SEQUENCE 有序 / AS_SET 无序 */
export type SegmentType = 'sequence' | 'set';

export interface PathSegment {
  type: SegmentType;
  asns: number[];
  /** 该段规范化后的文本 */
  raw: string;
}

export interface PathHop {
  /** 全局跳序号（从 0 开始） */
  index: number;
  asn: number;
  asdot: string;
  is4Byte: boolean;
  segmentType: SegmentType;
}

export interface ParsedAsPath {
  segments: PathSegment[];
  /** 扁平化后的逐跳列表，便于表格渲染 */
  hops: PathHop[];
  /** 规范化 AS_PATH 文本 */
  canonical: string;
}

/** 解析 ASPLAIN 十进制 token 为 32 位无符号 ASN */
export function parseAsplain(text: string): number {
  const token = text.trim();
  if (!/^\d+$/.test(token)) {
    throw new Error(`非法 ASN：“${text}”，ASPLAIN 必须为非负十进制整数`);
  }
  const value = Number.parseInt(token, 10);
  if (value > ASN_MAX) {
    throw new Error(`ASN 越界：“${text}”，合法范围为 0 – ${ASN_MAX}`);
  }
  return value;
}

/** 解析 ASDOT “高字.低字” token 为 32 位无符号 ASN */
export function parseAsdot(text: string): number {
  const token = text.trim();
  const parts = token.split('.');
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') {
    throw new Error(`非法 ASDOT：“${text}”，正确形式为 高16位.低16位（如 123.4567）`);
  }
  const [highText, lowText] = parts as [string, string];
  if (!/^\d+$/.test(highText) || !/^\d+$/.test(lowText)) {
    throw new Error(`非法 ASDOT：“${text}”，高低字必须为十进制整数`);
  }
  const high = Number.parseInt(highText, 10);
  const low = Number.parseInt(lowText, 10);
  if (high > AS16_MAX || low > AS16_MAX) {
    throw new Error(`ASDOT 高低字越界：“${text}”，每段必须在 0 – ${AS16_MAX} 之间`);
  }
  return high * (AS16_MAX + 1) + low;
}

/** 自动识别 token：含点按 ASDOT，否则按 ASPLAIN */
export function parseAsnToken(text: string): number {
  return text.includes('.') ? parseAsdot(text) : parseAsplain(text);
}

/** 32 位 ASN 数值转 ASDOT 文本（<65536 不带点，与 ASPLAIN 写法一致） */
export function toAsdot(asn: number): string {
  if (!Number.isInteger(asn) || asn < 0 || asn > ASN_MAX) {
    throw new Error(`ASN 越界：${asn}，合法范围为 0 – ${ASN_MAX}`);
  }
  if (asn <= AS16_MAX) {
    return String(asn);
  }
  const high = Math.floor(asn / (AS16_MAX + 1));
  const low = asn % (AS16_MAX + 1);
  return `${high}.${low}`;
}

/** 32 位 ASN 数值转 ASDOT+ 严格文本（恒为 高字.低字，即使 <65536 也带 0. 前缀） */
export function toAsdotPlus(asn: number): string {
  if (!Number.isInteger(asn) || asn < 0 || asn > ASN_MAX) {
    throw new Error(`ASN 越界：${asn}，合法范围为 0 – ${ASN_MAX}`);
  }
  const high = Math.floor(asn / (AS16_MAX + 1));
  const low = asn % (AS16_MAX + 1);
  return `${high}.${low}`;
}

/** 按 RFC 6996 / 5398 / 6793 对 ASN 做区间分类 */
export function classifyAsn(asn: number): AsnTag {
  if (asn === 0) {
    return { key: 'reserved', label: '保留（AS 0，RFC 7607）' };
  }
  if (asn === AS_TRANS) {
    return { key: 'as-trans', label: 'AS_TRANS（23456，RFC 6793）' };
  }
  if (asn === ASN_MAX) {
    return { key: 'reserved', label: '保留（4294967295，RFC 6793）' };
  }
  if ((asn >= 64496 && asn <= 65535) || (asn >= 4200000000 && asn <= 4294967294)) {
    return { key: 'doc-private', label: '文档/私用区间（RFC 5398/6996）' };
  }
  return { key: 'public', label: '公网可分配' };
}

/** 一次性给出某 ASN 的双写法、字节宽度与分类 */
export function describeAsn(asn: number): AsnInfo {
  return {
    asplain: asn,
    asdot: toAsdot(asn),
    is4Byte: asn > AS16_MAX,
    tag: classifyAsn(asn),
  };
}

/** 解析含 AS_SEQUENCE 与花括号 AS_SET 的 AS_PATH 文本 */
export function parseAsPath(input: string): ParsedAsPath {
  const text = input.replace(/\s+/g, ' ').trim();
  if (text === '') {
    throw new Error('请输入 AS_PATH 内容');
  }

  // 先做花括号配平校验，提前拦截不匹配情况
  let depth = 0;
  for (const char of text) {
    if (char === '{') depth += 1;
    if (char === '}') depth -= 1;
    if (depth < 0) {
      throw new Error('花括号不匹配：出现多余的 “}”');
    }
  }
  if (depth !== 0) {
    throw new Error('花括号不匹配：存在未闭合的 “{”');
  }

  const tokens = text
    .replace(/([{}])/g, ' $1 ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const segments: PathSegment[] = [];

  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index]!;
    if (token === '}') {
      throw new Error('花括号不匹配：出现多余的 “}”');
    }
    if (token === '{') {
      const setAsns: number[] = [];
      index += 1;
      while (index < tokens.length && tokens[index] !== '}') {
        const inner = tokens[index]!;
        if (inner === '{') {
          throw new Error('不支持嵌套的 AS_SET 集合');
        }
        setAsns.push(parseAsnToken(inner));
        index += 1;
      }
      if (setAsns.length === 0) {
        throw new Error('AS_SET 集合不能为空（花括号内至少包含一个 ASN）');
      }
      segments.push({ type: 'set', asns: setAsns, raw: `{ ${setAsns.join(' ')} }` });
      index += 1; // 跳过 “}”
    } else {
      // AS_SEQUENCE 中每个 ASN 对应一次路由更新，逐跳独立成段便于表格展示
      const asn = parseAsnToken(token);
      segments.push({ type: 'sequence', asns: [asn], raw: String(asn) });
      index += 1;
    }
  }

  const hops: PathHop[] = [];
  let hopIndex = 0;
  for (const segment of segments) {
    for (const asn of segment.asns) {
      hops.push({
        index: hopIndex,
        asn,
        asdot: toAsdot(asn),
        is4Byte: asn > AS16_MAX,
        segmentType: segment.type,
      });
      hopIndex += 1;
    }
  }

  return {
    segments,
    hops,
    canonical: segments.map((segment) => segment.raw).join(' '),
  };
}
