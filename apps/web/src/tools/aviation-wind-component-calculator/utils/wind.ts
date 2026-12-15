/**
 * 航空起降风分量计算（零依赖纯函数，不触碰 DOM 与 React）
 *
 * 气象风向指风的来向（0–359°）。设 θ 为风向与跑道航向的最小夹角：
 *   侧风分量 crosswind = speed · sin(θ)
 *   顺（顶）风分量 headwind = speed · cos(θ)
 * headwind 为正代表顶风（迎风着陆），为负代表顺风（tailwind）。
 * crosswind 为正代表右侧风（风从右舷吹来），为负代表左侧风。
 * 反向跑道即航向 +180°，其顶风 / 侧风符号与主跑道相反。
 * 非法输入以抛出 Error 的方式返回中文提示。
 */

import {
  HEADING_RANGE,
  KMH_PER_KT,
  MS_PER_KT,
  WIND_SPEED_UNITS,
  type WindSpeedUnit,
} from '../constants';

/** 低于该阈值的浮点残差视为 0，避免 sin(180°) 产生的 ~1e-15 尾差 */
const EPS = 1e-9;

/** 单条跑道的风分量结果（已按所选单位换算） */
export interface WindComponents {
  /** 跑道两位编号（01–36，36 代表正北） */
  runwayDesignator: string;
  /** 跑道磁向（度） */
  heading: number;
  /** 归一化到 [-180, 180) 的风向 - 航向角（度） */
  angleDiff: number;
  /** 侧风分量，正为右侧风、负为左侧风 */
  crosswind: number;
  /** 顶风分量，正为顶风、负为顺风 */
  headwind: number;
  /** 侧风方向文案 */
  crossSide: 'left' | 'right' | 'calm';
  /** 是否为顺风 */
  isTailwind: boolean;
}

/** 侧风限制判定结果 */
export interface CrosswindLimitStatus {
  /** 侧风限制（按输入单位） */
  limit: number;
  /** 当前侧风绝对值（按输入单位） */
  crosswindAbs: number;
  /** 是否超出限制 */
  exceeded: boolean;
  /** 剩余可用侧风余量，超出时为负 */
  margin: number;
}

/** 完整计算结果，覆盖主跑道与反向跑道 */
export interface WindResult {
  /** 主跑道 */
  primary: WindComponents;
  /** 反向跑道 */
  reciprocal: WindComponents;
  /** 侧风限制判定，未启用时为 null */
  limitStatus: CrosswindLimitStatus | null;
}

/** 风速输入 */
export interface WindInput {
  /** 跑道磁向（度，0–359） */
  runwayHeading: number;
  /** 风向（度，0–359，指风的来向） */
  windDirection: number;
  /** 风速（按 unit 指定的单位填写） */
  windSpeed: number;
  /** 风速单位 */
  unit: WindSpeedUnit;
  /** 是否启用侧风限制 */
  limitEnabled?: boolean;
  /** 侧风限制（按 unit 指定的单位），启用时必填 */
  crosswindLimit?: number | null;
}

function snapZero(value: number): number {
  return Math.abs(value) < EPS ? 0 : value;
}

/** 把任意角度归一化到 [0, 360) */
export function normalizeAngle(degrees: number): number {
  if (!Number.isFinite(degrees)) {
    throw new Error('角度必须是有效数值');
  }
  return ((degrees % 360) + 360) % 360;
}

/**
 * 校验航向 / 风向输入，必须落在 [0, 359] 区间内
 *
 * @throws 非有限值或越界时抛出错误
 */
export function validateHeading(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${name}必须是有效数值`);
  }
  if (value < HEADING_RANGE.min || value > HEADING_RANGE.max) {
    throw new Error(`${name}必须在 ${HEADING_RANGE.min}–${HEADING_RANGE.max} 度之间`);
  }
}

/** 反向跑道航向：航向 +180° 后归一化 */
export function reciprocalHeading(heading: number): number {
  validateHeading(heading, '跑道航向');
  return normalizeAngle(heading + 180);
}

/**
 * 航向（0–359°）转两位跑道编号：四舍五入到最近 10° 再除 10，正北记为 36
 *
 * 359° 与 0° 一样指向正北，故结果为 "36" 而非 "00"。
 */
export function headingToRunwayDesignator(heading: number): string {
  validateHeading(heading, '跑道航向');
  const rounded = Math.round(heading / 10) % 36;
  return String(rounded === 0 ? 36 : rounded).padStart(2, '0');
}

/** 按单位倍率把风速换算为节（kt） */
export function toKnots(value: number, unit: WindSpeedUnit): number {
  if (!Number.isFinite(value)) {
    throw new Error('风速必须是有效数值');
  }
  const option = WIND_SPEED_UNITS.find((item) => item.unit === unit);
  if (!option) {
    throw new Error('不支持的风速单位');
  }
  return value * option.factor;
}

/** 节（kt）换算为千米每小时（km/h） */
export function knotsToKmh(knots: number): number {
  return knots * KMH_PER_KT;
}

/** 千米每小时（km/h）换算为节（kt） */
export function kmhToKnots(kmh: number): number {
  return kmh / KMH_PER_KT;
}

/** 节（kt）换算为米每秒（m/s） */
export function knotsToMs(knots: number): number {
  return knots * MS_PER_KT;
}

/** 米每秒（m/s）换算为节（kt） */
export function msToKnots(ms: number): number {
  return ms / MS_PER_KT;
}

/** 去掉浮点尾差，最多保留 6 位有效小数 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return String(parseFloat(value.toPrecision(8)));
}

/**
 * 计算单条跑道的风分量（内部实现，入 / 出参均为节）
 *
 * @param heading - 跑道磁向（度）
 * @param windDirection - 风向（度）
 * @param speedKt - 风速（kt）
 */
function computeComponents(heading: number, windDirection: number, speedKt: number): WindComponents {
  const diff = normalizeAngle(windDirection - heading);
  const signedDiff = diff > 180 ? diff - 360 : diff;
  const rad = (diff * Math.PI) / 180;
  const crosswind = snapZero(speedKt * Math.sin(rad));
  const headwind = snapZero(speedKt * Math.cos(rad));
  return {
    runwayDesignator: headingToRunwayDesignator(heading),
    heading,
    angleDiff: snapZero(signedDiff),
    crosswind,
    headwind,
    crossSide: crosswind === 0 ? 'calm' : crosswind > 0 ? 'right' : 'left',
    isTailwind: headwind < 0,
  };
}

/**
 * 计算主跑道与反向跑道的风分量，并可选判定侧风限制。
 *
 * 内部统一换算为节计算，返回值再换算回输入单位；侧风限制按同一单位比较。
 *
 * @throws 航向 / 风向越界、风速非正数、限制值非法时抛出错误
 */
export function evaluateWind(input: WindInput): WindResult {
  validateHeading(input.runwayHeading, '跑道航向');
  validateHeading(input.windDirection, '风向');
  if (!Number.isFinite(input.windSpeed) || input.windSpeed <= 0) {
    throw new Error('风速必须为大于 0 的数值');
  }

  const speedKt = toKnots(input.windSpeed, input.unit);
  const primaryKt = computeComponents(input.runwayHeading, input.windDirection, speedKt);
  const reciprocalKt = computeComponents(
    reciprocalHeading(input.runwayHeading),
    input.windDirection,
    speedKt,
  );

  const option = WIND_SPEED_UNITS.find((item) => item.unit === input.unit);
  const factor = option?.factor ?? 1;
  const toInputUnit = (valueKt: number): number => valueKt / factor;

  const convert = (item: WindComponents): WindComponents => ({
    ...item,
    crosswind: snapZero(toInputUnit(item.crosswind)),
    headwind: snapZero(toInputUnit(item.headwind)),
  });

  const primary = convert(primaryKt);
  const reciprocal = convert(reciprocalKt);

  let limitStatus: CrosswindLimitStatus | null = null;
  if (input.limitEnabled) {
    const limit = input.crosswindLimit;
    if (limit === null || limit === undefined || !Number.isFinite(limit) || limit <= 0) {
      throw new Error('侧风限制必须为大于 0 的数值，或关闭限制开关');
    }
    const crosswindAbs = Math.abs(primary.crosswind);
    limitStatus = {
      limit,
      crosswindAbs,
      exceeded: crosswindAbs > limit,
      margin: snapZero(limit - crosswindAbs),
    };
  }

  return { primary, reciprocal, limitStatus };
}
