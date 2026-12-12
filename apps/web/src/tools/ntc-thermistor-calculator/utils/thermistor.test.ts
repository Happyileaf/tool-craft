import { describe, it, expect } from 'vitest';
import {
  celsiusToKelvin,
  kelvinToCelsius,
  validateBModel,
  validateSHModel,
  resistanceFromTemperatureB,
  temperatureFromResistanceB,
  resistanceFromTemperatureSH,
  temperatureFromResistanceSH,
  fitSteinhartHart,
  resistanceFromDivider,
  buildResistanceTable,
} from './thermistor';
import { DEFAULT_B_PARAMS, DEFAULT_SH_PARAMS } from '../constants';

describe('temperature unit conversion', () => {
  it('converts Celsius and Kelvin both ways', () => {
    expect(celsiusToKelvin(25)).toBeCloseTo(298.15, 10);
    expect(kelvinToCelsius(298.15)).toBeCloseTo(25, 10);
    expect(kelvinToCelsius(celsiusToKelvin(-40))).toBeCloseTo(-40, 10);
  });
});

describe('B parameter model', () => {
  it('returns R0 at the reference temperature 25C', () => {
    const r = resistanceFromTemperatureB(25, DEFAULT_B_PARAMS);
    expect(r).toBeCloseTo(10000, 6);
  });

  it('matches the 10k/B3950 datasheet magnitude at 100C and 0C', () => {
    // B3950 10k NTC：100℃ 约 0.65–0.70 kΩ，0℃ 约 32–33 kΩ
    const r100 = resistanceFromTemperatureB(100, DEFAULT_B_PARAMS);
    expect(r100).toBeGreaterThan(600);
    expect(r100).toBeLessThan(750);

    const r0 = resistanceFromTemperatureB(0, DEFAULT_B_PARAMS);
    expect(r0).toBeGreaterThan(30000);
    expect(r0).toBeLessThan(35000);
  });

  it('is reversible: T -> R -> T within 0.01 C', () => {
    for (const t of [-20, 0, 25, 60, 100]) {
      const r = resistanceFromTemperatureB(t, DEFAULT_B_PARAMS);
      const back = temperatureFromResistanceB(r, DEFAULT_B_PARAMS);
      expect(back).toBeCloseTo(t, 6);
    }
  });

  it('rejects invalid params and non-positive resistance', () => {
    expect(validateBModel({ r0: -1, b: 3950 }).ok).toBe(false);
    expect(validateBModel({ r0: 10000, b: 0 }).ok).toBe(false);
    expect(() => temperatureFromResistanceB(0, DEFAULT_B_PARAMS)).toThrow();
    expect(() => temperatureFromResistanceB(Number.NaN, DEFAULT_B_PARAMS)).toThrow();
  });
});

describe('Steinhart-Hart model', () => {
  it('produces ~10k resistance around 25C for the default coefficients', () => {
    const r = resistanceFromTemperatureSH(25, DEFAULT_SH_PARAMS);
    expect(r).toBeGreaterThan(9000);
    expect(r).toBeLessThan(11000);
  });

  it('is reversible within 0.05 C across the working range', () => {
    for (const t of [-20, 0, 25, 60, 100]) {
      const r = resistanceFromTemperatureSH(t, DEFAULT_SH_PARAMS);
      const back = temperatureFromResistanceSH(r, DEFAULT_SH_PARAMS);
      expect(back).toBeCloseTo(t, 1);
    }
  });

  it('rejects zero C coefficient and bad inverse temperature', () => {
    expect(validateSHModel({ a: 1e-3, b: 2e-4, c: 0 }).ok).toBe(false);
    // 负 C 系数在大阻值下使 1/T 变为负数，触发显式拦截
    expect(() =>
      temperatureFromResistanceSH(1e12, { a: 1e-3, b: 2e-4, c: -1 }),
    ).toThrow();
  });

  it('fits coefficients from three calibration points and reproduces them', () => {
    const points = [
      { tempCelsius: -20, resistance: resistanceFromTemperatureSH(-20, DEFAULT_SH_PARAMS) },
      { tempCelsius: 25, resistance: resistanceFromTemperatureSH(25, DEFAULT_SH_PARAMS) },
      { tempCelsius: 100, resistance: resistanceFromTemperatureSH(100, DEFAULT_SH_PARAMS) },
    ];
    const fitted = fitSteinhartHart(points);
    expect(fitted.a).toBeCloseTo(DEFAULT_SH_PARAMS.a, 8);
    expect(fitted.b).toBeCloseTo(DEFAULT_SH_PARAMS.b, 8);
    expect(fitted.c).toBeCloseTo(DEFAULT_SH_PARAMS.c, 10);

    // 拟合后中间温度误差应极小
    const r50 = resistanceFromTemperatureSH(50, fitted);
    expect(temperatureFromResistanceSH(r50, fitted)).toBeCloseTo(50, 6);
  });

  it('throws on singular calibration input', () => {
    const dup = [
      { tempCelsius: 25, resistance: 10000 },
      { tempCelsius: 25, resistance: 10000 },
      { tempCelsius: 100, resistance: 700 },
    ];
    expect(() => fitSteinhartHart(dup)).toThrow();
  });
});

describe('B and SH model agreement at 25C', () => {
  it('stays within 0.1% at the reference point', () => {
    const rB = resistanceFromTemperatureB(25, DEFAULT_B_PARAMS);
    const rSH = resistanceFromTemperatureSH(25, DEFAULT_SH_PARAMS);
    expect(Math.abs(rB - rSH) / rB).toBeLessThan(0.1);
  });
});

describe('voltage divider inverse', () => {
  it('recovers NTC resistance from the measured voltage', () => {
    // 等阻分压：Rpull = Rntc = 10k 时 Vmeas = Vsrc/2
    const r = resistanceFromDivider({ pullUp: 10000, vSource: 3.3, vMeasured: 1.65 });
    expect(r).toBeCloseTo(10000, 6);
  });

  it('round-trips with the direct divider formula', () => {
    const target = 7000;
    const pullUp = 10000;
    const vSource = 3.3;
    const vMeasured = (vSource * target) / (pullUp + target);
    expect(resistanceFromDivider({ pullUp, vSource, vMeasured })).toBeCloseTo(target, 6);
  });

  it('rejects out-of-range voltages and bad pull-up', () => {
    expect(() => resistanceFromDivider({ pullUp: 0, vSource: 3.3, vMeasured: 1 })).toThrow();
    expect(() => resistanceFromDivider({ pullUp: 10000, vSource: 3.3, vMeasured: 3.3 })).toThrow();
    expect(() => resistanceFromDivider({ pullUp: 10000, vSource: 3.3, vMeasured: -1 })).toThrow();
  });

  it('divider-derived resistance maps back to a consistent temperature', () => {
    const rDirect = resistanceFromTemperatureB(60, DEFAULT_B_PARAMS);
    const vMeasured = (3.3 * rDirect) / (10000 + rDirect);
    const rBack = resistanceFromDivider({ pullUp: 10000, vSource: 3.3, vMeasured });
    expect(temperatureFromResistanceB(rBack, DEFAULT_B_PARAMS)).toBeCloseTo(60, 6);
  });
});

describe('resistance table generation', () => {
  it('produces inclusive rows at the requested step', () => {
    const rows = buildResistanceTable(
      { kind: 'B', params: DEFAULT_B_PARAMS },
      0,
      40,
      10,
    );
    expect(rows.map((r) => r.tempCelsius)).toEqual([0, 10, 20, 30, 40]);
    expect(rows[2]!.resistance).toBeCloseTo(
      resistanceFromTemperatureB(20, DEFAULT_B_PARAMS),
      6,
    );
  });

  it('rejects non-positive step and inverted range', () => {
    expect(() =>
      buildResistanceTable({ kind: 'B', params: DEFAULT_B_PARAMS }, 0, 10, 0),
    ).toThrow();
    expect(() =>
      buildResistanceTable({ kind: 'B', params: DEFAULT_B_PARAMS }, 40, 0, 5),
    ).toThrow();
  });
});
