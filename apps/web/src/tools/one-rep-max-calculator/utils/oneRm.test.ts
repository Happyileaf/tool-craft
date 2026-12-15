import { describe, expect, it } from 'vitest';
import { RELIABLE_REPS_LIMIT, TRAINING_MAX_PERCENT, TRAINING_MIN_PERCENT } from '../constants';
import {
  brzycki,
  buildResultText,
  buildTrainingTable,
  convertWeight,
  epley,
  estimateOneRm,
  kgToPounds,
  lombardi,
  poundsToKg,
  roundWeight,
  trainingPercents,
  validateInput,
  wathan,
} from './oneRm';

describe('validateInput 输入校验', () => {
  it('接受合法的正重量与正整数次数', () => {
    expect(() => validateInput(100, 10)).not.toThrow();
    expect(() => validateInput(0.5, 1)).not.toThrow();
  });

  it('拒绝零 / 负 / 非有限重量', () => {
    expect(() => validateInput(0, 10)).toThrow('重量');
    expect(() => validateInput(-20, 10)).toThrow('重量');
    expect(() => validateInput(Number.NaN, 10)).toThrow('重量');
    expect(() => validateInput(Number.POSITIVE_INFINITY, 10)).toThrow('重量');
  });

  it('拒绝零 / 负 / 非整数次数', () => {
    expect(() => validateInput(100, 0)).toThrow('正整数');
    expect(() => validateInput(100, -3)).toThrow('正整数');
    expect(() => validateInput(100, 2.5)).toThrow('正整数');
    expect(() => validateInput(100, Number.NaN)).toThrow('正整数');
  });

  it('拒绝超出合理范围的输入', () => {
    expect(() => validateInput(5000, 10)).toThrow('重量');
    expect(() => validateInput(100, 200)).toThrow('次数');
  });
});

describe('100kg × 10 次各公式固定预期', () => {
  const weight = 100;
  const reps = 10;

  it('Epley ≈ 133.3（w × (1 + r/30)）', () => {
    expect(epley(weight, reps)).toBeCloseTo(133.3, 1);
    expect(epley(weight, reps)).toBeCloseTo(133.3333333, 4);
  });

  it('Brzycki ≈ 133.3（w × 36 / 27）', () => {
    expect(brzycki(weight, reps)).toBeCloseTo(133.3, 1);
    expect(brzycki(weight, reps)).toBeCloseTo(133.3333333, 4);
  });

  it('Lombardi ≈ 125.9（w × 10^0.10）', () => {
    expect(lombardi(weight, reps)).toBeCloseTo(125.9, 1);
    expect(lombardi(weight, reps)).toBeCloseTo(125.8925412, 4);
  });

  it('Wathan ≈ 130.9', () => {
    expect(wathan(weight, reps)).toBeCloseTo(130.9, 1);
    expect(wathan(weight, reps)).toBeCloseTo(130.9342734, 4);
  });

  it('estimateOneRm 同时给出 5 条结果，均值 ≈ 130.9', () => {
    const result = estimateOneRm(weight, reps);
    expect(result.formulas).toHaveLength(5);
    expect(result.formulas.map((item) => item.key)).toEqual([
      'epley',
      'brzycki',
      'lombardi',
      'wathan',
      'average',
    ]);
    expect(result.average.key).toBe('average');
    expect(result.average.oneRm).toBeCloseTo(130.8733703, 4);
    expect(result.average.oneRm).toBeCloseTo(130.9, 1);
    // 均值等于四个独立公式的算术平均
    const independent = result.formulas.slice(0, 4);
    const manualAverage =
      independent.reduce((sum, item) => sum + item.oneRm, 0) / independent.length;
    expect(result.average.oneRm).toBeCloseTo(manualAverage, 10);
  });

  it('ratioPercent 为相对输入重量的提升百分比', () => {
    const result = estimateOneRm(weight, reps);
    const epleyRow = result.formulas.find((item) => item.key === 'epley');
    expect(epleyRow?.ratioPercent).toBeCloseTo(33.3333, 3);
  });
});

describe('reps = 1 回到输入重量', () => {
  it('四个独立公式在单次时直接返回原重量', () => {
    expect(epley(80, 1)).toBe(80);
    expect(brzycki(80, 1)).toBe(80);
    expect(lombardi(80, 1)).toBe(80);
    expect(wathan(80, 1)).toBe(80);
  });

  it('estimateOneRm 在单次时所有结果（含均值）均等于原重量', () => {
    const result = estimateOneRm(80, 1);
    for (const item of result.formulas) {
      expect(item.oneRm).toBe(80);
      expect(item.ratioPercent).toBeCloseTo(0, 10);
    }
    expect(result.lowConfidence).toBe(false);
  });
});

describe('可信度警告', () => {
  it(`reps <= ${RELIABLE_REPS_LIMIT} 不标记低可信度`, () => {
    expect(estimateOneRm(100, RELIABLE_REPS_LIMIT).lowConfidence).toBe(false);
    expect(estimateOneRm(100, 6).lowConfidence).toBe(false);
  });

  it(`reps > ${RELIABLE_REPS_LIMIT} 标记低可信度但仍然计算`, () => {
    const result = estimateOneRm(100, 15);
    expect(result.lowConfidence).toBe(true);
    expect(result.average.oneRm).toBeGreaterThan(100);
    expect(Number.isFinite(result.average.oneRm)).toBe(true);
  });
});

describe('kg / lb 单位换算', () => {
  it('1 lb = 0.45359237 kg', () => {
    expect(poundsToKg(1)).toBeCloseTo(0.45359237, 8);
    expect(poundsToKg(220.462)).toBeCloseTo(100, 2);
  });

  it('100 kg ≈ 220.46 lb', () => {
    expect(kgToPounds(100)).toBeCloseTo(220.4623, 3);
  });

  it('kgToPounds 与 poundsToKg 互为逆运算', () => {
    expect(poundsToKg(kgToPounds(72.5))).toBeCloseTo(72.5, 10);
    expect(kgToPounds(poundsToKg(160))).toBeCloseTo(160, 10);
  });

  it('convertWeight 同单位原样返回，跨单位按常量换算', () => {
    expect(convertWeight(100, 'kg', 'kg')).toBe(100);
    expect(convertWeight(100, 'kg', 'lb')).toBeCloseTo(220.4623, 3);
    expect(convertWeight(100, 'lb', 'kg')).toBeCloseTo(45.359237, 6);
  });

  it('换算函数拒绝非正输入', () => {
    expect(() => poundsToKg(0)).toThrow();
    expect(() => kgToPounds(-5)).toThrow();
  });
});

describe('训练表 buildTrainingTable', () => {
  const oneRm = estimateOneRm(100, 10).average.oneRm;
  const table = buildTrainingTable(oneRm);

  it('共 11 档，百分比覆盖 50%–100% 每 5%', () => {
    expect(table).toHaveLength(11);
    expect(trainingPercents()).toEqual([50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]);
    expect(table.map((row) => row.percent)).toEqual(
      expect.arrayContaining(trainingPercents()),
    );
  });

  it('100% 档重量等于 1RM，50% 档重量等于 1RM 的一半', () => {
    const full = table.find((row) => row.percent === TRAINING_MAX_PERCENT);
    const half = table.find((row) => row.percent === TRAINING_MIN_PERCENT);
    expect(full?.weight).toBeCloseTo(oneRm, 10);
    expect(half?.weight).toBeCloseTo(oneRm / 2, 10);
  });

  it('每档重量 = 1RM × percent / 100，且含建议次数与目标', () => {
    for (const row of table) {
      expect(row.weight).toBeCloseTo((oneRm * row.percent) / 100, 10);
      expect(row.suggestedReps.length).toBeGreaterThan(0);
      expect(row.goal.length).toBeGreaterThan(0);
    }
  });

  it('拒绝非正 1RM', () => {
    expect(() => buildTrainingTable(0)).toThrow();
    expect(() => buildTrainingTable(-10)).toThrow();
  });
});

describe('展示辅助函数', () => {
  it('roundWeight 默认保留 1 位小数', () => {
    expect(roundWeight(133.3333333)).toBe(133.3);
    expect(roundWeight(125.8925412, 2)).toBe(125.89);
  });

  it('buildResultText 含输入、5 条公式与单位', () => {
    const result = estimateOneRm(100, 10);
    const text = buildResultText(result, 'kg');
    expect(text).toContain('100 kg × 10');
    expect(text).toContain('Epley');
    expect(text).toContain('133.3 kg');
    expect(text.split('\n')).toHaveLength(6);
  });

  it('低可信度结果文本包含警告', () => {
    const text = buildResultText(estimateOneRm(100, 15), 'lb');
    expect(text).toContain('可信度');
    expect(text).toContain('lb');
  });
});
