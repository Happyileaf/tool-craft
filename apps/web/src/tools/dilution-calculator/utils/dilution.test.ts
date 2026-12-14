import { describe, expect, it } from 'vitest';

import { ConcentrationUnitEnum, DilutionUnknownEnum } from '../constants';
import {
  convertConcentration,
  formatResult,
  parseNumeric,
  serialDilution,
  solveDilution,
  toMolPerLiter,
} from './dilution';

describe('parseNumeric', () => {
  it('解析合法数值并容忍空白', () => {
    expect(parseNumeric('250')).toBe(250);
    expect(parseNumeric(' 1.5 ')).toBe(1.5);
    expect(parseNumeric('0')).toBe(0);
  });

  it('空串、文本与 Infinity 全部拦截', () => {
    expect(parseNumeric('')).toBeNull();
    expect(parseNumeric('   ')).toBeNull();
    expect(parseNumeric('abc')).toBeNull();
    expect(parseNumeric('Infinity')).toBeNull();
    expect(parseNumeric('-Infinity')).toBeNull();
  });
});

describe('solveDilution 模块 A', () => {
  it('C1=10, V1=25, C2=1 求 V2 得 250，补溶剂 225', () => {
    const result = solveDilution(DilutionUnknownEnum.V2, {
      [DilutionUnknownEnum.C1]: 10,
      [DilutionUnknownEnum.V1]: 25,
      [DilutionUnknownEnum.C2]: 1,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBeCloseTo(250);
      expect(result.solventToAdd).toBeCloseTo(225);
    }
  });

  it('C1=10, C2=1, V2=250 求 V1 得 25', () => {
    const result = solveDilution(DilutionUnknownEnum.V1, {
      [DilutionUnknownEnum.C1]: 10,
      [DilutionUnknownEnum.C2]: 1,
      [DilutionUnknownEnum.V2]: 250,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBeCloseTo(25);
      expect(result.solventToAdd).toBeNull();
    }
  });

  it('求 C1 与 C2 两个分支', () => {
    const c1 = solveDilution(DilutionUnknownEnum.C1, {
      [DilutionUnknownEnum.V1]: 25,
      [DilutionUnknownEnum.C2]: 1,
      [DilutionUnknownEnum.V2]: 250,
    });
    expect(c1.ok).toBe(true);
    if (c1.ok) {
      expect(c1.value).toBeCloseTo(10);
    }

    const c2 = solveDilution(DilutionUnknownEnum.C2, {
      [DilutionUnknownEnum.C1]: 10,
      [DilutionUnknownEnum.V1]: 25,
      [DilutionUnknownEnum.V2]: 250,
    });
    expect(c2.ok).toBe(true);
    if (c2.ok) {
      expect(c2.value).toBeCloseTo(1);
    }
  });

  it('V2 < V1 时报错', () => {
    const result = solveDilution(DilutionUnknownEnum.V2, {
      [DilutionUnknownEnum.C1]: 1,
      [DilutionUnknownEnum.V1]: 100,
      [DilutionUnknownEnum.C2]: 10,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain('终体积不能小于初体积');
    }
  });

  it('零、负值或缺失输入被拦截', () => {
    const zero = solveDilution(DilutionUnknownEnum.V2, {
      [DilutionUnknownEnum.C1]: 0,
      [DilutionUnknownEnum.V1]: 25,
      [DilutionUnknownEnum.C2]: 1,
    });
    expect(zero.ok).toBe(false);

    const negative = solveDilution(DilutionUnknownEnum.V1, {
      [DilutionUnknownEnum.C1]: -10,
      [DilutionUnknownEnum.C2]: 1,
      [DilutionUnknownEnum.V2]: 250,
    });
    expect(negative.ok).toBe(false);
  });
});

describe('toMolPerLiter / convertConcentration 模块 B', () => {
  it('1 mol/L NaOH（M=40）输出 40 g/L = 40 mg/mL = 40 μg/μL', () => {
    const rows = convertConcentration(1, ConcentrationUnitEnum.MOL_PER_LITER, 40, 1);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    expect(byKey.get(ConcentrationUnitEnum.GRAM_PER_LITER)?.value).toBeCloseTo(40);
    expect(byKey.get(ConcentrationUnitEnum.MG_PER_ML)?.value).toBeCloseTo(40);
    expect(byKey.get(ConcentrationUnitEnum.UG_PER_UL)?.value).toBeCloseTo(40);
  });

  it('ρ=1.0 时 %(w/w)=4，ppm=40000', () => {
    const rows = convertConcentration(1, ConcentrationUnitEnum.MOL_PER_LITER, 40, 1);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    expect(byKey.get(ConcentrationUnitEnum.WEIGHT_PERCENT)?.value).toBeCloseTo(4);
    expect(byKey.get(ConcentrationUnitEnum.PPM)?.value).toBeCloseTo(40000);
    expect(byKey.get(ConcentrationUnitEnum.MOL_PER_LITER)?.value).toBeCloseTo(1);
  });

  it('缺少摩尔质量时依赖项标注原因而不崩溃', () => {
    const rows = convertConcentration(1, ConcentrationUnitEnum.MOL_PER_LITER, null, 1);
    const gL = rows.find((row) => row.key === ConcentrationUnitEnum.GRAM_PER_LITER);
    expect(gL?.value).toBeNull();
    expect(gL?.unavailableReason).toContain('摩尔质量');
  });

  it('缺少密度时 %(w/w) 标注需密度', () => {
    const rows = convertConcentration(1, ConcentrationUnitEnum.MOL_PER_LITER, 40, null);
    const ww = rows.find((row) => row.key === ConcentrationUnitEnum.WEIGHT_PERCENT);
    expect(ww?.value).toBeNull();
    expect(ww?.unavailableReason).toContain('密度');
    // 不依赖密度的 ppm 仍可计算
    const ppm = rows.find((row) => row.key === ConcentrationUnitEnum.PPM);
    expect(ppm?.value).toBeCloseTo(40000);
  });

  it('g/L 输入经 M=40 归一化回 1 mol/L', () => {
    expect(
      toMolPerLiter(40, ConcentrationUnitEnum.GRAM_PER_LITER, 40, null),
    ).toBeCloseTo(1);
    expect(
      toMolPerLiter(40, ConcentrationUnitEnum.MG_PER_ML, 40, null),
    ).toBeCloseTo(1);
    expect(
      toMolPerLiter(40, ConcentrationUnitEnum.UG_PER_UL, 40, null),
    ).toBeCloseTo(1);
  });

  it('ppm 与 %(w/w) 输入可反向归一化为 mol/L', () => {
    expect(
      toMolPerLiter(40000, ConcentrationUnitEnum.PPM, 40, null),
    ).toBeCloseTo(1);
    expect(
      toMolPerLiter(4, ConcentrationUnitEnum.WEIGHT_PERCENT, 40, 1),
    ).toBeCloseTo(1);
  });

  it('%(w/w) 输入缺密度时返回 null', () => {
    expect(
      toMolPerLiter(4, ConcentrationUnitEnum.WEIGHT_PERCENT, 40, null),
    ).toBeNull();
  });
});

describe('serialDilution 模块 C', () => {
  it('C0=1000, factor=10, n=3 得到 [1000,100,10,1] 与百分比 [100,10,1,0.1]', () => {
    const result = serialDilution(1000, 10, 3);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows.map((row) => row.level)).toEqual([0, 1, 2, 3]);
      expect(result.rows.map((row) => row.concentration)).toEqual([1000, 100, 10, 1]);
      expect(result.rows.map((row) => row.percent)).toEqual([100, 10, 1, 0.1]);
    }
  });

  it('非整数倍 factor=2 的分级浓度', () => {
    const result = serialDilution(8, 2, 3);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows.map((row) => row.concentration)).toEqual([8, 4, 2, 1]);
    }
  });

  it('非法输入全部拦截：零、负、factor≤1、级数越界', () => {
    expect(serialDilution(0, 10, 3).ok).toBe(false);
    expect(serialDilution(1000, -10, 3).ok).toBe(false);
    expect(serialDilution(1000, 1, 3).ok).toBe(false);
    expect(serialDilution(1000, 10, 0).ok).toBe(false);
    expect(serialDilution(1000, 10, 21).ok).toBe(false);
    expect(serialDilution(1000, 10, 2.5).ok).toBe(false);
  });
});

describe('formatResult', () => {
  it('去除尾随零并保留有效小数', () => {
    expect(formatResult(250)).toBe('250');
    expect(formatResult(0.1)).toBe('0.1');
    expect(formatResult(1 / 3)).toBe('0.3333333333');
  });

  it('极小/极大数使用指数记数法', () => {
    expect(formatResult(1e-12)).toMatch(/e-12/);
    expect(formatResult(1e16)).toMatch(/e\+?16/);
  });
});
