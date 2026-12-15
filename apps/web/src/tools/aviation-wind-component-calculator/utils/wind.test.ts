import { describe, expect, it } from 'vitest';
import {
  evaluateWind,
  formatNumber,
  headingToRunwayDesignator,
  kmhToKnots,
  knotsToKmh,
  knotsToMs,
  msToKnots,
  normalizeAngle,
  reciprocalHeading,
  toKnots,
  validateHeading,
} from './wind';

describe('09/090：正顶风与反向顺风', () => {
  const result = evaluateWind({
    runwayHeading: 90,
    windDirection: 90,
    windSpeed: 20,
    unit: 'kt',
  });

  it('09 跑道：顶风 20 kt、侧风 0', () => {
    expect(result.primary.runwayDesignator).toBe('09');
    expect(result.primary.heading).toBe(90);
    expect(result.primary.headwind).toBeCloseTo(20, 10);
    expect(result.primary.crosswind).toBe(0);
    expect(result.primary.isTailwind).toBe(false);
    expect(result.primary.crossSide).toBe('calm');
  });

  it('反向 27 跑道：顺风 20 kt（headwind = -20）、侧风 0', () => {
    expect(result.reciprocal.runwayDesignator).toBe('27');
    expect(result.reciprocal.heading).toBe(270);
    expect(result.reciprocal.headwind).toBeCloseTo(-20, 10);
    expect(result.reciprocal.crosswind).toBe(0);
    expect(result.reciprocal.isTailwind).toBe(true);
  });
});

describe('09/000：纯正侧风', () => {
  const result = evaluateWind({
    runwayHeading: 90,
    windDirection: 0,
    windSpeed: 20,
    unit: 'kt',
  });

  it('09 跑道：左侧风 20 kt（风从左舷吹来）、顶顺风分量为 0', () => {
    expect(result.primary.crosswind).toBeCloseTo(-20, 10);
    expect(result.primary.headwind).toBe(0);
    expect(result.primary.isTailwind).toBe(false);
    expect(result.primary.crossSide).toBe('left');
    expect(result.primary.angleDiff).toBe(-90);
  });

  it('反向 27 跑道：侧风反向为 +20 kt（右侧风）、顶顺风仍为 0', () => {
    expect(result.reciprocal.crosswind).toBeCloseTo(20, 10);
    expect(result.reciprocal.headwind).toBe(0);
    expect(result.reciprocal.crossSide).toBe('right');
  });
});

describe('左右侧风与顶顺风符号', () => {
  it('风向 180、跑道 09：右侧风（crosswind > 0）', () => {
    const result = evaluateWind({
      runwayHeading: 90,
      windDirection: 180,
      windSpeed: 20,
      unit: 'kt',
    });
    expect(result.primary.crosswind).toBeCloseTo(20, 10);
    expect(result.primary.crossSide).toBe('right');
    expect(result.primary.headwind).toBe(0);
  });

  it('斜角风同时含顶风与左侧风（跑道 09、风向 045、20 kt）', () => {
    const result = evaluateWind({
      runwayHeading: 90,
      windDirection: 45,
      windSpeed: 20,
      unit: 'kt',
    });
    expect(result.primary.headwind).toBeCloseTo(20 * Math.cos(Math.PI / 4), 8);
    expect(result.primary.crosswind).toBeCloseTo(20 * Math.sin(-Math.PI / 4), 8);
    expect(result.primary.crossSide).toBe('left');
    expect(result.primary.isTailwind).toBe(false);
  });
});

describe('角度归一化 normalizeAngle', () => {
  it('负角度与超 360° 角度归一化到 [0, 360)', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(360)).toBeCloseTo(0, 10);
    expect(normalizeAngle(450)).toBeCloseTo(90, 10);
    expect(normalizeAngle(-90)).toBeCloseTo(270, 10);
    expect(normalizeAngle(-360)).toBeCloseTo(0, 10);
    expect(normalizeAngle(725)).toBeCloseTo(5, 10);
  });

  it('非有限值抛出错误', () => {
    expect(() => normalizeAngle(Number.NaN)).toThrow('角度');
    expect(() => normalizeAngle(Number.POSITIVE_INFINITY)).toThrow('角度');
  });
});

describe('跑道航向与反向跑道', () => {
  it('reciprocalHeading 取 +180° 并归一化', () => {
    expect(reciprocalHeading(90)).toBe(270);
    expect(reciprocalHeading(270)).toBe(90);
    expect(reciprocalHeading(350)).toBe(170);
  });

  it('headingToRunwayDesignator 输出两位编号，正北为 36', () => {
    expect(headingToRunwayDesignator(90)).toBe('09');
    expect(headingToRunwayDesignator(270)).toBe('27');
    expect(headingToRunwayDesignator(0)).toBe('36');
    expect(headingToRunwayDesignator(359)).toBe('36');
    expect(headingToRunwayDesignator(185)).toBe('19');
  });
});

describe('风速单位换算 kt / km/h / m/s', () => {
  it('1 kt = 1.852 km/h ≈ 0.514444 m/s', () => {
    expect(knotsToKmh(1)).toBeCloseTo(1.852, 6);
    expect(knotsToMs(1)).toBeCloseTo(1852 / 3600, 6);
  });

  it('km/h 与 m/s 可还原为 kt', () => {
    expect(kmhToKnots(185.2)).toBeCloseTo(100, 8);
    expect(msToKnots(1)).toBeCloseTo(3600 / 1852, 6);
    expect(msToKnots(knotsToMs(100))).toBeCloseTo(100, 10);
  });

  it('toKnots 按单位倍率换算', () => {
    expect(toKnots(20, 'kt')).toBe(20);
    expect(toKnots(37.04, 'kmh')).toBeCloseTo(20, 4);
    expect(toKnots(10.2889, 'ms')).toBeCloseTo(20, 4);
  });

  it('非有限风速抛出错误', () => {
    expect(() => toKnots(Number.NaN, 'kt')).toThrow('风速');
  });

  it('不同单位输入得到的分量按比例一致（20 kt ≈ 37.04 km/h）', () => {
    const inKt = evaluateWind({
      runwayHeading: 90,
      windDirection: 45,
      windSpeed: 20,
      unit: 'kt',
    });
    const inKmh = evaluateWind({
      runwayHeading: 90,
      windDirection: 45,
      windSpeed: knotsToKmh(20),
      unit: 'kmh',
    });
    expect(inKmh.primary.headwind).toBeCloseTo(inKt.primary.headwind * 1.852, 6);
    expect(inKmh.primary.crosswind).toBeCloseTo(inKt.primary.crosswind * 1.852, 6);
  });
});

describe('侧风限制', () => {
  it('侧风未超限时标记通过并给出余量', () => {
    const result = evaluateWind({
      runwayHeading: 90,
      windDirection: 0,
      windSpeed: 20,
      unit: 'kt',
      limitEnabled: true,
      crosswindLimit: 25,
    });
    expect(result.limitStatus).not.toBeNull();
    expect(result.limitStatus?.exceeded).toBe(false);
    expect(result.limitStatus?.crosswindAbs).toBeCloseTo(20, 10);
    expect(result.limitStatus?.margin).toBeCloseTo(5, 10);
  });

  it('侧风超限时 exceeded 为 true、余量为负', () => {
    const result = evaluateWind({
      runwayHeading: 90,
      windDirection: 0,
      windSpeed: 20,
      unit: 'kt',
      limitEnabled: true,
      crosswindLimit: 15,
    });
    expect(result.limitStatus?.exceeded).toBe(true);
    expect(result.limitStatus?.margin).toBeCloseTo(-5, 10);
  });

  it('限制按输入单位比较（km/h）', () => {
    const result = evaluateWind({
      runwayHeading: 180,
      windDirection: 270,
      windSpeed: 40,
      unit: 'kmh',
      limitEnabled: true,
      crosswindLimit: 30,
    });
    expect(result.primary.crosswind).toBeCloseTo(40, 8);
    expect(result.limitStatus?.exceeded).toBe(true);
    expect(result.limitStatus?.limit).toBe(30);
  });

  it('未启用限制时 limitStatus 为 null', () => {
    const result = evaluateWind({
      runwayHeading: 90,
      windDirection: 0,
      windSpeed: 20,
      unit: 'kt',
    });
    expect(result.limitStatus).toBeNull();
  });

  it('启用限制但限制值非法时抛出错误', () => {
    expect(() =>
      evaluateWind({
        runwayHeading: 90,
        windDirection: 0,
        windSpeed: 20,
        unit: 'kt',
        limitEnabled: true,
        crosswindLimit: null,
      }),
    ).toThrow('侧风限制');
    expect(() =>
      evaluateWind({
        runwayHeading: 90,
        windDirection: 0,
        windSpeed: 20,
        unit: 'kt',
        limitEnabled: true,
        crosswindLimit: -1,
      }),
    ).toThrow('侧风限制');
  });
});

describe('非法输入校验', () => {
  it('航向 / 风向越界抛出错误', () => {
    expect(() => validateHeading(360, '跑道航向')).toThrow('跑道航向');
    expect(() => validateHeading(-1, '风向')).toThrow('风向');
    expect(() => validateHeading(Number.NaN, '风向')).toThrow('风向');
  });

  it('风速为 0 / 负数 / 非有限值时抛出错误', () => {
    const base = { runwayHeading: 90, windDirection: 90, unit: 'kt' as const };
    expect(() => evaluateWind({ ...base, windSpeed: 0 })).toThrow('风速');
    expect(() => evaluateWind({ ...base, windSpeed: -5 })).toThrow('风速');
    expect(() => evaluateWind({ ...base, windSpeed: Number.NaN })).toThrow('风速');
  });

  it('非法航向由 evaluateWind 直接抛出', () => {
    expect(() =>
      evaluateWind({ runwayHeading: 999, windDirection: 0, windSpeed: 20, unit: 'kt' }),
    ).toThrow('跑道航向');
    expect(() =>
      evaluateWind({ runwayHeading: 90, windDirection: -1, windSpeed: 20, unit: 'kt' }),
    ).toThrow('风向');
  });
});

describe('formatNumber', () => {
  it('去除浮点尾差', () => {
    expect(formatNumber(20)).toBe('20');
    expect(formatNumber(14.1421356)).toBe('14.142136');
    expect(formatNumber(Number.NaN)).toBe('NaN');
  });
});
