/**
 * 射频功率单位换算纯函数：dBm / dBW / W / mW 互转与级联增益/衰减计算
 *
 * 换算基准：
 * - dBm = 10·log10(P / 1mW)，dBW = 10·log10(P / 1W)，因此 dBW = dBm − 30
 * - 功率必须为正数；dB 值可取任意实数（对应小于 1 mW 的功率）
 */

/** 支持的功率单位 */
export type PowerUnit = 'dBm' | 'dBW' | 'W' | 'mW';

/** 单位标签（用于界面下拉与结果展示） */
export const UNIT_LABELS: Record<PowerUnit, string> = {
  dBm: 'dBm（相对 1 mW）',
  dBW: 'dBW（相对 1 W）',
  W: 'W（瓦）',
  mW: 'mW（毫瓦）',
};

/** 全部单位的稳定排列，供表格与下拉复用 */
export const ALL_UNITS: ReadonlyArray<PowerUnit> = ['dBm', 'dBW', 'W', 'mW'];

/** 解析结果：成功携带数值，失败携带错误信息 */
export interface ParseResult {
  value: number | null;
  error: string | null;
}

/** 级联中的一级网络：正数增益表示放大，负数表示衰减 */
export interface CascadeStage {
  /** 级名，仅用于结果对照 */
  name: string;
  /** 增益 dB（衰减填负值） */
  gainDb: number;
}

/** 级联计算结果 */
export interface CascadeResult {
  /** 总增益 dB（各段代数和） */
  totalGainDb: number;
  /** 级联后输出功率，单位与输入一致（线性单位换算后施加） */
  output: Record<PowerUnit, number>;
  /** 逐级累计增益与累计输出 dBm，便于定位每一级 */
  stages: Array<{ name: string; gainDb: number; cumulativeDb: number; outputDbm: number }>;
}

/** 0 dBm 对应的毫瓦数，作为 dBm↔线性功率的换算锚点 */
const MW_PER_DBM_ANCHOR = 1;
/** dBW 与 dBm 的固定偏移：0 dBW = 30 dBm */
const DBW_TO_DBM_OFFSET = 30;

/**
 * 解析用户输入的功率数值，拒绝空串、非法字符与 NaN/Infinity
 *
 * @param raw - 原始输入文本
 * @returns 解析结果
 */
export function parsePowerInput(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: null, error: '请输入功率数值' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return { value: null, error: '输入不是合法数字' };
  }
  return { value, error: null };
}

/**
 * 任意单位功率统一换算为 dBm（内部枢纽单位）
 *
 * @param value - 数值
 * @param unit - 输入单位
 * @returns 对应的 dBm 值
 */
export function toDbm(value: number, unit: PowerUnit): number {
  switch (unit) {
    case 'dBm':
      return value;
    case 'dBW':
      return value + DBW_TO_DBM_OFFSET;
    case 'W':
      return 10 * Math.log10((value * 1000) / MW_PER_DBM_ANCHOR);
    case 'mW':
      return 10 * Math.log10(value / MW_PER_DBM_ANCHOR);
    default: {
      const exhaustive: never = unit;
      throw new Error(`不支持的单位: ${String(exhaustive)}`);
    }
  }
}

/**
 * 由 dBm 换算到指定线性/对数单位
 *
 * @param dbm - dBm 数值
 * @param unit - 目标单位
 * @returns 目标单位下的功率值
 */
export function fromDbm(dbm: number, unit: PowerUnit): number {
  switch (unit) {
    case 'dBm':
      return dbm;
    case 'dBW':
      return dbm - DBW_TO_DBM_OFFSET;
    case 'W':
      return Math.pow(10, dbm / 10) / 1000;
    case 'mW':
      return Math.pow(10, dbm / 10);
    default: {
      const exhaustive: never = unit;
      throw new Error(`不支持的单位: ${String(exhaustive)}`);
    }
  }
}

/**
 * 线性单位（W/mW）输入的正数校验；dB 类单位允许任意实数
 *
 * @param value - 数值
 * @param unit - 单位
 * @returns 错误信息，合法时为 null
 */
export function validatePower(value: number, unit: PowerUnit): string | null {
  if ((unit === 'W' || unit === 'mW') && value <= 0) {
    return `${unit} 为线性功率单位，数值必须大于 0`;
  }
  return null;
}

/**
 * 一次性换算到全部四种单位
 *
 * @param value - 输入数值
 * @param unit - 输入单位
 * @returns 以各单位为键的功率值表
 */
export function convertAll(value: number, unit: PowerUnit): Record<PowerUnit, number> {
  const dbm = toDbm(value, unit);
  return {
    dBm: fromDbm(dbm, 'dBm'),
    dBW: fromDbm(dbm, 'dBW'),
    W: fromDbm(dbm, 'W'),
    mW: fromDbm(dbm, 'mW'),
  };
}

/**
 * 对 dBm 功率施加一段 dB 增益（衰减传负值）
 *
 * @param dbm - 输入功率 dBm
 * @param gainDb - 增益 dB
 * @returns 输出功率 dBm
 */
export function applyGainDb(dbm: number, gainDb: number): number {
  return dbm + gainDb;
}

/**
 * 级联网络计算：按顺序累加各段增益，输出每级累计值与最终四种单位功率
 *
 * @param inputValue - 输入功率数值
 * @param inputUnit - 输入功率单位
 * @param stages - 级联各级（增益 dB，衰减为负）
 * @returns 级联结果；空级列表时总增益为 0
 */
export function cascade(inputValue: number, inputUnit: PowerUnit, stages: ReadonlyArray<CascadeStage>): CascadeResult {
  const inputDbm = toDbm(inputValue, inputUnit);
  let cumulative = 0;
  const stageRows = stages.map((stage) => {
    cumulative += stage.gainDb;
    return {
      name: stage.name,
      gainDb: stage.gainDb,
      cumulativeDb: cumulative,
      outputDbm: inputDbm + cumulative,
    };
  });
  const outputDbm = inputDbm + cumulative;
  return {
    totalGainDb: cumulative,
    output: {
      dBm: fromDbm(outputDbm, 'dBm'),
      dBW: fromDbm(outputDbm, 'dBW'),
      W: fromDbm(outputDbm, 'W'),
      mW: fromDbm(outputDbm, 'mW'),
    },
    stages: stageRows,
  };
}

/** 界面默认输入：常见的 1 W 发射功率 */
export const DEFAULT_INPUT = '1';
export const DEFAULT_UNIT: PowerUnit = 'W';

/** 级联示例：功放 + 馈线损耗 + 发射天线增益 */
export const DEFAULT_STAGES: ReadonlyArray<CascadeStage> = [
  { name: '功放', gainDb: 20 },
  { name: '馈线损耗', gainDb: -3 },
  { name: '天线增益', gainDb: 12 },
];
