/**
 * NTC 热敏电阻阻值-温度换算纯函数。
 *
 * 提供两种工业标准模型：
 * 1. B（β）参数模型：1/T = 1/T0 + (1/B) · ln(R/R0)
 * 2. 三系数 Steinhart-Hart：1/T = A + B·ln(R) + C·(ln(R))³
 *
 * 温度统一以开尔文参与运算，对外提供摄氏度换算。全部为确定性数值计算，
 * 不触碰 DOM，便于固定向量单测。
 */

/** 摄氏零度对应的开尔文值 */
export const KELVIN_ZERO = 273.15;

/** 数据手册默认工作温度范围（℃） */
export const DEFAULT_TEMP_RANGE = { min: -40, max: 125 } as const;

export interface BModelParams {
  /** 标称参考电阻 R25（Ω），通常为 25℃ 下阻值 */
  r0: number;
  /** B 值 / β 常数（K），典型 3950 */
  b: number;
  /** 参考温度（℃），默认 25 */
  t0Celsius?: number;
}

export interface SteinhartHartParams {
  /** A 系数（K⁻¹） */
  a: number;
  /** B 系数（K⁻¹） */
  b: number;
  /** C 系数（K⁻¹），为 0 时退化为二系数模型但需显式拦截 */
  c: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function celsiusToKelvin(celsius: number): number {
  return celsius + KELVIN_ZERO;
}

export function kelvinToCelsius(kelvin: number): number {
  return kelvin - KELVIN_ZERO;
}

/**
 * 校验 B 模型参数与通用阻值合法性
 *
 * @param params - B 模型参数
 */
export function validateBModel(params: BModelParams): ValidationResult {
  const errors: string[] = [];
  if (!Number.isFinite(params.r0) || params.r0 <= 0) {
    errors.push('标称电阻 R0 必须为正数');
  }
  if (!Number.isFinite(params.b) || params.b <= 0) {
    errors.push('B 值必须为正数（典型 3000–4500 K）');
  }
  const t0 = params.t0Celsius ?? 25;
  if (!Number.isFinite(t0) || celsiusToKelvin(t0) <= 0) {
    errors.push('参考温度非法（换算开尔文后必须大于 0）');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * 校验 Steinhart-Hart 系数
 *
 * @param params - A/B/C 系数
 */
export function validateSHModel(params: SteinhartHartParams): ValidationResult {
  const errors: string[] = [];
  const { a, b, c } = params;
  if (!Number.isFinite(a) || a <= 0) {
    errors.push('A 系数必须为正数');
  }
  if (!Number.isFinite(b) || b <= 0) {
    errors.push('B 系数必须为正数');
  }
  if (!Number.isFinite(c) || c === 0) {
    errors.push('C 系数不能为 0；二系数场景请改用 B 参数模型');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * B 模型：温度 → 阻值
 *
 * @param tempCelsius - 目标温度（℃）
 * @param params - B 模型参数
 * @returns 该温度下阻值（Ω）
 */
export function resistanceFromTemperatureB(
  tempCelsius: number,
  params: BModelParams,
): number {
  const t0 = celsiusToKelvin(params.t0Celsius ?? 25);
  const t = celsiusToKelvin(tempCelsius);
  return params.r0 * Math.exp(params.b * (1 / t - 1 / t0));
}

/**
 * B 模型：阻值 → 温度
 *
 * @param resistance - 当前阻值（Ω）
 * @param params - B 模型参数
 * @returns 温度（℃）
 */
export function temperatureFromResistanceB(
  resistance: number,
  params: BModelParams,
): number {
  if (!Number.isFinite(resistance) || resistance <= 0) {
    throw new Error('阻值必须为正数');
  }
  const t0 = celsiusToKelvin(params.t0Celsius ?? 25);
  const invT = 1 / t0 + Math.log(resistance / params.r0) / params.b;
  return kelvinToCelsius(1 / invT);
}

/**
 * Steinhart-Hart：阻值 → 温度
 *
 * @param resistance - 当前阻值（Ω）
 * @param params - A/B/C 系数
 * @returns 温度（℃）
 */
export function temperatureFromResistanceSH(
  resistance: number,
  params: SteinhartHartParams,
): number {
  if (!Number.isFinite(resistance) || resistance <= 0) {
    throw new Error('阻值必须为正数');
  }
  const lnR = Math.log(resistance);
  const invT = params.a + params.b * lnR + params.c * lnR ** 3;
  if (invT <= 0) {
    throw new Error('系数组合产生非正 1/T，无法换算开尔文温度，请检查 A/B/C');
  }
  return kelvinToCelsius(1 / invT);
}

/**
 * Steinhart-Hart：温度 → 阻值
 *
 * 三次方程 1/T = A + B·x + C·x³（x = ln R）无通用闭式简解，
 * 采用对分法在 x∈[ln(1e-3), ln(1e9)]（约 1mΩ–1GΩ）内求根，
 * 区间足以覆盖 NTC 全温段阻值。
 *
 * @param tempCelsius - 目标温度（℃）
 * @param params - A/B/C 系数
 * @returns 阻值（Ω）
 */
export function resistanceFromTemperatureSH(
  tempCelsius: number,
  params: SteinhartHartParams,
): number {
  const invT = 1 / celsiusToKelvin(tempCelsius);
  const f = (x: number) => params.a + params.b * x + params.c * x ** 3 - invT;

  let low = Math.log(1e-3);
  let high = Math.log(1e9);
  let fLow = f(low);
  const fHigh = f(high);
  if (fLow * fHigh > 0) {
    throw new Error('求解区间内无根，请检查 A/B/C 系数或目标温度');
  }

  for (let i = 0; i < 100; i += 1) {
    const mid = (low + high) / 2;
    const fMid = f(mid);
    if (Math.abs(fMid) < 1e-14) {
      return Math.exp(mid);
    }
    if (fLow * fMid <= 0) {
      high = mid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return Math.exp((low + high) / 2);
}

/**
 * 由三个温度-阻值标定点反推 Steinhart-Hart A/B/C 系数
 *
 * 解三元线性方程组（标准 S-H 拟合方法）。
 *
 * @param points - 三个标定点，温度单位 ℃
 * @returns A/B/C 系数
 */
export function fitSteinhartHart(
  points: Array<{ tempCelsius: number; resistance: number }>,
): SteinhartHartParams {
  if (points.length !== 3) {
    throw new Error('拟合 S-H 系数需要恰好 3 个标定点');
  }
  const rows = points.map((p) => {
    if (!Number.isFinite(p.resistance) || p.resistance <= 0) {
      throw new Error('标定点阻值必须为正数');
    }
    const x = Math.log(p.resistance);
    const y = 1 / celsiusToKelvin(p.tempCelsius);
    return [1, x, x ** 3, y] as const;
  });

  // 高斯消元解 3x3 方程组（每行 4 个元素：3 系数 + 1 右端项）
  const m: number[][] = rows.map((r) => [r[0], r[1], r[2], r[3]]);
  for (let col = 0; col < 3; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 3; row += 1) {
      if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) pivot = row;
    }
    const pivotRow = m[pivot]!;
    m[pivot] = m[col]!;
    m[col] = pivotRow;
    if (Math.abs(m[col]![col]!) < 1e-20) {
      throw new Error('标定点矩阵奇异，无法拟合（三点阻值需互不相同）');
    }
    for (let row = 0; row < 3; row += 1) {
      if (row === col) continue;
      const factor = m[row]![col]! / m[col]![col]!;
      for (let k = col; k <= 3; k += 1) {
        m[row]![k] = m[row]![k]! - factor * m[col]![k]!;
      }
    }
  }

  return {
    a: m[0]![3]! / m[0]![0]!,
    b: m[1]![3]! / m[1]![1]!,
    c: m[2]![3]! / m[2]![2]!,
  };
}

export interface DividerCircuit {
  /** 上拉固定电阻（Ω） */
  pullUp: number;
  /** 激励电压（V） */
  vSource: number;
  /** ADC 采样电压（V），NTC 接 GND 时采样点在 NTC 上端 */
  vMeasured: number;
}

/**
 * 分压电路：由采样电压反推 NTC 阻值
 *
 * 接线：Vsrc — 固定上拉 Rpull — 采样点 — NTC — GND
 * 因此 Vmeas = Vsrc · Rntc / (Rpull + Rntc)，
 * 反解 Rntc = Rpull · Vmeas / (Vsrc − Vmeas)。
 *
 * @param circuit - 分压电路参数
 * @returns NTC 当前阻值（Ω）
 */
export function resistanceFromDivider(circuit: DividerCircuit): number {
  const { pullUp, vSource, vMeasured } = circuit;
  if (!(pullUp > 0)) {
    throw new Error('上拉电阻必须为正数');
  }
  if (!(vSource > 0)) {
    throw new Error('激励电压必须为正数');
  }
  if (vMeasured < 0 || vMeasured >= vSource) {
    throw new Error('采样电压必须满足 0 ≤ Vmeas < Vsrc');
  }
  return (pullUp * vMeasured) / (vSource - vMeasured);
}

/**
 * 生成 R-T 对照表
 *
 * @param model - 使用的模型与参数
 * @param startCelsius - 起始温度（℃）
 * @param endCelsius - 结束温度（℃）
 * @param step - 温度步长（℃）
 * @returns 温度-阻值对照行
 */
export function buildResistanceTable(
  model:
    | { kind: 'B'; params: BModelParams }
    | { kind: 'SH'; params: SteinhartHartParams },
  startCelsius: number,
  endCelsius: number,
  step: number,
): Array<{ tempCelsius: number; resistance: number }> {
  if (!(step > 0)) {
    throw new Error('步长必须为正数');
  }
  if (endCelsius < startCelsius) {
    throw new Error('结束温度不能低于起始温度');
  }
  const rows: Array<{ tempCelsius: number; resistance: number }> = [];
  for (let t = startCelsius; t <= endCelsius + 1e-9; t += step) {
    const rounded = Math.round(t * 100) / 100;
    const resistance =
      model.kind === 'B'
        ? resistanceFromTemperatureB(rounded, model.params)
        : resistanceFromTemperatureSH(rounded, model.params);
    rows.push({ tempCelsius: rounded, resistance });
  }
  return rows;
}
