/**
 * Maidenhead Grid Locator（QTH Locator）编解码，零依赖纯函数实现。
 *
 * 网格串按「字段（field，2 个字母）→ 方格（square，2 位数字）→
 * 子方格（subsquare，2 个小写字母）……」奇偶层交替，每层把经度 / 纬度
 * 区间分别切分为 18 / 10 / 24 份。本实现支持最常用的 4 / 6 / 8 位精度。
 * 全部为确定性数学运算，不触碰 DOM，可在 Vitest 纯函数环境直接验收。
 */

/** 字段层字母表（a–r，共 18 个；输出统一小写，解码大小写不敏感） */
const FIELD_ALPHABET = 'abcdefghijklmnopqr';
/** 子方格层字母表（a–x，共 24 个） */
const SUBSQUARE_ALPHABET = 'abcdefghijklmnopqrstuvwx';

/** 编码结果，西南角为网格矩形的左下角，center 为矩形中心 */
export interface MaidenheadBounds {
  /** 网格串（规范化为小写） */
  locator: string;
  /** 西南角（左下角）经度 */
  longitudeWest: number;
  /** 西南角（左下角）纬度 */
  latitudeSouth: number;
  /** 东北角（右上角）经度 */
  longitudeEast: number;
  /** 东北角（右上角）纬度 */
  latitudeNorth: number;
  /** 矩形中心经度 */
  centerLongitude: number;
  /** 矩形中心纬度 */
  centerLatitude: number;
  /** 精度层级对数（2=4 位字段+方格，3=6 位，4=8 位） */
  level: number;
}

/**
 * 把 WGS-84 经纬度编码为指定精度的 Maidenhead 网格串。
 *
 * @param longitude - 经度，范围 [-180, 180)
 * @param latitude - 纬度，范围 [-90, 90)
 * @param precision - 输出字符长度，仅支持 4 / 6 / 8（偶数层），默认 6
 * @returns 小写网格串，如 `io91wm`
 */
export function encodeMaidenhead(
  longitude: number,
  latitude: number,
  precision: 4 | 6 | 8 = 6,
): string {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    throw new Error('经纬度必须为有效数字');
  }
  if (longitude < -180 || longitude >= 180) {
    throw new Error('经度超出范围 [-180, 180)');
  }
  if (latitude < -90 || latitude >= 90) {
    throw new Error('纬度超出范围 [-90, 90)');
  }
  if (![4, 6, 8].includes(precision)) {
    throw new Error('精度仅支持 4 / 6 / 8 位');
  }

  // 平移到以 -180 / -90 为原点的非负坐标
  let x = longitude + 180;
  let y = latitude + 90;
  let result = '';

  // 第 1 层：字段，经度切 18 份（每份 20°），纬度切 18 份（每份 10°）
  const fieldLon = Math.floor(x / 20);
  const fieldLat = Math.floor(y / 10);
  result += FIELD_ALPHABET[fieldLon]! + FIELD_ALPHABET[fieldLat]!;
  x -= fieldLon * 20;
  y -= fieldLat * 10;

  // 第 2 层：方格，经度切 10 份（每份 2°），纬度切 10 份（每份 1°）
  const squareLon = Math.floor(x / 2);
  const squareLat = Math.floor(y / 1);
  result += String(squareLon) + String(squareLat);
  x -= squareLon * 2;
  y -= squareLat * 1;

  if (precision >= 6) {
    // 第 3 层：子方格，经度切 24 份（每份 5′），纬度切 24 份（每份 2.5′）
    const subLon = Math.floor(x / (2 / 24));
    const subLat = Math.floor(y / (1 / 24));
    result += SUBSQUARE_ALPHABET[subLon]! + SUBSQUARE_ALPHABET[subLat]!;
    x -= subLon * (2 / 24);
    y -= subLat * (1 / 24);
  }

  if (precision >= 8) {
    // 第 4 层：扩展方格，经度切 10 份（每份 0.2″≈30″），纬度切 10 份（每份 0.1″≈15″）
    const extLon = Math.floor(x / (2 / 24 / 10));
    const extLat = Math.floor(y / (1 / 24 / 10));
    result += String(extLon) + String(extLat);
  }

  return result;
}

/**
 * 解析 Maidenhead 网格串，返回其覆盖矩形的边界与中心经纬度。
 *
 * @param locator - 网格串，长度须为 4 / 6 / 8 的偶数层，大小写不敏感
 * @returns 网格边界与中心坐标
 */
export function decodeMaidenhead(locator: string): MaidenheadBounds {
  if (typeof locator !== 'string' || locator.trim() === '') {
    throw new Error('请输入网格定位串');
  }
  const normalized = locator.trim().toLowerCase();
  if (![4, 6, 8].includes(normalized.length)) {
    throw new Error('网格串长度须为 4 / 6 / 8 位');
  }

  let lon = -180;
  let lat = -90;
  // 当前层经度 / 纬度格宽（度）
  let lonWidth = 360;
  let latWidth = 180;

  for (let i = 0; i < normalized.length; i += 2) {
    const lonChar = normalized[i]!;
    const latChar = normalized[i + 1]!;
    const layer = i / 2; // 0=字段，1=方格，2=子方格，3=扩展方格

    if (layer === 0 || layer === 2) {
      const alphabet = layer === 0 ? FIELD_ALPHABET : SUBSQUARE_ALPHABET;
      const lonIndex = alphabet.indexOf(lonChar);
      const latIndex = alphabet.indexOf(latChar);
      if (lonIndex < 0 || latIndex < 0) {
        throw new Error(
          layer === 0 ? '字段层须为 A–R 字母' : '子方格层须为 a–x 字母',
        );
      }
      const divisions = alphabet.length; // 18 或 24
      lonWidth /= divisions;
      latWidth /= divisions;
      lon += lonIndex * lonWidth;
      lat += latIndex * latWidth;
    } else {
      if (!/[0-9]/.test(lonChar) || !/[0-9]/.test(latChar)) {
        throw new Error('数字层须为 0–9 数字');
      }
      const lonIndex = Number(lonChar);
      const latIndex = Number(latChar);
      if (lonIndex > 9 || latIndex > 9) {
        throw new Error('数字层取值范围为 0–9');
      }
      lonWidth /= 10;
      latWidth /= 10;
      lon += lonIndex * lonWidth;
      lat += latIndex * latWidth;
    }
  }

  return {
    locator: normalized,
    longitudeWest: lon,
    latitudeSouth: lat,
    longitudeEast: lon + lonWidth,
    latitudeNorth: lat + latWidth,
    centerLongitude: lon + lonWidth / 2,
    centerLatitude: lat + latWidth / 2,
    level: normalized.length / 2,
  };
}
