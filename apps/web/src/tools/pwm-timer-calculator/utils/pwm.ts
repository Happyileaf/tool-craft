/**
 * PWM 定时器参数计算（零依赖纯函数）
 *
 * 边沿对齐 PWM（STM32 风格向上计数）：
 *   定时器计数时钟 tickHz = timerClockHz / prescaler
 *   一个 PWM 周期占用 ARR + 1 个计数（0..ARR）
 *   周期 T = (ARR + 1) / tickHz，频率 F = tickHz / (ARR + 1)
 *   占空比 D = CCR / (ARR + 1)，高电平时间 = CCR / tickHz
 *
 * 正向模式：ARR 固定为分辨率满幅码 2^bits − 1，由目标频率反算所需分频，
 *   再由占空比推算理想 / 取整后的 CCR；反向模式：由 ARR / CCR 直接还原波形。
 * bits 限定 1..31，保证 2^bits 不超出 Number.MAX_SAFE_INTEGER（2^53 − 1）。
 */

export type PwmMode = 'forward' | 'reverse';

export interface ForwardPwmInput {
  /** 定时器时钟频率（Hz，> 0） */
  timerClockHz: number;
  /**
   * 预分频系数（实际分频值，非 PSC 寄存器值）：
   * 传 1 表示不分频；传正整数表示手动指定；传 null/undefined 表示按目标频率自动推算
   */
  prescaler?: number | null;
  /** 定时器分辨率位数（1..31 整数） */
  bits: number;
  /** 目标 PWM 频率（Hz，> 0） */
  targetFrequencyHz: number;
  /** 目标占空比（0..100，单位 %） */
  dutyPercent: number;
}

export interface ForwardPwmResult {
  bits: number;
  /** 自动重装值 ARR = 2^bits − 1 */
  arr: number;
  /** 参与计算的预分频系数（自动模式为按目标频率反算的理想值，可为小数） */
  prescaler: number;
  /** 预分频是否按目标频率自动推算 */
  autoPrescaler: boolean;
  /** 最接近理想值的整数预分频（实际 PSC 寄存器可配置值 = 该值 − 1） */
  nearestIntegerPrescaler: number;
  /** 采用整数预分频时的实际频率（Hz） */
  nearestIntegerFrequencyHz: number;
  /** 定时器计数时钟（Hz） */
  tickHz: number;
  /** 单个计数 tick 的时长（s） */
  tickTimeSec: number;
  /** PWM 周期（s） */
  periodSec: number;
  /** 理想 CCR（未取整，可为小数） */
  idealCcr: number;
  /** 四舍五入后的实际 CCR（整数，已限制在 0..ARR） */
  roundedCcr: number;
  /** 取整后实际占空比（%） */
  actualDutyPercent: number;
  /** 最小占空比步进（%）= 100 / (ARR + 1) */
  minDutyStepPercent: number;
  /** 高电平时间（s，基于取整后的 CCR） */
  highTimeSec: number;
  /** 低电平时间（s，基于取整后的 CCR） */
  lowTimeSec: number;
  /** 取整引入的占空比误差（百分点）= 实际占空比 − 目标占空比 */
  dutyErrorPercent: number;
  /** 取整引入的高电平时间误差（s） */
  highTimeErrorSec: number;
  /** 实际频率（Hz，自动模式即目标频率；手动模式由整数分频决定） */
  actualFrequencyHz: number;
  /** 实际频率与目标频率的偏差（Hz） */
  frequencyErrorHz: number;
  /** 100% 占空比在当前 ARR 下无法精确表达，CCR 被夹取到 ARR */
  clipped: boolean;
}

export interface ReversePwmInput {
  /** 定时器时钟频率（Hz，> 0） */
  timerClockHz: number;
  /** 预分频系数（实际分频值，正整数） */
  prescaler: number;
  /** 自动重装值 ARR（正整数） */
  arr: number;
  /** 比较寄存器值 CCR（0..ARR 整数） */
  ccr: number;
  /** 分辨率位数（1..31 整数）；提供时额外校验 ARR 不超过 2^bits − 1 */
  bits?: number | null;
}

export interface ReversePwmResult {
  arr: number;
  ccr: number;
  /** 定时器计数时钟（Hz） */
  tickHz: number;
  /** 单个计数 tick 的时长（s） */
  tickTimeSec: number;
  /** 实际 PWM 频率（Hz） */
  frequencyHz: number;
  /** PWM 周期（s） */
  periodSec: number;
  /** 实际占空比（%） */
  dutyPercent: number;
  /** 高电平时间（s） */
  highTimeSec: number;
  /** 低电平时间（s） */
  lowTimeSec: number;
}

export const MIN_BITS = 1;
export const MAX_BITS = 31;

function assertPositiveFinite(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label}必须是有效数字`);
  }
  if (value <= 0) {
    throw new Error(`${label}必须为正数`);
  }
}

function assertBits(bits: number): void {
  if (typeof bits !== 'number' || !Number.isFinite(bits) || !Number.isInteger(bits)) {
    throw new Error('分辨率位数必须是 1–31 之间的整数');
  }
  if (bits < MIN_BITS || bits > MAX_BITS) {
    throw new Error(`分辨率位数必须是 ${MIN_BITS}–${MAX_BITS} 之间的整数`);
  }
}

function assertInteger(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`${label}必须是整数`);
  }
}

/**
 * 正向计算：时钟 / 预分频 / 分辨率 / 目标频率 / 占空比 → ARR、CCR 与实际波形参数
 */
export function calculateForwardPwm(input: ForwardPwmInput): ForwardPwmResult {
  const { timerClockHz, bits, targetFrequencyHz, dutyPercent } = input;

  assertPositiveFinite(timerClockHz, '定时器时钟频率');
  assertBits(bits);
  assertPositiveFinite(targetFrequencyHz, '目标频率');
  if (typeof dutyPercent !== 'number' || !Number.isFinite(dutyPercent)) {
    throw new Error('占空比必须是有效数字');
  }
  if (dutyPercent < 0 || dutyPercent > 100) {
    throw new Error('占空比必须在 0–100% 之间');
  }

  const arr = 2 ** bits - 1;
  const counts = arr + 1; // 一个周期的计数个数

  const manualPrescaler = input.prescaler ?? null;
  const auto = manualPrescaler === null;
  let prescaler: number;
  if (auto) {
    // 目标周期对应 counts 个 tick：prescaler = timerClock / (targetFreq × counts)
    prescaler = timerClockHz / (targetFrequencyHz * counts);
    if (prescaler < 1) {
      throw new Error('目标频率过高：即使不分频（预分频=1）也无法在当前分辨率下达到，请降低目标频率或减少分辨率位数');
    }
  } else {
    assertPositiveFinite(manualPrescaler, '预分频系数');
    assertInteger(manualPrescaler, '预分频系数');
    prescaler = manualPrescaler;
  }

  const tickHz = timerClockHz / prescaler;
  const tickTimeSec = 1 / tickHz;
  const periodSec = counts / tickHz;
  const actualFrequencyHz = 1 / periodSec;

  // 理想 CCR = 占空比 × 周期计数；100% 在边沿对齐模式下需 CCR=ARR+1，超出寄存器范围
  let clipped = false;
  const idealCcr = (dutyPercent / 100) * counts;
  let roundedCcr = Math.round(idealCcr);
  if (roundedCcr > arr) {
    roundedCcr = arr;
    clipped = true;
  }
  if (roundedCcr < 0) {
    roundedCcr = 0;
  }

  const actualDutyPercent = (roundedCcr / counts) * 100;
  const minDutyStepPercent = 100 / counts;
  const highTimeSec = roundedCcr * tickTimeSec;
  const lowTimeSec = (counts - roundedCcr) * tickTimeSec;
  const dutyErrorPercent = actualDutyPercent - dutyPercent;
  const highTimeErrorSec = (roundedCcr - idealCcr) * tickTimeSec;

  const nearestIntegerPrescaler = Math.max(1, Math.round(prescaler));
  const nearestIntegerFrequencyHz = timerClockHz / nearestIntegerPrescaler / counts;
  const frequencyErrorHz = actualFrequencyHz - targetFrequencyHz;

  return {
    bits,
    arr,
    prescaler,
    autoPrescaler: auto,
    nearestIntegerPrescaler,
    nearestIntegerFrequencyHz,
    tickHz,
    tickTimeSec,
    periodSec,
    idealCcr,
    roundedCcr,
    actualDutyPercent,
    minDutyStepPercent,
    highTimeSec,
    lowTimeSec,
    dutyErrorPercent,
    highTimeErrorSec,
    actualFrequencyHz,
    frequencyErrorHz,
    clipped,
  };
}

/**
 * 反向计算：时钟 / 预分频 / ARR / CCR → 实际频率、周期、占空比与电平时间
 */
export function calculateReversePwm(input: ReversePwmInput): ReversePwmResult {
  const { timerClockHz, prescaler, arr, ccr } = input;

  assertPositiveFinite(timerClockHz, '定时器时钟频率');
  assertPositiveFinite(prescaler, '预分频系数');
  assertInteger(prescaler, '预分频系数');
  assertPositiveFinite(arr, 'ARR');
  assertInteger(arr, 'ARR');
  assertInteger(ccr, 'CCR');
  if (ccr < 0 || ccr > arr) {
    throw new Error(`CCR 超出范围：必须是 0..ARR（当前 ARR=${arr}）之间的整数`);
  }
  if (input.bits !== null && input.bits !== undefined) {
    assertBits(input.bits);
    const maxArr = 2 ** input.bits - 1;
    if (arr > maxArr) {
      throw new Error(`ARR 超出分辨率范围：${input.bits} 位定时器最大 ARR=${maxArr}`);
    }
  }

  const tickHz = timerClockHz / prescaler;
  const tickTimeSec = 1 / tickHz;
  const counts = arr + 1;
  const periodSec = counts * tickTimeSec;
  const frequencyHz = 1 / periodSec;
  const dutyPercent = (ccr / counts) * 100;
  const highTimeSec = ccr * tickTimeSec;
  const lowTimeSec = (counts - ccr) * tickTimeSec;

  return {
    arr,
    ccr,
    tickHz,
    tickTimeSec,
    frequencyHz,
    periodSec,
    dutyPercent,
    highTimeSec,
    lowTimeSec,
  };
}
