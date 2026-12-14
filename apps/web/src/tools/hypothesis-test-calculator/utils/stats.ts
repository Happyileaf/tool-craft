/**
 * 假设检验纯函数集（t 检验 / 卡方检验）
 *
 * 仅使用 TypeScript 数学运算实现 regularized incomplete beta / gamma，
 * 零运行时依赖，可在 Vitest 纯函数环境用公开数据集独立验收。
 */

/** 检验通用结果 */
export interface TestResult {
  /** 检验统计量（t 或 χ²） */
  statistic: number;
  /** 自由度（Welch 时可能为小数） */
  df: number;
  /** p 值（t 为双侧，卡方为右尾） */
  p: number;
  /** α=0.05 是否拒绝原假设 */
  rejectedAt05: boolean;
  /** α=0.01 是否拒绝原假设 */
  rejectedAt01: boolean;
  /** 关键中间量，用于界面展开 */
  intermediates: Record<string, number>;
  /** 期望计数 <5 等数据告警 */
  warnings: string[];
}

/** 把 p 截断到 [0,1]，消除浮点越界 */
function clampP(p: number): number {
  if (p < 0) return 0;
  if (p > 1) return 1;
  return p;
}

/** Lanczos g=7 系数（p0..p8），整数与半整数点均有 ~1e-12 精度 */
const LANCZOS_G7 = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028,
  771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/**
 * 自然对数 Γ（Lanczos g=7 近似）
 *
 * 对 x < 0.5 使用反射公式 log Γ(x) = log π − log sin(πx) − log Γ(1−x)，
 * 保证 t/卡方检验中常见的半整数自由度精确。
 */
function logGamma(x: number): number {
  if (x < 0.5) {
    return (
      Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x)
    );
  }
  const z = x - 1;
  let series = LANCZOS_G7[0] ?? 1;
  for (let i = 1; i < LANCZOS_G7.length; i += 1) {
    const coefficient = LANCZOS_G7[i];
    if (coefficient !== undefined) {
      series += coefficient / (z + i);
    }
  }
  const t = z + 7.5;
  return (
    0.5 * Math.log(2 * Math.PI) +
    (z + 0.5) * Math.log(t) -
    t +
    Math.log(series)
  );
}

/**
 * 连分数求值（Lentz 算法），用于 incomplete beta。
 * 实现 Numerical Recipes betacf：b0=1，偶数步为 (a_m,b_m)、奇数步为 (a'_m,b'_m)。
 */
function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-14;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m += 1) {
    const m2 = 2 * m;
    // 偶数步（a 的 m 项）
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    // 奇数步（a' 的 m 项）
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < eps) break;
  }
  return h;
}

/**
 * Regularized incomplete beta I_x(a,b)
 */
export function regularizedIncompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/**
 * Student-t 分布双侧 p 值
 *
 * @param t - 统计量绝对值
 * @param df - 自由度
 */
export function studentTTwoSidedP(t: number, df: number): number {
  const x = df / (df + t * t);
  // P(|T| > t) = I_{df/(df+t²)}(df/2, 1/2)
  return clampP(regularizedIncompleteBeta(x, df / 2, 0.5));
}

/**
 * Upper regularized incomplete gamma Q(s,x)（级数 + 连分数）
 */
export function upperIncompleteGammaQ(s: number, x: number): number {
  if (x <= 0) return 1;
  if (x < s + 1) {
    // 级数表示 P(s,x)，再取 1-P
    let term = 1 / s;
    let sum = term;
    for (let n = 1; n < 200; n += 1) {
      term *= x / (s + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 3e-12) break;
    }
    const p = sum * Math.exp(-x + s * Math.log(x) - logGamma(s));
    return clampP(1 - p);
  }
  // 连分数表示 Q(s,x)
  let b = x + 1 - s;
  let c = 1e30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 200; i += 1) {
    const an = -i * (i - s);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 3e-12) break;
  }
  return clampP(Math.exp(-x + s * Math.log(x) - logGamma(s)) * h);
}

/** 卡方右尾 p 值：Q(df/2, χ²/2) */
export function chiSquareRightTailP(chi2: number, df: number): number {
  return upperIncompleteGammaQ(df / 2, chi2 / 2);
}

/** 解析数值序列文本 */
export function parseNumbers(raw: string): number[] {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter((t) => t.length > 0);
  if (tokens.length === 0) throw new Error('输入为空，请至少输入一个数值');
  return tokens.map((token, i) => {
    const value = Number(token);
    if (Number.isNaN(value)) throw new Error(`第 ${i + 1} 个值「${token}」不是合法数值`);
    return value;
  });
}

/** 均值 */
export function mean(values: number[]): number {
  if (values.length === 0) throw new Error('样本为空');
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** 无偏样本方差（n-1） */
export function sampleVariance(values: number[]): number {
  const n = values.length;
  if (n < 2) throw new Error('样本数不足 2，无法计算无偏方差');
  const m = mean(values);
  return values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (n - 1);
}

/**
 * 单样本 t 检验：H0 μ = μ0
 */
export function oneSampleTTest(values: number[], mu0: number): TestResult {
  const n = values.length;
  if (n < 2) throw new Error('单样本 t 检验至少需要 2 个观测值');
  const m = mean(values);
  const variance = sampleVariance(values);
  if (variance === 0) throw new Error('样本方差为 0，无法进行 t 检验（所有观测值相同）');
  const se = Math.sqrt(variance / n);
  const t = (m - mu0) / se;
  const df = n - 1;
  const p = studentTTwoSidedP(Math.abs(t), df);
  return {
    statistic: t,
    df,
    p,
    rejectedAt05: p < 0.05,
    rejectedAt01: p < 0.01,
    intermediates: { mean: m, variance, standardError: se, mu0, n },
    warnings: [],
  };
}

/**
 * 独立双样本 t 检验
 *
 * @param pooled - true 用等方差合并方差，false（默认）用 Welch
 */
export function twoSampleTTest(a: number[], b: number[], pooled = false): TestResult {
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) throw new Error('双样本 t 检验每组至少需要 2 个观测值');
  const m1 = mean(a);
  const m2 = mean(b);
  const v1 = sampleVariance(a);
  const v2 = sampleVariance(b);
  const warnings: string[] = [];
  let se: number;
  let df: number;
  if (pooled) {
    const sp2 = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
    if (sp2 === 0) throw new Error('合并方差为 0，无法进行 t 检验');
    se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
    df = n1 + n2 - 2;
  } else {
    se = Math.sqrt(v1 / n1 + v2 / n2);
    if (se === 0) throw new Error('标准误为 0，无法进行 Welch t 检验');
    // Satterthwaite 自由度
    const numerator = (v1 / n1 + v2 / n2) ** 2;
    const denominator = (v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1);
    df = numerator / denominator;
  }
  const t = (m1 - m2) / se;
  const p = studentTTwoSidedP(Math.abs(t), df);
  return {
    statistic: t,
    df,
    p,
    rejectedAt05: p < 0.05,
    rejectedAt01: p < 0.01,
    intermediates: {
      mean1: m1,
      mean2: m2,
      variance1: v1,
      variance2: v2,
      standardError: se,
      n1,
      n2,
    },
    warnings,
  };
}

/**
 * 卡方拟合优度检验
 *
 * @param observed - 观测计数（非负）
 * @param expected - 期望计数（可选；缺省按均匀分布）
 */
export function chiSquareGoodnessOfFit(observed: number[], expected?: number[]): TestResult {
  const k = observed.length;
  if (k < 2) throw new Error('卡方检验至少需要 2 个类别');
  if (observed.some((v) => v < 0)) throw new Error('观测计数不能为负');
  const totalObserved = observed.reduce((sum, v) => sum + v, 0);
  const expectedUsed =
    expected ??
    Array.from({ length: k }, () => totalObserved / k);
  if (expectedUsed.length !== k) throw new Error('观测与期望的类别数不一致');
  if (expectedUsed.some((v) => v <= 0)) throw new Error('期望计数必须全部为正数');
  const totalExpected = expectedUsed.reduce((sum, v) => sum + v, 0);
  if (Math.abs(totalExpected - totalObserved) > 1e-6 * Math.max(totalObserved, 1)) {
    throw new Error(`期望计数总和（${totalExpected}）与观测总数（${totalObserved}）不一致`);
  }
  let chi2 = 0;
  const warnings: string[] = [];
  observed.forEach((o, i) => {
    const e = expectedUsed[i];
    if (e === undefined) throw new Error('期望计数存在缺失');
    if (e < 5) warnings.push(`类别 ${i + 1} 期望计数 ${e.toFixed(2)} < 5，卡方近似可能不准`);
    chi2 += (o - e) ** 2 / e;
  });
  const df = k - 1;
  const p = chiSquareRightTailP(chi2, df);
  return {
    statistic: chi2,
    df,
    p,
    rejectedAt05: p < 0.05,
    rejectedAt01: p < 0.01,
    intermediates: { totalObserved, categories: k },
    warnings,
  };
}

/** 2×2 列联表单元格 */
export interface Contingency2x2 {
  a: number;
  b: number;
  c: number;
  d: number;
}

/**
 * 2×2 卡方独立性检验
 *
 * @param yates - 是否启用 Yates 连续性校正（默认 true）
 */
export function chiSquareIndependence2x2(table: Contingency2x2, yates = true): TestResult {
  const { a, b, c, d } = table;
  const cells = [a, b, c, d];
  if (cells.some((v) => v < 0)) throw new Error('列联表计数不能为负');
  const total = a + b + c + d;
  if (total === 0) throw new Error('列联表总数为 0');
  const row1 = a + b;
  const row2 = c + d;
  const col1 = a + c;
  const col2 = b + d;
  const expected: number[] = [
    (row1 * col1) / total,
    (row1 * col2) / total,
    (row2 * col1) / total,
    (row2 * col2) / total,
  ];
  const observed = [a, b, c, d];
  const warnings: string[] = [];
  expected.forEach((e, i) => {
    if (e < 5) warnings.push(`单元格 ${i + 1} 期望计数 ${e.toFixed(2)} < 5，建议改用 Fisher 精确检验`);
  });
  let chi2: number;
  if (yates) {
    // Yates 连续性校正：对 |ad-bc| 减去 N/2 后整体平方
    chi2 =
      (total * (Math.abs(a * d - b * c) - total / 2) ** 2) /
      (row1 * row2 * col1 * col2);
  } else {
    chi2 = (total * (a * d - b * c) ** 2) / (row1 * row2 * col1 * col2);
  }
  const df = 1;
  const p = chiSquareRightTailP(chi2, df);
  return {
    statistic: chi2,
    df,
    p,
    rejectedAt05: p < 0.05,
    rejectedAt01: p < 0.01,
    intermediates: { total, expectedMin: Math.min(...expected) },
    warnings,
  };
}
