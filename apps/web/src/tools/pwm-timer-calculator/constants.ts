import type { PwmMode } from './utils/pwm';

export const MIN_BITS = 1;
export const MAX_BITS = 31;

/** 常用定时器分辨率位数预设 */
export const BIT_PRESETS = [8, 10, 12, 16] as const;

export const MODE_OPTIONS: { value: PwmMode; label: string; hint: string }[] = [
  {
    value: 'forward',
    label: '正向（频率/占空比 → ARR/CCR）',
    hint: 'ARR 固定为 2^bits−1，由目标频率反算预分频、由占空比推算 CCR 与取整误差',
  },
  {
    value: 'reverse',
    label: '反向（ARR/CCR → 频率/占空比）',
    hint: '由寄存器值直接还原实际 PWM 频率、周期、占空比与高/低电平时间',
  },
];

/** 自动预分频的 InputNumber 哨兵值（显示为「自动」时内部仍以 null 表示） */
export const AUTO_PRESCALER = null;

export interface ForwardPreset {
  name: string;
  timerClockHz: number;
  prescaler: number | null;
  bits: number;
  targetFrequencyHz: number;
  dutyPercent: number;
}

export interface ReversePreset {
  name: string;
  timerClockHz: number;
  prescaler: number;
  arr: number;
  ccr: number;
  bits: number | null;
}

export const FORWARD_PRESETS: ForwardPreset[] = [
  {
    name: 'STM32 1 MHz / 8 位 / 1 kHz / 50%（验收基准）',
    timerClockHz: 1_000_000,
    prescaler: null,
    bits: 8,
    targetFrequencyHz: 1000,
    dutyPercent: 50,
  },
  {
    name: '72 MHz / 16 位 / 1 kHz / 10%（自动分频）',
    timerClockHz: 72_000_000,
    prescaler: null,
    bits: 16,
    targetFrequencyHz: 1000,
    dutyPercent: 10,
  },
  {
    name: '72 MHz / PSC+1=72 / 16 位 / 20 kHz 电机 / 25%',
    timerClockHz: 72_000_000,
    prescaler: 72,
    bits: 16,
    targetFrequencyHz: 20_000,
    dutyPercent: 25,
  },
  {
    name: '8 MHz / 10 位 / 100 Hz 调光 / 75%',
    timerClockHz: 8_000_000,
    prescaler: null,
    bits: 10,
    targetFrequencyHz: 100,
    dutyPercent: 75,
  },
];

export const REVERSE_PRESETS: ReversePreset[] = [
  {
    name: '1 MHz / 不分频 / ARR=999 / CCR=250（25% 验收基准）',
    timerClockHz: 1_000_000,
    prescaler: 1,
    arr: 999,
    ccr: 250,
    bits: null,
  },
  {
    name: '72 MHz / 72 分频 / ARR=999 / CCR=500（50%、1 kHz）',
    timerClockHz: 72_000_000,
    prescaler: 72,
    arr: 999,
    ccr: 500,
    bits: null,
  },
  {
    name: '8 位满幅 / ARR=255 / CCR=128（50%）',
    timerClockHz: 1_000_000,
    prescaler: 1,
    arr: 255,
    ccr: 128,
    bits: 8,
  },
];

export const DEFAULT_FORWARD: ForwardPreset = FORWARD_PRESETS[0] as ForwardPreset;

export const DEFAULT_REVERSE: ReversePreset = REVERSE_PRESETS[0] as ReversePreset;
