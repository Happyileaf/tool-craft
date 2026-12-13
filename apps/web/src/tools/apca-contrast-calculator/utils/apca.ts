/**
 * APCA（Accessible Perceptual Contrast Algorithm，WCAG 3 候选）对比度计算，
 * 零依赖纯函数实现，遵循 W3 公开的 APCA W3 常量与算法（0.1.9 / 0.0.98G-4g 系列）。
 * 与 WCAG 2.1 的线性比值不同，APCA 基于感知亮度的非线性幂函数输出带符号的
 * Lc 明度对比值（约 -108 ~ +108），正值表示浅色背景上的深色文字，负值反之。
 */

/**
 * APCA W3 算法常量（0.0.98G-4g，来源：W3 APCA 公开参考实现 apca-w3）。
 * 保留官方命名以便与规范逐行对照。
 */
const APCA_CONSTANTS = {
  mainTRC: 2.4,
  sRco: 0.2126729,
  sGco: 0.7151522,
  sBco: 0.072175,
  blkThrs: 0.022,
  blkClmp: 1.414,
  scale: 1.14,
  deltaLumMin: 0.0005,
  deltaLumMaj: 0.005,
  loClip: 0.1,
  loBoWoffset: 0.027,
  loWoBoffset: 0.027,
  normBG: 0.56,
  normTXT: 0.57,
  revTXT: 0.62,
  revBG: 0.65,
} as const;

/** 解析后的 sRGB 颜色，通道为 0–255 整数 */
export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/**
 * 把常见 CSS 颜色字符串解析为 sRGB 三元组。
 * 支持 #rgb / #rrggbb / #rrggbbaa、rgb()/rgba() 整数与百分比写法。
 *
 * @param input - 颜色字符串
 * @returns 0–255 的 RGB 通道
 */
export function parseColor(input: string): RgbColor {
  const value = input.trim().toLowerCase();
  if (value === '') {
    throw new Error('请输入颜色值');
  }

  const hexMatch = value.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hexMatch) {
    let hex = hexMatch[1]!;
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((char) => char + char)
        .join('');
    }
    // 8 位时末两位为 alpha，APCA 不使用透明度，直接忽略
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if ([r, g, b].some((channel) => Number.isNaN(channel))) {
      throw new Error('十六进制颜色解析失败');
    }
    return { r, g, b };
  }

  const rgbMatch = value.match(
    /^rgba?\(\s*([^)]+?)\s*\)$/,
  );
  if (rgbMatch) {
    const parts = rgbMatch[1]!.split(',').map((part) => part.trim());
    if (parts.length < 3 || parts.length > 4) {
      throw new Error('rgb() 通道数量非法');
    }
    const channels = parts.slice(0, 3).map((part, index) => {
      if (part.endsWith('%')) {
        const percent = Number(part.slice(0, -1));
        if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
          throw new Error('颜色百分比超出 0–100');
        }
        return Math.round((percent / 100) * 255);
      }
      const channel = Number(part);
      if (!Number.isFinite(channel) || channel < 0 || channel > 255) {
        throw new Error(`rgb 通道 ${index + 1} 超出 0–255`);
      }
      return Math.round(channel);
    });
    return { r: channels[0]!, g: channels[1]!, b: channels[2]! };
  }

  throw new Error('不支持的颜色格式，请使用 #rrggbb 或 rgb()');
}

/**
 * 把单个 sRGB 通道（0–255）线性化：应用 sRGB 传输特性（IEC 61966-2-1 分段函数）。
 *
 * @param channel - 0–255 的 sRGB 通道值
 * @returns 线性光值 0–1
 */
function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045
    ? srgb / 12.92
    : Math.pow((srgb + 0.055) / 1.055, APCA_CONSTANTS.mainTRC);
}

/**
 * 计算单个 sRGB 颜色的 APCA 显示亮度 Y，并应用软黑钳制（soft black clamp）。
 *
 * @param color - sRGB 三元组
 * @returns APCA 显示亮度 Y
 */
function colorToY(color: RgbColor): number {
  const y =
    APCA_CONSTANTS.sRco * linearizeChannel(color.r) +
    APCA_CONSTANTS.sGco * linearizeChannel(color.g) +
    APCA_CONSTANTS.sBco * linearizeChannel(color.b);

  // 软黑钳制：避免极暗区域产生不自然的对比跳变
  return y < APCA_CONSTANTS.blkThrs
    ? y + (APCA_CONSTANTS.blkThrs - y) ** APCA_CONSTANTS.blkClmp
    : y;
}

export interface ApcaResult {
  /** APCA Lc 明度对比值，带符号（正=深字浅底，负=浅字深底） */
  lc: number;
  /** 文字相对背景是否更深（决定文字极性） */
  textIsDarker: boolean;
  /** 依据 Lc 绝对值给出的可读用途等级 */
  grade: string;
}

/**
 * 依据 APCA Lc 绝对值映射可读用途等级（参考 W3 字体可读用途表）。
 *
 * @param absLc - Lc 绝对值
 * @returns 可读等级描述
 */
export function getApcaGrade(absLc: number): string {
  if (absLc >= 90) {
    return 'Lc90 — 适合最小字号正文（等效高对比）';
  }
  if (absLc >= 75) {
    return 'Lc75 — 适合常规正文文本';
  }
  if (absLc >= 60) {
    return 'Lc60 — 适合中号 / 粗体文本';
  }
  if (absLc >= 45) {
    return 'Lc45 — 适合大号标题文本';
  }
  if (absLc >= 30) {
    return 'Lc30 — 仅适合大号展示 / 禁用态文本';
  }
  if (absLc >= 15) {
    return 'Lc15 — 不可读占位，仅限非文本元素';
  }
  return 'Lc0 — 无可用对比（视觉上不可分辨）';
}

/**
 * 计算文字色与背景色之间的 APCA 对比度 Lc。
 *
 * @param textColor - 文字颜色（sRGB）
 * @param backgroundColor - 背景颜色（sRGB）
 * @returns 带符号 Lc 值、极性与可读等级
 */
export function calculateApca(textColor: RgbColor, backgroundColor: RgbColor): ApcaResult {
  const txtY = colorToY(textColor);
  const bgY = colorToY(backgroundColor);

  let lc: number;

  if (Math.abs(bgY - txtY) < APCA_CONSTANTS.deltaLumMin) {
    // 亮度过近，APCA 判定为无可感知对比
    lc = 0;
  } else if (bgY > txtY) {
    // 背景更亮：深色文字（BoW，Black on White），输出正 Lc
    if (bgY - txtY < APCA_CONSTANTS.deltaLumMaj) {
      lc = 0;
    } else {
      lc =
        (bgY ** APCA_CONSTANTS.normBG - txtY ** APCA_CONSTANTS.normTXT) *
        APCA_CONSTANTS.scale *
        100;
      lc = lc < APCA_CONSTANTS.loClip * 100 ? 0 : lc - APCA_CONSTANTS.loBoWoffset * 100;
    }
  } else {
    // 文字更亮：浅色文字（WoB，White on Black），输出负 Lc
    if (txtY - bgY < APCA_CONSTANTS.deltaLumMaj) {
      lc = 0;
    } else {
      lc =
        (bgY ** APCA_CONSTANTS.revBG - txtY ** APCA_CONSTANTS.revTXT) *
        APCA_CONSTANTS.scale *
        100;
      lc = lc > -APCA_CONSTANTS.loClip * 100 ? 0 : lc + APCA_CONSTANTS.loWoBoffset * 100;
    }
  }

  const rounded = Math.round(lc * 100) / 100;
  return {
    lc: rounded,
    textIsDarker: bgY > txtY,
    grade: getApcaGrade(Math.abs(rounded)),
  };
}
