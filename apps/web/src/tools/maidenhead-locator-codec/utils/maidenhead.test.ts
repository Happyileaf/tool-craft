import { describe, it, expect } from 'vitest';
import { decodeMaidenhead, encodeMaidenhead } from './maidenhead';

describe('Maidenhead 编码', () => {
  it('IO91wm 官方向量：伦敦附近经纬度编码到 6 位子方格', () => {
    // IO91wm 西南角约 (51.4792, -0.1250)，取矩形内部一点
    const locator = encodeMaidenhead(-0.1, 51.5, 6);
    expect(locator).toBe('io91wm');
  });

  it('fn30aq 向量：纽约曼哈顿附近', () => {
    // 坐标 (40.7, -74.0) 落入 fn30aq 子方格
    const locator = encodeMaidenhead(-74.0, 40.7, 6);
    expect(locator).toBe('fn30aq');
  });

  it('4 位字段+方格精度输出', () => {
    expect(encodeMaidenhead(-0.1, 51.5, 4)).toBe('io91');
  });

  it('8 位扩展精度长度正确且前缀与 6 位一致', () => {
    const locator8 = encodeMaidenhead(-0.1, 51.5, 8);
    expect(locator8).toHaveLength(8);
    expect(locator8.startsWith('io91wm')).toBe(true);
  });

  it('默认精度为 6 位', () => {
    expect(encodeMaidenhead(-0.1, 51.5)).toHaveLength(6);
  });

  it('输出始终为小写且符合「字母字母数字数字字母字母」结构', () => {
    const locator = encodeMaidenhead(11.5, 48.1);
    expect(locator).toMatch(/^[a-r]{2}\d{2}[a-x]{2}$/);
    expect(locator).toBe(locator.toLowerCase());
  });
});

describe('Maidenhead 解码', () => {
  it('IO91wm 解析出的中心落在英国区域且边界矩形合理', () => {
    const bounds = decodeMaidenhead('IO91WM');
    expect(bounds.locator).toBe('io91wm');
    expect(bounds.level).toBe(3);
    // 子方格经度宽 5′ ≈ 0.0833°，纬度宽 2.5′ ≈ 0.0417°
    expect(bounds.longitudeEast - bounds.longitudeWest).toBeCloseTo(5 / 60, 6);
    expect(bounds.latitudeNorth - bounds.latitudeSouth).toBeCloseTo(2.5 / 60, 6);
    expect(bounds.centerLongitude).toBeCloseTo(
      bounds.longitudeWest + (bounds.longitudeEast - bounds.longitudeWest) / 2,
      9,
    );
  });

  it('4 位网格经度宽 2°、纬度宽 1°', () => {
    const bounds = decodeMaidenhead('IO91');
    expect(bounds.level).toBe(2);
    expect(bounds.longitudeEast - bounds.longitudeWest).toBeCloseTo(2, 9);
    expect(bounds.latitudeNorth - bounds.latitudeSouth).toBeCloseTo(1, 9);
  });

  it('大小写不敏感', () => {
    expect(decodeMaidenhead('io91wm').centerLongitude).toBe(
      decodeMaidenhead('IO91WM').centerLongitude,
    );
  });

  it('容忍首尾空白', () => {
    expect(decodeMaidenhead('  io91wm  ').locator).toBe('io91wm');
  });
});

describe('往返一致性', () => {
  it.each([
    [-74.0, 40.7, 6],
    [11.58, 48.14, 6],
    [139.7, 35.68, 8],
    [-122.33, 47.61, 4],
    [0.0, 0.0, 6],
  ])('编码后解码，原点位于所得网格矩形内 (%f, %f, %d)', (lon, lat, precision) => {
    const locator = encodeMaidenhead(lon, lat, precision as 4 | 6 | 8);
    const bounds = decodeMaidenhead(locator);
    expect(lon).toBeGreaterThanOrEqual(bounds.longitudeWest - 1e-9);
    expect(lon).toBeLessThan(bounds.longitudeEast + 1e-9);
    expect(lat).toBeGreaterThanOrEqual(bounds.latitudeSouth - 1e-9);
    expect(lat).toBeLessThan(bounds.latitudeNorth + 1e-9);
  });
});

describe('错误处理', () => {
  it('经度越界抛错', () => {
    expect(() => encodeMaidenhead(180, 0)).toThrow('经度');
  });

  it('纬度越界抛错', () => {
    expect(() => encodeMaidenhead(0, 90)).toThrow('纬度');
  });

  it('非法精度抛错', () => {
    // @ts-expect-error 运行时校验非枚举精度
    expect(() => encodeMaidenhead(0, 0, 5)).toThrow('精度');
  });

  it('空网格串抛错', () => {
    expect(() => decodeMaidenhead('   ')).toThrow('请输入');
  });

  it('长度非法抛错', () => {
    expect(() => decodeMaidenhead('io9')).toThrow('长度');
  });

  it('字段层非法字母抛错', () => {
    expect(() => decodeMaidenhead('ZZ91')).toThrow('字段层');
  });

  it('数字层出现字母抛错', () => {
    // 前两位字段合法（io），第三、四位本应是数字却给了字母
    expect(() => decodeMaidenhead('ioab')).toThrow('数字层');
  });
});
