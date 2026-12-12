/**
 * 定积分数值求积核心：纯函数实现，不依赖 DOM / React，可直接在 Node 测试环境运行。
 *
 * 提供复合梯形法、复合 Simpson 1/3 法、Simpson 3/8 法、自适应 Simpson 法与
 * 5 点 Gauss–Legendre 求积；被积函数 f(x) 复用 math-expression-evaluator
 * 的递归下降求值器（零新增依赖），并对每种方法给出收敛误差估计。
 */
import { evaluateProgram } from '../../math-expression-evaluator/utils/evaluator';

/** 求积方法标识 */
export type IntegrationMethod =
  | 'trapezoidal'
  | 'simpson'
  | 'simpson38'
  | 'adaptive'
  | 'gauss5';

/** 单条逐段求积记录（教学对照用） */
export interface IntegrationStep {
  /** 段序号，从 1 开始 */
  index: number;
  /** 段左端点 */
  x0: number;
  /** 段右端点 */
  x1: number;
  /** 该段积分近似值 */
  contribution: number;
}

/** 单次求积结果 */
export interface IntegrationResult {
  /** 定积分近似值 */
  value: number;
  /** 收敛误差估计（非负；自适应法为残差，其余为 Richardson 外推误差） */
  errorEstimate: number;
  /** 实际求值次数 */
  evaluations: number;
  /** 复合方法的子区间数；自适应法为叶子段数，Gauss 法为 1 */
  subdivisions: number;
  /** 逐段贡献（仅复合 / 自适应方法提供，Gauss 法为空表） */
  steps: IntegrationStep[];
}

/** 被积函数：输入 x 返回 f(x)，内部统计求值次数 */
export type Integrand = (x: number) => number;

/** 自适应 Simpson 的递归上限，防止病态函数无限细分 */
const MAX_ADAPTIVE_DEPTH = 24;

/** 5 点 Gauss–Legendre 节点（在 [-1, 1] 上） */
const GAUSS5_NODES: readonly number[] = [
  0,
  0.5384693101056831,
  -0.5384693101056831,
  0.906179845938664,
  -0.906179845938664,
];

/** 5 点 Gauss–Legendre 权重（与节点一一对应，和为 2） */
const GAUSS5_WEIGHTS: readonly number[] = [
  0.5688888888888889,
  0.4786286704993665,
  0.4786286704993665,
  0.2369268850561891,
  0.2369268850561891,
];

/**
 * 把含变量 x 的表达式编译为被积函数。
 * 复用 math-expression-evaluator 的解析器，保证语法 / 函数表与站点一致。
 *
 * @param expression - 仅含变量 x 与内置函数的表达式，例如 "x^2"、"sin(x)"
 * @returns 被积函数 f(x)
 */
export function compileIntegrand(expression: string): Integrand {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('请输入被积函数 f(x)');
  }
  return (x: number): number => {
    try {
      const { value } = evaluateProgram(trimmed, { context: { x } });
      if (typeof value !== 'number' || Number.isNaN(value)) {
        throw new Error('求值结果不是有效数字');
      }
      return value;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`被积函数在 x=${x} 处无法求值：${message}`);
    }
  };
}

/**
 * 创建带求值计数的被积函数包装器
 *
 * @param fn - 原始被积函数
 * @returns 包装后的函数与读取计数的方法
 */
function createCounted(fn: Integrand): {
  eval: Integrand;
  count: () => number;
} {
  let evaluations = 0;
  return {
    eval: (x: number) => {
      evaluations += 1;
      return fn(x);
    },
    count: () => evaluations,
  };
}

/**
 * 复合梯形法：T_n = h·[(f0+fn)/2 + Σ 内部点 f_i]
 *
 * @param f - 被积函数
 * @param a - 积分下限
 * @param b - 积分上限
 * @param n - 子区间数（正整数）
 * @returns 积分近似值与逐段贡献
 */
export function compositeTrapezoidal(
  f: Integrand,
  a: number,
  b: number,
  n: number,
): { value: number; steps: IntegrationStep[] } {
  const h = (b - a) / n;
  const steps: IntegrationStep[] = [];
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const x0 = a + i * h;
    const x1 = x0 + h;
    const contribution = (h / 2) * (f(x0) + f(x1));
    total += contribution;
    steps.push({ index: i + 1, x0, x1, contribution });
  }
  return { value: total, steps };
}

/**
 * 复合 Simpson 1/3 法（要求偶数段）：
 * S_n = h/3·[f0 + fn + 4·奇数点 + 2·偶数点]
 *
 * @param f - 被积函数
 * @param a - 积分下限
 * @param b - 积分上限
 * @param n - 子区间数（偶数）
 * @returns 积分近似值与逐段贡献（每个面板含两个子区间）
 */
export function compositeSimpson(
  f: Integrand,
  a: number,
  b: number,
  n: number,
): { value: number; steps: IntegrationStep[] } {
  if (n % 2 !== 0) {
    throw new Error('复合 Simpson 1/3 法要求子区间数 n 为偶数');
  }
  const h = (b - a) / n;
  const steps: IntegrationStep[] = [];
  let total = 0;
  for (let i = 0; i < n; i += 2) {
    const x0 = a + i * h;
    const xMid = x0 + h;
    const x2 = x0 + 2 * h;
    const contribution = (h / 3) * (f(x0) + 4 * f(xMid) + f(x2));
    total += contribution;
    steps.push({ index: i / 2 + 1, x0, x1: x2, contribution });
  }
  return { value: total, steps };
}

/**
 * 复合 Simpson 3/8 法（要求 n 为 3 的倍数）：
 * 每三个子区间用 3/8 公式 3h/8·[f0 + 3f1 + 3f2 + f3]
 *
 * @param f - 被积函数
 * @param a - 积分下限
 * @param b - 积分上限
 * @param n - 子区间数（3 的倍数）
 * @returns 积分近似值与逐段贡献
 */
export function compositeSimpson38(
  f: Integrand,
  a: number,
  b: number,
  n: number,
): { value: number; steps: IntegrationStep[] } {
  if (n % 3 !== 0) {
    throw new Error('复合 Simpson 3/8 法要求子区间数 n 为 3 的倍数');
  }
  const h = (b - a) / n;
  const steps: IntegrationStep[] = [];
  let total = 0;
  for (let i = 0; i < n; i += 3) {
    const x0 = a + i * h;
    const x1 = x0 + h;
    const x2 = x0 + 2 * h;
    const x3 = x0 + 3 * h;
    const contribution =
      ((3 * h) / 8) * (f(x0) + 3 * f(x1) + 3 * f(x2) + f(x3));
    total += contribution;
    steps.push({ index: i / 3 + 1, x0, x1: x3, contribution });
  }
  return { value: total, steps };
}

/** 单个区间上的 Simpson 1/3 估计 */
function simpsonBasic(f: Integrand, a: number, b: number, fa: number, fb: number, fm: number): number {
  return ((b - a) / 6) * (fa + 4 * fm + fb);
}

/**
 * 自适应 Simpson 递归：对 [a,b] 比较整段与对半两段的 Simpson 值，
 * 残差 |S2 - S1|/15 小于容差则接受，否则递归细分。
 *
 * @returns 该区间的积分估计、误差估计、叶子段与累计求值信息
 */
function adaptiveRecursive(
  f: Integrand,
  a: number,
  b: number,
  fa: number,
  fb: number,
  fm: number,
  whole: number,
  tolerance: number,
  depth: number,
  steps: IntegrationStep[],
): { value: number; error: number; leaves: number } {
  const m = (a + b) / 2;
  const lm = (a + m) / 2;
  const rm = (m + b) / 2;
  const flm = f(lm);
  const frm = f(rm);
  const left = simpsonBasic(f, a, m, fa, fm, flm);
  const right = simpsonBasic(f, m, b, fm, fb, frm);
  const refined = left + right;
  const error = Math.abs(refined - whole) / 15;

  if (depth <= 0 || error <= tolerance) {
    steps.push({ index: steps.length + 1, x0: a, x1: b, contribution: refined + (refined - whole) / 15 });
    return { value: refined + (refined - whole) / 15, error, leaves: 1 };
  }

  const leftResult = adaptiveRecursive(
    f,
    a,
    m,
    fa,
    fm,
    flm,
    left,
    tolerance / 2,
    depth - 1,
    steps,
  );
  const rightResult = adaptiveRecursive(
    f,
    m,
    b,
    fm,
    fb,
    frm,
    right,
    tolerance / 2,
    depth - 1,
    steps,
  );
  return {
    value: leftResult.value + rightResult.value,
    error: leftResult.error + rightResult.error,
    leaves: leftResult.leaves + rightResult.leaves,
  };
}

/**
 * 自适应 Simpson 法入口
 *
 * @param f - 被积函数
 * @param a - 积分下限
 * @param b - 积分上限
 * @param tolerance - 目标绝对误差
 * @returns 积分值、误差估计、叶子段与逐段贡献
 */
export function adaptiveSimpson(
  f: Integrand,
  a: number,
  b: number,
  tolerance: number,
): { value: number; error: number; leaves: number; steps: IntegrationStep[] } {
  if (!(tolerance > 0)) {
    throw new Error('自适应 Simpson 法的容差必须为正数');
  }
  const fa = f(a);
  const fb = f(b);
  const fm = f((a + b) / 2);
  const whole = simpsonBasic(f, a, b, fa, fb, fm);
  const steps: IntegrationStep[] = [];
  const result = adaptiveRecursive(
    f,
    a,
    b,
    fa,
    fb,
    fm,
    whole,
    tolerance,
    MAX_ADAPTIVE_DEPTH,
    steps,
  );
  return { value: result.value, error: result.error, leaves: result.leaves, steps };
}

/**
 * 5 点 Gauss–Legendre 求积（区间线性映射到 [-1,1]）
 *
 * @param f - 被积函数
 * @param a - 积分下限
 * @param b - 积分上限
 * @returns 积分近似值
 */
export function gaussLegendre5(f: Integrand, a: number, b: number): number {
  const half = (b - a) / 2;
  const mid = (a + b) / 2;
  let sum = 0;
  for (let i = 0; i < GAUSS5_NODES.length; i += 1) {
    const x = mid + half * GAUSS5_NODES[i]!;
    sum += GAUSS5_WEIGHTS[i]! * f(x);
  }
  return half * sum;
}

/**
 * 求积统一入口：按方法分派，并为复合 / Gauss 法用 Richardson 倍区间对照估计误差。
 *
 * @param expression - 被积函数表达式（含变量 x）
 * @param lower - 积分下限 a
 * @param upper - 积分上限 b
 * @param method - 求积方法
 * @param intervals - 复合方法的子区间数 n
 * @param tolerance - 自适应法的目标绝对误差
 * @returns 积分值、误差估计、求值次数与逐段贡献
 */
export function integrate(
  expression: string,
  lower: number,
  upper: number,
  method: IntegrationMethod,
  intervals: number,
  tolerance = 1e-9,
): IntegrationResult {
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) {
    throw new Error('积分上下限必须为有限实数');
  }
  if (lower === upper) {
    return { value: 0, errorEstimate: 0, evaluations: 0, subdivisions: 0, steps: [] };
  }
  if (!Number.isInteger(intervals) || intervals <= 0) {
    throw new Error('子区间数 n 必须为正整数');
  }

  const base = compileIntegrand(expression);
  const f = createCounted(base);

  if (method === 'adaptive') {
    const result = adaptiveSimpson(f.eval, lower, upper, tolerance);
    return {
      value: result.value,
      errorEstimate: result.error,
      evaluations: f.count(),
      subdivisions: result.leaves,
      steps: result.steps,
    };
  }

  if (method === 'gauss5') {
    const value = gaussLegendre5(f.eval, lower, upper);
    // 用两段 Gauss 求积与单段对照，按 9 次多项式精度近似给出误差量级
    const mid = (lower + upper) / 2;
    const two =
      gaussLegendre5(base, lower, mid) + gaussLegendre5(base, mid, upper);
    return {
      value,
      errorEstimate: Math.abs(two - value),
      evaluations: f.count(),
      subdivisions: 1,
      steps: [],
    };
  }

  if (method === 'trapezoidal') {
    const fineN = intervals;
    const coarseN = Math.max(1, Math.floor(fineN / 2));
    const coarse = compositeTrapezoidal(f.eval, lower, upper, coarseN);
    const fine = compositeTrapezoidal(base, lower, upper, fineN);
    // 梯形法 Richardson：误差 ≈ |T_2n − T_n| / 3
    return {
      value: fine.value,
      errorEstimate: Math.abs(fine.value - coarse.value) / 3,
      evaluations: f.count(),
      subdivisions: fineN,
      steps: fine.steps,
    };
  }

  if (method === 'simpson') {
    // 复合 Simpson 1/3 要求偶数段，向上取整到最近偶数
    const fineN = intervals % 2 === 0 ? intervals : intervals + 1;
    const coarseN = Math.max(2, Math.floor(fineN / 2) % 2 === 0 ? fineN / 2 : fineN / 2 - 1);
    const coarse = compositeSimpson(f.eval, lower, upper, coarseN);
    const fine = compositeSimpson(base, lower, upper, fineN);
    // Simpson 法 Richardson：误差 ≈ |S_2n − S_n| / 15
    return {
      value: fine.value,
      errorEstimate: Math.abs(fine.value - coarse.value) / 15,
      evaluations: f.count(),
      subdivisions: fineN,
      steps: fine.steps,
    };
  }

  // simpson38：向上取整到 3 的倍数，粗网格取半后再对齐到 3 的倍数
  const fineN = intervals % 3 === 0 ? intervals : intervals + (3 - (intervals % 3));
  const half = Math.floor(fineN / 2);
  const coarseN = Math.max(3, half - (half % 3));
  const coarse = compositeSimpson38(f.eval, lower, upper, coarseN);
  const fine = compositeSimpson38(base, lower, upper, fineN);
  return {
    value: fine.value,
    errorEstimate: Math.abs(fine.value - coarse.value) / 15,
    evaluations: f.count(),
    subdivisions: fineN,
    steps: fine.steps,
  };
}
