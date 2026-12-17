import {
  APPLE_TOUCH_ICON_SIZE,
  FAVICON_SIZE_OPTIONS,
  ICO_COMPATIBLE_SIZES,
  PNG_FILE_NAME_MAP,
  type FaviconSize,
} from '../constants';

function resolveSizes(sizes: readonly number[]): FaviconSize[] {
  return FAVICON_SIZE_OPTIONS.filter((option) => sizes.includes(option.size)).map(
    (option) => option.size,
  );
}

/** 从任意输入尺寸中筛出受支持且可打包进 ICO 的尺寸 */
export function getIcoCompatibleSizes(
  sizes: readonly number[],
): FaviconSize[] {
  return resolveSizes(sizes).filter((size) =>
    ICO_COMPATIBLE_SIZES.some((icoSize) => icoSize === size),
  );
}

/**
 * 按推荐顺序生成可直接放入 <head> 的图标声明。
 * 未知尺寸会被忽略，重复输入只生成一条声明；href 使用站点根路径。
 */
export function buildFaviconLinks(
  sizes: readonly number[],
  includeIco = true,
): string {
  const selectedSizes = resolveSizes(sizes);
  const lines: string[] = [];

  if (includeIco && getIcoCompatibleSizes(selectedSizes).length > 0) {
    lines.push('<link rel="icon" href="/favicon.ico" type="image/x-icon">');
  }

  for (const size of selectedSizes) {
    const href = `/${PNG_FILE_NAME_MAP[size]}`;
    if (size === APPLE_TOUCH_ICON_SIZE) {
      lines.push(
        `<link rel="apple-touch-icon" sizes="${size}x${size}" href="${href}">`,
      );
    } else {
      lines.push(
        `<link rel="icon" type="image/png" sizes="${size}x${size}" href="${href}">`,
      );
    }
  }

  return lines.join('\n');
}
