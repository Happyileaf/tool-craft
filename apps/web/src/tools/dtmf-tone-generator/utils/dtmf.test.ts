import { describe, expect, it } from 'vitest';
import { MAX_DTMF_KEYS } from '../constants';
import {
  DEFAULT_DTMF_OPTIONS,
  DTMF_COLUMN_FREQUENCIES,
  DTMF_KEYPAD,
  DTMF_ROW_FREQUENCIES,
  calculateDtmfTiming,
  clampPcm16,
  durationToSampleCount,
  encodeDtmfWav,
  encodeWavHeader,
  generateDtmfWav,
  getDtmfFrequencies,
  normalizeDtmfOptions,
  synthesizeDtmfSamples,
  validateDtmfSequence,
} from './dtmf';

/** 全部 16 键的标准频率，顺序与 4×4 键盘一致 */
const EXPECTED_FREQUENCIES: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  A: [697, 1633],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  B: [770, 1633],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  C: [852, 1633],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
  D: [941, 1633],
};

describe('DTMF 频率映射', () => {
  it('覆盖全部 16 个按键并使用标准行、列频率', () => {
    expect(Object.keys(EXPECTED_FREQUENCIES)).toHaveLength(16);
    expect(DTMF_KEYPAD.flat()).toHaveLength(16);
    expect(DTMF_ROW_FREQUENCIES).toEqual([697, 770, 852, 941]);
    expect(DTMF_COLUMN_FREQUENCIES).toEqual([1209, 1336, 1477, 1633]);

    for (const [key, [row, column]] of Object.entries(EXPECTED_FREQUENCIES)) {
      expect(getDtmfFrequencies(key)).toEqual({ row, column });
    }
  });

  it('拒绝小写字母和不存在的按键', () => {
    expect(getDtmfFrequencies('a')).toBeNull();
    expect(getDtmfFrequencies('E')).toBeNull();
    expect(getDtmfFrequencies('')).toBeNull();
    expect(getDtmfFrequencies('12')).toBeNull();
  });
});

describe('DTMF 序列校验', () => {
  it('提取合法按键并忽略空白、逗号和连字符', () => {
    const result = validateDtmfSequence(' 1,2-3\nA\t*# D\r\n');
    expect(result.valid).toBe(true);
    expect(result.keys).toEqual(['1', '2', '3', 'A', '*', '#', 'D']);
    expect(result.keyCount).toBe(7);
    expect(result.error).toBeNull();
  });

  it('允许全部 16 个按键', () => {
    const result = validateDtmfSequence('0123456789ABCD*#');
    expect(result.valid).toBe(true);
    expect(result.keyCount).toBe(16);
  });

  it('严格报告非法字符的行、列和索引并阻止继续', () => {
    const lowercase = validateDtmfSequence('12a4');
    expect(lowercase.valid).toBe(false);
    expect(lowercase.error).toContain('第 1 行第 3 列');
    expect(lowercase.line).toBe(1);
    expect(lowercase.column).toBe(3);
    expect(lowercase.index).toBe(2);
    expect(lowercase.keys).toEqual(['1', '2']);

    const multiline = validateDtmfSequence('12\n3Z');
    expect(multiline.valid).toBe(false);
    expect(multiline.line).toBe(2);
    expect(multiline.column).toBe(2);
    expect(multiline.index).toBe(4);
    expect(multiline.error).toContain('第 2 行第 2 列');

    const symbol = validateDtmfSequence('1?2');
    expect(symbol.valid).toBe(false);
    expect(symbol.error).toContain('"?"');
    expect(symbol.column).toBe(2);
  });

  it('正确处理 CRLF 与纯分隔符输入', () => {
    const crlf = validateDtmfSequence('12\r\n3X');
    expect(crlf.line).toBe(2);
    expect(crlf.column).toBe(2);
    expect(crlf.index).toBe(5);

    for (const empty of ['', '   ', ',--', ' \n\t,- ']) {
      const result = validateDtmfSequence(empty);
      expect(result.valid).toBe(false);
      expect(result.keyCount).toBe(0);
      expect(result.error).toContain('至少一个');
    }
  });

  it('允许恰好 500 键并阻止第 501 键', () => {
    const exact = validateDtmfSequence('1'.repeat(MAX_DTMF_KEYS));
    expect(exact.valid).toBe(true);
    expect(exact.keyCount).toBe(MAX_DTMF_KEYS);

    const overflow = validateDtmfSequence(`1,${'2'.repeat(MAX_DTMF_KEYS)}3`);
    expect(overflow.valid).toBe(false);
    expect(overflow.keyCount).toBe(MAX_DTMF_KEYS);
    expect(overflow.error).toContain('500');
    expect(overflow.line).toBe(1);
    expect(overflow.index).not.toBeNull();
  });
});

describe('音频参数与时长计算', () => {
  it('使用合理默认值并截断越界参数', () => {
    expect(DEFAULT_DTMF_OPTIONS).toEqual({
      toneMs: 160,
      gapMs: 80,
      sampleRate: 8000,
      volume: 0.35,
    });
    expect(normalizeDtmfOptions({ toneMs: 1, gapMs: 5000, volume: 4 })).toMatchObject({
      toneMs: 40,
      gapMs: 1000,
      volume: 1,
    });
    expect(normalizeDtmfOptions({ toneMs: Number.NaN, volume: -1 })).toMatchObject({
      toneMs: 160,
      volume: 0,
    });
  });

  it('计算样本数、键间静音、总时长和 WAV 大小', () => {
    expect(durationToSampleCount(100, 8000)).toBe(800);
    expect(durationToSampleCount(41.125, 8000)).toBe(329);

    const stats = calculateDtmfTiming(['1', '2'], {
      toneMs: 100,
      gapMs: 50,
      sampleRate: 8000,
    });
    expect(stats.toneSamples).toBe(1600);
    expect(stats.silenceSamples).toBe(400);
    expect(stats.totalSamples).toBe(2000);
    expect(stats.durationSeconds).toBe(0.25);
    expect(stats.configuredDurationSeconds).toBe(0.25);
    expect(stats.dataBytes).toBe(4000);
    expect(stats.wavBytes).toBe(4044);
    expect(stats.fileSizeBytes).toBe(4044);

    const single = calculateDtmfTiming(['1'], { toneMs: 100, gapMs: 50 });
    expect(single.silenceSamples).toBe(0);
    expect(single.configuredDurationSeconds).toBe(0.1);
  });

  it('样本取整后的实际时长与名义时长分开给出', () => {
    const stats = calculateDtmfTiming(['1'], { toneMs: 41.125, sampleRate: 8000 });
    expect(stats.totalSamples).toBe(329);
    expect(stats.durationSeconds).toBe(329 / 8000);
    expect(stats.configuredDurationSeconds).toBe(0.041125);
  });
});

describe('PCM 合成', () => {
  it('每个按键从零相位开始，键间写入精确零静音', () => {
    const samples = synthesizeDtmfSamples(['1', '1'], {
      toneMs: 40,
      gapMs: 10,
      sampleRate: 8000,
      volume: 1,
    });
    const toneLength = 320;
    const gapLength = 80;
    expect(samples).toHaveLength(toneLength * 2 + gapLength);
    expect(samples.subarray(0, toneLength)).toEqual(
      samples.subarray(toneLength + gapLength),
    );
    expect(samples[0]).toBe(0);
    expect(samples[toneLength]).toBe(0);
    expect(samples[toneLength + gapLength - 1]).toBe(0);
    expect(samples.some((sample) => sample !== 0)).toBe(true);
  });

  it('音量为 0 时完全静音，默认音量不产生削波', () => {
    const silent = synthesizeDtmfSamples(['1', '0', '#'], {
      toneMs: 40,
      volume: 0,
    });
    expect(silent.every((sample) => sample === 0)).toBe(true);

    const normal = synthesizeDtmfSamples(['1', '2', '3', 'A', '*', '#'], {
      toneMs: 100,
      volume: DEFAULT_DTMF_OPTIONS.volume,
    });
    let maximum = 0;
    for (const sample of normal) {
      expect(sample).toBeGreaterThanOrEqual(-1);
      expect(sample).toBeLessThanOrEqual(1);
      maximum = Math.max(maximum, Math.abs(sample));
    }
    expect(maximum).toBeGreaterThan(0);
    expect(maximum).toBeLessThanOrEqual(DEFAULT_DTMF_OPTIONS.volume);
  });

  it('PCM 转换处理正负满幅、越界值和非有限值', () => {
    expect(clampPcm16(0)).toBe(0);
    expect(clampPcm16(0.5)).toBe(16384);
    expect(clampPcm16(1)).toBe(32767);
    expect(clampPcm16(-1)).toBe(-32767);
    expect(clampPcm16(2)).toBe(32767);
    expect(clampPcm16(-2)).toBe(-32768);
    expect(clampPcm16(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('非法按键在合成时明确失败', () => {
    expect(() => synthesizeDtmfSamples(['E'])).toThrow('非法 DTMF 按键');
  });
});

describe('WAV 编码', () => {
  it('写入正确的 RIFF/WAVE、fmt 和 data 头及小端长度', () => {
    const header = new Uint8Array(encodeWavHeader(8000, 6));
    const view = new DataView(header.buffer);
    const ascii = (offset: number, length: number) =>
      String.fromCharCode(...header.subarray(offset, offset + length));

    expect(header).toHaveLength(44);
    expect(ascii(0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + 6);
    expect(ascii(8, 4)).toBe('WAVE');
    expect(ascii(12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(8000);
    expect(view.getUint32(28, true)).toBe(16000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(ascii(36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(6);
  });

  it('PCM 数据采用 16-bit 小端序且文件长度与统计一致', () => {
    const wav = encodeDtmfWav(new Float32Array([0, 1, -1, 2, -2]), 16000);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

    expect(wav).toHaveLength(54);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(-32767);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
  });

  it('一步生成 WAV 的字节数与时长统计一致', () => {
    const result = generateDtmfWav(['1', '2', '*'], {
      toneMs: 40,
      gapMs: 20,
      sampleRate: 44100,
      volume: 0.25,
    });
    expect(result.stats.keyCount).toBe(3);
    expect(result.bytes).toHaveLength(result.stats.wavBytes);
    expect(result.bytes.byteLength).toBe(44 + result.stats.totalSamples * 2);
  });

  it('空按键序列生成仅含头部的 WAV', () => {
    const result = generateDtmfWav([]);
    expect(result.bytes).toHaveLength(44);
    expect(result.stats.totalSamples).toBe(0);
    expect(result.stats.durationSeconds).toBe(0);
  });
});
