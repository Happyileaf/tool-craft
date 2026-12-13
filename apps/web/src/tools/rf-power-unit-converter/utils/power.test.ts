import { describe, expect, it } from 'vitest';
import {
  computeCascade,
  computeReflection,
  convertPower,
  fromMilliwatts,
  toMilliwatts,
  type PowerUnit,
} from './power';

const APPROX = 1e-9;

describe('toMilliwatts / fromMilliwatts 锚点', () => {
  it('0 dBm = 1 mW = 0.001 W = −30 dBW = 1000 μW', () => {
    expect(toMilliwatts(0, 'dBm')).toBeCloseTo(1, 12);
    expect(convertPower(0, 'dBm').map((item) => item.value)).toEqual(
      expect.arrayContaining([
        expect.closeTo(1, 9), // mW
        expect.closeTo(0.001, 12), // W
        expect.closeTo(-30, 9), // dBW
        expect.closeTo(1000, 9), // μW
      ]),
    );
  });

  it('30 dBm = 1 W = 0 dBW，−30 dBW = 0 dBm', () => {
    expect(toMilliwatts(30, 'dBm')).toBeCloseTo(1000, 9);
    expect(fromMilliwatts(1000, 'W')).toBeCloseTo(1, 12);
    expect(fromMilliwatts(1000, 'dBW')).toBeCloseTo(0, 9);
    expect(toMilliwatts(-30, 'dBW')).toBeCloseTo(1, 9);
  });

  it('1 mW → 0 dBm，1 W → 30 dBm', () => {
    expect(fromMilliwatts(toMilliwatts(1, 'mW'), 'dBm')).toBeCloseTo(0, 9);
    expect(fromMilliwatts(toMilliwatts(1, 'W'), 'dBm')).toBeCloseTo(30, 9);
  });

  it('五单位互转闭环：任意单位出发再换算回自身数值不变', () => {
    const cases: Array<[number, PowerUnit]> = [
      [23.5, 'dBm'],
      [-6.5, 'dBW'],
      [2.2, 'W'],
      [50, 'mW'],
      [750, 'uW'],
    ];
    for (const [value, unit] of cases) {
      const milliwatts = toMilliwatts(value, unit);
      expect(fromMilliwatts(milliwatts, unit)).toBeCloseTo(value, 9);
    }
  });
});

describe('convertPower', () => {
  it('一次返回全部五个单位且 dBm 与 dBW 严格相差 30', () => {
    const results = convertPower(17, 'dBm');
    expect(results).toHaveLength(5);
    const dbm = results.find((item) => item.unit === 'dBm')!;
    const dbw = results.find((item) => item.unit === 'dBW')!;
    expect(dbm.value - dbw.value).toBeCloseTo(30, 9);
    expect(dbm.display).toBe('17');
  });

  it('拒绝零 / 负的线性功率与非有限值', () => {
    expect(() => toMilliwatts(0, 'mW')).toThrow('正数');
    expect(() => toMilliwatts(-5, 'W')).toThrow('正数');
    expect(() => toMilliwatts(Number.NaN, 'dBm')).toThrow('有效');
  });
});

describe('computeCascade', () => {
  it('0 dBm 起 +10 dB、−3 dB 两级后输出 7 dBm（≈5.0119 mW），累计 +7 dB', () => {
    const stages = computeCascade(0, [10, -3]);
    expect(stages).toHaveLength(2);
    expect(stages[0]!.outputDbm).toBeCloseTo(10, 9);
    expect(stages[1]!.outputDbm).toBeCloseTo(7, 9);
    expect(stages[1]!.outputMw).toBeCloseTo(10 ** 0.7, 6);
    expect(stages[1]!.outputMw).toBeCloseTo(5.011872336, 6);
    expect(stages[1]!.cumulativeDb).toBe(7);
  });

  it('空级联列表返回空数组', () => {
    expect(computeCascade(0, [])).toEqual([]);
  });

  it('拒绝非有限增益', () => {
    expect(() => computeCascade(0, [3, Number.POSITIVE_INFINITY])).toThrow('有效数字');
  });
});

describe('computeReflection', () => {
  it('RL=20 dB → Γ=0.1、VSWR≈1.2222、反射比例 1%', () => {
    const result = computeReflection(20);
    expect(result.reflectionCoefficient).toBeCloseTo(0.1, 9);
    expect(result.vswr).toBeCloseTo(1.222222222, 6);
    expect(result.reflectedPowerRatio).toBeCloseTo(0.01, 9);
    expect(result.reflectedPercent).toBe('1.00%');
  });

  it('RL=0 → Γ=1、VSWR 趋于无穷、全反射', () => {
    const result = computeReflection(0);
    expect(result.reflectionCoefficient).toBeCloseTo(1, 9);
    expect(result.reflectedPowerRatio).toBeCloseTo(1, 9);
    expect(Number.isFinite(result.vswr)).toBe(false);
  });

  it('拒绝负回波损耗', () => {
    expect(() => computeReflection(-1)).toThrow('≥ 0');
  });
});
