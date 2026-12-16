/**
 * ICMPv4 Echo Request / Reply（RFC 792）纯函数编解码。
 *
 * Echo 报文布局（网络字节序）：
 *  0  Type（8=Request，0=Reply）
 *  1  Code（Echo 固定为 0）
 *  2  Checksum（RFC 1071，覆盖整个 ICMP 报文）
 *  4  Identifier
 *  6  Sequence Number
 *  8  Data（变长）
 *
 * 输入与输出均为 ICMP 报文体，不包含 IPv4 头，也不进行任何网络操作。
 */

export const ICMP_ECHO_HEADER_LENGTH = 8;
export const ICMP_ECHO_REQUEST = 8;
export const ICMP_ECHO_REPLY = 0;

export interface IcmpPacket {
  type: number;
  code: number;
  /** 报文中实际携带的校验和 */
  checksum: number;
  /** 按校验和字段清零后的报文重算得到的校验和 */
  expectedChecksum: number;
  checksumValid: boolean;
  /** 仅 Echo Request / Reply 解析；其他类型为 null */
  identifier: number | null;
  /** 仅 Echo Request / Reply 解析；其他类型为 null */
  sequence: number | null;
  payload: number[];
  raw: number[];
  totalLength: number;
}

export interface IcmpParseResult {
  /** 长度与十六进制格式是否足以解析；类型、code 或 checksum 异常仍可能为 true */
  ok: boolean;
  packet?: IcmpPacket;
  warnings: string[];
  error?: string;
}

export interface IcmpBuildInput {
  type: number;
  /** Echo 必须为 0；省略时按 0 处理 */
  code?: number;
  identifier: number;
  sequence: number;
  /** 可空；允许空白与 0x 前缀，十六进制数字总数必须为偶数 */
  payloadHex: string;
  /** 默认 true；false 时校验和字段写入 0000 */
  autoChecksum?: boolean;
}

export interface IcmpFieldView {
  /** 起始字节偏移，从 0 开始 */
  offset: number;
  length: number;
  name: string;
  value: string;
}

export interface IcmpBuildResult {
  ok: boolean;
  bytes?: number[];
  /** 大写、空格分隔的十六进制 */
  hex?: string;
  /** 大写、连续无分隔的十六进制 */
  compact?: string;
  checksum?: number;
  fieldViews?: IcmpFieldView[];
  warnings: string[];
  error?: string;
}

export interface HexDecodeResult {
  ok: boolean;
  bytes: number[];
  error?: string;
}

/** 严格解析十六进制文本：允许空白与 0x 前缀，但不自动给奇数长度补 0。 */
export function parseHex(input: string): HexDecodeResult {
  let digits = '';

  for (let index = 0; index < input.length; index += 1) {
    const char = input.charAt(index);
    if (/\s/.test(char)) continue;
    if (char === '0' && (input.charAt(index + 1) === 'x' || input.charAt(index + 1) === 'X')) {
      index += 1;
      continue;
    }
    if (/[0-9a-fA-F]/.test(char)) {
      digits += char;
      continue;
    }
    return {
      ok: false,
      bytes: [],
      error: `非法字符 "${char}"（原输入第 ${index + 1} 个字符），仅支持十六进制数字、空白和 0x 前缀`,
    };
  }

  if (digits.length === 0) {
    return { ok: false, bytes: [], error: '未找到有效的十六进制数字' };
  }
  if (digits.length % 2 !== 0) {
    return {
      ok: false,
      bytes: [],
      error: `十六进制数字共有奇数个（${digits.length} 个），每个字节需要两位，不能自动补 0`,
    };
  }

  const bytes: number[] = [];
  for (let offset = 0; offset < digits.length; offset += 2) {
    bytes.push(Number.parseInt(digits.slice(offset, offset + 2), 16));
  }
  return { ok: true, bytes };
}

/** 转换为大写、每字节两位并以空格分隔的十六进制。 */
export function bytesToHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

/** 转换为大写、连续排列的十六进制。 */
export function bytesToCompactHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join('');
}

/** RFC 1071 反码求和；奇数字节时末尾补一个高字节 0x00，最终折叠进位。 */
export function onesComplementSum(bytes: number[]): number {
  let sum = 0;
  const paddedLength = bytes.length + (bytes.length % 2);

  for (let offset = 0; offset < paddedLength; offset += 2) {
    const high = bytes[offset] ?? 0;
    const low = bytes[offset + 1] ?? 0;
    sum += (high << 8) | low;
  }
  while (sum >> 16 !== 0) {
    sum = (sum & 0xffff) + (sum >> 16);
  }
  return sum;
}

/** 计算互联网校验和：16 位反码求和后取反。 */
export function internetChecksum(bytes: number[]): number {
  return ~onesComplementSum(bytes) & 0xffff;
}

/** 对包含校验和字段的完整报文验证；正确报文的折叠和为 0xFFFF。 */
export function verifyChecksum(bytes: number[]): boolean {
  return bytes.length > 0 && onesComplementSum(bytes) === 0xffff;
}

function readUint16(bytes: number[], offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function checksumWithZeroedField(bytes: number[]): number {
  const zeroed = [...bytes];
  zeroed[2] = 0;
  zeroed[3] = 0;
  return internetChecksum(zeroed);
}

function formatUint16(value: number): string {
  return `${value}（0x${value.toString(16).toUpperCase().padStart(4, '0')}）`;
}

function createFieldViews(packet: {
  type: number;
  code: number;
  checksum: number;
  identifier: number | null;
  sequence: number | null;
  payload: number[];
  raw: number[];
}): IcmpFieldView[] {
  const rows: IcmpFieldView[] = [
    {
      offset: 0,
      length: 1,
      name: 'Type（类型）',
      value: `${packet.type}${packet.type === ICMP_ECHO_REQUEST ? ' · Echo Request' : packet.type === ICMP_ECHO_REPLY ? ' · Echo Reply' : ''}`,
    },
    { offset: 1, length: 1, name: 'Code（代码）', value: String(packet.code) },
    { offset: 2, length: 2, name: 'Checksum（校验和）', value: formatUint16(packet.checksum) },
  ];

  if (packet.identifier !== null && packet.sequence !== null) {
    rows.push(
      {
        offset: 4,
        length: 2,
        name: 'Identifier（标识符）',
        value: formatUint16(packet.identifier),
      },
      { offset: 6, length: 2, name: 'Sequence（序列号）', value: formatUint16(packet.sequence) },
    );
  } else {
    rows.push({
      offset: 4,
      length: 4,
      name: 'Rest of Header（其他类型的头部字节）',
      value: bytesToHex(packet.raw.slice(4, 8)),
    });
  }

  rows.push({
    offset: 8,
    length: packet.payload.length,
    name: 'Data（载荷）',
    value: packet.payload.length > 0 ? bytesToHex(packet.payload) : '（空）',
  });
  return rows;
}

/** 生成字段偏移表；偏移从 ICMP 报文体的 0 开始。 */
export function buildLayout(packet: IcmpPacket): IcmpFieldView[] {
  return createFieldViews(packet);
}

/** 解析完整 ICMP 报文（不是 IPv4 包），并验证 RFC 1071 校验和。 */
export function parseIcmpEcho(input: string): IcmpParseResult {
  const decoded = parseHex(input);
  if (!decoded.ok) {
    return { ok: false, warnings: [], error: decoded.error };
  }

  const bytes = decoded.bytes;
  if (bytes.length < ICMP_ECHO_HEADER_LENGTH) {
    return {
      ok: false,
      warnings: [],
      error: `ICMP Echo 固定头至少需要 ${ICMP_ECHO_HEADER_LENGTH} 字节，当前只有 ${bytes.length} 字节`,
    };
  }

  const type = bytes[0]!;
  const code = bytes[1]!;
  const checksum = readUint16(bytes, 2);
  const isEcho = type === ICMP_ECHO_REQUEST || type === ICMP_ECHO_REPLY;
  const expectedChecksum = checksumWithZeroedField(bytes);
  const checksumValid = verifyChecksum(bytes);
  const warnings: string[] = [];

  if (!isEcho) {
    warnings.push(
      `Type=${type} 不是 ICMPv4 Echo Request（8）或 Echo Reply（0）；仍展示通用头部，但偏移 4–7 不能解释为 Identifier / Sequence`,
    );
  }
  if (isEcho && code !== 0) {
    warnings.push(`Echo Request / Reply 的 Code 应固定为 0，当前为 ${code}`);
  }
  if (!checksumValid) {
    warnings.push(
      `校验和错误：报文为 0x${checksum.toString(16).toUpperCase().padStart(4, '0')}，按当前内容重算应为 0x${expectedChecksum.toString(16).toUpperCase().padStart(4, '0')}`,
    );
  }

  const packet: IcmpPacket = {
    type,
    code,
    checksum,
    expectedChecksum,
    checksumValid,
    identifier: isEcho ? readUint16(bytes, 4) : null,
    sequence: isEcho ? readUint16(bytes, 6) : null,
    payload: bytes.slice(ICMP_ECHO_HEADER_LENGTH),
    raw: bytes,
    totalLength: bytes.length,
  };

  return { ok: true, packet, warnings };
}

function validateUint16(value: number, field: string): string | undefined {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    return `${field}必须是 0–65535 的整数`;
  }
  return undefined;
}

/** 构造 8 字节 Echo 头与可选载荷；默认自动填写 RFC 1071 校验和。 */
export function buildIcmpEcho(input: IcmpBuildInput): IcmpBuildResult {
  const warnings: string[] = [];

  if (input.type !== ICMP_ECHO_REQUEST && input.type !== ICMP_ECHO_REPLY) {
    return { ok: false, warnings, error: 'Type 只能是 Echo Request（8）或 Echo Reply（0）' };
  }

  const code = input.code ?? 0;
  if (code !== 0) {
    return { ok: false, warnings, error: 'ICMPv4 Echo Request / Reply 的 Code 固定为 0' };
  }

  const identifierError = validateUint16(input.identifier, 'Identifier');
  if (identifierError) return { ok: false, warnings, error: identifierError };

  const sequenceError = validateUint16(input.sequence, 'Sequence');
  if (sequenceError) return { ok: false, warnings, error: sequenceError };

  let payload: number[] = [];
  if (input.payloadHex.trim() !== '') {
    const decoded = parseHex(input.payloadHex);
    if (!decoded.ok) {
      return { ok: false, warnings, error: `Payload 非法：${decoded.error}` };
    }
    payload = decoded.bytes;
  }

  const bytes = [
    input.type,
    0,
    0,
    0,
    (input.identifier >>> 8) & 0xff,
    input.identifier & 0xff,
    (input.sequence >>> 8) & 0xff,
    input.sequence & 0xff,
    ...payload,
  ];
  const autoChecksum = input.autoChecksum ?? true;
  const checksum = autoChecksum ? internetChecksum(bytes) : 0;
  bytes[2] = (checksum >>> 8) & 0xff;
  bytes[3] = checksum & 0xff;

  if (!autoChecksum) {
    warnings.push('已关闭自动校验和，Checksum 字段写入 0000；该报文通常无法通过接收方校验');
  }

  const fieldViews = createFieldViews({
    type: input.type,
    code: 0,
    checksum,
    identifier: input.identifier,
    sequence: input.sequence,
    payload,
    raw: bytes,
  });

  return {
    ok: true,
    bytes,
    hex: bytesToHex(bytes),
    compact: bytesToCompactHex(bytes),
    checksum,
    fieldViews,
    warnings,
  };
}
