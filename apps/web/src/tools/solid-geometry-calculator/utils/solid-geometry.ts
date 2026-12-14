/**
 * 三维立体几何计算纯函数集合，不依赖 DOM 与 React；
 * 输入非法（空、文本、NaN、Infinity、非正数、边数越界）时由校验函数返回错误信息
 */
import {
  GALLON_PER_LITER,
  LITER_PER_CM3,
  MAX_DISPLAY_DECIMALS,
  MAX_EDGE_COUNT,
  MIN_EDGE_COUNT,
  REVERSE_TARGET,
  SOLID_FIELDS,
  type DimensionKey,
} from '../constants';
import { SolidTypeEnum } from '../constants';

/** 尺寸输入（已解析的数值表） */
export type DimensionValues = Partial<Record<DimensionKey, number>>;

/** 正向计算结果；球面体无侧面/底面拆分，二者为 null */
export interface SolidResult {
  /** 体积 cm³ */
  volume: number;
  /** 侧面积 cm²（球为 null） */
  lateralArea: number | null;
  /** 底面积之和 cm²（球为 null） */
  baseArea: number | null;
  /** 总表面积 cm² */
  surfaceArea: number;
  /** 容量（升） */
  liters: number;
  /** 容量（美制加仑） */
  gallons: number;
}

/** 正向计算的成功或失败结果 */
export type CalcOutcome =
  | { ok: true; result: SolidResult }
  | { ok: false; error: string };

/** 反向求解的成功或失败结果 */
export type ReverseOutcome =
  | { ok: true; target: DimensionKey; value: number }
  | { ok: false; error: string };

/**
 * 将用户输入解析为有限数值；空串、空白或非有限数值（NaN / Infinity）返回 null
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

/**
 * 校验一组尺寸是否满足几何体计算要求：字段齐全、可解析、为正数，边数为 3–20 的整数
 *
 * @param type - 几何体类型
 * @param raw - 原始文本输入表
 * @returns 数值化尺寸表；校验失败时返回错误信息
 */
export function validateDimensions(
  type: SolidTypeEnum,
  raw: Record<DimensionKey, string>,
): { ok: true; values: DimensionValues } | { ok: false; error: string } {
  const values: DimensionValues = {};
  for (const field of SOLID_FIELDS[type]) {
    const parsed = parseNumeric(raw[field.key]);
    if (parsed === null) {
      return { ok: false, error: `请输入有效的${field.label}` };
    }
    if (field.isEdgeCount) {
      if (!Number.isInteger(parsed) || parsed < MIN_EDGE_COUNT || parsed > MAX_EDGE_COUNT) {
        return {
          ok: false,
          error: `${field.label}需为 ${MIN_EDGE_COUNT}–${MAX_EDGE_COUNT} 之间的整数`,
        };
      }
    } else if (parsed <= 0) {
      return { ok: false, error: `${field.label}必须大于 0` };
    }
    values[field.key] = parsed;
  }
  return { ok: true, values };
}

/** 组装计算结果并附带容量换算 */
function buildResult(
  volume: number,
  lateralArea: number | null,
  baseArea: number | null,
  surfaceArea: number,
): SolidResult {
  const liters = volume * LITER_PER_CM3;
  return {
    volume,
    lateralArea,
    baseArea,
    surfaceArea,
    liters,
    gallons: liters * GALLON_PER_LITER,
  };
}

/** 长方体：V=abc，侧面为四周，底面为上下两面 */
function calcCuboid(v: DimensionValues): SolidResult {
  const a = v.a ?? 0;
  const b = v.b ?? 0;
  const c = v.c ?? 0;
  const volume = a * b * c;
  const lateralArea = 2 * (a * c + b * c);
  const baseArea = 2 * a * b;
  return buildResult(volume, lateralArea, baseArea, lateralArea + baseArea);
}

/** 立方体：V=a³，S=6a² */
function calcCube(v: DimensionValues): SolidResult {
  const a = v.a ?? 0;
  const volume = a ** 3;
  const lateralArea = 4 * a * a;
  const baseArea = 2 * a * a;
  return buildResult(volume, lateralArea, baseArea, 6 * a * a);
}

/** 圆柱：V=πr²h，侧=2πrh，底=2πr² */
function calcCylinder(v: DimensionValues): SolidResult {
  const r = v.r ?? 0;
  const h = v.h ?? 0;
  const volume = Math.PI * r * r * h;
  const lateralArea = 2 * Math.PI * r * h;
  const baseArea = 2 * Math.PI * r * r;
  return buildResult(volume, lateralArea, baseArea, lateralArea + baseArea);
}

/** 圆锥：V=πr²h/3，侧=πr·sqrt(r²+h²)，底=πr² */
function calcCone(v: DimensionValues): SolidResult {
  const r = v.r ?? 0;
  const h = v.h ?? 0;
  const volume = (Math.PI * r * r * h) / 3;
  const slant = Math.sqrt(r * r + h * h);
  const lateralArea = Math.PI * r * slant;
  const baseArea = Math.PI * r * r;
  return buildResult(volume, lateralArea, baseArea, lateralArea + baseArea);
}

/** 球：V=4πr³/3，S=4πr²，整体为球面，不拆分侧面/底面 */
function calcSphere(v: DimensionValues): SolidResult {
  const r = v.r ?? 0;
  const volume = (4 * Math.PI * r ** 3) / 3;
  const surfaceArea = 4 * Math.PI * r * r;
  return buildResult(volume, null, null, surfaceArea);
}

/** 正四棱锥：V=a²h/3，底=a²，斜高 l=sqrt(h²+(a/2)²)，侧=2a·l */
function calcSquarePyramid(v: DimensionValues): SolidResult {
  const a = v.a ?? 0;
  const h = v.h ?? 0;
  const volume = (a * a * h) / 3;
  const slant = Math.sqrt(h * h + (a / 2) ** 2);
  const lateralArea = 2 * a * slant;
  const baseArea = a * a;
  return buildResult(volume, lateralArea, baseArea, lateralArea + baseArea);
}

/** 正 n 棱柱：底面积 A=n·a²/(4tan(π/n))，V=A·h，底=2A，侧=n·a·h */
function calcRegularPrism(v: DimensionValues): SolidResult {
  const a = v.a ?? 0;
  const n = v.n ?? 0;
  const h = v.h ?? 0;
  const baseUnitArea = (n * a * a) / (4 * Math.tan(Math.PI / n));
  const volume = baseUnitArea * h;
  const baseArea = 2 * baseUnitArea;
  const lateralArea = n * a * h;
  return buildResult(volume, lateralArea, baseArea, lateralArea + baseArea);
}

/** 圆台：V=πh(r1²+r2²+r1r2)/3，斜高 l=sqrt(h²+(r1−r2)²)，侧=π(r1+r2)l，底=π(r1²+r2²) */
function calcFrustum(v: DimensionValues): SolidResult {
  const r1 = v.r1 ?? 0;
  const r2 = v.r2 ?? 0;
  const h = v.h ?? 0;
  const volume = (Math.PI * h * (r1 * r1 + r2 * r2 + r1 * r2)) / 3;
  const slant = Math.sqrt(h * h + (r1 - r2) ** 2);
  const lateralArea = Math.PI * (r1 + r2) * slant;
  const baseArea = Math.PI * (r1 * r1 + r2 * r2);
  return buildResult(volume, lateralArea, baseArea, lateralArea + baseArea);
}

const CALCULATORS: Record<SolidTypeEnum, (v: DimensionValues) => SolidResult> = {
  [SolidTypeEnum.CUBOID]: calcCuboid,
  [SolidTypeEnum.CUBE]: calcCube,
  [SolidTypeEnum.CYLINDER]: calcCylinder,
  [SolidTypeEnum.CONE]: calcCone,
  [SolidTypeEnum.SPHERE]: calcSphere,
  [SolidTypeEnum.SQUARE_PYRAMID]: calcSquarePyramid,
  [SolidTypeEnum.REGULAR_PRISM]: calcRegularPrism,
  [SolidTypeEnum.FRUSTUM]: calcFrustum,
};

/**
 * 正向计算几何体的体积、表面积与容量
 */
export function calculateSolid(
  type: SolidTypeEnum,
  raw: Record<DimensionKey, string>,
): CalcOutcome {
  const validation = validateDimensions(type, raw);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }
  return { ok: true, result: CALCULATORS[type](validation.values) };
}

/**
 * 已知目标体积反求一个尺寸（每种几何体固定反解高；cube 反解棱长、sphere 反解半径）；
 * 目标体积与其余尺寸需为正数，边数需为 3–20 的整数
 */
export function reverseSolve(
  type: SolidTypeEnum,
  raw: Record<DimensionKey, string>,
  targetVolumeInput: string,
): ReverseOutcome {
  const target = REVERSE_TARGET[type];
  const targetVolume = parseNumeric(targetVolumeInput);
  if (targetVolume === null) {
    return { ok: false, error: '请输入有效的目标体积' };
  }
  if (targetVolume <= 0) {
    return { ok: false, error: '目标体积必须大于 0' };
  }

  // 复用正向校验，但把待反解字段临时置为 1，仅用于校验其余输入
  const probe: Record<DimensionKey, string> = { ...raw, [target]: '1' };
  const validation = validateDimensions(type, probe);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }
  const v = validation.values;
  let value: number;

  switch (type) {
    case SolidTypeEnum.CUBOID:
      value = targetVolume / ((v.a ?? 0) * (v.b ?? 0));
      break;
    case SolidTypeEnum.CUBE:
      value = Math.cbrt(targetVolume);
      break;
    case SolidTypeEnum.CYLINDER:
      value = targetVolume / (Math.PI * (v.r ?? 0) ** 2);
      break;
    case SolidTypeEnum.CONE:
      value = (3 * targetVolume) / (Math.PI * (v.r ?? 0) ** 2);
      break;
    case SolidTypeEnum.SPHERE:
      value = Math.cbrt((3 * targetVolume) / (4 * Math.PI));
      break;
    case SolidTypeEnum.SQUARE_PYRAMID:
      value = (3 * targetVolume) / (v.a ?? 0) ** 2;
      break;
    case SolidTypeEnum.REGULAR_PRISM: {
      const n = v.n ?? 0;
      const baseUnitArea = (n * (v.a ?? 0) ** 2) / (4 * Math.tan(Math.PI / n));
      value = targetVolume / baseUnitArea;
      break;
    }
    case SolidTypeEnum.FRUSTUM: {
      const r1 = v.r1 ?? 0;
      const r2 = v.r2 ?? 0;
      value = (3 * targetVolume) / (Math.PI * (r1 * r1 + r2 * r2 + r1 * r2));
      break;
    }
  }

  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: '当前条件下无法反解出有效尺寸' };
  }
  return { ok: true, target, value };
}

/**
 * 将数值格式化为至多 MAX_DISPLAY_DECIMALS 位小数并去除尾随 0 的展示文本；
 * 对极小/极大数回退到指数记数法，避免一长串 0
 */
export function formatNumber(value: number): string {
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
