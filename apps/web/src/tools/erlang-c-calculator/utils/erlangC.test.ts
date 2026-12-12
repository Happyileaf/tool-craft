import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERIOD_SECONDS,
  DEFAULT_TARGET_ANSWER_SECONDS,
  agentSensitivityTable,
  calculateErlangC,
  requiredAgents,
} from './erlangC';

const BASE = {
  calls: 200,
  ahtSeconds: 180,
  periodSeconds: 1800,
  targetAnswerSeconds: 20,
};

describe('calculateErlangC', () => {
  it('computes business intensity as calls * AHT / period', () => {
    const r = calculateErlangC({ ...BASE, agents: 24 });
    expect(r.intensity).toBeCloseTo(20, 6);
    expect(r.perAgentLoad).toBeCloseTo(20 / 24, 6);
  });

  it('matches textbook Erlang C figures for 24 agents', () => {
    const r = calculateErlangC({ ...BASE, agents: 24 });
    expect(r.errors).toEqual([]);
    expect(r.waitProbability).toBeCloseTo(0.2981, 3);
    expect(r.immediateAnswer).toBeCloseTo(1 - 0.2981, 3);
    expect(r.serviceLevel).toBeCloseTo(0.8089, 3);
    expect(r.averageSpeedOfAnswer).toBeCloseTo(13.41, 1);
    expect(r.occupancy).toBeCloseTo(20 / 24, 4);
  });

  it('improves service level monotonically as agents increase', () => {
    const sl = (agents: number) =>
      calculateErlangC({ ...BASE, agents }).serviceLevel as number;
    expect(sl(23)).toBeLessThan(sl(24));
    expect(sl(24)).toBeLessThan(sl(25));
    expect(sl(25)).toBeCloseTo(0.88, 2);
  });

  it('flags instability when agents do not exceed intensity', () => {
    const r = calculateErlangC({ ...BASE, agents: 20 });
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.serviceLevel).toBeNull();
    expect(r.errors[0]).toContain('不稳定');
  });

  it('handles zero traffic gracefully', () => {
    const r = calculateErlangC({ ...BASE, calls: 0, agents: 5 });
    expect(r.errors).toEqual([]);
    expect(r.waitProbability).toBe(0);
    expect(r.serviceLevel).toBe(1);
    expect(r.occupancy).toBe(0);
  });

  it('rejects invalid inputs', () => {
    expect(calculateErlangC({ ...BASE, agents: 0 }).errors).toContain('坐席数必须是正整数');
    expect(calculateErlangC({ ...BASE, agents: 2.5 }).errors.length).toBeGreaterThan(0);
    expect(calculateErlangC({ ...BASE, agents: 10, ahtSeconds: 0 }).errors.length).toBeGreaterThan(0);
    expect(calculateErlangC({ ...BASE, agents: 10, calls: -1 }).errors.length).toBeGreaterThan(0);
  });

  it('warns on excessive occupancy', () => {
    const r = calculateErlangC({ ...BASE, agents: 21 });
    expect(r.warnings.join(' ')).toContain('占用率');
  });
});

describe('requiredAgents', () => {
  it('finds the minimum agents meeting an 80% service-level target', () => {
    const r = requiredAgents({ ...BASE, targetServiceLevel: 0.8 });
    expect(r.errors).toEqual([]);
    // 23 人 SL≈70.2% 不达标，24 人 SL≈80.9% 达标
    expect(r.agents).toBe(24);
    expect(r.serviceLevel).toBeGreaterThanOrEqual(0.8);
  });

  it('applies shrinkage to produce scheduled headcount', () => {
    const r = requiredAgents({ ...BASE, targetServiceLevel: 0.8, shrinkage: 0.3 });
    expect(r.agents).toBe(24);
    expect(r.scheduledAgents).toBe(Math.ceil(24 / 0.7));
  });

  it('rejects out-of-range targets and shrinkage', () => {
    expect(requiredAgents({ ...BASE, targetServiceLevel: 0 }).errors.length).toBeGreaterThan(0);
    expect(requiredAgents({ ...BASE, targetServiceLevel: 1.2 }).errors.length).toBeGreaterThan(0);
    expect(
      requiredAgents({ ...BASE, targetServiceLevel: 0.8, shrinkage: 1 }).errors.length,
    ).toBeGreaterThan(0);
  });
});

describe('agentSensitivityTable', () => {
  it('starts at the stability floor and produces ascending rows', () => {
    const table = agentSensitivityTable({ ...BASE, maxAgents: 26 });
    expect(table.errors).toEqual([]);
    // floor = floor(20) + 1 = 21
    expect(table.rows[0]?.agents).toBe(21);
    expect(table.rows[table.rows.length - 1]?.agents).toBe(26);
    for (let i = 1; i < table.rows.length; i += 1) {
      const current = table.rows[i];
      const previous = table.rows[i - 1];
      expect(current?.serviceLevel).toBeGreaterThan(previous?.serviceLevel as number);
      expect(current?.occupancy).toBeLessThan(previous?.occupancy as number);
    }
  });

  it('rejects an invalid max-agents bound', () => {
    const table = agentSensitivityTable({ ...BASE, maxAgents: -3 });
    expect(table.rows).toEqual([]);
    expect(table.errors.length).toBeGreaterThan(0);
  });
});

describe('default constants', () => {
  it('exposes sensible defaults', () => {
    expect(DEFAULT_PERIOD_SECONDS).toBe(1800);
    expect(DEFAULT_TARGET_ANSWER_SECONDS).toBe(20);
  });
});
