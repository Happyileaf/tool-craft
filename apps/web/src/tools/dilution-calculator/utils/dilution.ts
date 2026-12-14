/**
 * 稀释与浓度换算纯函数集合，不依赖 DOM 与 React；
 * 模块 B 统一以 mol/L 为换算枢纽，模块 C 采用等体积系列稀释模型
 */
import {
  CONCENTRATION_UNITS,
  ConcentrationUnitEnum,
  DilutionUnknownEnum,
  MAX_DISPLAY_DECIMALS,
  MAX_SERIAL_STEPS,
} from '../constants';

/**
 * 将用户输入解析为有限数值；空串、空白或非有限数值（NaN / Infinity）返回 null
 *
 * @param input - 原始输入文本
 * @returns 解析后的数值，无法解析时为 null
 */
export function parseNumeric(input: string): number | null {
  if (input == null) {
    return null;
  }
  const trimmed = input.trim();
  if (trimmed === '') {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** 模块 A 求解成功结果 */
export interface DilutionSolution {
  ok: true;
  /** 待求量标识 */
  unknown: DilutionUnknownEnum;
  /** 求解得到的数值 */
  value: number;
  /** 需补加的溶剂体积 V2−V1，仅 V2 模式给出 */
  solventToAdd: number | null;
}

/** 模块 A 求解失败结果 */
export interface DilutionError {
  ok: false;
  /** 面向用户的失败原因 */
  reason: string;
}

/** 模块 A 四个量的输入集合（待求量位置可为 undefined） */
export type DilutionInputs = Partial<Record<DilutionUnknownEnum, number>>;

/**
 * C₁V₁ = C₂V₂ 四量求一；三个已知量必须全部为正数，
 * V2 模式下终体积小于初体积时报错（不能反向蒸发）
 *
 * @param unknown - 待求量
 * @param inputs - 三个已知量
 * @returns 求解结果或失败原因
 */
export function solveDilution(
  unknown: DilutionUnknownEnum,
  inputs: DilutionInputs,
): DilutionSolution | DilutionError {
  const required = (Object.values(DilutionUnknownEnum) as DilutionUnknownEnum[]).filter(
    (key) => key !== unknown,
  );
  for (const key of required) {
    const value = inputs[key];
    if (value === undefined || !Number.isFinite(value) || value <= 0) {
      return { ok: false, reason: '三个已知量必须为大于 0 的有限数值' };
    }
  }

  const c1 = inputs[DilutionUnknownEnum.C1] as number;
  const v1 = inputs[DilutionUnknownEnum.V1] as number;
  const c2 = inputs[DilutionUnknownEnum.C2] as number;
  const v2 = inputs[DilutionUnknownEnum.V2] as number;

  let value: number;
  switch (unknown) {
    case DilutionUnknownEnum.C1:
      value = (c2 * v2) / v1;
      break;
    case DilutionUnknownEnum.V1:
      value = (c2 * v2) / c1;
      break;
    case DilutionUnknownEnum.C2:
      value = (c1 * v1) / v2;
      break;
    case DilutionUnknownEnum.V2:
      value = (c1 * v1) / c2;
      break;
  }

  if (unknown === DilutionUnknownEnum.V2) {
    const solventToAdd = value - v1;
    if (solventToAdd < 0) {
      return { ok: false, reason: '终体积不能小于初体积，无法通过稀释得到该浓度' };
    }
    return { ok: true, unknown, value, solventToAdd };
  }
  return { ok: true, unknown, value, solventToAdd: null };
}

/** 单位换算对照行 */
export interface ConcentrationRow {
  /** 单位标识 */
  key: ConcentrationUnitEnum;
  /** 单位展示名 */
  label: string;
  /** 换算数值；依赖缺失时为 null */
  value: number | null;
  /** 依赖缺失时的提示 */
  unavailableReason: string | null;
}

/**
 * 把「数值 + 单位」归一化为摩尔浓度 mol/L；
 * 摩尔质量或密度缺失 / 非正时返回 null
 *
 * @param value - 输入数值
 * @param unit - 输入单位
 * @param molarMass - 摩尔质量 M(g/mol)，可为 null
 * @param density - 溶液密度 ρ(g/mL)，可为 null
 * @returns mol/L 数值；无法换算时为 null
 */
export function toMolPerLiter(
  value: number,
  unit: ConcentrationUnitEnum,
  molarMass: number | null,
  density: number | null,
): number | null {
  const hasM = molarMass !== null && molarMass > 0;
  const hasRho = density !== null && density > 0;
  switch (unit) {
    case ConcentrationUnitEnum.MOL_PER_LITER:
      return value;
    case ConcentrationUnitEnum.GRAM_PER_LITER:
    case ConcentrationUnitEnum.MG_PER_ML:
    case ConcentrationUnitEnum.UG_PER_UL:
      // 三者数值都等于 g/L，除以 M 得 mol/L
      return hasM ? value / (molarMass as number) : null;
    case ConcentrationUnitEnum.PPM:
      // ppm ≈ mg/L，g/L = ppm / 1000
      return hasM ? value / 1000 / (molarMass as number) : null;
    case ConcentrationUnitEnum.WEIGHT_PERCENT:
      // %(w/w) → 质量分数 value/100，溶液 g/L = ρ×1000，溶质 g/L 再除以 M
      if (!hasM || !hasRho) {
        return null;
      }
      return ((value / 100) * (density as number) * 1000) / (molarMass as number);
  }
}

/**
 * 以 mol/L 为枢纽输出全部浓度单位对照；
 * 依赖摩尔质量 / 密度的单位在参数缺失时标注原因而不是抛错
 *
 * @param value - 输入数值
 * @param unit - 输入单位
 * @param molarMass - 摩尔质量 M(g/mol)，可为 null
 * @param density - 溶液密度 ρ(g/mL)，可为 null
 * @returns 与 CONCENTRATION_UNITS 同序的对照行
 */
export function convertConcentration(
  value: number,
  unit: ConcentrationUnitEnum,
  molarMass: number | null,
  density: number | null,
): ConcentrationRow[] {
  const molPerLiter = toMolPerLiter(value, unit, molarMass, density);
  const hasM = molarMass !== null && molarMass > 0;
  const hasRho = density !== null && density > 0;

  return CONCENTRATION_UNITS.map((meta) => {
    const base: ConcentrationRow = {
      key: meta.key,
      label: meta.label,
      value: null,
      unavailableReason: null,
    };
    if (molPerLiter === null) {
      // 输入单位自身的换算前提就不满足，所有行都不可用
      return { ...base, unavailableReason: '输入单位换算前提不足' };
    }
    if (meta.needsDensity && !hasRho) {
      return { ...base, unavailableReason: '需密度 ρ(g/mL)' };
    }
    if (meta.needsMolarMass && !hasM) {
      return { ...base, unavailableReason: '需摩尔质量 M(g/mol)' };
    }

    const gramPerLiter = molPerLiter * (molarMass as number);
    switch (meta.key) {
      case ConcentrationUnitEnum.MOL_PER_LITER:
        return { ...base, value: molPerLiter };
      case ConcentrationUnitEnum.GRAM_PER_LITER:
      case ConcentrationUnitEnum.MG_PER_ML:
      case ConcentrationUnitEnum.UG_PER_UL:
        // 1 g/L = 1 mg/mL = 1 μg/μL，三者数值相等
        return { ...base, value: gramPerLiter };
      case ConcentrationUnitEnum.WEIGHT_PERCENT:
        return {
          ...base,
          value: (gramPerLiter / ((density as number) * 1000)) * 100,
        };
      case ConcentrationUnitEnum.PPM:
        // 稀水溶液近似：mg/L 数值即 ppm，g/L × 1000 = mg/L
        return { ...base, value: gramPerLiter * 1000 };
    }
  });
}

/** 系列稀释分级表的一行 */
export interface SerialDilutionRow {
  /** 级次 k，从 0 开始 */
  level: number;
  /** 该级浓度 Ck = C0 / factor^k */
  concentration: number;
  /** 相对初始浓度的百分比 */
  percent: number;
}

/** 系列稀释成功结果 */
export interface SerialDilutionResult {
  ok: true;
  rows: SerialDilutionRow[];
}

/**
 * 系列稀释分级：Ck = C0 / factor^k（等体积模型，每级取用与补溶体积一致）
 *
 * @param c0 - 初始浓度（>0）
 * @param factor - 稀释倍数（>1）
 * @param steps - 级数 n（1–20 的整数）
 * @returns 0..n 共 n+1 行；参数非法时返回原因
 */
export function serialDilution(
  c0: number,
  factor: number,
  steps: number,
): SerialDilutionResult | DilutionError {
  if (!Number.isFinite(c0) || c0 <= 0) {
    return { ok: false, reason: '初始浓度 C0 必须为大于 0 的有限数值' };
  }
  if (!Number.isFinite(factor) || factor <= 1) {
    return { ok: false, reason: '稀释倍数 factor 必须大于 1' };
  }
  if (!Number.isInteger(steps) || steps < 1 || steps > MAX_SERIAL_STEPS) {
    return { ok: false, reason: `级数 n 必须是 1–${MAX_SERIAL_STEPS} 的整数` };
  }

  const rows: SerialDilutionRow[] = [];
  for (let k = 0; k <= steps; k += 1) {
    const concentration = c0 / factor ** k;
    rows.push({ level: k, concentration, percent: (concentration / c0) * 100 });
  }
  return { ok: true, rows };
}

/**
 * 将数值格式化为至多 MAX_DISPLAY_DECIMALS 位小数并去除尾随 0；
 * 对极小/极大数回退到指数记数法，避免一长串 0
 *
 * @param value - 待展示数值
 * @returns 格式化后的字符串
 */
export function formatResult(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  const abs = Math.abs(value);
  if (value !== 0 && (abs < 1e-10 || abs >= 1e15)) {
    return value.toExponential(6).replace(/\.?0+e/, 'e');
  }
  const fixed = value.toFixed(MAX_DISPLAY_DECIMALS);
  return fixed.replace(/\.?0+$/, '');
}
