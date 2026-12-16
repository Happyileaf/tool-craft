import { describe, expect, it } from 'vitest';
import { COMMON_METRIC_SIZES } from '../constants';
import {
  calculateMaximumLength,
  calculateMinimumArea,
  calculateVoltageDrop,
  findMinimumStandardSize,
  type MaximumLengthInputs,
  type MinimumAreaInputs,
  type VoltageCalculationFailure,
  type VoltageCalculationResult,
  type VoltageDropInputs,
} from './voltage';

const baseInputs: VoltageDropInputs = {
  system: 'dc',
  material: 'copper',
  temperature: 20,
  voltageV: 24,
  currentA: 10,
  lengthM: 10,
  areaMm2: 6,
};

type AnyCalculationResult = VoltageCalculationResult | VoltageCalculationFailure;

function successful<T extends AnyCalculationResult>(
  result: T,
): Extract<T, { ok: true }> {
  if (!result.ok) {
    throw new Error(`预期计算成功，实际失败：${result.reason}`);
  }
  return result as Extract<T, { ok: true }>;
}

describe('calculateVoltageDrop', () => {
  it('按 DC 往返长度计算已知结果、压降百分比和末端电压', () => {
    const result = successful(calculateVoltageDrop(baseInputs));

    // 2 × 0.017241 Ω·mm²/m × 10 m × 10 A / 6 mm² = 0.5747 V
    expect(result.voltageDropV).toBeCloseTo(0.5747, 10);
    expect(result.voltageDropPercent).toBeCloseTo(2.3945833333, 8);
    expect(result.endVoltageV).toBeCloseTo(23.4253, 10);
    expect(result.circuitFactor).toBe(2);
    expect(result.rhoOhmMm2PerM).toBeCloseTo(0.017241, 12);
  });

  it('单相使用与 DC 相同的 2ρLI/S 系数', () => {
    const dc = successful(calculateVoltageDrop(baseInputs));
    const single = successful(
      calculateVoltageDrop({ ...baseInputs, system: 'single' }),
    );

    expect(single.voltageDropV).toBeCloseTo(dc.voltageDropV, 12);
    expect(single.endVoltageV).toBeCloseTo(dc.endVoltageV, 12);
  });

  it('三相使用 √3 而不是 2 作为回路系数', () => {
    const result = successful(
      calculateVoltageDrop({ ...baseInputs, system: 'three', voltageV: 380 }),
    );

    expect(result.circuitFactor).toBeCloseTo(Math.sqrt(3), 12);
    expect(result.voltageDropV).toBeCloseTo(0.4977047996, 9);
    expect(result.voltageDropPercent).toBeCloseTo(0.1309749473, 9);
    expect(result.endVoltageV).toBeCloseTo(379.5022952004, 9);
  });

  it('75°C 铜使用明确的线性温度修正系数', () => {
    const result = successful(
      calculateVoltageDrop({ ...baseInputs, temperature: 75 }),
    );
    const factor = 1 + 0.00393 * (75 - 20);

    expect(factor).toBeCloseTo(1.21615, 10);
    expect(result.temperatureFactor).toBeCloseTo(factor, 12);
    expect(result.rhoOhmMm2PerM).toBeCloseTo(0.02096764215, 12);
    expect(result.voltageDropV).toBeCloseTo(0.698921405, 9);
  });

  it('铝在相同条件下电阻高于铜', () => {
    const copper = successful(calculateVoltageDrop(baseInputs));
    const aluminum = successful(
      calculateVoltageDrop({ ...baseInputs, material: 'aluminum' }),
    );

    expect(aluminum.rhoOhmMm2PerM).toBeGreaterThan(copper.rhoOhmMm2PerM);
    expect(aluminum.voltageDropV).toBeGreaterThan(copper.voltageDropV);
  });

  it('压降随电流和长度增加，随截面积增加而减小', () => {
    const original = successful(calculateVoltageDrop(baseInputs)).voltageDropV;
    const moreCurrent = successful(
      calculateVoltageDrop({ ...baseInputs, currentA: 20 }),
    ).voltageDropV;
    const longer = successful(
      calculateVoltageDrop({ ...baseInputs, lengthM: 20 }),
    ).voltageDropV;
    const thicker = successful(
      calculateVoltageDrop({ ...baseInputs, areaMm2: 12 }),
    ).voltageDropV;

    expect(moreCurrent).toBeCloseTo(original * 2, 10);
    expect(longer).toBeCloseTo(original * 2, 10);
    expect(thicker).toBeCloseTo(original / 2, 10);
  });
});

describe('calculateMinimumArea', () => {
  const inputs: MinimumAreaInputs = {
    system: 'dc',
    material: 'copper',
    temperature: 20,
    voltageV: 24,
    currentA: 10,
    lengthM: 10,
    maxDropPercent: 3,
  };

  it('由允许压降反算最小截面并选择最小满足的公制与 AWG 规格', () => {
    const result = successful(calculateMinimumArea(inputs));

    expect(result.allowedDropV).toBeCloseTo(0.72, 12);
    expect(result.minimumAreaMm2).toBeCloseTo(4.7891666667, 8);
    expect(result.metricRecommendation?.label).toBe('6 mm²');
    expect(result.awgRecommendation?.label).toBe('10 AWG');
    expect(result.metricRecommendation?.areaMm2).toBeGreaterThanOrEqual(
      result.minimumAreaMm2,
    );
    expect(result.awgRecommendation?.areaMm2).toBeGreaterThanOrEqual(
      result.minimumAreaMm2,
    );
  });

  it('温度升高导致理论最小截面增大', () => {
    const at20 = successful(calculateMinimumArea(inputs));
    const at90 = successful(calculateMinimumArea({ ...inputs, temperature: 90 }));

    expect(at90.minimumAreaMm2).toBeGreaterThan(at20.minimumAreaMm2);
    expect(at90.temperatureFactor).toBeCloseTo(1 + 0.00393 * 70, 12);
  });

  it('规格表没有足够大的截面积时返回 null，而不是 Infinity', () => {
    const result = successful(
      calculateMinimumArea({ ...inputs, currentA: 100_000, lengthM: 10_000 }),
    );

    expect(Number.isFinite(result.minimumAreaMm2)).toBe(true);
    expect(result.metricRecommendation).toBeNull();
    expect(result.awgRecommendation).toBeNull();
  });

  it('严格按大于等于理论需求选择标准规格', () => {
    expect(findMinimumStandardSize(2.5, COMMON_METRIC_SIZES)?.label).toBe(
      '2.5 mm²',
    );
    expect(findMinimumStandardSize(2.500001, COMMON_METRIC_SIZES)?.label).toBe(
      '4 mm²',
    );
    expect(findMinimumStandardSize(Number.NaN, COMMON_METRIC_SIZES)).toBeNull();
  });
});

describe('calculateMaximumLength', () => {
  const inputs: MaximumLengthInputs = {
    system: 'dc',
    material: 'copper',
    temperature: 20,
    voltageV: 24,
    currentA: 10,
    areaMm2: 6,
    maxDropPercent: 3,
  };

  it('由允许压降反算最大单向长度，代回后恰好达到允许压降', () => {
    const result = successful(calculateMaximumLength(inputs));
    const expected = (0.72 * 6) / (2 * 0.017241 * 10);

    expect(result.maxLengthM).toBeCloseTo(expected, 10);
    expect(result.maxLengthM).toBeCloseTo(12.5282756, 6);

    const check = successful(
      calculateVoltageDrop({ ...inputs, lengthM: result.maxLengthM }),
    );
    expect(check.voltageDropV).toBeCloseTo(result.allowedDropV, 9);
    expect(check.voltageDropPercent).toBeCloseTo(3, 9);
  });

  it('最大长度与截面积成正比、与电流成反比', () => {
    const original = successful(calculateMaximumLength(inputs)).maxLengthM;
    const thicker = successful(
      calculateMaximumLength({ ...inputs, areaMm2: 12 }),
    ).maxLengthM;
    const higherCurrent = successful(
      calculateMaximumLength({ ...inputs, currentA: 20 }),
    ).maxLengthM;

    expect(thicker).toBeCloseTo(original * 2, 10);
    expect(higherCurrent).toBeCloseTo(original / 2, 10);
  });

  it('三相最大长度高于同条件 DC，因为回路系数更小', () => {
    const dc = successful(calculateMaximumLength(inputs));
    const three = successful(
      calculateMaximumLength({ ...inputs, system: 'three' }),
    );

    expect(three.maxLengthM).toBeCloseTo((dc.maxLengthM * 2) / Math.sqrt(3), 9);
  });
});

describe('边界校验', () => {
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, null, undefined])(
    '拒绝非法系统电压 %s，并给出中文错误',
    (voltageV) => {
      const result = calculateVoltageDrop({ ...baseInputs, voltageV });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toMatch(/系统电压/);
        expect(result.fieldErrors?.voltageV).toBeTruthy();
      }
    },
  );

  it('零电压不会产生压降百分比 Infinity 或 NaN', () => {
    const result = calculateVoltageDrop({ ...baseInputs, voltageV: 0 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain('不能为 0');
    }
  });

  it.each(['currentA', 'lengthM', 'areaMm2'] as const)(
    '拒绝 %s 的负数、空值和非有限值',
    (field) => {
      for (const value of [-2, null, Number.NEGATIVE_INFINITY]) {
        const result = calculateVoltageDrop({ ...baseInputs, [field]: value });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.fieldErrors?.[field]).toBeTruthy();
          expect(result.reason).toMatch(/不能|有效|填写/);
        }
      }
    },
  );

  it('拒绝非法相制、材料、温度和允许压降百分比', () => {
    expect(
      calculateVoltageDrop({
        ...baseInputs,
        system: 'two-phase' as unknown as 'dc',
      }).ok,
    ).toBe(false);
    expect(
      calculateVoltageDrop({
        ...baseInputs,
        material: 'silver' as unknown as 'copper',
      }).ok,
    ).toBe(false);
    expect(
      calculateVoltageDrop({
        ...baseInputs,
        temperature: 60 as unknown as 20,
      }).ok,
    ).toBe(false);

    for (const maxDropPercent of [0, -3, 100, Number.NaN, null]) {
      const result = calculateMinimumArea({
        ...baseInputs,
        maxDropPercent,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.fieldErrors?.maxDropPercent).toBeTruthy();
      }
    }
  });

  it('极端有限输入导致溢出时返回可读错误，不泄漏 Infinity / NaN', () => {
    const forward = calculateVoltageDrop({
      ...baseInputs,
      currentA: Number.MAX_VALUE,
      lengthM: Number.MAX_VALUE,
    });
    expect(forward.ok).toBe(false);
    if (!forward.ok) {
      expect(forward.reason).toContain('超出可表示范围');
    }

    const area = calculateMinimumArea({
      ...baseInputs,
      currentA: Number.MAX_VALUE,
      lengthM: Number.MAX_VALUE,
      maxDropPercent: 3,
    });
    expect(area.ok).toBe(false);

    const length = calculateMaximumLength({
      ...baseInputs,
      areaMm2: Number.MAX_VALUE,
      maxDropPercent: 3,
    });
    expect(length.ok).toBe(false);
  });
});
