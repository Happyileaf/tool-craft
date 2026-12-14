import { describe, expect, it } from 'vitest';

import { RATIO_UNITS } from '../constants';
import {
  componentAmount,
  convertToAll,
  findUnit,
  formatResult,
  fromRatio,
  parseNumeric,
  toRatio,
} from './ratio';

describe('parseNumeric', () => {
  it('parses valid numeric strings', () => {
    expect(parseNumeric('250')).toBe(250);
    expect(parseNumeric(' 1.5 ')).toBe(1.5);
    expect(parseNumeric('-0.01')).toBe(-0.01);
  });

  it('returns null for empty or invalid input', () => {
    expect(parseNumeric('')).toBeNull();
    expect(parseNumeric('   ')).toBeNull();
    expect(parseNumeric('abc')).toBeNull();
    expect(parseNumeric('Infinity')).toBeNull();
  });
});

describe('toRatio / fromRatio round trips', () => {
  it('anchors fixed conversion factors', () => {
    expect(toRatio(1, 'percent')).toBeCloseTo(0.01);
    expect(toRatio(1, 'permille')).toBeCloseTo(0.001);
    expect(toRatio(1, 'bp')).toBeCloseTo(0.0001);
    expect(toRatio(1, 'ppm')).toBeCloseTo(1e-6);
    expect(toRatio(1, 'ppb')).toBeCloseTo(1e-9);
    expect(toRatio(1, 'ppt')).toBeCloseTo(1e-12);
  });

  it('converts 1 percent to 10000 ppm and 100 basis points', () => {
    const ratio = toRatio(1, 'percent');
    expect(ratio).not.toBeNull();
    expect(fromRatio(ratio as number, 'ppm')).toBeCloseTo(10000);
    expect(fromRatio(ratio as number, 'bp')).toBeCloseTo(100);
    expect(fromRatio(ratio as number, 'permille')).toBeCloseTo(10);
  });

  it('converts 250 ppm to percent and permille', () => {
    const ratio = toRatio(250, 'ppm');
    expect(ratio).toBeCloseTo(0.00025);
    expect(fromRatio(ratio as number, 'percent')).toBeCloseTo(0.025);
    expect(fromRatio(ratio as number, 'permille')).toBeCloseTo(0.25);
  });

  it('converts 50 basis points to percent and ppm', () => {
    const ratio = toRatio(50, 'bp');
    expect(fromRatio(ratio as number, 'percent')).toBeCloseTo(0.5);
    expect(fromRatio(ratio as number, 'ppm')).toBeCloseTo(5000);
  });

  it('returns null for unknown unit', () => {
    expect(toRatio(1, 'nope')).toBeNull();
    expect(fromRatio(0.5, 'nope')).toBeNull();
  });

  it('round trips every supported unit', () => {
    for (const unit of RATIO_UNITS) {
      const ratio = toRatio(7, unit.key);
      expect(fromRatio(ratio as number, unit.key)).toBeCloseTo(7);
    }
  });
});

describe('convertToAll', () => {
  it('returns one row per unit in declared order', () => {
    const rows = convertToAll(1, 'percent');
    expect(rows).not.toBeNull();
    expect((rows ?? []).map((row) => row.key)).toEqual(RATIO_UNITS.map((u) => u.key));
  });

  it('produces the full conversion table for 1 percent', () => {
    const rows = convertToAll(1, 'percent') ?? [];
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    expect(byKey.percent).toBeCloseTo(1);
    expect(byKey.permille).toBeCloseTo(10);
    expect(byKey.bp).toBeCloseTo(100);
    expect(byKey.ppm).toBeCloseTo(10000);
    expect(byKey.ppb).toBeCloseTo(1e7);
    expect(byKey.ppt).toBeCloseTo(1e10);
  });

  it('returns null for unknown source unit', () => {
    expect(convertToAll(1, 'nope')).toBeNull();
  });
});

describe('componentAmount', () => {
  it('derives 250 mg solute from 1 kg at 250 ppm', () => {
    const ratio = toRatio(250, 'ppm') as number;
    // total = 1 kg = 1000 g；组分以克返回，再换毫克
    const grams = componentAmount(1000, ratio);
    expect(grams).toBeCloseTo(0.25);
    expect((grams as number) * 1000).toBeCloseTo(250);
  });

  it('rejects negative total or non-finite inputs', () => {
    expect(componentAmount(-1, 0.5)).toBeNull();
    expect(componentAmount(Number.NaN, 0.5)).toBeNull();
  });
});

describe('formatResult', () => {
  it('trims trailing zeros', () => {
    expect(formatResult(10)).toBe('10');
    expect(formatResult(0.25)).toBe('0.25');
  });

  it('uses exponential notation for extreme magnitudes', () => {
    expect(formatResult(1e-12)).toMatch(/e-12/);
    expect(formatResult(1e16)).toMatch(/e\+?16/);
  });
});

describe('findUnit', () => {
  it('finds known unit and misses unknown', () => {
    expect(findUnit('ppm')?.factor).toBe(1e-6);
    expect(findUnit('missing')).toBeUndefined();
  });
});
