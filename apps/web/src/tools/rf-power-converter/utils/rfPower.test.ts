import { describe, it, expect } from 'vitest';
import {
  applyGainLoss,
  buildCascadeStages,
  cascade,
  convertPower,
  fromMilliwatts,
  parseNumber,
  toMilliwatts,
} from './rfPower';

describe('parseNumber 输入解析', () => {
  it('解析普通数值与带空白输入', () => {
    expect(parseNumber('20')).toBe(20);
    expect(parseNumber('  -3.5 ')).toBe(-3.5);
    expect(parseNumber('1e3')).toBe(1000);
  });

  it('空串与非法文本返回 null', () => {
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('   ')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
  });

  it('Infinity / NaN 文本返回 null', () => {
    expect(parseNumber('Infinity')).toBeNull();
    expect(parseNumber('NaN')).toBeNull();
  });
});

describe('toMilliwatts / fromMilliwatts 锚点换算', () => {
  it('0 dBm = 1 mW', () => {
    expect(toMilliwatts(0, 'dBm')).toBeCloseTo(1, 10);
  });

  it('30 dBm = 1000 mW = 1 W = 0 dBW', () => {
    expect(toMilliwatts(30, 'dBm')).toBeCloseTo(1000, 6);
    expect(toMilliwatts(0, 'dBW')).toBeCloseTo(1000, 6);
    expect(toMilliwatts(1, 'W')).toBeCloseTo(1000, 6);
  });

  it('1 mW 反推为 0 dBm 与 −30 dBW', () => {
    expect(fromMilliwatts(1, 'dBm')).toBeCloseTo(0, 10);
    expect(fromMilliwatts(1, 'dBW')).toBeCloseTo(-30, 10);
    expect(fromMilliwatts(1, 'W')).toBeCloseTo(0.001, 10);
  });

  it('线性单位非正数返回 null', () => {
    expect(toMilliwatts(0, 'mW')).toBeNull();
    expect(toMilliwatts(-5, 'W')).toBeNull();
  });

  it('对数单位允许负值（衰减后功率仍为正）', () => {
    expect(toMilliwatts(-30, 'dBm')).toBeCloseTo(0.001, 10);
  });
});

describe('convertPower 四单位完整换算', () => {
  it('20 dBm = 100 mW = 0.1 W = −10 dBW', () => {
    const result = convertPower(20, 'dBm');
    expect(result.errors).toEqual([]);
    expect(result.values.dBm).toBeCloseTo(20, 10);
    expect(result.values.mW).toBeCloseTo(100, 6);
    expect(result.values.W).toBeCloseTo(0.1, 10);
    expect(result.values.dBW).toBeCloseTo(-10, 10);
  });

  it('从 1 W 正向换算得到 30 dBm / 0 dBW', () => {
    const result = convertPower(1, 'W');
    expect(result.values.dBm).toBeCloseTo(30, 10);
    expect(result.values.dBW).toBeCloseTo(0, 10);
    expect(result.values.mW).toBeCloseTo(1000, 6);
  });

  it('四单位互转互逆', () => {
    const seed = convertPower(17, 'dBm').values;
    expect(convertPower(seed.mW, 'mW').values.dBm).toBeCloseTo(17, 8);
    expect(convertPower(seed.W, 'W').values.dBm).toBeCloseTo(17, 8);
    expect(convertPower(seed.dBW, 'dBW').values.dBm).toBeCloseTo(17, 8);
  });

  it('线性单位零或负值返回错误', () => {
    expect(convertPower(0, 'mW').errors.length).toBeGreaterThan(0);
    expect(convertPower(-1, 'W').errors.length).toBeGreaterThan(0);
  });
});

describe('增益 / 衰减级联', () => {
  it('+3 dB 近似功率翻倍（≈1.9953），−3 dB 近似减半', () => {
    const doubled = applyGainLoss(0, 3);
    expect(toMilliwatts(doubled, 'dBm')).toBeCloseTo(1.995262, 5);
    const halved = applyGainLoss(0, -3);
    expect(toMilliwatts(halved, 'dBm')).toBeCloseTo(0.501187, 5);
  });

  it('+10 dB 功率精确放大 10 倍，−10 dB 精确缩小 10 倍', () => {
    expect(toMilliwatts(applyGainLoss(0, 10), 'dBm')).toBeCloseTo(10, 9);
    expect(toMilliwatts(applyGainLoss(0, -10), 'dBm')).toBeCloseTo(0.1, 9);
  });

  it('20 dBm 经 +10 dB 放大与 −3 dB 线缆衰减后为 27 dBm', () => {
    expect(cascade(20, [10, -3])).toBe(27);
  });

  it('逐级明细累计正确且末级等于总级联', () => {
    const stages = buildCascadeStages(20, [10, -3]);
    expect(stages).not.toBeNull();
    expect(stages).toHaveLength(2);
    expect(stages?.[0]).toMatchObject({ index: 1, db: 10, cumulativeDbm: 30 });
    expect(stages?.[0]?.milliwatts).toBeCloseTo(1000, 6);
    expect(stages?.[1]).toMatchObject({ index: 2, db: -3, cumulativeDbm: 27 });
    expect(stages?.[1]?.milliwatts).toBeCloseTo(501.187, 2);
  });

  it('含非有限输入时返回 null', () => {
    expect(buildCascadeStages(Number.NaN, [1])).toBeNull();
    expect(buildCascadeStages(10, [Number.POSITIVE_INFINITY])).toBeNull();
  });
});
