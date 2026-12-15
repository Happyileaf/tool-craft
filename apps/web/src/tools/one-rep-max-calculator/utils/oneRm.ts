/**
 * 1RM（一次重复最大重量）估算纯函数
 *
 * 给定某次训练的实际重量 w 与完成次数 r，分别用 Epley、Brzycki、
 * Lombardi、Wathan 四个经验公式估算 1RM，并提供四公式均值。
 * 所有公式在 r=1 时统一回到输入重量 w；r>12 时结果仍可计算，
 * 但调用方应提示可信度下降。另含 kg/lb 换算与 50%–100% 训练表生成。
 */

import {
  AVERAGE_LABEL,
  FORMULA_METAS,
  KG_PER_POUND,
  POUND_PER_KG,
  RELIABLE_REPS_LIMIT,
  REPS_RANGE,
  SINGLE_REP,
  TRAINING_MAX_PERCENT,
  TRAINING_MIN_PERCENT,
  TRAINING_PERCENT_STEP,
  TRAINING_TABLE,
  WEIGHT_RANGE,
  type FormulaKey,
  type WeightUnit,
} from '../constants';

/** 单个公式的 1RM 估算结果 */
export interface FormulaResult {
  /** 公式键 */
  key: FormulaKey;
  /** 展示名 */
  label: string;
  /** 估算的 1RM（与输入重量同单位） */
  oneRm: number;
  /** 相对实际重量的提升百分比 */
  ratioPercent: number;
}

/** 完整 1RM 估算结果 */
export interface OneRmResult {
  /** 输入重量 */
  weight: number;
  /** 输入次数 */
  reps: number;
  /** 四个独立公式 + 均值，共 5 条 */
  formulas: FormulaResult[];
  /** 均值公式结果（formulas 中 key 为 average 的同一条，便于直接取用） */
  average: FormulaResult;
  /** reps 超过可靠区间（>12）时为 true，UI 应给出可信度警告 */
  lowConfidence: boolean;
}

/** 训练表一行 */
export interface TrainingRow {
  /** 占 1RM 的百分比（50–100） */
  percent: number;
  /** 该百分比对应的训练重量（与 1RM 同单位） */
  weight: number;
  /** 建议重复次数文本 */
  suggestedReps: string;
  /** 训练目标 */
  goal: string;
}

/**
 * 校验重量与次数
 *
 * @param weight - 训练重量（任意质量单位，需为有限正数）
 * @param reps - 完成次数（正整数）
 * @throws 重量非有限正数 / 超出范围，或次数非正整数 / 超出范围时抛出错误
 */
export function validateInput(weight: number, reps: number): void {
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new Error('重量必须为大于 0 的数值');
  }
  if (weight < WEIGHT_RANGE.min || weight > WEIGHT_RANGE.max) {
    throw new Error(`重量超出合理范围（${WEIGHT_RANGE.min}–${WEIGHT_RANGE.max}）`);
  }
  if (!Number.isInteger(reps) || reps <= 0) {
    throw new Error('次数必须为正整数');
  }
  if (reps < REPS_RANGE.min || reps > REPS_RANGE.max) {
    throw new Error(`次数超出合理范围（${REPS_RANGE.min}–${REPS_RANGE.max}）`);
  }
}

/**
 * Epley 公式：1RM = w × (1 + r / 30)
 *
 * @param weight - 训练重量
 * @param reps - 完成次数
 * @returns 估算 1RM
 */
export function epley(weight: number, reps: number): number {
  validateInput(weight, reps);
  if (reps === SINGLE_REP) {
    return weight;
  }
  return weight * (1 + reps / 30);
}

/**
 * Brzycki 公式：1RM = w × 36 / (37 − r)
 *
 * @param weight - 训练重量
 * @param reps - 完成次数
 * @returns 估算 1RM
 */
export function brzycki(weight: number, reps: number): number {
  validateInput(weight, reps);
  if (reps === SINGLE_REP) {
    return weight;
  }
  return (weight * 36) / (37 - reps);
}

/**
 * Lombardi 公式：1RM = w × r^0.10
 *
 * @param weight - 训练重量
 * @param reps - 完成次数
 * @returns 估算 1RM
 */
export function lombardi(weight: number, reps: number): number {
  validateInput(weight, reps);
  if (reps === SINGLE_REP) {
    return weight;
  }
  return weight * Math.pow(reps, 0.1);
}

/**
 * Wathan 公式：1RM = 100 × w / (52.2 + 41.9 × e^(−0.055r))
 *
 * @param weight - 训练重量
 * @param reps - 完成次数
 * @returns 估算 1RM
 */
export function wathan(weight: number, reps: number): number {
  validateInput(weight, reps);
  if (reps === SINGLE_REP) {
    return weight;
  }
  return (100 * weight) / (52.2 + 41.9 * Math.exp(-0.055 * reps));
}

/** 四个独立公式的计算函数，顺序与 FORMULA_METAS 对齐 */
const FORMULA_FNS: Record<Exclude<FormulaKey, 'average'>, (w: number, r: number) => number> = {
  epley,
  brzycki,
  lombardi,
  wathan,
};

/**
 * 计算完整 1RM 估算结果（四公式 + 均值 + 可信度标记）
 *
 * @param weight - 训练重量
 * @param reps - 完成次数
 * @returns 各公式 1RM、均值与低可信度标记
 */
export function estimateOneRm(weight: number, reps: number): OneRmResult {
  validateInput(weight, reps);

  const formulaResults: FormulaResult[] = FORMULA_METAS.map((meta) => {
    const oneRm = FORMULA_FNS[meta.key](weight, reps);
    return {
      key: meta.key,
      label: meta.label,
      oneRm,
      ratioPercent: ((oneRm - weight) / weight) * 100,
    };
  });

  const averageValue =
    formulaResults.reduce((sum, item) => sum + item.oneRm, 0) / formulaResults.length;
  const average: FormulaResult = {
    key: 'average',
    label: AVERAGE_LABEL,
    oneRm: averageValue,
    ratioPercent: ((averageValue - weight) / weight) * 100,
  };

  return {
    weight,
    reps,
    formulas: [...formulaResults, average],
    average,
    lowConfidence: reps > RELIABLE_REPS_LIMIT,
  };
}

/**
 * 磅换算为千克
 *
 * @param pounds - 重量（磅）
 * @returns 重量（千克）
 */
export function poundsToKg(pounds: number): number {
  if (!Number.isFinite(pounds) || pounds <= 0) {
    throw new Error('重量必须为大于 0 的数值（磅）');
  }
  return pounds * KG_PER_POUND;
}

/**
 * 千克换算为磅
 *
 * @param kilograms - 重量（千克）
 * @returns 重量（磅）
 */
export function kgToPounds(kilograms: number): number {
  if (!Number.isFinite(kilograms) || kilograms <= 0) {
    throw new Error('重量必须为大于 0 的数值（千克）');
  }
  return kilograms * POUND_PER_KG;
}

/**
 * 按目标单位换算重量（同单位时原样返回）
 *
 * @param value - 输入重量
 * @param from - 输入单位
 * @param to - 目标单位
 * @returns 目标单位下的重量
 */
export function convertWeight(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) {
    return value;
  }
  return from === 'kg' ? kgToPounds(value) : poundsToKg(value);
}

/**
 * 依据均值 1RM 生成 50%–100% 每 5% 一档的训练表（共 11 档）
 *
 * @param oneRm - 估算 1RM（取均值）
 * @returns 按百分比从高到低排列的训练表行
 */
export function buildTrainingTable(oneRm: number): TrainingRow[] {
  if (!Number.isFinite(oneRm) || oneRm <= 0) {
    throw new Error('1RM 必须为大于 0 的数值');
  }
  return TRAINING_TABLE.map((meta) => ({
    percent: meta.percent,
    weight: (oneRm * meta.percent) / 100,
    suggestedReps: meta.suggestedReps,
    goal: meta.goal,
  }));
}

/**
 * 生成训练表百分比序列（50、55 … 100，升序）
 *
 * @returns 11 个百分比数值
 */
export function trainingPercents(): number[] {
  const percents: number[] = [];
  for (let p = TRAINING_MIN_PERCENT; p <= TRAINING_MAX_PERCENT; p += TRAINING_PERCENT_STEP) {
    percents.push(p);
  }
  return percents;
}

/**
 * 重量四舍五入到指定小数位（默认 1 位），用于界面展示
 *
 * @param value - 原始重量
 * @param digits - 小数位数
 * @returns 四舍五入后的重量
 */
export function roundWeight(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * 生成可复制的纯文本结果摘要
 *
 * @param result - 1RM 估算结果
 * @param unit - 重量单位
 * @returns 多行文本
 */
export function buildResultText(result: OneRmResult, unit: WeightUnit): string {
  const lines = [
    `1RM 估算：${roundWeight(result.weight)} ${unit} × ${result.reps} 次`,
    ...result.formulas.map(
      (item) => `${item.label}：${roundWeight(item.oneRm)} ${unit}（+${item.ratioPercent.toFixed(1)}%）`,
    ),
  ];
  if (result.lowConfidence) {
    lines.push(`注意：次数 > ${RELIABLE_REPS_LIMIT}，估算可信度较低，建议用更低次数复测`);
  }
  return lines.join('\n');
}
