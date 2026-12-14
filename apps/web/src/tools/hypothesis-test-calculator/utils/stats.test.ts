import { describe, expect, it } from 'vitest';
import {
  chiSquareGoodnessOfFit,
  chiSquareIndependence2x2,
  chiSquareRightTailP,
  oneSampleTTest,
  parseNumbers,
  regularizedIncompleteBeta,
  studentTTwoSidedP,
  twoSampleTTest,
  upperIncompleteGammaQ,
} from './stats';

const EPS = 1e-4;

describe('分布函数基础', () => {
  it('incomplete beta 边界与已知值', () => {
    expect(regularizedIncompleteBeta(0, 2, 3)).toBe(0);
    expect(regularizedIncompleteBeta(1, 2, 3)).toBe(1);
    // I_0.5(2,2) = 0.5（对称 Beta(2,2) 的中位数）
    expect(regularizedIncompleteBeta(0.5, 2, 2)).toBeCloseTo(0.5, 6);
  });

  it('Student-t 双侧 p：t=0 → 1，t 越大 p 越小', () => {
    expect(studentTTwoSidedP(0, 10)).toBeCloseTo(1, 6);
    // df=10、t=2.228 对应双侧 p≈0.05（t 分布临界值表）
    expect(studentTTwoSidedP(2.228, 10)).toBeCloseTo(0.05, 3);
    // df=∞ 时趋近正态：t=1.96 → p≈0.05
    expect(studentTTwoSidedP(1.96, 100000)).toBeCloseTo(0.05, 3);
  });

  it('卡方右尾 p：χ²=0 → 1，df=2 时 Q(1, x/2)=e^(-x/2)', () => {
    expect(chiSquareRightTailP(0, 4)).toBeCloseTo(1, 6);
    expect(chiSquareRightTailP(2, 2)).toBeCloseTo(Math.exp(-1), 6);
    // df=1、χ²=3.841 → p≈0.05
    expect(chiSquareRightTailP(3.841, 1)).toBeCloseTo(0.05, 3);
  });

  it('upperIncompleteGammaQ 输出落在 [0,1]', () => {
    for (const [s, x] of [[0.5, 0.1], [3, 5], [10, 20]] as const) {
      const q = upperIncompleteGammaQ(s, x);
      expect(q).toBeGreaterThanOrEqual(0);
      expect(q).toBeLessThanOrEqual(1);
    }
  });
});

describe('输入解析', () => {
  it('解析多分隔符数值并拒绝非法 token', () => {
    expect(parseNumbers('1, 2\n3;4')).toEqual([1, 2, 3, 4]);
    expect(() => parseNumbers('1, x')).toThrow(/不是合法数值/);
    expect(() => parseNumbers(' ')).toThrow(/为空/);
  });
});

describe('单样本 t 检验', () => {
  // 样本均值 5.5、无偏方差 5/3≈1.6667、SE=sqrt((5/3)/4)=0.6455，t=(5.5-5)/SE≈0.7746
  const sample = [4, 5, 6, 7];
  it('统计量、df 与手算一致，p 在合理区间', () => {
    const result = oneSampleTTest(sample, 5);
    expect(result.df).toBe(3);
    expect(result.intermediates.mean).toBeCloseTo(5.5, 10);
    expect(result.intermediates.variance).toBeCloseTo(5 / 3, 10);
    expect(result.statistic).toBeCloseTo(0.7746, 3);
    // t=0.7746、df=3 的双侧 p 真值约 0.4950（R: 2*pt(-0.7746,3)）
    expect(result.p).toBeCloseTo(0.495, 2);
    expect(result.p).toBeGreaterThan(0.4);
    expect(result.p).toBeLessThan(0.6);
    expect(result.rejectedAt05).toBe(false);
  });

  it('零方差抛错', () => {
    expect(() => oneSampleTTest([3, 3, 3], 3)).toThrow(/方差为 0/);
  });
});

describe('双样本 t 检验', () => {
  // 经典教材数据：两组睡眠增量
  const group1 = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0];
  const group2 = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4];

  it('Welch t 与 Satterthwaite df 符合公开结果（t≈-1.861, df≈17.8）', () => {
    const result = twoSampleTTest(group1, group2, false);
    expect(result.statistic).toBeCloseTo(-1.8608, 3);
    expect(result.df).toBeCloseTo(17.776, 2);
    expect(result.p).toBeCloseTo(0.0794, EPS);
  });

  it('pooled 等方差 t 检验 df=n1+n2-2', () => {
    const result = twoSampleTTest(group1, group2, true);
    expect(result.df).toBe(18);
    expect(result.statistic).toBeCloseTo(-1.8608, 2);
    expect(result.p).toBeGreaterThan(0.05);
  });

  it('两组完全相同 → t=0、p=1', () => {
    const result = twoSampleTTest([1, 2, 3, 4], [1, 2, 3, 4]);
    expect(result.statistic).toBeCloseTo(0, 10);
    expect(result.p).toBeCloseTo(1, 6);
  });
});

describe('卡方拟合优度', () => {
  it('均匀骰子数据：χ²、df=5、p 正确', () => {
    // 观测 60 次，期望每面 10
    const observed = [8, 12, 9, 11, 10, 10];
    const result = chiSquareGoodnessOfFit(observed);
    // χ² = (4+4+1+1+0+0)/10 = 1.0
    expect(result.statistic).toBeCloseTo(1.0, 10);
    expect(result.df).toBe(5);
    expect(result.p).toBeCloseTo(chiSquareRightTailP(1, 5), 10);
    expect(result.rejectedAt05).toBe(false);
  });

  it('期望计数 <5 产生告警', () => {
    // 总数 10、两类均匀期望各 5；改用总数 6 使期望=3 < 5
    const result = chiSquareGoodnessOfFit([1, 5], [3, 3]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('总数不一致与负数抛错', () => {
    expect(() => chiSquareGoodnessOfFit([10, 10], [3, 3])).toThrow(/不一致/);
    expect(() => chiSquareGoodnessOfFit([-1, 5])).toThrow(/不能为负/);
  });
});

describe('2×2 卡方独立性', () => {
  // 经典列联表
  const table = { a: 10, b: 20, c: 30, d: 40 };

  it('无校正 χ² 与手算一致', () => {
    const result = chiSquareIndependence2x2(table, false);
    // N=100，χ² = 100*(10*40-20*30)^2 / (30*70*40*60)
    const expected = (100 * (400 - 600) ** 2) / (30 * 70 * 40 * 60);
    expect(result.statistic).toBeCloseTo(expected, 10);
    expect(result.df).toBe(1);
    expect(result.p).toBeCloseTo(chiSquareRightTailP(expected, 1), 10);
  });

  it('Yates 校正后统计量更小', () => {
    const plain = chiSquareIndependence2x2(table, false);
    const corrected = chiSquareIndependence2x2(table, true);
    expect(corrected.statistic).toBeLessThan(plain.statistic);
  });

  it('完全独立（比例相同）χ²=0、p=1', () => {
    const result = chiSquareIndependence2x2({ a: 10, b: 20, c: 20, d: 40 }, false);
    expect(result.statistic).toBeCloseTo(0, 10);
    expect(result.p).toBeCloseTo(1, 6);
  });
});
