import { describe, it, expect } from 'vitest';
import {
  calculateBridge,
  parseResistance,
  singleArmDeltaOutput,
  solveUnknownR4,
  validateBridgeInputs,
} from './bridge';
import { DEFAULT_BRIDGE, DEFAULT_VSOURCE } from '../constants';

describe('balanced bridge', () => {
  it('treats an equal-arm bridge as balanced with zero output', () => {
    const result = calculateBridge({
      resistors: { ...DEFAULT_BRIDGE },
      vSource: DEFAULT_VSOURCE,
    });
    expect(result.balanced).toBe(true);
    expect(result.vOut).toBeCloseTo(0, 10);
    expect(result.voltageA).toBeCloseTo(2.5, 10);
    expect(result.voltageD).toBeCloseTo(2.5, 10);
    expect(result.imbalanceRatio).toBeCloseTo(0, 12);
    expect(result.solvedR4).toBeNull();
  });

  it('recognizes balance via cross products even with unequal arms', () => {
    // R1·R4 = 1000·2000 = 2e6；R2·R3 = 2000·1000 = 2e6
    const result = calculateBridge({
      resistors: { r1: 1000, r2: 2000, r3: 1000, r4: 2000 },
      vSource: 10,
    });
    expect(result.balanced).toBe(true);
    expect(result.vOut).toBeCloseTo(0, 10);
  });
});

describe('unknown arm solver', () => {
  it('solves R4 = R2*R3/R1', () => {
    expect(solveUnknownR4(1000, 2000, 4000)).toBeCloseTo(8000, 10);
  });

  it('fills the unknown arm and reports a balanced state', () => {
    const result = calculateBridge({
      resistors: { r1: 1000, r2: 2000, r3: 4000, r4: null },
      vSource: 10,
    });
    expect(result.errors).toEqual([]);
    expect(result.solvedR4).toBeCloseTo(8000, 10);
    expect(result.balanced).toBe(true);
  });

  it('rejects non-positive known arms', () => {
    expect(() => solveUnknownR4(0, 1000, 1000)).toThrow();
  });
});

describe('unbalanced output voltage', () => {
  it('matches the manual divider calculation for a fixed vector', () => {
    // R1=1k R2=1k → VA = 2.5V；R3=1k R4=2k → VD = 5·2000/3000 ≈ 3.333V
    const result = calculateBridge({
      resistors: { r1: 1000, r2: 1000, r3: 1000, r4: 2000 },
      vSource: 5,
    });
    expect(result.balanced).toBe(false);
    expect(result.voltageA).toBeCloseTo(2.5, 10);
    expect(result.voltageD).toBeCloseTo(3.333333333, 6);
    expect(result.vOut).toBeCloseTo(-0.833333333, 6);
  });

  it('flips polarity symmetrically for mirrored imbalance', () => {
    const a = calculateBridge({
      resistors: { r1: 1000, r2: 1000, r3: 1000, r4: 2000 },
      vSource: 5,
    });
    const b = calculateBridge({
      resistors: { r1: 1000, r2: 1000, r3: 2000, r4: 1000 },
      vSource: 5,
    });
    expect(a.vOut).toBeCloseTo(-b.vOut, 10);
  });
});

describe('input validation', () => {
  it('collects all field errors', () => {
    const errors = validateBridgeInputs({
      resistors: { r1: -1, r2: 0, r3: 1000, r4: 1000 },
      vSource: 0,
    });
    expect(errors).toHaveLength(3);
  });

  it('returns errors instead of numbers for invalid input', () => {
    const result = calculateBridge({
      resistors: { r1: 0, r2: 1000, r3: 1000, r4: 1000 },
      vSource: 5,
    });
    expect(result.balanced).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(Number.isNaN(result.vOut)).toBe(true);
  });
});

describe('single-arm small-signal analysis', () => {
  it('gives zero output at zero change', () => {
    const out = singleArmDeltaOutput(1000, 5, 0);
    expect(out.exact).toBeCloseTo(0, 12);
    expect(out.linearApprox).toBeCloseTo(0, 12);
    expect(out.relativeError).toBe(0);
  });

  it('keeps the linear approximation accurate for small strain and diverging for large strain', () => {
    const small = singleArmDeltaOutput(1000, 5, 0.001);
    expect(small.relativeError).toBeLessThan(0.002);

    const large = singleArmDeltaOutput(1000, 5, 0.1);
    expect(large.relativeError).toBeGreaterThan(small.relativeError);
    expect(large.relativeError).toBeLessThan(0.15);
  });

  it('rejects invalid base parameters', () => {
    expect(() => singleArmDeltaOutput(0, 5, 0.01)).toThrow();
  });
});

describe('parseResistance', () => {
  it('parses plain ohms and k/M suffixes', () => {
    expect(parseResistance('1000')).toEqual({ ok: true, value: 1000 });
    expect(parseResistance('2.2k')).toEqual({ ok: true, value: 2200 });
    expect(parseResistance('1M')).toEqual({ ok: true, value: 1e6 });
    const parsedOhm = parseResistance('470Ω');
    expect(parsedOhm.ok).toBe(true);
    if (parsedOhm.ok) {
      expect(parsedOhm.value).toBeCloseTo(470, 10);
    }
  });

  it('rejects empty and malformed input', () => {
    expect(parseResistance('   ').ok).toBe(false);
    expect(parseResistance('abc').ok).toBe(false);
    expect(parseResistance('-5').ok).toBe(false);
  });
});
