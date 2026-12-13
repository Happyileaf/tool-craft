import { describe, it, expect } from 'vitest';
import {
  applyGainDb,
  cascade,
  convertAll,
  fromDbm,
  parsePowerInput,
  toDbm,
  validatePower,
} from './rfPower';

describe('parsePowerInput 输入解析', () => {
  it('接受整数与小数并裁剪空白', () => {
    expect(parsePowerInput(' 23.5 ')).toEqual({ value: 23.5, error: null });
    expect(parsePowerInput('-10')).toEqual({ value: -10, error: null });
  });

  it('空串、非法字符与 Infinity 被拒绝', () => {
    expect(parsePowerInput('').value).toBeNull();
    expect(parsePowerInput('abc').value).toBeNull();
    expect(parsePowerInput('1e999').value).toBeNull();
  });
});

describe('toDbm / fromDbm 固定向量', () => {
  it('0 dBm 对应 1 mW', () => {
    expect(toDbm(1, 'mW')).toBeCloseTo(0, 10);
    expect(fromDbm(0, 'mW')).toBeCloseTo(1, 10);
  });

  it('30 dBm 对应 1 W 与 1000 mW', () => {
    expect(toDbm(1, 'W')).toBeCloseTo(30, 10);
    expect(fromDbm(30, 'W')).toBeCloseTo(1, 10);
    expect(fromDbm(30, 'mW')).toBeCloseTo(1000, 10);
  });

  it('dBW 与 dBm 固定相差 30', () => {
    expect(toDbm(0, 'dBW')).toBeCloseTo(30, 10);
    expect(fromDbm(30, 'dBW')).toBeCloseTo(0, 10);
    expect(fromDbm(0, 'dBW')).toBeCloseTo(-30, 10);
  });

  it('−30 dBW = 0 dBm = 1 mW', () => {
    expect(toDbm(-30, 'dBW')).toBeCloseTo(0, 10);
  });

  it('20 dBm 对应 100 mW（10·log10(100)=20）', () => {
    expect(toDbm(100, 'mW')).toBeCloseTo(20, 10);
    expect(fromDbm(20, 'mW')).toBeCloseTo(100, 10);
    expect(fromDbm(20, 'W')).toBeCloseTo(0.1, 10);
  });

  it('负 dBm 对应小于 1 mW 的功率：−10 dBm = 0.1 mW', () => {
    expect(fromDbm(-10, 'mW')).toBeCloseTo(0.1, 10);
    expect(toDbm(0.1, 'mW')).toBeCloseTo(-10, 10);
  });

  it('dBm 与 dBW 往返可逆', () => {
    for (const dbm of [-40, -3.5, 0, 17.2, 60]) {
      expect(toDbm(fromDbm(dbm, 'dBW'), 'dBW')).toBeCloseTo(dbm, 10);
    }
  });
});

describe('convertAll 四单位联动', () => {
  it('1 W 输入得到 30 dBm / 0 dBW / 1000 mW', () => {
    const result = convertAll(1, 'W');
    expect(result.dBm).toBeCloseTo(30, 10);
    expect(result.dBW).toBeCloseTo(0, 10);
    expect(result.W).toBeCloseTo(1, 10);
    expect(result.mW).toBeCloseTo(1000, 10);
  });

  it('23 dBm 约为 199.53 mW 与 0.1995 W', () => {
    const result = convertAll(23, 'dBm');
    expect(result.mW).toBeCloseTo(199.5262, 3);
    expect(result.W).toBeCloseTo(0.1995262, 6);
    expect(result.dBW).toBeCloseTo(-7, 10);
  });
});

describe('validatePower 线性单位正数约束', () => {
  it('W/mW 的零与负值报错', () => {
    expect(validatePower(0, 'W')).not.toBeNull();
    expect(validatePower(-2, 'mW')).not.toBeNull();
  });

  it('dBm/dBW 允许任意实数', () => {
    expect(validatePower(-100, 'dBm')).toBeNull();
    expect(validatePower(0, 'dBW')).toBeNull();
  });
});

describe('applyGainDb 与 cascade 级联', () => {
  it('+10 dB 增益使功率乘 10，−10 dB 衰减使功率除 10', () => {
    expect(applyGainDb(0, 10)).toBe(10);
    expect(fromDbm(applyGainDb(0, 10), 'mW')).toBeCloseTo(10, 10);
    expect(fromDbm(applyGainDb(0, -10), 'mW')).toBeCloseTo(0.1, 10);
  });

  it('+3 dB 约等于功率翻倍', () => {
    expect(fromDbm(applyGainDb(20, 3), 'mW')).toBeCloseTo(200, 0);
  });

  it('级联总增益为各段代数和（20−3+12=29 dB）', () => {
    const result = cascade(1, 'W', [
      { name: '功放', gainDb: 20 },
      { name: '馈线', gainDb: -3 },
      { name: '天线', gainDb: 12 },
    ]);
    expect(result.totalGainDb).toBe(29);
    expect(result.output.dBm).toBeCloseTo(59, 10);
    expect(result.output.W).toBeCloseTo(794.328, 2);
    expect(result.stages).toHaveLength(3);
    expect(result.stages[2]?.cumulativeDb).toBe(29);
    expect(result.stages[0]?.outputDbm).toBeCloseTo(50, 10);
  });

  it('空级列表总增益为 0 且输出等于输入', () => {
    const result = cascade(10, 'dBm', []);
    expect(result.totalGainDb).toBe(0);
    expect(result.output.dBm).toBeCloseTo(10, 10);
    expect(result.stages).toEqual([]);
  });
});
