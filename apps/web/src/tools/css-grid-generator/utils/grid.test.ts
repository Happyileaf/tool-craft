import { describe, expect, it } from 'vitest';
import {
  buildGridCss,
  clampInt,
  createDefaultState,
  extractAreaNames,
  normalizeTrack,
  parseAreas,
  validateAreaRectangles,
} from './grid';

describe('clampInt', () => {
  it('夹取整数区间', () => {
    expect(clampInt(2.6, 0, 128, 12)).toBe(3);
    expect(clampInt(-1, 0, 128, 12)).toBe(0);
    expect(clampInt(500, 0, 128, 12)).toBe(128);
    expect(clampInt(Number.NaN, 0, 128, 12)).toBe(12);
  });
});

describe('normalizeTrack', () => {
  it('接受常用轨道尺寸', () => {
    expect(normalizeTrack('1fr')).toBe('1fr');
    expect(normalizeTrack(' 120px ')).toBe('120px');
    expect(normalizeTrack('auto')).toBe('auto');
    expect(normalizeTrack('50%')).toBe('50%');
    expect(normalizeTrack('minmax( 120px , 1fr )')).toBe('minmax(120px, 1fr)');
    expect(normalizeTrack('min-content')).toBe('min-content');
  });

  it('拒绝非法尺寸', () => {
    expect(normalizeTrack('')).toBeNull();
    expect(normalizeTrack('abc')).toBeNull();
    expect(normalizeTrack('10vv')).toBeNull();
    expect(normalizeTrack('minmax(1fr)')).toBeNull();
    expect(normalizeTrack('calc(100% - 20px)')).toBeNull();
  });
});

describe('parseAreas', () => {
  it('解析带引号的矩形矩阵', () => {
    const { matrix, errors } = parseAreas('"a a b"\n"c c b"');
    expect(errors).toEqual([]);
    expect(matrix).toEqual([
      ['a', 'a', 'b'],
      ['c', 'c', 'b'],
    ]);
  });

  it('兼容不带引号的行写法', () => {
    const { matrix, errors } = parseAreas('a a\n. b');
    expect(errors).toEqual([]);
    expect(matrix).toEqual([
      ['a', 'a'],
      ['.', 'b'],
    ]);
  });

  it('非矩形矩阵报错', () => {
    const { errors } = parseAreas('"a b c"\n"d e"');
    expect(errors.some((e) => e.includes('矩形'))).toBe(true);
  });

  it('非法区域名报错', () => {
    const { errors } = parseAreas('"1a b"');
    expect(errors.some((e) => e.includes('合法区域名'))).toBe(true);
  });

  it('空文本报错', () => {
    expect(parseAreas('  \n ').errors).toHaveLength(1);
  });
});

describe('validateAreaRectangles', () => {
  it('合法矩形通过', () => {
    expect(
      validateAreaRectangles([
        ['a', 'a', 'b'],
        ['a', 'a', 'b'],
      ]),
    ).toEqual([]);
  });

  it('L 形断开区域报错', () => {
    const errors = validateAreaRectangles([
      ['a', 'a'],
      ['a', 'b'],
      ['a', 'a'],
    ]);
    expect(errors.some((e) => e.includes('「a」'))).toBe(true);
  });
});

describe('extractAreaNames', () => {
  it('按首次出现顺序去重并忽略占位符', () => {
    expect(
      extractAreaNames([
        ['header', 'header'],
        ['sidebar', 'main'],
        ['.', 'footer'],
      ]),
    ).toEqual(['header', 'sidebar', 'main', 'footer']);
  });
});

describe('buildGridCss', () => {
  it('默认轨道模式生成 columns 与 gap，不生成 rows', () => {
    const result = buildGridCss(createDefaultState());
    expect(result.errors).toEqual([]);
    expect(result.css).toContain('display: grid;');
    expect(result.css).toContain('grid-template-columns: 1fr 2fr 1fr;');
    expect(result.css).not.toContain('grid-template-rows');
    expect(result.css).toContain('row-gap: 12px;');
    expect(result.css).toContain('column-gap: 12px;');
  });

  it('配置行轨道与 minmax 时正确拼接', () => {
    const state = createDefaultState();
    state.columns = [{ id: 1, value: 'minmax(120px, 1fr)' }];
    state.rows = [
      { id: 1, value: '64px' },
      { id: 2, value: 'auto' },
    ];
    const result = buildGridCss(state);
    expect(result.css).toContain('grid-template-columns: minmax(120px, 1fr);');
    expect(result.css).toContain('grid-template-rows: 64px auto;');
  });

  it('非法轨道回退并产生警告', () => {
    const state = createDefaultState();
    state.columns = [{ id: 1, value: 'wat' }];
    const result = buildGridCss(state);
    expect(result.css).toContain('grid-template-columns: 1fr;');
    expect(result.warnings).toHaveLength(1);
  });

  it('合法区域模式输出 template-areas 与命名类', () => {
    const state = createDefaultState();
    state.mode = 'areas';
    const result = buildGridCss(state);
    expect(result.areasValid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.css).toContain('grid-template-areas:');
    expect(result.css).toContain('"header header header"');
    expect(result.css).toContain('"sidebar main main"');
    expect(result.css).toContain('.grid-area-header {');
    expect(result.css).toContain('grid-area: header;');
    expect(result.areaNames).toEqual(['header', 'sidebar', 'main', 'footer']);
  });

  it('非法区域矩阵不输出 template-areas 但仍输出容器', () => {
    const state = createDefaultState();
    state.mode = 'areas';
    state.areasText = '"a b"\n"c"';
    const result = buildGridCss(state);
    expect(result.areasValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.css).toContain('display: grid;');
    expect(result.css).not.toContain('grid-template-areas');
    expect(result.css).not.toContain('.grid-area-');
  });
});
