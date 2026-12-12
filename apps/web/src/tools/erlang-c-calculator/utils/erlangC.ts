/**
 * Erlang C 呼叫中心坐席与服务水平计算纯函数模块（M/M/c 排队模型）。
 *
 * 输入：统计周期内来话量 N、平均处理时长 AHT（秒）、统计周期（秒）、坐席数 n。
 * 业务强度（话务量）u = N · AHT / period（单位 Erlang），每坐席负载 a = u / n。
 *
 * 等待概率（Pw，即呼叫到达需排队的概率）：
 *   先以稳定递推求 Erlang B 阻塞概率 B(n, u)，再用
 *   Pw = (n·B) / (n − u + u·B)   （要求 n > u，否则系统不稳定）。
 *
 * 派生指标：
 *   平均等待速度 ASA = Pw · AHT / (n − u)
 *   目标时限 t 内接通的服务水平 SL = 1 − Pw · exp(−(n − u) · t / AHT)
 *   占用率 = u / n（剔除排队效应后的坐席繁忙比例）
 *
 * 所有函数均为确定性纯函数，不依赖浏览器 API。
 */

/** 默认统计周期：30 分钟（秒） */
export const DEFAULT_PERIOD_SECONDS = 1800;

/** 默认服务水平目标时限：20 秒 */
export const DEFAULT_TARGET_ANSWER_SECONDS = 20;

/** 默认 shrinkage（线务损耗）比例：30% */
export const DEFAULT_SHRINKAGE = 0.3;

/** 坐席反算时允许的最大坐席数上限，避免无界搜索 */
const MAX_AGENTS_SEARCH = 100000;

/** 统一诊断容器 */
export interface Diagnostics {
  errors: string[];
  warnings: string[];
}

/** 正向计算（已知坐席数）结果 */
export interface ErlangCResult extends Diagnostics {
  /** 业务强度 u（Erlang） */
  intensity: number | null;
  /** 每坐席负载 a = u / n */
  perAgentLoad: number | null;
  /** 等待概率 Pw（0–1） */
  waitProbability: number | null;
  /** 即时接通率 1 − Pw（0–1） */
  immediateAnswer: number | null;
  /** 平均等待速度 ASA（秒） */
  averageSpeedOfAnswer: number | null;
  /** 目标时限内接通的服务水平（0–1） */
  serviceLevel: number | null;
  /** 占用率（0–1） */
  occupancy: number | null;
}

/** 反算（求坐席数）结果 */
export interface RequiredAgentsResult extends Diagnostics {
  /** 满足目标服务水平所需的最少在线坐席数 */
  agents: number | null;
  /** 该坐席数下的实际服务水平 */
  serviceLevel: number | null;
  /** 该坐席数下的等待概率 */
  waitProbability: number | null;
  /** 该坐席数下的占用率 */
  occupancy: number | null;
  /** 计入 shrinkage 后的排班建议坐席数（向上取整） */
  scheduledAgents: number | null;
}

/** 灵敏度对照表单行 */
export interface AgentTableRow {
  agents: number;
  waitProbability: number;
  serviceLevel: number;
  occupancy: number;
  averageSpeedOfAnswer: number;
}

export interface AgentTableResult extends Diagnostics {
  rows: AgentTableRow[];
}

/** Erlang C 输入参数 */
export interface ErlangCInputs {
  calls: number;
  ahtSeconds: number;
  agents: number;
  periodSeconds?: number;
  targetAnswerSeconds?: number;
}

/**
 * 稳定递推计算 Erlang B 阻塞概率 B(n, u)，避免大坐席数下阶乘溢出。
 * B_0 = 1；B_k = u·B_{k-1} / (k + u·B_{k-1})。
 */
function erlangB(servers: number, intensity: number): number {
  let b = 1;
  for (let k = 1; k <= servers; k += 1) {
    b = (intensity * b) / (k + intensity * b);
  }
  return b;
}

/** 由等待概率公式求 Pw；调用方需保证 agents > intensity */
function waitProbability(agents: number, intensity: number): number {
  const b = erlangB(agents, intensity);
  return (agents * b) / (agents - intensity + intensity * b);
}

/** 校验公共输入（来话量、AHT、周期、目标时限） */
function validateBase(
  calls: number,
  ahtSeconds: number,
  periodSeconds: number,
  targetAnswerSeconds: number,
): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(calls) || calls < 0) {
    errors.push('来话量必须是非负数值');
  }
  if (!Number.isFinite(ahtSeconds) || ahtSeconds <= 0) {
    errors.push('平均处理时长 AHT 必须是正数（秒）');
  }
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) {
    errors.push('统计周期必须是正数（秒）');
  }
  if (!Number.isFinite(targetAnswerSeconds) || targetAnswerSeconds < 0) {
    errors.push('服务水平目标时限必须是非负数值（秒）');
  }
  return errors;
}

const EMPTY_RESULT: ErlangCResult = {
  intensity: null,
  perAgentLoad: null,
  waitProbability: null,
  immediateAnswer: null,
  averageSpeedOfAnswer: null,
  serviceLevel: null,
  occupancy: null,
  errors: [],
  warnings: [],
};

/**
 * 正向计算：已知坐席数，求等待概率、ASA、服务水平与占用率。
 */
export function calculateErlangC(inputs: ErlangCInputs): ErlangCResult {
  const {
    calls,
    ahtSeconds,
    agents,
    periodSeconds = DEFAULT_PERIOD_SECONDS,
    targetAnswerSeconds = DEFAULT_TARGET_ANSWER_SECONDS,
  } = inputs;

  const errors = validateBase(calls, ahtSeconds, periodSeconds, targetAnswerSeconds);
  if (!Number.isFinite(agents) || agents <= 0 || !Number.isInteger(agents)) {
    errors.push('坐席数必须是正整数');
  }
  if (errors.length > 0) {
    return { ...EMPTY_RESULT, errors };
  }

  const intensity = (calls * ahtSeconds) / periodSeconds;
  const warnings: string[] = [];
  if (intensity === 0) {
    return {
      ...EMPTY_RESULT,
      intensity: 0,
      perAgentLoad: 0,
      waitProbability: 0,
      immediateAnswer: 1,
      averageSpeedOfAnswer: 0,
      serviceLevel: 1,
      occupancy: 0,
      warnings,
    };
  }
  if (agents <= intensity) {
    return {
      ...EMPTY_RESULT,
      intensity,
      errors: [`坐席数 ${agents} 不大于业务强度 ${intensity.toFixed(3)} Erlang，排队系统不稳定（来话处理能力不足，队列将无限增长）`],
    };
  }

  const pw = waitProbability(agents, intensity);
  const slack = agents - intensity;
  const asa = (pw * ahtSeconds) / slack;
  const serviceLevel = 1 - pw * Math.exp((-slack * targetAnswerSeconds) / ahtSeconds);
  const occupancy = intensity / agents;

  if (occupancy > 0.95) {
    warnings.push('占用率超过 95%，坐席长期高负荷，服务水平与员工体验均会恶化，建议扩容');
  }
  if (occupancy < 0.5 && calls > 0) {
    warnings.push('占用率低于 50%，坐席可能明显过剩，可评估优化排班');
  }

  return {
    intensity,
    perAgentLoad: intensity / agents,
    waitProbability: pw,
    immediateAnswer: 1 - pw,
    averageSpeedOfAnswer: asa,
    serviceLevel,
    occupancy,
    errors,
    warnings,
  };
}

/**
 * 反算：给定目标服务水平，求满足要求的最少在线坐席数，并计入 shrinkage 给排班建议。
 */
export function requiredAgents(params: {
  calls: number;
  ahtSeconds: number;
  targetServiceLevel: number;
  periodSeconds?: number;
  targetAnswerSeconds?: number;
  shrinkage?: number;
}): RequiredAgentsResult {
  const {
    calls,
    ahtSeconds,
    targetServiceLevel,
    periodSeconds = DEFAULT_PERIOD_SECONDS,
    targetAnswerSeconds = DEFAULT_TARGET_ANSWER_SECONDS,
    shrinkage = DEFAULT_SHRINKAGE,
  } = params;

  const errors = validateBase(calls, ahtSeconds, periodSeconds, targetAnswerSeconds);
  if (!Number.isFinite(targetServiceLevel) || targetServiceLevel <= 0 || targetServiceLevel > 1) {
    errors.push('目标服务水平必须在 0 与 1 之间（不含 0）');
  }
  if (!Number.isFinite(shrinkage) || shrinkage < 0 || shrinkage >= 1) {
    errors.push('shrinkage 损耗比例必须在 [0, 1) 之间');
  }
  if (errors.length > 0) {
    return {
      agents: null,
      serviceLevel: null,
      waitProbability: null,
      occupancy: null,
      scheduledAgents: null,
      errors,
      warnings: [],
    };
  }

  const intensity = (calls * ahtSeconds) / periodSeconds;
  // 稳定前提：坐席数必须严格大于业务强度，从 floor(u)+1 起搜
  let agents = Math.max(1, Math.floor(intensity) + 1);
  let result = calculateErlangC({ calls, ahtSeconds, agents, periodSeconds, targetAnswerSeconds });

  while (
    agents < MAX_AGENTS_SEARCH &&
    (result.serviceLevel === null || result.serviceLevel < targetServiceLevel)
  ) {
    agents += 1;
    result = calculateErlangC({ calls, ahtSeconds, agents, periodSeconds, targetAnswerSeconds });
  }

  if (result.serviceLevel === null || result.serviceLevel < targetServiceLevel) {
    return {
      agents: null,
      serviceLevel: null,
      waitProbability: null,
      occupancy: null,
      scheduledAgents: null,
      errors: [`在 ${MAX_AGENTS_SEARCH} 坐席内无法达到目标服务水平，请检查输入量级`],
      warnings: [],
    };
  }

  const scheduledAgents = Math.ceil(agents / (1 - shrinkage));
  return {
    agents,
    serviceLevel: result.serviceLevel,
    waitProbability: result.waitProbability,
    occupancy: result.occupancy,
    scheduledAgents,
    errors: [],
    warnings: result.warnings,
  };
}

/**
 * 生成坐席数灵敏度对照表：从稳定下限起，逐行递增到 maxAgents。
 */
export function agentSensitivityTable(params: {
  calls: number;
  ahtSeconds: number;
  maxAgents: number;
  periodSeconds?: number;
  targetAnswerSeconds?: number;
}): AgentTableResult {
  const {
    calls,
    ahtSeconds,
    maxAgents,
    periodSeconds = DEFAULT_PERIOD_SECONDS,
    targetAnswerSeconds = DEFAULT_TARGET_ANSWER_SECONDS,
  } = params;

  const errors = validateBase(calls, ahtSeconds, periodSeconds, targetAnswerSeconds);
  if (!Number.isFinite(maxAgents) || maxAgents <= 0 || !Number.isInteger(maxAgents)) {
    errors.push('对照表最大坐席数必须是正整数');
  }
  if (errors.length > 0) {
    return { rows: [], errors, warnings: [] };
  }

  const intensity = (calls * ahtSeconds) / periodSeconds;
  const minAgents = Math.max(1, Math.floor(intensity) + 1);
  const rows: AgentTableRow[] = [];
  const upper = Math.min(maxAgents, MAX_AGENTS_SEARCH);
  for (let agents = minAgents; agents <= upper; agents += 1) {
    const r = calculateErlangC({ calls, ahtSeconds, agents, periodSeconds, targetAnswerSeconds });
    if (
      r.waitProbability !== null &&
      r.serviceLevel !== null &&
      r.occupancy !== null &&
      r.averageSpeedOfAnswer !== null
    ) {
      rows.push({
        agents,
        waitProbability: r.waitProbability,
        serviceLevel: r.serviceLevel,
        occupancy: r.occupancy,
        averageSpeedOfAnswer: r.averageSpeedOfAnswer,
      });
    }
  }
  return { rows, errors: [], warnings: [] };
}
