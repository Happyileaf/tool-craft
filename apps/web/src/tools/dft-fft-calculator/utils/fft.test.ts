import { describe, expect, it } from 'vitest';
import {
  c,
  dft,
  fftRadix2,
  findDominantBin,
  forwardTransform,
  inverseDft,
  inverseFft,
  isPowerOfTwo,
  mul,
  parseComplexSequence,
  roundTripError,
  toSpectrumBins,
} from './fft';

const EPS = 1e-9;

describe('parseComplexSequence 输入解析', () => {
  it('解析逗号/空白分隔的实数', () => {
    expect(parseComplexSequence('1, 2 3\n4')).toEqual([c(1), c(2), c(3), c(4)]);
  });

  it('解析虚数与 a+bi 复数（i/j 均可）', () => {
    expect(parseComplexSequence('i -i 3j 1+2i -1.5-2.5i')).toEqual([
      c(0, 1),
      c(0, -1),
      c(0, 3),
      c(1, 2),
      c(-1.5, -2.5),
    ]);
  });

  it('空输入与非法 token 抛错', () => {
    expect(() => parseComplexSequence('  ')).toThrow(/为空/);
    expect(() => parseComplexSequence('1, abc')).toThrow(/不是合法数值/);
  });
});

describe('基础工具', () => {
  it('isPowerOfTwo 判定正确', () => {
    expect(isPowerOfTwo(1)).toBe(true);
    expect(isPowerOfTwo(1024)).toBe(true);
    expect(isPowerOfTwo(6)).toBe(false);
    expect(isPowerOfTwo(0)).toBe(false);
  });

  it('复数乘法 (1+2i)(3+4i) = -5+10i', () => {
    expect(mul(c(1, 2), c(3, 4))).toEqual({ re: -5, im: 10 });
  });
});

describe('DFT/FFT 固定向量', () => {
  it('冲激信号 [1,0,0,0] 频谱全为 1', () => {
    const input = [c(1), c(0), c(0), c(0)];
    const spectrum = fftRadix2(input);
    spectrum.forEach((v) => {
      expect(v.re).toBeCloseTo(1, 10);
      expect(v.im).toBeCloseTo(0, 10);
    });
  });

  it('直流信号 [1,1,1,1] 仅 bin0 非零且为 4', () => {
    const input = [c(1), c(1), c(1), c(1)];
    const bins = toSpectrumBins(fftRadix2(input));
    expect(bins[0]?.magnitude).toBeCloseTo(4, 10);
    expect(bins[1]?.magnitude).toBeCloseTo(0, 10);
    expect(bins[2]?.magnitude).toBeCloseTo(0, 10);
    expect(bins[3]?.magnitude).toBeCloseTo(0, 10);
  });

  it('N=8 余弦 cos(2π·2n/8) 能量集中在 bin2 与 bin6', () => {
    const n = 8;
    const input = Array.from({ length: n }, (_, k) =>
      c(Math.cos((2 * Math.PI * 2 * k) / n)),
    );
    const bins = toSpectrumBins(fftRadix2(input));
    // 实余弦幅度 N/2 = 4 落在 ±2 频点
    expect(bins[2]?.magnitude).toBeCloseTo(4, 9);
    expect(bins[6]?.magnitude).toBeCloseTo(4, 9);
    bins.filter((_, k) => k !== 2 && k !== 6).forEach((b) => {
      expect(b.magnitude).toBeLessThan(EPS);
    });
  });

  it('FFT 与朴素 DFT 全频点最大误差 < 1e-9', () => {
    const input = [c(1), c(2), c(-1), c(0.5), c(3), c(-2), c(1), c(4)];
    const viaFft = fftRadix2(input);
    const viaDft = dft(input);
    viaFft.forEach((v, k) => {
      const ref = viaDft[k];
      expect(ref).toBeDefined();
      expect(Math.abs(v.re - (ref?.re ?? 0))).toBeLessThan(EPS);
      expect(Math.abs(v.im - (ref?.im ?? 0))).toBeLessThan(EPS);
    });
  });

  it('非 2 的幂长度自动回退 DFT', () => {
    const input = [c(1), c(2), c(3)];
    const { spectrum, algorithm } = forwardTransform(input);
    expect(algorithm).toBe('DFT');
    expect(spectrum).toHaveLength(3);
    // 直流分量应为 6
    expect(spectrum[0]?.re).toBeCloseTo(6, 10);
  });

  it('FFT 对非 2 幂长度抛错', () => {
    expect(() => fftRadix2([c(1), c(2), c(3)])).toThrow(/2 的幂/);
  });
});

describe('逆变换与往返', () => {
  it('IFFT 往返还原原始序列，最大误差 < 1e-10', () => {
    const input = [c(1), c(2), c(-1), c(0.5), c(3), c(-2), c(1), c(4)];
    const restored = inverseFft(fftRadix2(input));
    expect(roundTripError(input, restored)).toBeLessThan(1e-10);
  });

  it('IDFT 往返（非 2 幂长度）误差 < 1e-10', () => {
    const input = [c(1.5), c(-2), c(3.25), c(0), c(-1)];
    const restored = inverseDft(dft(input));
    expect(roundTripError(input, restored)).toBeLessThan(1e-10);
  });

  it('复数序列往返保持虚部', () => {
    const input = [c(1, 1), c(2, -2), c(-1, 0.5), c(0, 3)];
    const restored = inverseFft(fftRadix2(input));
    expect(roundTripError(input, restored)).toBeLessThan(1e-10);
  });
});

describe('谱分析与主频', () => {
  it('相位近零幅度处标记不可靠', () => {
    const bins = toSpectrumBins(fftRadix2([c(1), c(1), c(1), c(1)]));
    expect(bins[1]?.phaseUnreliable).toBe(true);
    expect(bins[0]?.phaseUnreliable).toBe(false);
  });

  it('主频 bin 与给定 Fs 的物理频率换算正确', () => {
    const n = 8;
    const fs = 1000;
    const input = Array.from({ length: n }, (_, k) =>
      c(Math.cos((2 * Math.PI * 2 * k) / n)),
    );
    const bins = toSpectrumBins(fftRadix2(input));
    const dominant = findDominantBin(bins, fs);
    expect([2, 6]).toContain(dominant.bin);
    expect(dominant.frequency).toBeCloseTo((dominant.bin * fs) / n, 9);
  });

  it('不给定 Fs 时频率为 null', () => {
    const bins = toSpectrumBins(dft([c(1), c(0), c(0)]));
    expect(findDominantBin(bins).frequency).toBeNull();
  });
});
