/**
 * UART 异步串行帧编解码纯函数集
 *
 * 帧结构（空闲为高电平 1，LSB-first）：
 *   起始位 0 → 数据位（最低位先发）→ 可选校验位 → 停止位 1（1/1.5/2 位）
 * 全部运算基于普通数组与位运算，不依赖浏览器 API，可在 Vitest 直接验收。
 */

/** 校验模式 */
export type ParityMode = 'none' | 'even' | 'odd' | 'mark' | 'space';

/** 停止位（单位：比特位，1.5 仅在 5 数据位时为标准用法） */
export type StopBits = 1 | 1.5 | 2;

/** UART 帧配置 */
export interface UartConfig {
  /** 数据位宽度 5–9 */
  dataBits: number;
  /** 校验模式 */
  parity: ParityMode;
  /** 停止位 */
  stopBits: StopBits;
  /** 波特率（bit/s） */
  baudRate: number;
}

/** 单个逻辑位（0/1） */
export type LogicBit = 0 | 1;

/** 带语义标注的位，用于波形与表格渲染 */
export interface AnnotatedBit {
  /** 逻辑电平 */
  level: LogicBit;
  /** 位角色 */
  role: 'start' | 'data' | 'parity' | 'stop' | 'idle';
  /** data 位的位序（LSB=0），其余角色为 -1 */
  index: number;
}

/** 单帧解析结果 */
export interface ParsedFrame {
  /** 还原的数据值（5–9 位，范围 0–511） */
  value: number;
  /** 线上校验位（无校验时为 null） */
  parityBit: LogicBit | null;
  /** 期望校验位（无校验时为 null） */
  expectedParity: LogicBit | null;
  /** 校验是否通过（无校验恒为 true） */
  parityOk: boolean;
  /** 停止位是否均为 1（framing 检测） */
  framingOk: boolean;
  /** 本帧占用的整数位个数（1.5 停止位按 2 个采样位处理） */
  frameBitCount: number;
}

/** 时序计算结果 */
export interface FrameTiming {
  /** 每比特持续时间（µs） */
  bitTimeUs: number;
  /** 一帧的逻辑位数（含小数停止位 1.5） */
  frameBits: number;
  /** 整帧传输时长（µs） */
  frameTimeUs: number;
  /** 整帧传输时长（ms） */
  frameTimeMs: number;
  /** 最大吞吐量（字节/秒） */
  throughputBytesPerSec: number;
}

/** 预设常用波特率 */
export const PRESET_BAUD_RATES = [
  300, 1200, 2400, 4800, 9600, 19200, 38400, 57600,
  115200, 230400, 460800, 921600,
];

/** 1.5 停止位在采样序列中按 2 个整数位处理（逻辑时长仍按 1.5 计） */
const STOP_SAMPLE_BITS: Record<StopBits, number> = { 1: 1, 1.5: 2, 2: 2 };

/**
 * 校验帧参数合法性
 *
 * @param config - 帧配置
 * @throws 数据位越界、波特率非正、未知校验/停止位时抛错
 */
export function validateConfig(config: UartConfig): void {
  const { dataBits, parity, stopBits, baudRate } = config;
  if (!Number.isInteger(dataBits) || dataBits < 5 || dataBits > 9) {
    throw new Error('数据位必须是 5–9 的整数');
  }
  const parityModes: ParityMode[] = ['none', 'even', 'odd', 'mark', 'space'];
  if (!parityModes.includes(parity)) {
    throw new Error('校验位必须是 none/even/odd/mark/space 之一');
  }
  if (stopBits !== 1 && stopBits !== 1.5 && stopBits !== 2) {
    throw new Error('停止位必须是 1、1.5 或 2');
  }
  if (!Number.isFinite(baudRate) || baudRate <= 0) {
    throw new Error('波特率必须是正数');
  }
  if (stopBits === 1.5 && dataBits !== 5) {
    // 标准规定 1.5 停止位仅配合 5 数据位；不阻断计算，仅由调用方提示
  }
}

/**
 * 计算给定数据值的校验位
 *
 * even：数据位中 1 的个数为偶；odd 为奇；mark 恒 1；space 恒 0。
 *
 * @param value - 数据值
 * @param config - 帧配置
 * @returns 校验位电平；none 模式返回 null
 */
export function computeParityBit(value: number, config: UartConfig): LogicBit | null {
  const { dataBits, parity } = config;
  if (parity === 'none') return null;
  if (parity === 'mark') return 1;
  if (parity === 'space') return 0;
  let ones = 0;
  for (let i = 0; i < dataBits; i += 1) {
    ones += (value >> i) & 1;
  }
  const even = ones % 2 === 0;
  if (parity === 'even') return even ? 0 : 1;
  // odd：凑成奇数个 1
  return even ? 1 : 0;
}

/**
 * 校验数据值是否落在数据位宽度范围内
 *
 * @param value - 待编码值
 * @param dataBits - 数据位宽度
 */
function validateValue(value: number, dataBits: number): void {
  const max = dataBits >= 9 ? 511 : 2 ** dataBits - 1;
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new Error(`数据值必须是 0–${max} 的整数（当前数据位 ${dataBits}）`);
  }
}

/**
 * 构造单个字节的 UART 位流（含语义标注）
 *
 * @param value - 待编码数据值
 * @param config - 帧配置
 * @returns 按线上顺序排列的标注位序列（起始→数据 LSB-first→校验→停止）
 */
export function encodeByte(value: number, config: UartConfig): AnnotatedBit[] {
  validateConfig(config);
  validateValue(value, config.dataBits);
  const bits: AnnotatedBit[] = [{ level: 0, role: 'start', index: -1 }];
  for (let i = 0; i < config.dataBits; i += 1) {
    bits.push({ level: ((value >> i) & 1) as LogicBit, role: 'data', index: i });
  }
  const parityBit = computeParityBit(value, config);
  if (parityBit !== null) {
    bits.push({ level: parityBit, role: 'parity', index: -1 });
  }
  const stopSampleCount = STOP_SAMPLE_BITS[config.stopBits];
  for (let i = 0; i < stopSampleCount; i += 1) {
    bits.push({ level: 1, role: 'stop', index: -1 });
  }
  return bits;
}

/** 仅取电平数组，便于固定向量断言 */
export function encodeByteLevels(value: number, config: UartConfig): LogicBit[] {
  return encodeByte(value, config).map((bit) => bit.level);
}

/**
 * 一帧的逻辑位数（停止位 1.5 保留小数）
 *
 * @param config - 帧配置
 * @returns 位数
 */
export function frameBitLength(config: UartConfig): number {
  validateConfig(config);
  const parityBit = config.parity === 'none' ? 0 : 1;
  return 1 + config.dataBits + parityBit + config.stopBits;
}

/**
 * 计算位时序与吞吐量
 *
 * @param config - 帧配置
 * @returns bitTime、帧时长（µs/ms）与 B/s 吞吐量
 */
export function frameTiming(config: UartConfig): FrameTiming {
  const frameBits = frameBitLength(config);
  const bitTimeUs = 1_000_000 / config.baudRate;
  const frameTimeUs = bitTimeUs * frameBits;
  return {
    bitTimeUs,
    frameBits,
    frameTimeUs,
    frameTimeMs: frameTimeUs / 1000,
    throughputBytesPerSec: 1_000_000 / frameTimeUs,
  };
}

/**
 * 解析单个 UART 帧
 *
 * 线上序列须以起始位 0 开头；按配置依次取数据位（LSB-first）、校验位与停止位。
 * 1.5 停止位按 2 个采样位检测 framing，但帧逻辑时长仍以 1.5 计。
 *
 * @param bits - 从起始位开始的逻辑位序列
 * @param config - 帧配置
 * @returns 还原值与 parity/framing 校验结果
 * @throws 位数不足一帧时抛错
 */
export function parseFrame(bits: LogicBit[], config: UartConfig): ParsedFrame {
  validateConfig(config);
  const stopSampleCount = STOP_SAMPLE_BITS[config.stopBits];
  const paritySampleCount = config.parity === 'none' ? 0 : 1;
  const need = 1 + config.dataBits + paritySampleCount + stopSampleCount;
  if (bits.length < need) {
    throw new Error(`位流不足一帧：需要至少 ${need} 位，实际 ${bits.length} 位`);
  }
  const start = bits[0];
  if (start === undefined) {
    throw new Error('位流不足一帧：缺少起始位');
  }
  if (start !== 0) {
    throw new Error('未检测到起始位（首位必须为 0）');
  }

  let value = 0;
  for (let i = 0; i < config.dataBits; i += 1) {
    const level = bits[1 + i];
    if (level === undefined) {
      throw new Error('位流被截断：数据位不完整');
    }
    value |= level << i;
  }

  let parityBit: LogicBit | null = null;
  let expectedParity: LogicBit | null = null;
  let parityOk = true;
  if (config.parity !== 'none') {
    const online = bits[1 + config.dataBits];
    if (online === undefined) {
      throw new Error('位流被截断：缺少校验位');
    }
    parityBit = online;
    expectedParity = computeParityBit(value, config);
    parityOk = parityBit === expectedParity;
  }

  const stopStart = 1 + config.dataBits + paritySampleCount;
  let framingOk = true;
  for (let i = 0; i < stopSampleCount; i += 1) {
    const level = bits[stopStart + i];
    if (level === undefined) {
      throw new Error('位流被截断：停止位不完整');
    }
    if (level !== 1) {
      framingOk = false;
    }
  }

  return {
    value,
    parityBit,
    expectedParity,
    parityOk,
    framingOk,
    frameBitCount: need,
  };
}

/**
 * 把连续位流按帧切分并解析多帧
 *
 * @param bits - 完整逻辑位序列
 * @param config - 帧配置
 * @returns 每帧解析结果；最后不足一帧的尾部位数记录在 trailingBits
 */
export function parseFrames(
  bits: LogicBit[],
  config: UartConfig,
): { frames: ParsedFrame[]; trailingBits: number } {
  validateConfig(config);
  const stopSampleCount = STOP_SAMPLE_BITS[config.stopBits];
  const paritySampleCount = config.parity === 'none' ? 0 : 1;
  const stride = 1 + config.dataBits + paritySampleCount + stopSampleCount;
  const frames: ParsedFrame[] = [];
  let offset = 0;
  while (offset + stride <= bits.length) {
    const slice = bits.slice(offset, offset + stride);
    frames.push(parseFrame(slice, config));
    offset += stride;
  }
  return { frames, trailingBits: bits.length - offset };
}

/**
 * 解析十六进制字符串为字节数组，兼容 0x、空格、冒号、换行
 *
 * @param input - 十六进制文本
 * @returns 字节数组
 * @throws 奇数位或含非十六进制字符时抛错
 */
export function parseHexBytes(input: string): number[] {
  const cleaned = input.replace(/0x/gi, '').replace(/[\s:,]/g, '').trim();
  if (cleaned.length === 0) {
    throw new Error('十六进制输入为空');
  }
  if (cleaned.length % 2 !== 0) {
    throw new Error('十六进制字符数为奇数，无法按字节对齐');
  }
  if (!/^[0-9a-fA-F]*$/.test(cleaned)) {
    throw new Error('输入包含非十六进制字符');
  }
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes.push(Number.parseInt(cleaned.slice(i, i + 2), 16));
  }
  return bytes;
}

/** 字节数组转大写、空格分隔的十六进制字符串 */
export function toHex(bytes: number[]): string {
  return bytes
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

/**
 * 把仅含 0/1 与空白的位流文本解析为逻辑位数组
 *
 * @param input - 位流文本
 * @returns 逻辑位数组
 * @throws 含非 0/1 字符或为空时抛错
 */
export function parseBitStream(input: string): LogicBit[] {
  const cleaned = input.replace(/\s+/g, '');
  if (cleaned.length === 0) {
    throw new Error('位流输入为空');
  }
  if (!/^[01]+$/.test(cleaned)) {
    throw new Error('位流只能包含 0、1 与空白字符');
  }
  return cleaned.split('').map((ch) => (ch === '1' ? 1 : 0));
}
