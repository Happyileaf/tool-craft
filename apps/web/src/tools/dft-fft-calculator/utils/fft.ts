/**
 * 离散傅里叶变换（DFT/FFT）纯函数集
 *
 * 仅使用 TypeScript 数学运算与自定义复数对象，零运行时依赖，
 * 可在 Vitest 纯函数环境中用固定向量独立验收。
 */

/** 复数 */
export interface Complex {
  re: number;
  im: number;
}

/** 单个频点的谱结果 */
export interface SpectrumBin extends Complex {
  /** 频点序号 */
  bin: number;
  /** 幅度谱 |X[k]|（未归一化） */
  magnitude: number;
  /** 相位（弧度，范围 -π..π）；近零幅度时标记不可靠 */
  phase: number;
  /** 相位是否因幅度过小而不可靠 */
  phaseUnreliable: boolean;
}

/** 输入长度上限，超出拒绝以防主线程卡顿 */
export const MAX_SAMPLES = 4096;
/** 近零幅度相对阈值：|X[k]| < max|X| * EPS 时相位不可靠 */
export const PHASE_EPS = 1e-12;

/** 构造复数 */
export function c(re = 0, im = 0): Complex {
  return { re, im };
}

/** 复数加法 */
export function add(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

/** 复数减法 */
export function sub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

/** 复数乘法 */
export function mul(a: Complex, b: Complex): Complex {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

/** 复数标量乘法 */
export function scale(a: Complex, s: number): Complex {
  return { re: a.re * s, im: a.im * s };
}

/** 复数共轭 */
export function conj(a: Complex): Complex {
  return { re: a.re, im: -a.im };
}

/**
 * 解析用户输入的复数序列。
 *
 * 支持逗号/空白/换行/分号分隔，每个 token 可为：
 *   实数 `3.5`、`-2`；虚数 `i`、`-i`、`3i`、`-2.5i`；
 *   复数 `1+2i`、`1 - 2i`、`-1.5+3i`（i/j 均可）。
 *
 * @param raw - 原始文本
 * @returns 复数数组
 * @throws 空输入、非法 token、超长时抛出带定位信息的错误
 */
export function parseComplexSequence(raw: string): Complex[] {
  const tokens = raw
    .replace(/;/g, ',')
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length === 0) {
    throw new Error('输入为空，请至少输入一个数值');
  }
  if (tokens.length > MAX_SAMPLES) {
    throw new Error(`样本数 ${tokens.length} 超过上限 ${MAX_SAMPLES}`);
  }
  return tokens.map((token, index) => parseOne(token, index));
}

/** 解析单个复数字面量 */
function parseOne(token: string, index: number): Complex {
  const normalized = token.toLowerCase().replace(/j/g, 'i');
  // 纯虚数：i、-i、3i、-2.5i、+.5i
  if (normalized === 'i' || normalized === '+i') return c(0, 1);
  if (normalized === '-i') return c(0, -1);
  const pureImag = /^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)i$/.exec(normalized);
  if (pureImag) {
    const im = Number(pureImag[1]);
    if (Number.isNaN(im)) throw new Error(`第 ${index + 1} 个值「${token}」不是合法数值`);
    return c(0, im);
  }
  // 纯实数
  if (/^[+-]?\d*\.?\d+(?:e[+-]?\d+)?$/.test(normalized)) {
    const re = Number(normalized);
    if (Number.isNaN(re)) throw new Error(`第 ${index + 1} 个值「${token}」不是合法数值`);
    return c(re, 0);
  }
  // a+bi / a-bi（a、b 至少其一出现数字）
  const complex = /^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)([+-]\d*\.?\d+(?:e[+-]?\d+)?)i$/.exec(normalized);
  if (complex) {
    const re = Number(complex[1]);
    const im = Number(complex[2]);
    if (Number.isNaN(re) || Number.isNaN(im)) {
      throw new Error(`第 ${index + 1} 个值「${token}」不是合法复数`);
    }
    return c(re, im);
  }
  throw new Error(`第 ${index + 1} 个值「${token}」不是合法数值（示例：3、-2.5i、1+2i）`);
}

/** n 是否为 2 的幂（n ≥ 1） */
export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0;
}

/**
 * 朴素 O(N²) 离散傅里叶变换
 *
 * X[k] = Σ x[n] · e^(-j·2π·k·n/N)
 *
 * @param input - 时域复数序列
 * @returns 频域复数序列（长度相同）
 */
export function dft(input: Complex[]): Complex[] {
  const n = input.length;
  if (n === 0) throw new Error('输入序列为空');
  const out: Complex[] = new Array<Complex>(n);
  for (let k = 0; k < n; k += 1) {
    let re = 0;
    let im = 0;
    for (let t = 0; t < n; t += 1) {
      const angle = (-2 * Math.PI * k * t) / n;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const sample = input[t];
      if (sample === undefined) throw new Error('输入序列存在空元素');
      re += sample.re * cos - sample.im * sin;
      im += sample.re * sin + sample.im * cos;
    }
    out[k] = c(re, im);
  }
  return out;
}

/**
 * 基-2 Cooley–Tukey 迭代 FFT，要求长度为 2 的幂。
 *
 * 先做位反转置换，再按蝶形层级合并，时间复杂度 O(N log N)。
 *
 * @param input - 长度为 2 的幂的复数序列
 * @returns 频域复数序列
 * @throws 长度非 2 的幂时抛错
 */
export function fftRadix2(input: Complex[]): Complex[] {
  const n = input.length;
  if (!isPowerOfTwo(n)) {
    throw new Error(`FFT 要求长度为 2 的幂，当前长度 ${n}（请改用 DFT）`);
  }
  // 位反转置换
  const result: Complex[] = input.map((v) => ({ ...v }));
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tmp = result[i];
      const swapped = result[j];
      if (tmp === undefined || swapped === undefined) throw new Error('位反转置换遇到空元素');
      result[i] = swapped;
      result[j] = tmp;
    }
  }
  // 蝶形合并
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const table = -2 * Math.PI / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const angle = table * k;
        const twiddle = c(Math.cos(angle), Math.sin(angle));
        const evenIdx = start + k;
        const oddIdx = start + k + half;
        const even = result[evenIdx];
        const odd = result[oddIdx];
        if (even === undefined || odd === undefined) throw new Error('蝶形运算遇到空元素');
        const rotated = mul(twiddle, odd);
        result[evenIdx] = add(even, rotated);
        result[oddIdx] = sub(even, rotated);
      }
    }
  }
  return result;
}

/**
 * 自动选择算法：长度为 2 的幂走 FFT，否则回退朴素 DFT。
 *
 * @param input - 时域序列
 * @returns 频域序列与实际使用的算法
 */
export function forwardTransform(input: Complex[]): { spectrum: Complex[]; algorithm: 'FFT' | 'DFT' } {
  if (isPowerOfTwo(input.length)) {
    return { spectrum: fftRadix2(input), algorithm: 'FFT' };
  }
  return { spectrum: dft(input), algorithm: 'DFT' };
}

/**
 * 逆 DFT：x[n] = (1/N) · Σ X[k] · e^(+j·2π·k·n/N)
 *
 * 利用恒等式 IDFT(X) = conj(DFT(conj(X))) / N 实现。
 */
export function inverseDft(spectrum: Complex[]): Complex[] {
  const n = spectrum.length;
  if (n === 0) throw new Error('输入序列为空');
  const conjugated = spectrum.map(conj);
  const forward = dft(conjugated);
  return forward.map((v) => scale(conj(v), 1 / n));
}

/** 逆 FFT（同样基于共轭法），要求长度为 2 的幂 */
export function inverseFft(spectrum: Complex[]): Complex[] {
  const n = spectrum.length;
  if (!isPowerOfTwo(n)) {
    throw new Error(`IFFT 要求长度为 2 的幂，当前长度 ${n}`);
  }
  const conjugated = spectrum.map(conj);
  const forward = fftRadix2(conjugated);
  return forward.map((v) => scale(conj(v), 1 / n));
}

/** 自动选择的逆变换 */
export function inverseTransform(spectrum: Complex[]): { signal: Complex[]; algorithm: 'IFFT' | 'IDFT' } {
  if (isPowerOfTwo(spectrum.length)) {
    return { signal: inverseFft(spectrum), algorithm: 'IFFT' };
  }
  return { signal: inverseDft(spectrum), algorithm: 'IDFT' };
}

/**
 * 将频域复数序列转换为带幅度/相位的谱表
 *
 * @param spectrum - 频域复数
 * @returns 逐频点结果，相位在近零幅度处标记不可靠
 */
export function toSpectrumBins(spectrum: Complex[]): SpectrumBin[] {
  const maxMagnitude = Math.max(...spectrum.map((v) => Math.hypot(v.re, v.im)), 0);
  return spectrum.map((v, bin) => {
    const magnitude = Math.hypot(v.re, v.im);
    const phaseUnreliable = magnitude < maxMagnitude * PHASE_EPS;
    return {
      bin,
      re: v.re,
      im: v.im,
      magnitude,
      phase: phaseUnreliable ? 0 : Math.atan2(v.im, v.re),
      phaseUnreliable,
    };
  });
}

/**
 * 找主频（幅度最大的频点）。
 *
 * @param bins - 谱表
 * @param sampleRate - 可选采样率 Fs（Hz），用于换算物理频率
 * @returns 主频 bin、幅度与（给定 Fs 时的）频率
 */
export function findDominantBin(
  bins: SpectrumBin[],
  sampleRate?: number,
): { bin: number; magnitude: number; frequency: number | null } {
  if (bins.length === 0) throw new Error('谱表为空');
  let target = bins[0];
  if (target === undefined) throw new Error('谱表首元素缺失');
  for (const bin of bins) {
    if (bin.magnitude > target.magnitude) target = bin;
  }
  return {
    bin: target.bin,
    magnitude: target.magnitude,
    frequency:
      typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate > 0
        ? (target.bin * sampleRate) / bins.length
        : null,
  };
}

/**
 * 计算逆变换相对原始时域的最大绝对往返误差
 */
export function roundTripError(original: Complex[], restored: Complex[]): number {
  if (original.length !== restored.length) {
    throw new Error('往返序列长度不一致');
  }
  let maxError = 0;
  original.forEach((v, i) => {
    const got = restored[i];
    if (got === undefined) throw new Error('逆变换序列存在空元素');
    maxError = Math.max(maxError, Math.abs(v.re - got.re), Math.abs(v.im - got.im));
  });
  return maxError;
}
