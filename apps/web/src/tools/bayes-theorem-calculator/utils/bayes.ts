/**
 * 贝叶斯定理概率更新核心：纯函数实现，不依赖 DOM / React，可直接在 Node 测试环境运行。
 *
 * 单假设模式：由先验 P(H)、真阳率 P(E|H)、假阳率 P(E|¬H) 经全概率公式
 * 求证据 P(E)，再更新后验 P(H|E) 与 P(H|¬E)；
 * 多假设模式：对互斥且穷尽的假设 H1…Hn 做归一化后验并支持多假设对比。
 */

/** 概率合法区间的容差（允许浮点微小越界） */
const EPS = 1e-12;

/** 单假设贝叶斯更新输入 */
export interface SingleHypothesisInput {
  /** 先验 P(H)，取值 [0,1] */
  prior: number;
  /** 真阳率（似然）P(E|H)，取值 [0,1] */
  truePositive: number;
  /** 假阳率 P(E|¬H)，取值 [0,1] */
  falsePositive: number;
}

/** 单假设贝叶斯更新结果 */
export interface SingleHypothesisResult {
  /** 先验 P(H) */
  prior: number;
  /** 全概率展开得到的证据概率 P(E) */
  evidence: number;
  /** 证据出现时的后验 P(H|E) */
  posteriorGivenEvidence: number;
  /** 证据不出现时的后验 P(H|¬E) */
  posteriorGivenNoEvidence: number;
  /** 后验相对先验的绝对变化量 P(H|E) − P(H) */
  updateShift: number;
  /** 似然比 P(E|H) / P(E|¬H)，假阳率为 0 时为 Infinity */
  likelihoodRatio: number;
}

/** 多假设模式中的单条假设 */
export interface BayesHypothesis {
  /** 假设标签，如 H1 / “患病” */
  label: string;
  /** 先验 P(Hi) */
  prior: number;
  /** 似然 P(E|Hi) */
  likelihood: number;
}

/** 多假设模式单条后验结果 */
export interface BayesPosteriorRow extends BayesHypothesis {
  /** 联合概率 P(E|Hi)·P(Hi)，归一化前的权重 */
  joint: number;
  /** 归一化后验 P(Hi|E) */
  posterior: number;
}

/** 多假设贝叶斯更新结果 */
export interface MultiHypothesisResult {
  /** 全概率证据 P(E)=Σ P(E|Hi)P(Hi) */
  evidence: number;
  /** 先验之和（归一化前） */
  priorSum: number;
  /** 各假设的联合、后验与对比行，按后验降序 */
  rows: BayesPosteriorRow[];
  /** 后验最大的假设标签 */
  topLabel: string;
}

/**
 * 校验概率是否为 [0,1] 内的有限实数
 *
 * @param value - 待校验概率
 * @param label - 字段名（错误定位用）
 */
export function assertProbability(value: number, label: string): void {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    throw new Error(`${label} 必须是有限实数，收到 ${String(value)}`);
  }
  if (value < -EPS || value > 1 + EPS) {
    throw new Error(`${label} 必须落在 [0, 1] 区间，收到 ${value}`);
  }
}

/**
 * 单假设贝叶斯更新
 *
 * @param input - 先验、真阳率与假阳率
 * @returns 证据概率、两种后验、变化量与似然比
 */
export function bayesSingle(input: SingleHypothesisInput): SingleHypothesisResult {
  const { prior, truePositive, falsePositive } = input;
  assertProbability(prior, '先验 P(H)');
  assertProbability(truePositive, '真阳率 P(E|H)');
  assertProbability(falsePositive, '假阳率 P(E|¬H)');

  const p = Math.min(1, Math.max(0, prior));
  const sensitivity = Math.min(1, Math.max(0, truePositive));
  const falseAlarm = Math.min(1, Math.max(0, falsePositive));

  // 全概率公式：P(E) = P(E|H)P(H) + P(E|¬H)P(¬H)
  const evidence = sensitivity * p + falseAlarm * (1 - p);
  if (evidence <= EPS) {
    throw new Error('证据概率 P(E)=0：真阳率与假阳率在先验下使证据不可能发生，无法定义 P(H|E)');
  }

  // P(¬E)
  const noEvidence = 1 - evidence;
  // P(H|E) = P(E|H)P(H) / P(E)
  const posteriorGivenEvidence = (sensitivity * p) / evidence;

  let posteriorGivenNoEvidence: number;
  if (noEvidence <= EPS) {
    // 证据必然发生时 P(¬E)=0，P(H|¬E) 无定义
    posteriorGivenNoEvidence = Number.NaN;
  } else {
    // P(H|¬E) = P(¬E|H)P(H) / P(¬E)，其中 P(¬E|H) = 1 − P(E|H)
    posteriorGivenNoEvidence = ((1 - sensitivity) * p) / noEvidence;
  }

  const likelihoodRatio =
    falseAlarm === 0 ? (sensitivity === 0 ? Number.NaN : Infinity) : sensitivity / falseAlarm;

  return {
    prior: p,
    evidence,
    posteriorGivenEvidence,
    posteriorGivenNoEvidence,
    updateShift: posteriorGivenEvidence - p,
    likelihoodRatio,
  };
}

/**
 * 多假设贝叶斯更新：先校验先验与似然，再按联合概率归一化
 *
 * @param hypotheses - 互斥且穷尽的假设集合（至少 2 条）
 * @returns 证据概率、先验之和与按后验降序的对比行
 */
export function bayesMulti(hypotheses: ReadonlyArray<BayesHypothesis>): MultiHypothesisResult {
  if (!Array.isArray(hypotheses) || hypotheses.length < 2) {
    throw new Error('多假设模式至少需要 2 条互斥假设');
  }

  const normalized: BayesHypothesis[] = hypotheses.map((item, index) => {
    const label = item.label.trim() || `H${index + 1}`;
    assertProbability(item.prior, `${label} 的先验 P(${label})`);
    assertProbability(item.likelihood, `${label} 的似然 P(E|${label})`);
    return {
      label,
      prior: Math.min(1, Math.max(0, item.prior)),
      likelihood: Math.min(1, Math.max(0, item.likelihood)),
    };
  });

  const priorSum = normalized.reduce((sum, item) => sum + item.prior, 0);
  if (priorSum <= EPS) {
    throw new Error('先验之和为 0：至少需要一条假设具有正先验');
  }
  if (Math.abs(priorSum - 1) > 1e-6) {
    throw new Error(`互斥且穷尽的假设先验之和必须为 1，当前为 ${priorSum}，请重新分配先验`);
  }

  const joints = normalized.map((item) => ({
    ...item,
    joint: item.likelihood * item.prior,
  }));
  const evidence = joints.reduce((sum, item) => sum + item.joint, 0);
  if (evidence <= EPS) {
    throw new Error('证据概率 P(E)=0：所有假设的似然均为 0，无法更新后验');
  }

  const rows: BayesPosteriorRow[] = joints
    .map((item) => ({ ...item, posterior: item.joint / evidence }))
    .sort((a, b) => b.posterior - a.posterior);

  return {
    evidence,
    priorSum,
    rows,
    topLabel: rows[0]!.label,
  };
}
