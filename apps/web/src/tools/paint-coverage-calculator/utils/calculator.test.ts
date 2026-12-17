import { describe, expect, it } from 'vitest';

import { calculatePaintCoverage } from './calculator';
import type { PaintCoverageInput, PaintCoverageSuccess } from './calculator';

const BASE_INPUT: PaintCoverageInput = {
  length: 6,
  width: 4,
  height: 3,
  mode: 'walls',
  openings: [{ area: 2 }, { area: 4 }],
  coats: 2,
  coverageRate: 10,
  wastePercent: 0,
  bucketSize: 5,
  bucketPrice: 80,
};

function calculate(overrides: Partial<PaintCoverageInput> = {}) {
  return calculatePaintCoverage({ ...BASE_INPUT, ...overrides });
}

function success(overrides: Partial<PaintCoverageInput> = {}): PaintCoverageSuccess {
  const result = calculate(overrides);
  if (!result.ok) {
    throw new Error(`预期计算成功，实际错误：${result.error}`);
  }
  return result;
}

describe('calculatePaintCoverage 面积计算', () => {
  it('仅墙面：周长 × 层高并扣除多个洞口', () => {
    const result = success();

    // (6 + 4) × 2 × 3 = 60；洞口合计 6，净墙面 54。
    expect(result.wallGrossArea).toBeCloseTo(60);
    expect(result.openingTotalArea).toBeCloseTo(6);
    expect(result.openingDeduction).toBeCloseTo(6);
    expect(result.wallNetArea).toBeCloseTo(54);
    expect(result.ceilingArea).toBe(0);
    expect(result.effectiveArea).toBeCloseTo(54);
    expect(result.totalConstructionArea).toBeCloseTo(108);
    expect(result.theoreticalLiters).toBeCloseTo(10.8);
    expect(result.purchaseLiters).toBeCloseTo(10.8);
    expect(result.bucketCount).toBe(3);
    expect(result.estimatedCost).toBeCloseTo(240);
  });

  it('仅天花板：不扣洞口，即使洞口面积大于墙面毛面积也不影响结果', () => {
    const result = success({
      mode: 'ceiling',
      openings: [{ area: 50 }, { area: 100 }],
      coats: 1,
    });

    expect(result.wallGrossArea).toBe(0);
    expect(result.openingTotalArea).toBeCloseTo(150);
    expect(result.openingDeduction).toBe(0);
    expect(result.wallNetArea).toBe(0);
    expect(result.ceilingArea).toBeCloseTo(24);
    expect(result.effectiveArea).toBeCloseTo(24);
    expect(result.totalConstructionArea).toBeCloseTo(24);
  });

  it('墙面 + 天花板：墙面扣洞口后与天花板面积相加', () => {
    const result = success({ mode: 'both', coats: 1 });

    expect(result.wallGrossArea).toBeCloseTo(60);
    expect(result.wallNetArea).toBeCloseTo(54);
    expect(result.ceilingArea).toBeCloseTo(24);
    expect(result.effectiveArea).toBeCloseTo(78);
    expect(result.totalConstructionArea).toBeCloseTo(78);
    expect(result.theoreticalLiters).toBeCloseTo(7.8);
  });

  it('支持多个任意顺序的洞口面积，包括 0', () => {
    const result = success({
      openings: [{ area: 1.25 }, { area: 0 }, { area: 2.75 }, { area: 4 }],
    });

    expect(result.openingTotalArea).toBeCloseTo(8);
    expect(result.openingDeduction).toBeCloseTo(8);
    expect(result.wallNetArea).toBeCloseTo(52);
  });

  it('洞口恰好等于墙面毛面积时允许计算，净面积与桶数为 0', () => {
    const result = success({ openings: [{ area: 60 }], mode: 'walls' });

    expect(result.wallNetArea).toBe(0);
    expect(result.effectiveArea).toBe(0);
    expect(result.totalConstructionArea).toBe(0);
    expect(result.theoreticalLiters).toBe(0);
    expect(result.purchaseLiters).toBe(0);
    expect(result.bucketCount).toBe(0);
    expect(result.estimatedCost).toBe(0);
  });

  it('不误判浮点末位误差造成的洞口超面积，也不放行明显更大的洞口', () => {
    const room = { length: 0.1, width: 0.7, height: 0.5 } as const;
    const result = success({ ...room, openings: [{ area: 0.8 }] });

    expect(result.wallGrossArea).toBeCloseTo(0.8);
    expect(result.openingDeduction).toBeCloseTo(0.8);
    expect(result.wallNetArea).toBe(0);
    expect(result.effectiveArea).toBe(0);

    const exceeding = calculate({ ...room, openings: [{ area: 0.81 }] });
    expect(exceeding.ok).toBe(false);
    if (!exceeding.ok) {
      expect(exceeding.error).toContain('超过墙面毛面积');
    }
  });
});

describe('calculatePaintCoverage 遍数、损耗、包装与成本', () => {
  it('总施工面积与遍数成正比', () => {
    const twoCoats = success({
      mode: 'ceiling',
      openings: [],
      coats: 2,
      coverageRate: 8,
    });
    const threeCoats = success({
      mode: 'ceiling',
      openings: [],
      coats: 3,
      coverageRate: 8,
    });

    expect(twoCoats.effectiveArea).toBeCloseTo(24);
    expect(twoCoats.totalConstructionArea).toBeCloseTo(48);
    expect(threeCoats.totalConstructionArea).toBeCloseTo(72);
    expect(threeCoats.theoreticalLiters).toBeCloseTo(9);
  });

  it('采购量在理论漆量基础上增加损耗百分比', () => {
    const noWaste = success({
      mode: 'ceiling',
      openings: [],
      coats: 1,
      coverageRate: 10,
      wastePercent: 0,
    });
    const tenPercent = success({
      mode: 'ceiling',
      openings: [],
      coats: 1,
      coverageRate: 10,
      wastePercent: 10,
    });
    const twentyFivePercent = success({
      mode: 'ceiling',
      openings: [],
      coats: 1,
      coverageRate: 10,
      wastePercent: 25,
    });

    expect(noWaste.theoreticalLiters).toBeCloseTo(2.4);
    expect(noWaste.purchaseLiters).toBeCloseTo(2.4);
    expect(tenPercent.purchaseLiters).toBeCloseTo(2.64);
    expect(twentyFivePercent.purchaseLiters).toBeCloseTo(3);
  });

  it('采购量除以桶容量后向上取整，整除时不多算一桶', () => {
    const common = {
      length: 5,
      width: 4,
      mode: 'ceiling' as const,
      openings: [],
      coats: 1,
      coverageRate: 2,
      wastePercent: 0,
    };
    const partialBucket = success({ ...common, bucketSize: 3 });
    const exactBucket = success({ ...common, bucketSize: 5 });

    // 天花板 20 m² ÷ 2 m²/L = 10 L；10 / 3 向上取整为 4 桶，10 / 5 恰好为 2 桶。
    expect(partialBucket.purchaseLiters).toBeCloseTo(10);
    expect(partialBucket.bucketCount).toBe(4);
    expect(exactBucket.purchaseLiters).toBeCloseTo(10);
    expect(exactBucket.bucketCount).toBe(2);
  });

  it('有涂刷面积但不足一桶时至少计 1 桶', () => {
    const result = success({
      length: 1,
      width: 1,
      height: 2.5,
      mode: 'ceiling',
      openings: [],
      coats: 1,
      coverageRate: 100,
      wastePercent: 0,
      bucketSize: 5,
    });

    expect(result.purchaseLiters).toBeCloseTo(0.01);
    expect(result.bucketCount).toBe(1);
  });

  it('预计成本等于整桶数乘单价，价格缺省时为 null', () => {
    const result = success({
      mode: 'ceiling',
      openings: [],
      coats: 1,
      coverageRate: 2,
      wastePercent: 0,
      bucketSize: 4,
      bucketPrice: 89.9,
    });

    expect(result.bucketCount).toBe(3);
    expect(result.estimatedCost).toBeCloseTo(269.7);

    const withoutPrice = success({ bucketPrice: null });
    expect(withoutPrice.estimatedCost).toBeNull();

    const undefinedPrice = success({ bucketPrice: undefined });
    expect(undefinedPrice.estimatedCost).toBeNull();

    const freeBucket = success({ bucketPrice: 0 });
    expect(freeBucket.estimatedCost).toBe(0);
  });
});

describe('calculatePaintCoverage 错误处理', () => {
  it.each(['walls', 'both'] as const)('%s 模式下洞口总面积超过墙面毛面积必须报错', (mode) => {
    const result = calculate({ mode, openings: [{ area: 55 }, { area: 5.01 }] });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('超过墙面毛面积');
      expect(result.error).toContain('60');
    }
  });

  it.each([
    [{ length: 0 }, '房间长度'],
    [{ length: -6 }, '房间长度'],
    [{ length: Number.NaN }, '房间长度'],
    [{ length: Number.POSITIVE_INFINITY }, '房间长度'],
    [{ width: 0 }, '房间宽度'],
    [{ width: -4 }, '房间宽度'],
    [{ height: 0 }, '层高'],
    [{ height: -3 }, '层高'],
    [{ coats: 0 }, '涂刷遍数'],
    [{ coats: -1 }, '涂刷遍数'],
    [{ coats: 1.5 }, '整数'],
    [{ coats: Number.NaN }, '涂刷遍数'],
    [{ coverageRate: 0 }, '涂布率'],
    [{ coverageRate: -10 }, '涂布率'],
    [{ coverageRate: Number.POSITIVE_INFINITY }, '涂布率'],
    [{ wastePercent: -1 }, '损耗'],
    [{ wastePercent: 101 }, '损耗'],
    [{ wastePercent: Number.NaN }, '损耗'],
    [{ bucketSize: 0 }, '桶容量'],
    [{ bucketSize: -5 }, '桶容量'],
    [{ bucketPrice: -1 }, '价格'],
    [{ bucketPrice: Number.POSITIVE_INFINITY }, '价格'],
    [{ openings: [{ area: -0.01 }] }, '第 1 个洞口'],
    [{ openings: [{ area: Number.NaN }] }, '第 1 个洞口'],
    [{ openings: [{ area: 1 }, { area: Number.NEGATIVE_INFINITY }] }, '第 2 个洞口'],
    [{ mode: 'unknown' as PaintCoverageInput['mode'] }, '涂刷模式'],
  ])('非法输入 %j 返回明确错误：%s', (overrides, expectedMessage) => {
    const result = calculate(overrides);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain(expectedMessage);
    }
  });
});

describe('calculatePaintCoverage 输出约束', () => {
  it('成功结果中的数值均有限且非负', () => {
    const result = success({ mode: 'both', openings: [{ area: 1.5 }, { area: 2.5 }] });

    expect(result.ok).toBe(true);
    const numericValues = [
      result.wallGrossArea,
      result.openingTotalArea,
      result.openingDeduction,
      result.wallNetArea,
      result.ceilingArea,
      result.effectiveArea,
      result.totalConstructionArea,
      result.theoreticalLiters,
      result.purchaseLiters,
      result.bucketCount,
      result.estimatedCost,
    ].filter((value): value is number => value !== null);

    for (const value of numericValues) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });
});
