import {
  DEFAULT_GAP_MS,
  DEFAULT_SAMPLE_RATE,
  DEFAULT_TONE_MS,
  DEFAULT_VOLUME,
  DTMF_KEYS,
  MAX_DTMF_KEYS,
  MAX_GAP_MS,
  MAX_TONE_MS,
  MIN_GAP_MS,
  MIN_TONE_MS,
  type DtmfKey,
} from '../constants';

/** 标准 DTMF 行频率（Hz），顺序对应 1/4/7/*、2/5/8/0 等四行 */
export const DTMF_ROW_FREQUENCIES = [697, 770, 852, 941] as const;

/** 标准 DTMF 列频率（Hz），顺序对应 1/2/3/A 等四列 */
export const DTMF_COLUMN_FREQUENCIES = [1209, 1336, 1477, 1633] as const;

/** 4×4 DTMF 键盘布局 */
export const DTMF_KEYPAD: readonly (readonly DtmfKey[])[] = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

/** 按键对应的行、列频率 */
export interface DtmfFrequencyPair {
  /** 低频组（行频率，Hz） */
  row: number;
  /** 高频组（列频率，Hz） */
  column: number;
}

const FREQUENCY_MAP: Record<DtmfKey, DtmfFrequencyPair> = {
  '1': { row: 697, column: 1209 },
  '2': { row: 697, column: 1336 },
  '3': { row: 697, column: 1477 },
  A: { row: 697, column: 1633 },
  '4': { row: 770, column: 1209 },
  '5': { row: 770, column: 1336 },
  '6': { row: 770, column: 1477 },
  B: { row: 770, column: 1633 },
  '7': { row: 852, column: 1209 },
  '8': { row: 852, column: 1336 },
  '9': { row: 852, column: 1477 },
  C: { row: 852, column: 1633 },
  '*': { row: 941, column: 1209 },
  '0': { row: 941, column: 1336 },
  '#': { row: 941, column: 1477 },
  D: { row: 941, column: 1633 },
};

/** 输入中不会发声的分隔符：所有空白、英文逗号与半角连字符 */
const SEPARATOR_PATTERN = /[\s,-]/u;

/** 序列校验成功结果 */
export interface DtmfValidationSuccess {
  /** 是否通过校验 */
  valid: true;
  /** 规范化后的按键序列，已移除分隔符 */
  keys: DtmfKey[];
  /** 原始输入中的按键数量 */
  keyCount: number;
  /** 错误信息为空 */
  error: null;
  /** 成功结果无错误位置 */
  line: null;
  /** 成功结果无错误位置 */
  column: null;
  /** 成功结果无错误位置 */
  index: null;
}

/** 序列校验失败结果 */
export interface DtmfValidationFailure {
  /** 是否通过校验 */
  valid: false;
  /** 在错误发生前解析出的按键 */
  keys: DtmfKey[];
  /** 在错误发生前解析出的按键数量 */
  keyCount: number;
  /** 可直接展示的中文错误信息 */
  error: string;
  /** 非法字符所在的一基行号；数量上限错误时为第 MAX_DTMF_KEYS+1 个按键的位置 */
  line: number | null;
  /** 非法字符所在的一基列号（按该行字符计数） */
  column: number | null;
  /** 非法字符在原输入中的零基索引 */
  index: number | null;
}

/** 序列校验结果 */
export type DtmfValidationResult =
  | DtmfValidationSuccess
  | DtmfValidationFailure;

/** 音频时间与音量设置 */
export interface DtmfToneOptions {
  /** 每键发声时长（ms） */
  toneMs: number;
  /** 键间静音时长（ms），最后一个键之后不追加静音 */
  gapMs: number;
  /** 采样率（Hz） */
  sampleRate: number;
  /** 音量，允许 0–1，超出范围时截断 */
  volume: number;
}

/** 默认音频设置 */
export const DEFAULT_DTMF_OPTIONS: DtmfToneOptions = {
  toneMs: DEFAULT_TONE_MS,
  gapMs: DEFAULT_GAP_MS,
  sampleRate: DEFAULT_SAMPLE_RATE,
  volume: DEFAULT_VOLUME,
};

/** 时长、样本数与 WAV 大小统计 */
export interface DtmfTimingStats {
  /** 按键数量 */
  keyCount: number;
  /** 发声段总样本数（不含键间静音） */
  toneSamples: number;
  /** 键间静音总样本数 */
  silenceSamples: number;
  /** PCM 样本总数（单声道，每个样本 2 字节） */
  totalSamples: number;
  /** 与 totalSamples 对应的实际音频时长（秒） */
  durationSeconds: number;
  /** 按原始毫秒设置计算的名义时长（秒），未经样本取整 */
  configuredDurationSeconds: number;
  /** PCM data 块字节数 */
  dataBytes: number;
  /** 44 字节 WAV 头加 PCM data 的文件总字节数 */
  wavBytes: number;
  /** WAV 文件总字节数，wavBytes 的别名 */
  fileSizeBytes: number;
}

/** WAV 文件头长度（字节） */
export const WAV_HEADER_BYTES = 44;

/** 单声道 16-bit PCM 每个样本的字节数 */
export const PCM_BYTES_PER_SAMPLE = 2;

/**
 * 获取按键的标准行、列频率。
 *
 * @param key - DTMF 按键，仅支持大写 A–D
 * @returns 行、列频率；非法按键返回 null
 */
export function getDtmfFrequencies(key: string): DtmfFrequencyPair | null {
  if (!DTMF_KEYS.includes(key as DtmfKey)) {
    return null;
  }
  return FREQUENCY_MAP[key as DtmfKey];
}

/**
 * 校验原始输入并提取按键。
 * 仅接受 0–9、大写 A–D、*、#；空白、英文逗号和半角连字符可作为分隔符，
 * 分隔符不会发声。空输入、非法字符及超过 500 个按键都会阻止生成。
 *
 * @param input - 用户输入的按键序列
 * @returns 规范化按键或带行、列位置的错误
 */
export function validateDtmfSequence(input: string): DtmfValidationResult {
  const keys: DtmfKey[] = [];
  let line = 1;
  let column = 1;
  let index = 0;

  for (const character of input) {
    const characterIndex = index;
    index += character.length;

    if (character === '\r') {
      if (input[index] === '\n') {
        continue;
      }
      line += 1;
      column = 1;
      continue;
    }
    if (character === '\n') {
      line += 1;
      column = 1;
      continue;
    }

    if (SEPARATOR_PATTERN.test(character)) {
      column += 1;
      continue;
    }

    if (!DTMF_KEYS.includes(character as DtmfKey)) {
      const visibleCharacter =
        character === '\t' ? 'Tab' : JSON.stringify(character);
      return {
        valid: false,
        keys,
        keyCount: keys.length,
        error: `非法字符 ${visibleCharacter}：第 ${line} 行第 ${column} 列（索引 ${characterIndex}）。仅支持 0–9、大写 A–D、*、#，以及空格、换行、逗号或半角连字符分隔符。`,
        line,
        column,
        index: characterIndex,
      };
    }

    if (keys.length >= MAX_DTMF_KEYS) {
      return {
        valid: false,
        keys,
        keyCount: keys.length,
        error: `按键数量超过上限：最多 ${MAX_DTMF_KEYS} 个，第 ${line} 行第 ${column} 列的按键已超出限制。请缩短序列后再生成。`,
        line,
        column,
        index: characterIndex,
      };
    }

    keys.push(character as DtmfKey);
    column += 1;
  }

  if (keys.length === 0) {
    return {
      valid: false,
      keys,
      keyCount: 0,
      error: '请输入至少一个 DTMF 按键（0–9、A–D、*、#）；纯分隔符不会发声。',
      line: null,
      column: null,
      index: null,
    };
  }

  return {
    valid: true,
    keys,
    keyCount: keys.length,
    error: null,
    line: null,
    column: null,
    index: null,
  };
}

/**
 * 将数值限制在指定闭区间。
 *
 * @param value - 原始数值
 * @param min - 下限
 * @param max - 上限
 * @param fallback - 非有限数值时的默认值
 * @returns 截断后的数值
 */
export function clampNumber(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * 规范化发声、静音和音量设置；采样率仅要求为正的有限数。
 *
 * @param options - 可部分提供的音频设置
 * @returns 完整且处于允许范围内的设置
 */
export function normalizeDtmfOptions(
  options: Partial<DtmfToneOptions> = {},
): DtmfToneOptions {
  const sampleRate = Number.isFinite(options.sampleRate)
    ? Math.max(1, Math.round(options.sampleRate ?? DEFAULT_SAMPLE_RATE))
    : DEFAULT_SAMPLE_RATE;

  return {
    toneMs: clampNumber(
      options.toneMs ?? DEFAULT_TONE_MS,
      MIN_TONE_MS,
      MAX_TONE_MS,
      DEFAULT_TONE_MS,
    ),
    gapMs: clampNumber(
      options.gapMs ?? DEFAULT_GAP_MS,
      MIN_GAP_MS,
      MAX_GAP_MS,
      DEFAULT_GAP_MS,
    ),
    sampleRate,
    volume: clampNumber(options.volume ?? DEFAULT_VOLUME, 0, 1, DEFAULT_VOLUME),
  };
}

/**
 * 计算指定毫秒数对应的样本数，四舍五入到最近的整数。
 *
 * @param durationMs - 时长（ms）
 * @param sampleRate - 采样率（Hz）
 * @returns 样本数
 */
export function durationToSampleCount(durationMs: number, sampleRate: number): number {
  return Math.round((durationMs * sampleRate) / 1000);
}

/**
 * 计算序列的样本数、时长与 WAV 大小。
 * 每个按键后仅有一个键间静音段，最后一键之后不追加静音。
 *
 * @param keys - 按键序列
 * @param options - 音频设置
 * @returns 统计信息
 */
export function calculateDtmfTiming(
  keys: readonly string[],
  options: Partial<DtmfToneOptions> = {},
): DtmfTimingStats {
  const normalized = normalizeDtmfOptions(options);
  const toneSamplesPerKey = durationToSampleCount(normalized.toneMs, normalized.sampleRate);
  const silencePerGap = durationToSampleCount(normalized.gapMs, normalized.sampleRate);
  const toneSamples = keys.length * toneSamplesPerKey;
  const silenceSamples = Math.max(0, keys.length - 1) * silencePerGap;
  const totalSamples = toneSamples + silenceSamples;
  const dataBytes = totalSamples * PCM_BYTES_PER_SAMPLE;
  const wavBytes = WAV_HEADER_BYTES + dataBytes;
  const configuredDurationSeconds =
    keys.length === 0
      ? 0
      : (keys.length * normalized.toneMs + Math.max(0, keys.length - 1) * normalized.gapMs) / 1000;

  return {
    keyCount: keys.length,
    toneSamples,
    silenceSamples,
    totalSamples,
    durationSeconds: totalSamples / normalized.sampleRate,
    configuredDurationSeconds,
    dataBytes,
    wavBytes,
    fileSizeBytes: wavBytes,
  };
}

/**
 * 将浮点 PCM 振幅转换为 16-bit 有符号整数，并截断到合法范围。
 * 正常音量下不会触及上下限；显式截断可避免极端计算溢出。
 *
 * @param sample - 通常位于 [-1, 1] 的浮点样本
 * @returns [-32768, 32767] 内的整数样本
 */
export function clampPcm16(sample: number): number {
  if (!Number.isFinite(sample)) {
    return 0;
  }
  const scaled = Math.round(sample * 32767);
  return Math.max(-32768, Math.min(32767, scaled));
}

/**
 * 合成 DTMF 单声道浮点 PCM。
 * 每个按键都从零相位开始分别叠加行、列正弦波，键间写入零样本静音；
 * 不使用跨按键的累计相位，因此相同按键与时长会产生完全相同的样本。
 *
 * @param keys - 已校验的按键序列
 * @param options - 音频设置
 * @returns 范围约为 [-1, 1] 的单声道浮点样本
 */
export function synthesizeDtmfSamples(
  keys: readonly string[],
  options: Partial<DtmfToneOptions> = {},
): Float32Array {
  const normalized = normalizeDtmfOptions(options);
  const timing = calculateDtmfTiming(keys, normalized);
  const samples = new Float32Array(timing.totalSamples);
  const toneSampleCount = durationToSampleCount(normalized.toneMs, normalized.sampleRate);
  const gapSampleCount = durationToSampleCount(normalized.gapMs, normalized.sampleRate);

  let offset = 0;
  keys.forEach((key, keyIndex) => {
    const frequencies = getDtmfFrequencies(key);
    if (!frequencies) {
      throw new Error(`无法合成非法 DTMF 按键：${JSON.stringify(key)}`);
    }

    for (let i = 0; i < toneSampleCount; i += 1) {
      const time = i / normalized.sampleRate;
      const rowWave = Math.sin(2 * Math.PI * frequencies.row * time);
      const columnWave = Math.sin(2 * Math.PI * frequencies.column * time);
      samples[offset + i] = (rowWave + columnWave) * 0.5 * normalized.volume;
    }
    offset += toneSampleCount;

    if (keyIndex < keys.length - 1) {
      samples.fill(0, offset, offset + gapSampleCount);
      offset += gapSampleCount;
    }
  });

  return samples;
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    view.setUint8(offset + i, value.charCodeAt(i));
  }
}

/**
 * 写入经典 44 字节 PCM WAV 头（RIFF/WAVE、单声道、16-bit）。
 *
 * @param sampleRate - 采样率（Hz）
 * @param dataBytes - PCM data 块字节数
 * @returns 44 字节的小端 WAV 头
 */
export function encodeWavHeader(sampleRate: number, dataBytes: number): ArrayBuffer {
  const header = new ArrayBuffer(WAV_HEADER_BYTES);
  const view = new DataView(header);
  const byteRate = sampleRate * PCM_BYTES_PER_SAMPLE;

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, PCM_BYTES_PER_SAMPLE, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  return header;
}

/**
 * 将浮点 PCM 样本编码为带 44 字节头的 16-bit 单声道 WAV。
 *
 * @param samples - 浮点样本
 * @param sampleRate - 采样率（Hz）
 * @returns 可直接包装为 Blob 的 WAV 字节
 */
export function encodeDtmfWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * PCM_BYTES_PER_SAMPLE;
  const bytes = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
  bytes.set(new Uint8Array(encodeWavHeader(sampleRate, dataBytes)), 0);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = WAV_HEADER_BYTES;
  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(offset, clampPcm16(samples[i] ?? 0), true);
    offset += PCM_BYTES_PER_SAMPLE;
  }

  return bytes;
}

/**
 * 一步合成并编码 WAV，供下载使用。
 *
 * @param keys - 已校验的按键序列
 * @param options - 音频设置
 * @returns WAV 字节及对应统计
 */
export function generateDtmfWav(
  keys: readonly string[],
  options: Partial<DtmfToneOptions> = {},
): { bytes: Uint8Array; stats: DtmfTimingStats } {
  const normalized = normalizeDtmfOptions(options);
  const samples = synthesizeDtmfSamples(keys, normalized);
  const bytes = encodeDtmfWav(samples, normalized.sampleRate);
  return {
    bytes,
    stats: calculateDtmfTiming(keys, normalized),
  };
}
