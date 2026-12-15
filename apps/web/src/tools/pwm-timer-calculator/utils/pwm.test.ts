import { describe, it, expect } from 'vitest';
import { calculateForwardPwm, calculateReversePwm } from './pwm';

describe('calculateForwardPwm 正向计算', () => {
  it('1 MHz 时钟、8 位、1 kHz 目标：ARR=255、周期 1000µs、占空比步进 100/256%', () => {
    const r = calculateForwardPwm({
      timerClockHz: 1e6,
      bits: 8,
      targetFrequencyHz: 1e3,
      dutyPercent: 50,
    });
    expect(r.arr).toBe(255);
    expect(r.periodSec).toBeCloseTo(0.001, 15);
    expect(r.periodSec * 1e6).toBeCloseTo(1000, 9);
    expect(r.actualFrequencyHz).toBeCloseTo(1000, 9);
    expect(r.prescaler).toBeCloseTo(3.90625, 12);
    expect(r.autoPrescaler).toBe(true);
    expect(r.tickHz).toBeCloseTo(256000, 9);
    expect(r.minDutyStepPercent).toBeCloseTo(100 / 256, 12);
    expect(r.minDutyStepPercent).toBeCloseTo(0.390625, 10);
    // 最接近的整数预分频为 4，对应实际频率 976.5625 Hz
    expect(r.nearestIntegerPrescaler).toBe(4);
    expect(r.nearestIntegerFrequencyHz).toBeCloseTo(976.5625, 9);
  });

  it('50% 占空比：理想 CCR=四舍五入 CCR=128，实际占空比 50%，高/低电平时间相等（各 500µs）', () => {
    const r = calculateForwardPwm({
      timerClockHz: 1e6,
      bits: 8,
      targetFrequencyHz: 1e3,
      dutyPercent: 50,
    });
    expect(r.idealCcr).toBeCloseTo(128, 10);
    expect(r.roundedCcr).toBe(128);
    expect(r.actualDutyPercent).toBeCloseTo(50, 12);
    expect(r.highTimeSec).toBeCloseTo(r.lowTimeSec, 15);
    expect(r.highTimeSec * 1e6).toBeCloseTo(500, 9);
    expect(r.lowTimeSec * 1e6).toBeCloseTo(500, 9);
    expect(r.dutyErrorPercent).toBeCloseTo(0, 12);
    expect(r.highTimeErrorSec).toBeCloseTo(0, 15);
  });

  it('0% 边界：CCR=0、高电平 0、低电平等于完整周期', () => {
    const r = calculateForwardPwm({
      timerClockHz: 1e6,
      bits: 8,
      targetFrequencyHz: 1e3,
      dutyPercent: 0,
    });
    expect(r.idealCcr).toBeCloseTo(0, 12);
    expect(r.roundedCcr).toBe(0);
    expect(r.actualDutyPercent).toBeCloseTo(0, 12);
    expect(r.highTimeSec).toBeCloseTo(0, 15);
    expect(r.lowTimeSec).toBeCloseTo(0.001, 15);
    expect(r.clipped).toBe(false);
  });

  it('100% 边界：CCR 夹取到 ARR=255 并标注 clipped，实际占空比 255/256', () => {
    const r = calculateForwardPwm({
      timerClockHz: 1e6,
      bits: 8,
      targetFrequencyHz: 1e3,
      dutyPercent: 100,
    });
    expect(r.idealCcr).toBeCloseTo(256, 10);
    expect(r.roundedCcr).toBe(255);
    expect(r.clipped).toBe(true);
    expect(r.actualDutyPercent).toBeCloseTo((255 / 256) * 100, 10);
    expect(r.actualDutyPercent).toBeCloseTo(99.609375, 6);
    expect(r.highTimeSec + r.lowTimeSec).toBeCloseTo(r.periodSec, 15);
    expect(r.lowTimeSec * 1e6).toBeCloseTo(3.90625, 6);
  });

  it('取整误差：30% 占空比理想 CCR=76.8 → 四舍五入 77，实际占空比与误差符号正确', () => {
    const r = calculateForwardPwm({
      timerClockHz: 1e6,
      bits: 8,
      targetFrequencyHz: 1e3,
      dutyPercent: 30,
    });
    expect(r.idealCcr).toBeCloseTo(76.8, 10);
    expect(r.roundedCcr).toBe(77);
    expect(r.actualDutyPercent).toBeCloseTo((77 / 256) * 100, 10);
    expect(r.dutyErrorPercent).toBeCloseTo(((77 - 76.8) / 256) * 100, 10);
    expect(r.dutyErrorPercent).toBeGreaterThan(0);
    expect(r.highTimeErrorSec).toBeCloseTo(0.2 * r.tickTimeSec, 15);
  });

  it('手动整数预分频：1 MHz / 4 / 8 位 → 实际 976.5625 Hz、周期 1024µs、频率误差 −23.4375 Hz', () => {
    const r = calculateForwardPwm({
      timerClockHz: 1e6,
      prescaler: 4,
      bits: 8,
      targetFrequencyHz: 1e3,
      dutyPercent: 50,
    });
    expect(r.autoPrescaler).toBe(false);
    expect(r.prescaler).toBe(4);
    expect(r.tickHz).toBeCloseTo(250000, 9);
    expect(r.actualFrequencyHz).toBeCloseTo(976.5625, 9);
    expect(r.periodSec * 1e6).toBeCloseTo(1024, 9);
    expect(r.frequencyErrorHz).toBeCloseTo(-23.4375, 9);
  });

  it('16 位分辨率：ARR=65535，最小步进 100/65536%', () => {
    const r = calculateForwardPwm({
      timerClockHz: 72e6,
      bits: 16,
      targetFrequencyHz: 1e3,
      dutyPercent: 10,
    });
    expect(r.arr).toBe(65535);
    expect(r.minDutyStepPercent).toBeCloseTo(100 / 65536, 12);
    expect(r.roundedCcr).toBe(Math.round(0.1 * 65536));
    expect(r.highTimeSec + r.lowTimeSec).toBeCloseTo(r.periodSec, 15);
  });

  it('31 位分辨率：ARR=2^31−1 不丢整数精度', () => {
    const r = calculateForwardPwm({
      timerClockHz: 2.2e9,
      bits: 31,
      targetFrequencyHz: 1,
      dutyPercent: 50,
    });
    expect(r.arr).toBe(2 ** 31 - 1);
    expect(r.arr).toBe(2147483647);
    // 2.2e9 / 2147483648 ≈ 1.024，自动预分频仍 ≥ 1
    expect(r.prescaler).toBeGreaterThanOrEqual(1);
  });

  it('目标频率超出不分频能力时抛中文错误', () => {
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e3, bits: 8, targetFrequencyHz: 1e6, dutyPercent: 50 }),
    ).toThrow('目标频率过高');
  });

  it('非法输入返回明确中文错误', () => {
    expect(() =>
      calculateForwardPwm({ timerClockHz: 0, bits: 8, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('定时器时钟频率');
    expect(() =>
      calculateForwardPwm({ timerClockHz: -1, bits: 8, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('正数');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, bits: 8, targetFrequencyHz: 0, dutyPercent: 50 }),
    ).toThrow('目标频率');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, bits: 8, targetFrequencyHz: 1e3, dutyPercent: -0.1 }),
    ).toThrow('占空比');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, bits: 8, targetFrequencyHz: 1e3, dutyPercent: 100.1 }),
    ).toThrow('占空比');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, bits: 0, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('分辨率位数');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, bits: 32, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('分辨率位数');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, bits: 8.5, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('整数');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, prescaler: 0, bits: 8, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('预分频系数');
    expect(() =>
      calculateForwardPwm({ timerClockHz: 1e6, prescaler: 1.5, bits: 8, targetFrequencyHz: 1e3, dutyPercent: 50 }),
    ).toThrow('预分频系数');
  });
});

describe('calculateReversePwm 反向计算', () => {
  it('ARR=999、CCR=250 → 占空比 25%，1 MHz / 不分频时周期 1000µs、高 250µs、低 750µs', () => {
    const r = calculateReversePwm({
      timerClockHz: 1e6,
      prescaler: 1,
      arr: 999,
      ccr: 250,
    });
    expect(r.dutyPercent).toBeCloseTo(25, 12);
    expect(r.frequencyHz).toBeCloseTo(1000, 9);
    expect(r.periodSec * 1e6).toBeCloseTo(1000, 9);
    expect(r.highTimeSec * 1e6).toBeCloseTo(250, 9);
    expect(r.lowTimeSec * 1e6).toBeCloseTo(750, 9);
  });

  it('带预分频：72 MHz / 72、ARR=999、CCR=250 → 1 kHz、占空比仍为 25%', () => {
    const r = calculateReversePwm({
      timerClockHz: 72e6,
      prescaler: 72,
      arr: 999,
      ccr: 250,
    });
    expect(r.tickHz).toBeCloseTo(1e6, 9);
    expect(r.frequencyHz).toBeCloseTo(1000, 9);
    expect(r.dutyPercent).toBeCloseTo(25, 12);
    expect(r.highTimeSec * 1e6).toBeCloseTo(250, 9);
    expect(r.lowTimeSec * 1e6).toBeCloseTo(750, 9);
  });

  it('CCR=0 → 0% 占空比；CCR=ARR → 最大占空比 ARR/(ARR+1)=99.9%（边沿对齐无法表达 100%）', () => {
    const zero = calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999, ccr: 0 });
    expect(zero.dutyPercent).toBeCloseTo(0, 12);
    expect(zero.highTimeSec).toBeCloseTo(0, 15);
    expect(zero.lowTimeSec).toBeCloseTo(zero.periodSec, 15);

    const full = calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999, ccr: 999 });
    expect(full.dutyPercent).toBeCloseTo((999 / 1000) * 100, 12);
    expect(full.dutyPercent).toBeCloseTo(99.9, 10);
    expect(full.lowTimeSec * 1e6).toBeCloseTo(1, 9);
    expect(full.highTimeSec + full.lowTimeSec).toBeCloseTo(full.periodSec, 15);
  });

  it('提供 bits 时校验 ARR 边界：8 位下 ARR=999 越界报错，ARR=255 合法', () => {
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999, ccr: 250, bits: 8 }),
    ).toThrow('ARR 超出分辨率范围');
    const ok = calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 255, ccr: 128, bits: 8 });
    expect(ok.arr).toBe(255);
    expect(ok.dutyPercent).toBeCloseTo(50, 10);
  });

  it('非法 ARR / CCR / 时钟 / 预分频返回明确中文错误', () => {
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 0, ccr: 0 }),
    ).toThrow('ARR');
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999.5, ccr: 1 }),
    ).toThrow('ARR');
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999, ccr: 1000 }),
    ).toThrow('CCR 超出范围');
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999, ccr: -1 }),
    ).toThrow('CCR');
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 2.5, arr: 999, ccr: 1 }),
    ).toThrow('预分频系数');
    expect(() =>
      calculateReversePwm({ timerClockHz: NaN, prescaler: 1, arr: 999, ccr: 1 }),
    ).toThrow('定时器时钟频率');
    expect(() =>
      calculateReversePwm({ timerClockHz: 1e6, prescaler: 1, arr: 999, ccr: 1, bits: 0 }),
    ).toThrow('分辨率位数');
  });
});
