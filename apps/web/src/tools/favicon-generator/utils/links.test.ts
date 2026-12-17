import { describe, expect, it } from 'vitest';
import {
  APPLE_TOUCH_ICON_SIZE,
  ICO_FILE_NAME,
  PNG_FILE_NAME_MAP,
} from '../constants';
import { buildFaviconLinks, getIcoCompatibleSizes } from './links';

describe('getIcoCompatibleSizes', () => {
  it('按尺寸配置顺序返回 ICO 支持的已选尺寸', () => {
    expect(getIcoCompatibleSizes([64, 512, 16, 180, 32, 48])).toEqual([
      16, 32, 48, 64,
    ]);
  });

  it('去重并忽略未知或 ICO 不支持的尺寸', () => {
    expect(getIcoCompatibleSizes([32, 32, 192, 256, 0])).toEqual([32]);
    expect(getIcoCompatibleSizes([180, 192, 512])).toEqual([]);
  });
});

describe('buildFaviconLinks', () => {
  it('为默认尺寸生成 ICO、普通 PNG 与 Apple touch 声明', () => {
    const html = buildFaviconLinks([16, 32, 48, 180, 192]);
    const lines = html.split('\n');

    expect(lines).toHaveLength(6);
    expect(lines[0]).toBe(
      `<link rel="icon" href="/${ICO_FILE_NAME}" type="image/x-icon">`,
    );
    expect(lines[1]).toBe(
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    );
    expect(lines[3]).toBe(
      '<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">',
    );
    expect(lines[4]).toBe(
      `<link rel="apple-touch-icon" sizes="180x180" href="/${PNG_FILE_NAME_MAP[APPLE_TOUCH_ICON_SIZE]}">`,
    );
    expect(lines[5]).toContain('sizes="192x192"');
    expect(lines[5]).toContain('href="/android-chrome-192x192.png"');
  });

  it('无论输入顺序如何都按支持列表输出，并为 64 和 512 使用对应文件名', () => {
    const lines = buildFaviconLinks([512, 64, 16]).split('\n');

    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain('sizes="16x16"');
    expect(lines[2]).toContain('sizes="64x64"');
    expect(lines[2]).toContain('href="/favicon-64x64.png"');
    expect(lines[3]).toContain('sizes="512x512"');
    expect(lines[3]).toContain('href="/android-chrome-512x512.png"');
  });

  it('仅选择大尺寸 PNG 时不生成 ICO 声明', () => {
    expect(buildFaviconLinks([180, 192, 512])).not.toContain('favicon.ico');
    expect(buildFaviconLinks([192])).toBe(
      '<link rel="icon" type="image/png" sizes="192x192" href="/android-chrome-192x192.png">',
    );
  });

  it('includeIco=false 时即使存在 ICO 尺寸也省略 ICO 声明', () => {
    expect(buildFaviconLinks([16, 32], false).split('\n')).toHaveLength(2);
    expect(buildFaviconLinks([16, 32], false)).not.toContain('favicon.ico');
  });

  it('空输入、未知尺寸和重复输入不会产生无效或重复标签', () => {
    expect(buildFaviconLinks([])).toBe('');
    expect(buildFaviconLinks([256, 0, -1])).toBe('');
    expect(buildFaviconLinks([16, 16, 16]).match(/favicon-16x16/g)).toHaveLength(
      1,
    );
  });
});
