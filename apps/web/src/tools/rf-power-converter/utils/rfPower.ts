/**
 * 射频功率换算纯函数模块：在 dBm / dBW / mW / W 四种绝对功率量纲之间互转，
 * 并支持以 dB 表示的增益 / 衰减级联加减。
 *
 * 全部为确定性纯函数，不依赖浏览器 API，便于单测覆盖。
 * 参考锚点：0 dBm = 1 mW；30 dBm = 0 dBW = 1 W。
 */

/** 绝对功率单位 */
export type PowerUnit = 'dBm' | 'dBW' | 'mW' | 'W';

/** 单位元数据：中文名、英文名、是否为对数（dB 系）量纲 */
export interface UnitMeta {
  /** 单位标识 */
  unit: PowerUnit;
  /** 中文名称 */
  label: string;
  /** 是否为对数量纲（dBm / dBW），否则为线性功率（mW / W） */
  isLogarithmic: boolean;
}

/** 四种功率单位的展示元数据，顺序即结果表格列顺序 */
export const POWER_UNITS: ReadonlyArray<UnitMeta> = [
  { unit: 'dBm', label: 'dBm（毫瓦分贝）', isLogarithmic: true },
  { unit: 'dBW', label: 'dBW（瓦分贝）', isLogarithmic: true },
  { unit: 'mW', label: 'mW（毫瓦）', isLogarithmic: false },
  { unit: 'W', label: 'W（瓦）', isLogarithmic: false },
];

/** 完整换算结果，键为单位，值为对应数值 */
export type PowerValues = Record<PowerUnit, number>;

/** 换算返回结构，携带可读错误信息 */
export interface PowerConversion {
  /** 四种单位下的数值；输入非法时各值为 0 */
  values: PowerValues;
  /** 阻断性错误描述 */
  errors: string[];
}

/**
 * 解析用户输入的数值文本，允许前后空白；空串或非有限数返回 null。
 *
 * @param raw - 用户原始输入
 * @returns 解析出的有限数值；非法返回 null
 */
export function parseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/**
 * 将任意单位的绝对功率读数统一换算为线性毫瓦（mW）。
 * 线性单位要求功率严格为正；对数单位（dBm / dBW）接受任意有限数。
 *
 * @param value - 输入数值
 * @param unit - 输入单位
 * @returns 对应的毫瓦数；输入非法时返回 null
 */
export function toMilliwatts(value: number, unit: PowerUnit): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  switch (unit) {
    case 'dBm':
      return 10 ** (value / 10);
    case 'dBW':
      // dBW + 30 = dBm，再转线性毫瓦
      return 10 ** ((value + 30) / 10);
    case 'mW':
      return value > 0 ? value : null;
    case 'W':
      return value > 0 ? value * 1000 : null;
    default:
      return null;
  }
}

/**
 * 由线性毫瓦反推指定单位下的读数。
 *
 * @param milliwatts - 线性毫瓦功率（必须为正）
 * @param unit - 目标单位
 * @returns 目标单位数值
 */
export function fromMilliwatts(milliwatts: number, unit: PowerUnit): number {
  switch (unit) {
    case 'mW':
      return milliwatts;
    case 'W':
      return milliwatts / 1000;
    case 'dBm':
      return 10 * Math.log10(milliwatts);
    case 'dBW':
      // dBW = dBm - 30
      return 10 * Math.log10(milliwatts) - 30;
    default:
      return Number.NaN;
  }
}

/**
 * 执行四单位完整换算。
 *
 * @param value - 输入数值
 * @param unit - 输入单位
 * @returns 四单位数值与错误信息
 */
export function convertPower(value: number, unit: PowerUnit): PowerConversion {
  const milliwatts = toMilliwatts(value, unit);
  if (milliwatts === null) {
    return {
      values: { dBm: 0, dBW: 0, mW: 0, W: 0 },
      errors: [
        unit === 'mW' || unit === 'W'
          ? `线性功率必须为大于 0 的有限数，当前 ${unit} 输入为 ${value}`
          : `请输入有限数值，当前为 ${value}`,
      ],
    };
  }
  return {
    values: {
      dBm: fromMilliwatts(milliwatts, 'dBm'),
      dBW: fromMilliwatts(milliwatts, 'dBW'),
      mW: fromMilliwatts(milliwatts, 'mW'),
      W: fromMilliwatts(milliwatts, 'W'),
    },
    errors: [],
  };
}

/**
 * 在 dBm 绝对功率上叠加一级增益或衰减（dB 直接代数相加）。
 * 正数表示增益，负数表示衰减。
 *
 * @param dbm - 输入功率（dBm）
 * @param db - 本级增益（+）或衰减（−），单位 dB
 * @returns 级联后的功率（dBm）
 */
export function applyGainLoss(dbm: number, db: number): number {
  return dbm + db;
}

/**
 * 计算多级级联后的输出功率。
 *
 * @param initialDbm - 起始输入功率（dBm）
 * @param stepsDb - 每一级的 dB 值数组，增益为正、衰减为负
 * @returns 逐级相加后的末级输出功率（dBm）
 */
export function cascade(initialDbm: number, stepsDb: ReadonlyArray<number>): number {
  return stepsDb.reduce((acc, step) => acc + step, initialDbm);
}

/**
 * 级联单步结果，用于 UI 逐级展示。
 */
export interface CascadeStage {
  /** 级序号（从 1 开始） */
  index: number;
  /** 本级增益 / 衰减（dB） */
  db: number;
  /** 本级之后的累计功率（dBm） */
  cumulativeDbm: number;
  /** 本级之后的线性毫瓦 */
  milliwatts: number;
}

/**
 * 生成逐级级联明细，起始功率与每一级 dB 都必须有限。
 *
 * @param initialDbm - 起始输入功率（dBm）
 * @param stepsDb - 各级 dB 值
 * @returns 逐级明细；含非有限输入时返回 null
 */
export function buildCascadeStages(
  initialDbm: number,
  stepsDb: ReadonlyArray<number>,
): CascadeStage[] | null {
  if (!Number.isFinite(initialDbm) || stepsDb.some((step) => !Number.isFinite(step))) {
    return null;
  }
  let cumulative = initialDbm;
  return stepsDb.map((db, i) => {
    cumulative = applyGainLoss(cumulative, db);
    return {
      index: i + 1,
      db,
      cumulativeDbm: cumulative,
      milliwatts: fromMilliwatts(10 ** (cumulative / 10), 'mW'),
    };
  });
}

/** 默认样例输入：常见的 20 dBm（100 mW）发射功率 */
export const DEFAULT_POWER_INPUT = '20';
/** 默认样例单位 */
export const DEFAULT_POWER_UNIT: PowerUnit = 'dBm';
/** 默认级联样例：+10 dB 放大后经 −3 dB 线缆衰减 */
export const DEFAULT_CASCADE_STEPS: ReadonlyArray<number> = [10, -3];
