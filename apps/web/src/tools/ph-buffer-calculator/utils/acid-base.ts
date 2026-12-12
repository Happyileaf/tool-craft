/**
 * 25 ℃ 水溶液酸碱平衡核心：纯函数实现，不依赖 DOM / React，可直接在 Node 测试环境运行。
 *
 * 覆盖：强酸 / 强碱（含水的自电离修正）、弱酸 / 弱碱（一元二次平衡方程 + 近似式判定）、
 * 缓冲溶液 Henderson–Hasselbalch（含目标 pH 反向投料比）、等浓度滴定的当量点与当量点 pH。
 * 全部基于理想稀溶液、25 ℃、忽略活度系数假设；Kw = 1.0×10⁻¹⁴。
 */

/** 25 ℃ 水的离子积 Kw */
export const KW = 1e-14;

/** 弱酸近似式 c/Ka 阈值：≥500 时可用 [H⁺]≈√(Ka·c) */
export const APPROX_RATIO = 500;

/** 浓度合法下限（mol/L） */
const MIN_CONCENTRATION = 1e-12;

/** 溶液种类 */
export type SolutionKind =
  | 'strong-acid'
  | 'strong-base'
  | 'weak-acid'
  | 'weak-base'
  | 'buffer';

/** 通用 pH 计算结果 */
export interface PhResult {
  /** 氢离子浓度 [H⁺]（mol/L） */
  hPlus: number;
  /** 氢氧根浓度 [OH⁻]（mol/L） */
  ohMinus: number;
  /** pH = -log10[H⁺] */
  ph: number;
  /** pOH = 14 − pH */
  poh: number;
  /** 人类可读的求解说明（含方程展开与假设） */
  explanation: string;
  /** 是否采用了近似式（弱酸 / 弱碱场景） */
  usedApproximation: boolean;
}

/** 校验分析浓度为正有限值 */
function assertConcentration(value: number, label: string): void {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    throw new Error(`${label} 必须是有限实数，收到 ${String(value)}`);
  }
  if (value < MIN_CONCENTRATION || value > 20) {
    throw new Error(`${label} 必须落在 ${MIN_CONCENTRATION}–20 mol/L 的合理区间`);
  }
}

/** 由 [H⁺] 统一推导 pH / pOH / [OH⁻] */
function fromHydrogen(hPlus: number, explanation: string, usedApproximation = false): PhResult {
  const h = Math.max(hPlus, 0);
  const oh = KW / Math.max(h, Number.MIN_VALUE);
  return {
    hPlus: h,
    ohMinus: oh,
    ph: -Math.log10(Math.max(h, Number.MIN_VALUE)),
    poh: -Math.log10(Math.max(oh, Number.MIN_VALUE)),
    explanation,
    usedApproximation,
  };
}

/**
 * 强酸：完全电离。浓度较高时 [H⁺]≈c；极稀时求解电荷平衡
 * [H⁺]² − c·[H⁺] − Kw = 0 的正根，以纳入水的自电离。
 *
 * @param concentration - 强酸分析浓度 c（mol/L）
 */
export function strongAcidPh(concentration: number): PhResult {
  assertConcentration(concentration, '强酸浓度');
  // 正根：[H⁺] = (c + √(c² + 4Kw)) / 2
  const h = (concentration + Math.sqrt(concentration * concentration + 4 * KW)) / 2;
  const dilute = concentration <= 1e-7;
  const explanation = dilute
    ? `强酸完全电离，浓度 ≤1e-7 mol/L 时纳入水的自电离：解 [H⁺]²−c[H⁺]−Kw=0，得 [H⁺]=(${concentration.toExponential(2)}+√(c²+4Kw))/2`
    : `强酸完全电离，[H⁺]≈c=${concentration} mol/L（水的自电离修正已包含在精确解中）`;
  return fromHydrogen(h, explanation, false);
}

/**
 * 强碱：完全电离给出 [OH⁻]=c，极稀时解 [OH⁻]²−c[OH⁻]−Kw=0，再换算 [H⁺]。
 *
 * @param concentration - 强碱分析浓度 c（mol/L）
 */
export function strongBasePh(concentration: number): PhResult {
  assertConcentration(concentration, '强碱浓度');
  const oh = (concentration + Math.sqrt(concentration * concentration + 4 * KW)) / 2;
  const h = KW / oh;
  const dilute = concentration <= 1e-7;
  const explanation = dilute
    ? `强碱完全电离，极稀时纳入水的自电离：解 [OH⁻]²−c[OH⁻]−Kw=0，再由 [H⁺]=Kw/[OH⁻] 换算`
    : `强碱完全电离，[OH⁻]≈c=${concentration} mol/L，[H⁺]=Kw/[OH⁻]`;
  return fromHydrogen(h, explanation, false);
}

/**
 * 弱酸：HA ⇌ H⁺ + A⁻，Ka=x²/(c−x)，即 x²+Ka·x−Ka·c=0，
 * 取正根 x=[H⁺]；当 c/Ka≥500 时近似式 x≈√(Ka·c) 成立。
 *
 * @param ka - 酸电离常数 Ka（正数）
 * @param concentration - 弱酸分析浓度 c（mol/L）
 */
export function weakAcidPh(ka: number, concentration: number): PhResult {
  assertConcentration(concentration, '弱酸浓度');
  if (!(ka > 0) || !Number.isFinite(ka) || ka > 1) {
    throw new Error('弱酸 Ka 必须为 (0, 1] 内的有限正数（Ka>1 应按强酸处理）');
  }
  // 一元二次正根
  const exact = (-ka + Math.sqrt(ka * ka + 4 * ka * concentration)) / 2;
  const ratio = concentration / ka;
  const approximationValid = ratio >= APPROX_RATIO;
  const approx = Math.sqrt(ka * concentration);
  const explanation = approximationValid
    ? `弱酸平衡 Ka=x²/(c−x)；c/Ka=${ratio.toExponential(2)}≥500，近似式 [H⁺]≈√(Ka·c)=${approx.toExponential(3)} 成立，精确解与之接近`
    : `弱酸平衡 Ka=x²/(c−x)；c/Ka=${ratio.toExponential(2)}<500，近似式不成立，解二次方程 x²+Ka·x−Ka·c=0 取正根`;
  return fromHydrogen(exact, explanation, approximationValid);
}

/**
 * 弱碱：B + H₂O ⇌ BH⁺ + OH⁻，Kb=x²/(c−x)，先求 [OH⁻] 再换算 [H⁺]。
 *
 * @param kb - 碱电离常数 Kb（正数）
 * @param concentration - 弱碱分析浓度 c（mol/L）
 */
export function weakBasePh(kb: number, concentration: number): PhResult {
  assertConcentration(concentration, '弱碱浓度');
  if (!(kb > 0) || !Number.isFinite(kb) || kb > 1) {
    throw new Error('弱碱 Kb 必须为 (0, 1] 内的有限正数（Kb>1 应按强碱处理）');
  }
  const oh = (-kb + Math.sqrt(kb * kb + 4 * kb * concentration)) / 2;
  const h = KW / oh;
  const ratio = concentration / kb;
  const approximationValid = ratio >= APPROX_RATIO;
  const explanation = approximationValid
    ? `弱碱平衡 Kb=x²/(c−x)；c/Kb=${ratio.toExponential(2)}≥500，[OH⁻]≈√(Kb·c) 成立，再由 [H⁺]=Kw/[OH⁻] 换算`
    : `弱碱平衡 Kb=x²/(c−x)；c/Kb=${ratio.toExponential(2)}<500，解二次方程求 [OH⁻] 正根后换算 [H⁺]`;
  return fromHydrogen(h, explanation, approximationValid);
}

/** pKa 与 Ka 互转 */
export function pKaToKa(pKa: number): number {
  return 10 ** -pKa;
}
export function kaToPKa(ka: number): number {
  if (!(ka > 0)) {
    throw new Error('Ka 必须为正数');
  }
  return -Math.log10(ka);
}

/** 缓冲溶液输入 */
export interface BufferInput {
  /** 弱酸的 pKa */
  pKa: number;
  /** 共轭碱（A⁻）分析浓度（mol/L） */
  baseConcentration: number;
  /** 弱酸（HA）分析浓度（mol/L） */
  acidConcentration: number;
}

/**
 * 缓冲溶液 Henderson–Hasselbalch：pH = pKa + log10([A⁻]/[HA])
 *
 * @param input - pKa 与共轭酸碱对浓度
 */
export function bufferPh(input: BufferInput): PhResult {
  const { pKa, baseConcentration, acidConcentration } = input;
  assertConcentration(acidConcentration, '弱酸 [HA] 浓度');
  assertConcentration(baseConcentration, '共轭碱 [A⁻] 浓度');
  if (!Number.isFinite(pKa) || pKa < -2 || pKa > 16) {
    throw new Error('pKa 必须落在 −2 ～ 16 的合理区间');
  }
  const ratio = baseConcentration / acidConcentration;
  const ph = pKa + Math.log10(ratio);
  const h = 10 ** -ph;
  const explanation = `Henderson–Hasselbalch：pH=pKa+log([A⁻]/[HA])=${pKa}+log(${baseConcentration}/${acidConcentration})，缓冲有效区间约为 pKa±1`;
  return fromHydrogen(h, explanation, false);
}

/**
 * 反向投料比：给定目标 pH 与 pKa，求 [A⁻]/[HA] = 10^(pH−pKa)
 *
 * @param targetPh - 目标 pH
 * @param pKa - 弱酸 pKa
 * @returns 共轭碱 / 弱酸的摩尔浓度比
 */
export function bufferRatioForPh(targetPh: number, pKa: number): number {
  if (!Number.isFinite(targetPh) || targetPh < 0 || targetPh > 14) {
    throw new Error('目标 pH 必须落在 0–14 区间');
  }
  if (!Number.isFinite(pKa) || pKa < -2 || pKa > 16) {
    throw new Error('pKa 必须落在 −2 ～ 16 的合理区间');
  }
  return 10 ** (targetPh - pKa);
}

/** 滴定类型 */
export type TitrationKind = 'strong-acid-strong-base' | 'weak-acid-strong-base';

/** 滴定节点结果 */
export interface TitrationResult {
  /** 当量点所需滴定剂体积（mL） */
  equivalenceVolume: number;
  /** 当量点 pH */
  equivalencePh: number;
  /** 当量点的求解说明 */
  explanation: string;
}

/** 滴定输入（等浓度：分析物与滴定剂摩尔浓度相同） */
export interface TitrationInput {
  kind: TitrationKind;
  /** 被滴定分析物初始体积（mL） */
  analyteVolume: number;
  /** 分析物与滴定剂的共同摩尔浓度（mol/L） */
  concentration: number;
  /** 弱酸-强碱滴定需要弱酸 Ka */
  ka?: number;
}

/**
 * 等浓度滴定的当量点体积与当量点 pH
 *
 * @param input - 滴定类型、体积、浓度与（弱酸碱的）Ka
 */
export function equivalencePoint(input: TitrationInput): TitrationResult {
  const { kind, analyteVolume, concentration } = input;
  if (!(analyteVolume > 0) || !Number.isFinite(analyteVolume)) {
    throw new Error('分析物体积必须为正有限值（mL）');
  }
  assertConcentration(concentration, '滴定摩尔浓度');

  // 等浓度一元酸碱：当量点体积 = 分析物体积
  const equivalenceVolume = analyteVolume;

  if (kind === 'strong-acid-strong-base') {
    // 当量点恰好中和为中性盐溶液，pH=7
    return {
      equivalenceVolume,
      equivalencePh: 7,
      explanation:
        '强酸-强碱等浓度滴定，当量点 H⁺ 与 OH⁻ 恰好完全中和，溶液为中性盐，25 ℃ 下 pH=7',
    };
  }

  // 弱酸-强碱：当量点全部转化为共轭碱 A⁻，按弱碱水解求 pH
  const ka = input.ka;
  if (ka === undefined || !(ka > 0) || !Number.isFinite(ka)) {
    throw new Error('弱酸-强碱滴定必须提供弱酸 Ka（正数）');
  }
  const kb = KW / ka;
  // 当量点体积加倍，共轭碱分析浓度稀释为 c/2
  const conjugateConcentration = concentration / 2;
  const oh = (-kb + Math.sqrt(kb * kb + 4 * kb * conjugateConcentration)) / 2;
  const h = KW / oh;
  const ph = -Math.log10(Math.max(h, Number.MIN_VALUE));
  return {
    equivalenceVolume,
    equivalencePh: ph,
    explanation: `弱酸-强碱当量点全部生成共轭碱 A⁻，Kb=Kw/Ka=${kb.toExponential(2)}，体积加倍使 [A⁻]=c/2=${conjugateConcentration} mol/L，按弱碱水解解 [OH⁻] 后换算 pH（当量点呈碱性，pH>7）`,
  };
}
