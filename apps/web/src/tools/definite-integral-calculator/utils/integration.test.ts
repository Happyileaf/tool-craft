import { describe, it, expect } from 'vitest';
import {
  compileIntegrand,
  compositeTrapezoidal,
  compositeSimpson,
  compositeSimpson38,
  adaptiveSimpson,
  gaussLegendre5,
  integrate,
} from './integration';

/** 浮点近似断言（相对 + 绝对容差） */
function expectClose(actual: number, expected: number, tolerance = 1e-6): void {
  expect(actual).toBeCloseTo(expected, Math.max(0, -Math.log10(tolerance) - 1));
}

describe('compileIntegrand 表达式编译', () => {
  it('正确求值常见函数与常量', () => {
    const f = compileIntegrand('x^2');
    expect(f(3)).toBe(9);
    const g = compileIntegrand('sin(x) + cos(x)');
    expectClose(g(0), 1, 1e-12);
    const h = compileIntegrand('pi * x');
    expectClose(h(2), 2 * Math.PI, 1e-12);
  });

  it('空表达式与非法表达式抛错', () => {
    expect(() => compileIntegrand('   ')).toThrow();
    expect(() => compileIntegrand('x + ')(0)).toThrow();
  });
});

describe('复合梯形法', () => {
  it('∫₀¹ x² dx ≈ 1/3，密网格误差随 n 下降', () => {
    const f = compileIntegrand('x^2');
    const coarse = compositeTrapezoidal(f, 0, 1, 4);
    const fine = compositeTrapezoidal(f, 0, 1, 400);
    expectClose(coarse.value, 1 / 3, 0.02);
    expectClose(fine.value, 1 / 3, 1e-5);
  });
});

describe('复合 Simpson 1/3 法', () => {
  it('多项式积分精确成立', () => {
    const f = compileIntegrand('x^3 - 2*x + 1');
    // ∫₀² (x³ − 2x + 1) dx = [x⁴/4 − x² + x]₀² = 4 − 4 + 2 = 2
    const { value } = compositeSimpson(f, 0, 2, 4);
    expectClose(value, 2, 1e-12);
  });

  it('奇数段抛错', () => {
    const f = compileIntegrand('x');
    expect(() => compositeSimpson(f, 0, 1, 5)).toThrow();
  });
});

describe('复合 Simpson 3/8 法', () => {
  it('三次多项式精确成立且要求 3 的倍数', () => {
    const f = compileIntegrand('x^3');
    const { value } = compositeSimpson38(f, 0, 3, 3);
    expectClose(value, 81 / 4, 1e-12);
    expect(() => compositeSimpson38(f, 0, 3, 4)).toThrow();
  });
});

describe('自适应 Simpson 法', () => {
  it('∫₀¹ 4/(1+x²) dx = π（含奇点风险函数仍收敛）', () => {
    const f = compileIntegrand('4 / (1 + x^2)');
    const result = adaptiveSimpson(f, 0, 1, 1e-10);
    expectClose(result.value, Math.PI, 1e-8);
    expect(result.error).toBeLessThan(1e-8);
  });

  it('非正容差抛错', () => {
    const f = compileIntegrand('x');
    expect(() => adaptiveSimpson(f, 0, 1, 0)).toThrow();
  });
});

describe('5 点 Gauss–Legendre 求积', () => {
  it('9 次以内多项式精确成立', () => {
    // ∫₋₁¹ x^8 dx = 2/9
    const f = compileIntegrand('x^8');
    expectClose(gaussLegendre5(f, -1, 1), 2 / 9, 1e-12);
  });

  it('光滑函数高精度', () => {
    // ∫₀^π sin(x) dx = 2；5 点 Gauss 在单区间上对超越函数误差约 1e-7
    const f = compileIntegrand('sin(x)');
    expectClose(gaussLegendre5(f, 0, Math.PI), 2, 1e-6);
  });
});

describe('integrate 统一入口与验收用例', () => {
  it('∫₀¹ x² dx = 1/3（五种方法全部接近，容差与方法阶数匹配）', () => {
    // 低段数下梯形 / 3-8 法仅 O(h²)/O(h³)，使用较大 n 并按方法给容差
    const tolerances: Record<string, number> = {
      trapezoidal: 1e-4,
      simpson: 1e-8,
      simpson38: 1e-4,
      adaptive: 1e-10,
      gauss5: 1e-12,
    };
    for (const method of ['trapezoidal', 'simpson', 'simpson38', 'adaptive', 'gauss5'] as const) {
      const result = integrate('x^2', 0, 1, method, 24, 1e-10);
      expectClose(result.value, 1 / 3, tolerances[method]);
      expect(result.errorEstimate).toBeGreaterThanOrEqual(0);
      expect(result.evaluations).toBeGreaterThan(0);
    }
  });

  it('∫₀^π sin(x) dx = 2（三角函数）', () => {
    const result = integrate('sin(x)', 0, Math.PI, 'adaptive', 8, 1e-10);
    expectClose(result.value, 2, 1e-8);
  });

  it('∫₀² exp(x) dx = e² − 1', () => {
    const result = integrate('exp(x)', 0, 2, 'gauss5', 1, 1e-10);
    expectClose(result.value, Math.exp(2) - 1, 1e-9);
  });

  it('反向区间 a > b 给出负值', () => {
    const forward = integrate('x^2', 0, 1, 'simpson', 10, 1e-10);
    const backward = integrate('x^2', 1, 0, 'simpson', 10, 1e-10);
    expectClose(backward.value, -forward.value, 1e-12);
  });

  it('a = b 时积分恒为 0', () => {
    const result = integrate('x^2', 1, 1, 'simpson', 10);
    expect(result.value).toBe(0);
    expect(result.evaluations).toBe(0);
  });

  it('非法子区间数与含未定义变量的表达式抛错', () => {
    expect(() => integrate('x^2', 0, 1, 'simpson', 0)).toThrow();
    expect(() => integrate('y + 1', 0, 1, 'simpson', 4)).toThrow();
  });
});
