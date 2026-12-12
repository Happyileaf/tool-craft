/**
 * 惠斯通电桥（Wheatstone Bridge）纯函数计算。
 *
 * 拓扑约定：
 * - 激励电压 Vsrc 加在上下两条母线之间；
 * - 左支路由 R1（上）与 R2（下）串联，中点记 A；
 * - 右支路由 R3（上）与 R4（下）串联，中点记 D；
 * - 检流计接在 A、D 之间，开路输出电压 Vout = VA − VD。
 *
 * 平衡条件：R1·R4 = R2·R3（对臂乘积相等）。
 */

/** 四个桥臂电阻（Ω），R4 可留空表示未知臂 */
export interface BridgeResistors {
  r1: number;
  r2: number;
  r3: number;
  r4: number | null;
}

export interface BridgeInputs {
  resistors: BridgeResistors;
  /** 激励电压（V） */
  vSource: number;
}

export interface BridgeResult {
  /** 是否满足平衡条件 */
  balanced: boolean;
  /** 失衡度：|R1·R4 − R2·R3| / (R1·R4)，平衡时为 0 */
  imbalanceRatio: number;
  /** 左支路中点电位 VA（V） */
  voltageA: number;
  /** 右支路中点电位 VD（V） */
  voltageD: number;
  /** 开路差分输出 Vout = VA − VD（V），带极性 */
  vOut: number;
  /** R4 未知时的平衡解（Ω），否则为 null */
  solvedR4: number | null;
  errors: string[];
}

/**
 * 校验电阻与激励输入
 *
 * @param inputs - 电桥输入
 */
export function validateBridgeInputs(inputs: BridgeInputs): string[] {
  const errors: string[] = [];
  const { r1, r2, r3, r4 } = inputs.resistors;

  for (const [name, value] of [
    ['R1', r1],
    ['R2', r2],
    ['R3', r3],
  ] as const) {
    if (!Number.isFinite(value) || value <= 0) {
      errors.push(`${name} 必须为正数`);
    }
  }
  if (r4 !== null && (!Number.isFinite(r4) || r4 <= 0)) {
    errors.push('R4 必须为正数或留空以求解未知臂');
  }
  if (!Number.isFinite(inputs.vSource) || inputs.vSource <= 0) {
    errors.push('激励电压 Vsrc 必须为正数');
  }
  return errors;
}

/**
 * 已知三臂时求解使电桥平衡的第四臂 R4
 *
 * 平衡条件 R1·R4 = R2·R3 ⇒ R4 = R2·R3 / R1
 *
 * @param r1 - 左上桥臂
 * @param r2 - 左下桥臂
 * @param r3 - 右上桥臂
 * @returns 平衡所需 R4（Ω）
 */
export function solveUnknownR4(r1: number, r2: number, r3: number): number {
  if (!(r1 > 0) || !(r2 > 0) || !(r3 > 0)) {
    throw new Error('已知三臂必须均为正数才能求解未知臂');
  }
  return (r2 * r3) / r1;
}

/**
 * 计算电桥完整工作状态
 *
 * @param inputs - 桥臂电阻与激励
 * @returns 平衡判定、中点电位、差分输出与未知臂解
 */
export function calculateBridge(inputs: BridgeInputs): BridgeResult {
  const errors = validateBridgeInputs(inputs);
  if (errors.length > 0) {
    return {
      balanced: false,
      imbalanceRatio: Number.NaN,
      voltageA: Number.NaN,
      voltageD: Number.NaN,
      vOut: Number.NaN,
      solvedR4: null,
      errors,
    };
  }

  const { r1, r2, r3, r4 } = inputs.resistors;
  const { vSource } = inputs;

  // R4 留空：先求平衡解，并以该解参与电位计算
  const effectiveR4 = r4 ?? solveUnknownR4(r1, r2, r3);
  const solvedR4 = r4 === null ? effectiveR4 : null;

  const leftProduct = r1 * effectiveR4;
  const rightProduct = r2 * r3;
  const balanced = Math.abs(leftProduct - rightProduct) <= Math.max(1e-12, 1e-12 * Math.max(leftProduct, rightProduct));
  const imbalanceRatio = Math.abs(leftProduct - rightProduct) / leftProduct;

  // 中点电位（下母线为 0V 参考）
  const voltageA = (vSource * r2) / (r1 + r2);
  const voltageD = (vSource * effectiveR4) / (r3 + effectiveR4);
  const vOut = voltageA - voltageD;

  return {
    balanced,
    imbalanceRatio,
    voltageA,
    voltageD,
    vOut,
    solvedR4,
    errors: [],
  };
}

/**
 * 单臂微变（应变片场景）的精确与近似输出对照
 *
 * 设 R1 变为 R1(1+x)，x 为分数变化量（如 0.01 表示 +1%）：
 * - 精确 Vout 由分压公式直接给出；
 * - 小信号线性近似 Vout ≈ Vsrc · x / 4（等臂电桥一阶项）。
 *
 * @param baseR - 等臂基准电阻（Ω），四臂初值相等
 * @param vSource - 激励电压（V）
 * @param fractionalChange - R1 的分数变化量 x
 * @returns 精确值、线性近似值与相对误差
 */
export function singleArmDeltaOutput(
  baseR: number,
  vSource: number,
  fractionalChange: number,
): { exact: number; linearApprox: number; relativeError: number } {
  if (!(baseR > 0) || !(vSource > 0)) {
    throw new Error('基准电阻与激励电压必须为正数');
  }
  const r1 = baseR * (1 + fractionalChange);
  const voltageA = (vSource * baseR) / (r1 + baseR);
  const voltageD = vSource / 2;
  const exact = voltageA - voltageD;
  const linearApprox = -(vSource * fractionalChange) / 4;
  const relativeError =
    exact === 0 ? 0 : Math.abs((exact - linearApprox) / exact);
  return { exact, linearApprox, relativeError };
}

/**
 * 解析带 Ω/kΩ/MΩ 后缀的电阻输入
 *
 * @param raw - 原始字符串
 * @returns 欧姆值；空串或非法时返回错误信息
 */
export function parseResistance(
  raw: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '') {
    return { ok: false, error: '电阻不能为空' };
  }
  const match = /^([0-9]*\.?[0-9]+)\s*(mΩ|kΩ|mω|kω|m|k|Ω|ω|o)?$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: `无法解析电阻值：${raw}` };
  }
  const numeric = Number.parseFloat(match[1]!);
  const unit = match[2];
  let factor = 1;
  if (unit === 'k' || unit === 'kω' || unit === 'kΩ') factor = 1e3;
  if (unit === 'm' || unit === 'mω' || unit === 'mΩ') factor = 1e6;
  const value = numeric * factor;
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: '电阻必须为正数' };
  }
  return { ok: true, value };
}
