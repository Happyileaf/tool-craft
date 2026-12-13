import { describe, it, expect } from 'vitest';
import { calculateApca, getApcaGrade, parseColor } from './apca';

describe('颜色解析', () => {
  it('解析 6 位十六进制', () => {
    expect(parseColor('#0a7ebb')).toEqual({ r: 10, g: 126, b: 187 });
  });

  it('解析 3 位简写十六进制并展开', () => {
    expect(parseColor('#abc')).toEqual({ r: 170, g: 187, b: 204 });
  });

  it('解析 8 位带 alpha 十六进制时忽略 alpha', () => {
    expect(parseColor('#ff000080')).toEqual({ r: 255, g: 0, b: 0 });
  });

  it('解析 rgb() 整数', () => {
    expect(parseColor('rgb(12, 34, 56)')).toEqual({ r: 12, g: 34, b: 56 });
  });

  it('解析 rgba() 百分比', () => {
    expect(parseColor('rgba(100%, 0%, 0%, 0.5)')).toEqual({ r: 255, g: 0, b: 0 });
  });

  it('容忍大小写与首尾空白', () => {
    expect(parseColor('  #FFF  ')).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('非法格式抛错', () => {
    expect(() => parseColor('not-a-color')).toThrow('不支持');
  });

  it('通道越界抛错', () => {
    expect(() => parseColor('rgb(300, 0, 0)')).toThrow('超出');
  });
});

describe('APCA 对比度（对照 W3 官方基准向量）', () => {
  it('黑字白底 Lc 约 +106（深色文字极性）', () => {
    const result = calculateApca(parseColor('#000000'), parseColor('#ffffff'));
    expect(result.lc).toBeGreaterThan(100);
    expect(result.lc).toBeLessThanOrEqual(108);
    expect(result.textIsDarker).toBe(true);
  });

  it('白字黑底 Lc 约 -106（浅色文字极性）', () => {
    const result = calculateApca(parseColor('#ffffff'), parseColor('#000000'));
    expect(result.lc).toBeLessThan(-100);
    expect(result.lc).toBeGreaterThanOrEqual(-108);
    expect(result.textIsDarker).toBe(false);
  });

  it('相同颜色 Lc 为 0 且判定无可用对比', () => {
    const result = calculateApca(parseColor('#888888'), parseColor('#888888'));
    expect(result.lc).toBe(0);
    expect(result.grade).toContain('无可用对比');
  });

  it('深字浅底为正、浅字深底为负，且绝对值近似对称', () => {
    const darkOnLight = calculateApca(parseColor('#111111'), parseColor('#eeeeee'));
    const lightOnDark = calculateApca(parseColor('#eeeeee'), parseColor('#111111'));
    expect(darkOnLight.lc).toBeGreaterThan(0);
    expect(lightOnDark.lc).toBeLessThan(0);
    expect(Math.abs(darkOnLight.lc - -lightOnDark.lc)).toBeLessThan(15);
  });

  it('对比度越高可读等级越强', () => {
    const strong = calculateApca(parseColor('#000000'), parseColor('#ffffff'));
    const weak = calculateApca(parseColor('#777777'), parseColor('#888888'));
    expect(Math.abs(strong.lc)).toBeGreaterThan(Math.abs(weak.lc));
  });
});

describe('可读等级映射', () => {
  it('Lc90 以上为最小字号正文', () => {
    expect(getApcaGrade(95)).toContain('Lc90');
  });

  it('Lc15 档为不可读占位等级', () => {
    // 15 ≤ |Lc| < 30 落在 Lc15 档
    expect(getApcaGrade(20)).toContain('Lc15');
  });

  it('Lc0 为无可用对比', () => {
    expect(getApcaGrade(0)).toContain('无可用对比');
  });
});
