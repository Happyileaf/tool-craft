import { describe, it, expect } from 'vitest';
import {
  assertProbability,
  bayesSingle,
  bayesMulti,
  type BayesHypothesis,
} from './bayes';

describe('assertProbability 概率校验', () => {
  it('接受 [0,1] 内的概率', () => {
    expect(() => assertProbability(0, 'p')).not.toThrow();
    expect(() => assertProbability(1, 'p')).not.toThrow();
    expect(() => assertProbability(0.5, 'p')).not.toThrow();
  });

  it('拒绝越界与非有限值', () => {
    expect(() => assertProbability(-0.01, 'p')).toThrow();
    expect(() => assertProbability(1.2, 'p')).toThrow();
    expect(() => assertProbability(Number.NaN, 'p')).toThrow();
    expect(() => assertProbability(Infinity, 'p')).toThrow();
  });
});

describe('bayesSingle 单假设更新', () => {
  it('经典医学检测：1% 患病率、99% 灵敏、95% 特异 → 后验约 16.67%', () => {
    // P(H)=0.01, P(E|H)=0.99, P(E|¬H)=0.05
    const result = bayesSingle({ prior: 0.01, truePositive: 0.99, falsePositive: 0.05 });
    // P(E)=0.99*0.01 + 0.05*0.99 = 0.0594
    expect(result.evidence).toBeCloseTo(0.0594, 10);
    // P(H|E)=0.0099/0.0594 ≈ 0.16667
    expect(result.posteriorGivenEvidence).toBeCloseTo(1 / 6, 6);
    expect(result.updateShift).toBeGreaterThan(0);
    expect(result.likelihoodRatio).toBeCloseTo(19.8, 6);
  });

  it('否定证据后验 P(H|¬E) 正确', () => {
    const result = bayesSingle({ prior: 0.01, truePositive: 0.99, falsePositive: 0.05 });
    // P(¬E|H)=0.01, P(¬E)=0.9406 → 0.0001/0.9406
    expect(result.posteriorGivenNoEvidence).toBeCloseTo(0.0001 / 0.9406, 8);
  });

  it('先验为 0 时后验恒为 0', () => {
    const result = bayesSingle({ prior: 0, truePositive: 0.9, falsePositive: 0.1 });
    expect(result.posteriorGivenEvidence).toBe(0);
  });

  it('先验为 1 时两种后验都恒为 1', () => {
    // P(H)=1 ⇒ P(¬H)=0，证据 P(E)=P(E|H)=0.8，P(H|E)=P(H|¬E)=1
    const result = bayesSingle({ prior: 1, truePositive: 0.8, falsePositive: 0.2 });
    expect(result.posteriorGivenEvidence).toBeCloseTo(1, 10);
    expect(result.posteriorGivenNoEvidence).toBeCloseTo(1, 10);
  });

  it('真阳率为 1 时否定证据排除假设 P(H|¬E)=0；假阳率为 0 时肯定证据确证假设 P(H|E)=1', () => {
    // 灵敏率 1：P(¬E|H)=0 ⇒ P(H|¬E)=0；但仍有假阳，P(H|E)=0.4/0.52
    const sensitive = bayesSingle({ prior: 0.4, truePositive: 1, falsePositive: 0.2 });
    expect(sensitive.posteriorGivenNoEvidence).toBe(0);
    expect(sensitive.posteriorGivenEvidence).toBeCloseTo(0.4 / 0.52, 10);
    // 假阳率 0：P(E|¬H)=0 ⇒ 一旦观察到 E 即确证 H
    const specific = bayesSingle({ prior: 0.4, truePositive: 0.8, falsePositive: 0 });
    expect(specific.posteriorGivenEvidence).toBe(1);
  });

  it('证据概率为 0（似然全 0）抛错并定位', () => {
    expect(() => bayesSingle({ prior: 0.5, truePositive: 0, falsePositive: 0 })).toThrow(/P\(E\)=0/);
  });

  it('假阳率为 0 时似然比为 Infinity', () => {
    const result = bayesSingle({ prior: 0.5, truePositive: 0.8, falsePositive: 0 });
    expect(result.likelihoodRatio).toBe(Infinity);
    expect(result.posteriorGivenEvidence).toBe(1);
  });
});

describe('bayesMulti 多假设更新', () => {
  it('三假设归一化后验之和为 1 且按后验降序', () => {
    const hypotheses: BayesHypothesis[] = [
      { label: 'H1', prior: 0.5, likelihood: 0.2 },
      { label: 'H2', prior: 0.3, likelihood: 0.7 },
      { label: 'H3', prior: 0.2, likelihood: 0.4 },
    ];
    const result = bayesMulti(hypotheses);
    const sum = result.rows.reduce((acc, row) => acc + row.posterior, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(result.rows[0]!.label).toBe('H2');
    expect(result.topLabel).toBe('H2');
    for (let i = 1; i < result.rows.length; i += 1) {
      expect(result.rows[i - 1]!.posterior).toBeGreaterThanOrEqual(result.rows[i]!.posterior);
    }
    // 证据 P(E)=0.1+0.21+0.08=0.39
    expect(result.evidence).toBeCloseTo(0.39, 10);
  });

  it('空标签自动补 Hn，先验未归一化抛错', () => {
    expect(() =>
      bayesMulti([
        { label: '', prior: 0.6, likelihood: 0.5 },
        { label: '', prior: 0.2, likelihood: 0.5 },
      ]),
    ).toThrow(/先验之和必须为 1/);
  });

  it('少于两条假设、先验全 0、似然全 0 分别抛错', () => {
    expect(() => bayesMulti([{ label: 'H1', prior: 1, likelihood: 0.5 }])).toThrow(/至少需要 2 条/);
    expect(() =>
      bayesMulti([
        { label: 'H1', prior: 0, likelihood: 0.5 },
        { label: 'H2', prior: 0, likelihood: 0.5 },
      ]),
    ).toThrow(/先验之和为 0/);
    expect(() =>
      bayesMulti([
        { label: 'H1', prior: 0.5, likelihood: 0 },
        { label: 'H2', prior: 0.5, likelihood: 0 },
      ]),
    ).toThrow(/P\(E\)=0/);
  });

  it('与单假设模式在两假设情形下结果一致', () => {
    // H 与 ¬H：先验 0.01/0.99，似然 0.99/0.05
    const multi = bayesMulti([
      { label: 'H', prior: 0.01, likelihood: 0.99 },
      { label: 'notH', prior: 0.99, likelihood: 0.05 },
    ]);
    const single = bayesSingle({ prior: 0.01, truePositive: 0.99, falsePositive: 0.05 });
    expect(multi.rows.find((r) => r.label === 'H')!.posterior).toBeCloseTo(
      single.posteriorGivenEvidence,
      10,
    );
  });
});
