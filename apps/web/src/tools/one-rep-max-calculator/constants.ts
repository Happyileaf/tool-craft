/**
 * 1RM（一次重复最大重量）估算器常量
 */

/** 1 磅（常衡制）对应的千克数 */
export const KG_PER_POUND = 0.45359237;

/** 1 千克对应的磅数（KG_PER_POUND 的倒数） */
export const POUND_PER_KG = 1 / KG_PER_POUND;

/** 重量单位键 */
export type WeightUnit = 'kg' | 'lb';

/** 1RM 公式键 */
export type FormulaKey = 'epley' | 'brzycki' | 'lombardi' | 'wathan' | 'average';

/** 公式元数据 */
export interface FormulaMeta {
  /** 公式键 */
  key: Exclude<FormulaKey, 'average'>;
  /** 中文名 */
  label: string;
  /** 以重量 w、次数 r 表达的公式文本 */
  expression: string;
  /** 适用区间说明 */
  note: string;
}

/** 四个独立公式的元数据（均值由四个公式结果平均得到） */
export const FORMULA_METAS: FormulaMeta[] = [
  {
    key: 'epley',
    label: 'Epley',
    expression: 'w × (1 + r / 30)',
    note: '最常用的通用估算，高次数区间同样适用',
  },
  {
    key: 'brzycki',
    label: 'Brzycki',
    expression: 'w × 36 / (37 − r)',
    note: '力量举场景常见，低次数（≤10）精度较好',
  },
  {
    key: 'lombardi',
    label: 'Lombardi',
    expression: 'w × r^0.10',
    note: '幂函数经验式，整体估值偏保守',
  },
  {
    key: 'wathan',
    label: 'Wathan',
    expression: '100 × w / (52.2 + 41.9 × e^(−0.055r))',
    note: '指数曲线拟合，各次数区间表现均衡',
  },
];

/** 均值结果的展示名 */
export const AVERAGE_LABEL = '四公式均值';

/** reps 超过该值仍可计算，但给出可信度警告 */
export const RELIABLE_REPS_LIMIT = 12;

/** reps=1 时所有公式直接回到输入重量 */
export const SINGLE_REP = 1;

/** 训练表百分比下限（占 1RM） */
export const TRAINING_MIN_PERCENT = 50;

/** 训练表百分比上限（占 1RM） */
export const TRAINING_MAX_PERCENT = 100;

/** 训练表百分比步长 */
export const TRAINING_PERCENT_STEP = 5;

/** 训练表一行的元数据 */
export interface TrainingRowMeta {
  /** 占 1RM 的百分比，如 100 表示 100% */
  percent: number;
  /** 建议重复次数（区间） */
  suggestedReps: string;
  /** 训练目标 */
  goal: string;
}

/**
 * 50%–100% 每 5% 一档的训练表元数据，共 11 档。
 * 建议次数与目标参考经典百分比训练法（力量 / 爆发力 / 肌肥大 / 肌耐力）。
 */
export const TRAINING_TABLE: TrainingRowMeta[] = [
  { percent: 100, suggestedReps: '1', goal: '极限力量测试（1RM）' },
  { percent: 95, suggestedReps: '1–2', goal: '最大力量' },
  { percent: 90, suggestedReps: '2–4', goal: '最大力量 / 力量举备赛' },
  { percent: 85, suggestedReps: '4–6', goal: '力量与肌肉协同增长' },
  { percent: 80, suggestedReps: '5–8', goal: '肌肥大（力量主导）' },
  { percent: 75, suggestedReps: '8–10', goal: '肌肥大（增肌主区间）' },
  { percent: 70, suggestedReps: '10–12', goal: '肌肥大 / 肌耐力过渡' },
  { percent: 65, suggestedReps: '12–15', goal: '肌耐力 / 容量积累' },
  { percent: 60, suggestedReps: '15–20', goal: '肌耐力 / 技术与热身' },
  { percent: 55, suggestedReps: '20–25', goal: '肌耐力 / 热身组' },
  { percent: 50, suggestedReps: '≥25', goal: '热身 / 恢复与技术巩固' },
];

/** 合理重量范围（与单位无关，用于输入校验） */
export const WEIGHT_RANGE = { min: 0.1, max: 2000 } as const;

/** 合理 reps 范围（正整数，上限仅用于输入校验，超过 12 给警告） */
export const REPS_RANGE = { min: 1, max: 100 } as const;

/** 默认重量（千克） */
export const DEFAULT_WEIGHT = 100;

/** 默认次数 */
export const DEFAULT_REPS = 10;

/** 重量输入步长 */
export const WEIGHT_STEP = 2.5;

/** 次数输入步长 */
export const REPS_STEP = 1;

/** 示例预设（重量与单位成对给出） */
export interface OneRmPreset {
  /** 预设名 */
  name: string;
  /** 训练重量 */
  weight: number;
  /** 重量单位 */
  unit: WeightUnit;
  /** 完成次数 */
  reps: number;
}

/** 一键填充示例 */
export const ONE_RM_PRESETS: OneRmPreset[] = [
  { name: '卧推 100kg × 10', weight: 100, unit: 'kg', reps: 10 },
  { name: '深蹲 140kg × 5', weight: 140, unit: 'kg', reps: 5 },
  { name: '硬拉 180kg × 3', weight: 180, unit: 'kg', reps: 3 },
  { name: '高翻 185lb × 8', weight: 185, unit: 'lb', reps: 8 },
];
