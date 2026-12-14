/**
 * 无量纲比率单位换算纯函数集合，不依赖 DOM 与 React；
 * 所有单位以其对应的比率小数（10 的幂次）为换算枢纽
 */
import { MAX_DISPLAY_DECIMALS, RATIO_UNITS, type RatioUnit } from '../constants';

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

/**
 * 按单位 key 查找单位定义
 *
 * @param key - 单位标识
 * @returns 单位定义；未命中时返回 undefined
 */
export function findUnit(key: string): RatioUnit | undefined {
  return RATIO_UNITS.find((unit) => unit.key === key);
}

/**
 * 把「数值 + 单位」归一化为无量纲比率小数：value × factor
 *
 * @param value - 输入数值
 * @param unitKey - 输入单位 key
 * @returns 比率小数；单位未知时返回 null
 */
export function toRatio(value: number, unitKey: string): number | null {
  const unit = findUnit(unitKey);
  if (!unit) {
    return null;
  }
  return value * unit.factor;
}

/**
 * 把无量纲比率小数换算为指定单位下的数值：ratio / factor
 *
 * @param ratio - 比率小数
 * @param targetKey - 目标单位 key
 * @returns 目标单位数值；单位未知时返回 null
 */
export function fromRatio(ratio: number, targetKey: string): number | null {
  const unit = findUnit(targetKey);
  if (!unit) {
    return null;
  }
  return ratio / unit.factor;
}

/**
 * 一次输入给出全部单位的对照数值
 *
 * @param value - 输入数值
 * @param unitKey - 输入单位 key
 * @returns 与 RATIO_UNITS 同序的换算结果；单位未知时返回 null
 */
export function convertToAll(
  value: number,
  unitKey: string,
): { key: string; label: string; symbol: string; value: number }[] | null {
  const ratio = toRatio(value, unitKey);
  if (ratio === null) {
    return null;
  }
  return RATIO_UNITS.map((unit) => ({
    key: unit.key,
    label: unit.label,
    symbol: unit.symbol,
    value: ratio / unit.factor,
  }));
}

/**
 * 给定总量与比率，求对应组分的量（质量或体积同量纲）：total × ratio
 *
 * @param total - 总量（如 1 kg 溶液）
 * @param ratio - 无量纲比率小数（如 250 ppm = 250e-6）
 * @returns 组分量；任一输入非有限或总量为负时返回 null
 */
export function componentAmount(total: number, ratio: number): number | null {
  if (!Number.isFinite(total) || !Number.isFinite(ratio) || total < 0) {
    return null;
  }
  return total * ratio;
}

/**
 * 将数值格式化为至多 MAX_DISPLAY_DECIMALS 位有效小数并去除尾随 0 的展示文本；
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
