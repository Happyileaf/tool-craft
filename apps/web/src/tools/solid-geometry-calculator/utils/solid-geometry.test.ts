import { describe, expect, it } from 'vitest';

import { EMPTY_DIMENSIONS, SolidTypeEnum, type DimensionKey } from '../constants';
import {
  calculateSolid,
  formatNumber,
  parseNumeric,
  reverseSolve,
  validateDimensions,
} from './solid-geometry';

function raw(
  values: Partial<Record<DimensionKey, string>>,
): Record<DimensionKey, string> {
  return { ...EMPTY_DIMENSIONS, ...values };
}

describe('parseNumeric', () => {
  it('解析十进制数字并容忍首尾空白', () => {
    expect(parseNumeric('3')).toBe(3);
    expect(parseNumeric(' 1.5 ')).toBe(1.5);
    expect(parseNumeric('0')).toBe(0);
  });

  it('空串、文本与非有限数值返回 null', () => {
    expect(parseNumeric('')).toBeNull();
    expect(parseNumeric('   ')).toBeNull();
    expect(parseNumeric('abc')).toBeNull();
    expect(parseNumeric('Infinity')).toBeNull();
    expect(parseNumeric('NaN')).toBeNull();
  });
});

describe('validateDimensions', () => {
  it('合法输入返回数值表', () => {
    const outcome = validateDimensions(
      SolidTypeEnum.CYLINDER,
      raw({ r: '2', h: '3' }),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.values.r).toBe(2);
      expect(outcome.values.h).toBe(3);
    }
  });

  it('缺失或非法字段返回错误', () => {
    expect(validateDimensions(SolidTypeEnum.CUBE, raw({ a: '' })).ok).toBe(false);
    expect(validateDimensions(SolidTypeEnum.CUBE, raw({ a: 'x' })).ok).toBe(false);
  });

  it('尺寸为 0 或负数时拒绝', () => {
    const zero = validateDimensions(SolidTypeEnum.CUBE, raw({ a: '0' }));
    expect(zero.ok).toBe(false);
    const negative = validateDimensions(SolidTypeEnum.CYLINDER, raw({ r: '-1', h: '2' }));
    expect(negative.ok).toBe(false);
  });

  it('边数必须是 3–20 的整数', () => {
    expect(
      validateDimensions(SolidTypeEnum.REGULAR_PRISM, raw({ a: '2', n: '2', h: '1' })).ok,
    ).toBe(false);
    expect(
      validateDimensions(SolidTypeEnum.REGULAR_PRISM, raw({ a: '2', n: '21', h: '1' })).ok,
    ).toBe(false);
    expect(
      validateDimensions(SolidTypeEnum.REGULAR_PRISM, raw({ a: '2', n: '3.5', h: '1' })).ok,
    ).toBe(false);
    expect(
      validateDimensions(SolidTypeEnum.REGULAR_PRISM, raw({ a: '2', n: '6', h: '1' })).ok,
    ).toBe(true);
  });
});

describe('calculateSolid 长方体与立方体', () => {
  it('长方体 3×4×5：V=60，S=94，拆分侧面（四周）70 + 底面（上下两面）24', () => {
    const outcome = calculateSolid(SolidTypeEnum.CUBOID, raw({ a: '3', b: '4', c: '5' }));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(60);
      expect(result.lateralArea).toBeCloseTo(70);
      expect(result.baseArea).toBeCloseTo(24);
      expect(result.surfaceArea).toBeCloseTo(94);
    }
  });

  it('立方体边长 2：V=8、S=24、容量 0.008 L 与 0.002113376 gal', () => {
    const outcome = calculateSolid(SolidTypeEnum.CUBE, raw({ a: '2' }));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBe(8);
      expect(result.surfaceArea).toBe(24);
      expect(result.liters).toBeCloseTo(0.008);
      expect(result.gallons).toBeCloseTo(0.008 * 0.264172);
    }
  });
});

describe('calculateSolid 圆柱与圆锥', () => {
  it('圆柱 r=1,h=1：V=π，总表面积=4π', () => {
    const outcome = calculateSolid(SolidTypeEnum.CYLINDER, raw({ r: '1', h: '1' }));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(Math.PI);
      expect(result.lateralArea).toBeCloseTo(2 * Math.PI);
      expect(result.baseArea).toBeCloseTo(2 * Math.PI);
      expect(result.surfaceArea).toBeCloseTo(4 * Math.PI);
    }
  });

  it('圆锥 r=3,h=4：V=12π，斜高 5，侧面积 15π，总表面积 24π', () => {
    const outcome = calculateSolid(SolidTypeEnum.CONE, raw({ r: '3', h: '4' }));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(12 * Math.PI);
      expect(result.lateralArea).toBeCloseTo(15 * Math.PI);
      expect(result.baseArea).toBeCloseTo(9 * Math.PI);
      expect(result.surfaceArea).toBeCloseTo(24 * Math.PI);
    }
  });
});

describe('calculateSolid 球', () => {
  it('r=1：V≈4.18879、S≈12.5664，侧面/底面为 null', () => {
    const outcome = calculateSolid(SolidTypeEnum.SPHERE, raw({ r: '1' }));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(4.18879, 5);
      expect(result.surfaceArea).toBeCloseTo(12.5664, 4);
      expect(result.lateralArea).toBeNull();
      expect(result.baseArea).toBeNull();
    }
  });
});

describe('calculateSolid 正四棱锥与正棱柱', () => {
  it('正四棱锥 a=2,h=3：V=4，斜高 sqrt(10)，侧面 4sqrt(10)，底面 4', () => {
    const outcome = calculateSolid(
      SolidTypeEnum.SQUARE_PYRAMID,
      raw({ a: '2', h: '3' }),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(4);
      expect(result.lateralArea).toBeCloseTo(4 * Math.sqrt(10));
      expect(result.baseArea).toBeCloseTo(4);
      expect(result.surfaceArea).toBeCloseTo(4 + 4 * Math.sqrt(10));
    }
  });

  it('正三棱柱 a=2,n=3,h=1：单个底面积 √3≈1.732，体积 √3，侧面 6', () => {
    const outcome = calculateSolid(
      SolidTypeEnum.REGULAR_PRISM,
      raw({ a: '2', n: '3', h: '1' }),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(Math.sqrt(3));
      expect(result.baseArea).toBeCloseTo(2 * Math.sqrt(3));
      expect(result.lateralArea).toBeCloseTo(6);
      expect(result.surfaceArea).toBeCloseTo(6 + 2 * Math.sqrt(3));
    }
  });
});

describe('calculateSolid 圆台', () => {
  it('r1=1,r2=2,h=3：V=7π，斜高 sqrt(10)，侧面 3πsqrt(10)，底面 5π', () => {
    const outcome = calculateSolid(
      SolidTypeEnum.FRUSTUM,
      raw({ r1: '1', r2: '2', h: '3' }),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      const { result } = outcome;
      expect(result.volume).toBeCloseTo(7 * Math.PI);
      expect(result.lateralArea).toBeCloseTo(3 * Math.PI * Math.sqrt(10));
      expect(result.baseArea).toBeCloseTo(5 * Math.PI);
      expect(result.surfaceArea).toBeCloseTo(3 * Math.PI * Math.sqrt(10) + 5 * Math.PI);
    }
  });
});

describe('calculateSolid 非法输入', () => {
  it('返回失败结果并带错误信息', () => {
    const outcome = calculateSolid(SolidTypeEnum.CUBE, raw({ a: '' }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(typeof outcome.error).toBe('string');
    }
  });
});

describe('reverseSolve 反向求解', () => {
  it('立方体由 V=8 反求 a=2', () => {
    const outcome = reverseSolve(SolidTypeEnum.CUBE, raw({}), '8');
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.target).toBe('a');
      expect(outcome.value).toBeCloseTo(2);
    }
  });

  it('球由 V=4π/3 反求 r=1', () => {
    const outcome = reverseSolve(
      SolidTypeEnum.SPHERE,
      raw({}),
      String((4 * Math.PI) / 3),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.target).toBe('r');
      expect(outcome.value).toBeCloseTo(1);
    }
  });

  it('圆柱已知 r=1、V=π 反求 h=1', () => {
    const outcome = reverseSolve(SolidTypeEnum.CYLINDER, raw({ r: '1' }), String(Math.PI));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.target).toBe('h');
      expect(outcome.value).toBeCloseTo(1);
    }
  });

  it('圆锥已知 r=1、V=π 反求 h=3', () => {
    const outcome = reverseSolve(SolidTypeEnum.CONE, raw({ r: '1' }), String(Math.PI));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value).toBeCloseTo(3);
    }
  });

  it('长方体已知 a=3,b=4、V=60 反求 c=5', () => {
    const outcome = reverseSolve(SolidTypeEnum.CUBOID, raw({ a: '3', b: '4' }), '60');
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.target).toBe('c');
      expect(outcome.value).toBeCloseTo(5);
    }
  });

  it('正四棱锥已知 a=2、V=4 反求 h=3', () => {
    const outcome = reverseSolve(
      SolidTypeEnum.SQUARE_PYRAMID,
      raw({ a: '2' }),
      '4',
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value).toBeCloseTo(3);
    }
  });

  it('正三棱柱已知 a=2,n=3、V=√3 反求 h=1', () => {
    const outcome = reverseSolve(
      SolidTypeEnum.REGULAR_PRISM,
      raw({ a: '2', n: '3' }),
      String(Math.sqrt(3)),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value).toBeCloseTo(1);
    }
  });

  it('圆台已知 r1=1,r2=2、V=7π 反求 h=3', () => {
    const outcome = reverseSolve(
      SolidTypeEnum.FRUSTUM,
      raw({ r1: '1', r2: '2' }),
      String(7 * Math.PI),
    );
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value).toBeCloseTo(3);
    }
  });

  it('目标体积非法或非正时失败', () => {
    expect(reverseSolve(SolidTypeEnum.CUBE, raw({}), '').ok).toBe(false);
    expect(reverseSolve(SolidTypeEnum.CUBE, raw({}), '0').ok).toBe(false);
    expect(reverseSolve(SolidTypeEnum.CUBE, raw({}), '-2').ok).toBe(false);
  });

  it('其余尺寸非法时失败', () => {
    expect(
      reverseSolve(SolidTypeEnum.CYLINDER, raw({ r: '0' }), '10').ok,
    ).toBe(false);
    expect(
      reverseSolve(
        SolidTypeEnum.REGULAR_PRISM,
        raw({ a: '2', n: '2' }),
        '10',
      ).ok,
    ).toBe(false);
  });
});

describe('formatNumber', () => {
  it('去除尾随零并控制小数位', () => {
    expect(formatNumber(8)).toBe('8');
    expect(formatNumber(4.1887902047863905)).toBe('4.18879');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
  });

  it('极小或极大数使用指数记数法', () => {
    expect(formatNumber(1e-12)).toMatch(/e-12/);
    expect(formatNumber(1e16)).toMatch(/e\+?16/);
  });
});
