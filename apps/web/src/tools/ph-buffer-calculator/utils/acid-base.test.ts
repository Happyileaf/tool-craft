import { describe, it, expect } from 'vitest';
import {
  APPROX_RATIO,
  KW,
  strongAcidPh,
  strongBasePh,
  weakAcidPh,
  weakBasePh,
  bufferPh,
  bufferRatioForPh,
  equivalencePoint,
  pKaToKa,
  kaToPKa,
} from './acid-base';

describe('强酸 / 强碱', () => {
  it('0.001 M 强酸 pH=3，强碱 pH=11', () => {
    expect(strongAcidPh(0.001).ph).toBeCloseTo(3, 6);
    expect(strongBasePh(0.001).ph).toBeCloseTo(11, 6);
  });

  it('极稀强酸（1e-8 M）纳入水自电离，pH 略低于 7 而非 8', () => {
    const result = strongAcidPh(1e-8);
    expect(result.ph).toBeLessThan(7);
    expect(result.ph).toBeGreaterThan(6.8);
  });

  it('非法浓度抛错', () => {
    expect(() => strongAcidPh(0)).toThrow();
    expect(() => strongBasePh(-1)).toThrow();
  });
});

describe('弱酸 / 弱碱', () => {
  it('0.1 M 醋酸（Ka=1.8e-5）pH≈2.88', () => {
    const result = weakAcidPh(1.8e-5, 0.1);
    expect(result.ph).toBeCloseTo(2.88, 2);
    // c/Ka ≈ 5556 ≥ 500，近似式成立
    expect(result.usedApproximation).toBe(true);
  });

  it('较强弱酸 c/Ka<500 时走精确二次方程且标记近似不成立', () => {
    // Ka=0.01, c=0.1 → c/Ka=10 < 500
    const result = weakAcidPh(0.01, 0.1);
    expect(result.usedApproximation).toBe(false);
    // 精确解 x=(-0.01+√(0.0001+0.004))/2
    const expectedH = (-0.01 + Math.sqrt(0.0001 + 0.004)) / 2;
    expect(result.hPlus).toBeCloseTo(expectedH, 12);
  });

  it('弱碱 pH 大于 7，氨水溶液（Kb=1.8e-5, 0.1M）pH≈11.12', () => {
    const result = weakBasePh(1.8e-5, 0.1);
    expect(result.ph).toBeCloseTo(11.12, 2);
    expect(result.ph).toBeGreaterThan(7);
  });

  it('Ka/Kb 越界抛错', () => {
    expect(() => weakAcidPh(2, 0.1)).toThrow(/Ka/);
    expect(() => weakBasePh(0, 0.1)).toThrow(/Kb/);
  });
});

describe('Henderson–Hasselbalch 缓冲溶液', () => {
  it('酸碱等浓度时 pH=pKa', () => {
    const result = bufferPh({ pKa: 4.76, baseConcentration: 0.1, acidConcentration: 0.1 });
    expect(result.ph).toBeCloseTo(4.76, 10);
  });

  it('[A⁻]/[HA]=10 时 pH=pKa+1', () => {
    const result = bufferPh({ pKa: 4.76, baseConcentration: 0.2, acidConcentration: 0.02 });
    expect(result.ph).toBeCloseTo(5.76, 10);
  });

  it('反向投料比：目标 pH 与 pKa 相等时比值为 1', () => {
    expect(bufferRatioForPh(4.76, 4.76)).toBeCloseTo(1, 10);
    expect(bufferRatioForPh(5.76, 4.76)).toBeCloseTo(10, 10);
  });

  it('非法浓度与 pKa 抛错', () => {
    expect(() => bufferPh({ pKa: 4.76, baseConcentration: 0, acidConcentration: 0.1 })).toThrow();
    expect(() => bufferPh({ pKa: 30, baseConcentration: 0.1, acidConcentration: 0.1 })).toThrow(/pKa/);
  });
});

describe('滴定当量点', () => {
  it('等浓度强酸-强碱当量点体积等于分析物体积且 pH=7', () => {
    const result = equivalencePoint({
      kind: 'strong-acid-strong-base',
      analyteVolume: 25,
      concentration: 0.1,
    });
    expect(result.equivalenceVolume).toBeCloseTo(25, 10);
    expect(result.equivalencePh).toBeCloseTo(7, 10);
  });

  it('等浓度弱酸-强碱当量点 pH>7（共轭碱水解）', () => {
    const result = equivalencePoint({
      kind: 'weak-acid-strong-base',
      analyteVolume: 25,
      concentration: 0.1,
      ka: 1.8e-5,
    });
    expect(result.equivalenceVolume).toBeCloseTo(25, 10);
    expect(result.equivalencePh).toBeGreaterThan(7);
    // 当量点 [A⁻]=0.05，Kb=Kw/Ka≈5.56e-10，pH≈8.72
    expect(result.equivalencePh).toBeCloseTo(8.72, 2);
  });

  it('弱酸滴定缺少 Ka 抛错', () => {
    expect(() =>
      equivalencePoint({ kind: 'weak-acid-strong-base', analyteVolume: 25, concentration: 0.1 }),
    ).toThrow(/Ka/);
  });
});

describe('pKa / Ka 互转与常量', () => {
  it('pKaToKa 与 kaToPKa 互逆', () => {
    expect(pKaToKa(4.76)).toBeCloseTo(10 ** -4.76, 12);
    expect(kaToPKa(1.8e-5)).toBeCloseTo(-Math.log10(1.8e-5), 10);
    expect(() => kaToPKa(0)).toThrow();
  });

  it('常量取值符合 25 ℃ 约定', () => {
    expect(KW).toBe(1e-14);
    expect(APPROX_RATIO).toBe(500);
  });
});
