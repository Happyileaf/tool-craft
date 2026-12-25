import { describe, expect, it } from 'vitest';
import {
  alignItemCount,
  buildFlexboxCss,
  buildItemDeclarations,
  clampInt,
  CONTAINER_SELECTOR,
  createDefaultState,
  normalizeBasis,
} from './flexbox';

describe('clampInt', () => {
  it('将数值夹取到整数区间', () => {
    expect(clampInt(3.4, 0, 128, 12)).toBe(3);
    expect(clampInt(-5, 0, 128, 12)).toBe(0);
    expect(clampInt(999, 0, 128, 12)).toBe(128);
    expect(clampInt(Number.NaN, 0, 128, 12)).toBe(12);
    expect(clampInt(Number.POSITIVE_INFINITY, 0, 128, 12)).toBe(12);
  });
});

describe('normalizeBasis', () => {
  it('接受 auto、空串与合法长度', () => {
    expect(normalizeBasis('')).toBe('auto');
    expect(normalizeBasis('  auto ')).toBe('auto');
    expect(normalizeBasis('0')).toBe('0');
    expect(normalizeBasis('120px')).toBe('120px');
    expect(normalizeBasis('33.5%')).toBe('33.5%');
    expect(normalizeBasis('2rem')).toBe('2rem');
  });

  it('拒绝非法文本', () => {
    expect(normalizeBasis('10wh')).toBeNull();
    expect(normalizeBasis('px')).toBeNull();
    expect(normalizeBasis('calc(100% - 20px)')).toBeNull();
  });
});

describe('alignItemCount', () => {
  it('增加数量时追加默认子项，减少时截断', () => {
    const state = createDefaultState();
    expect(state.items).toHaveLength(5);
    const grown = alignItemCount(state, 8);
    expect(grown.items).toHaveLength(8);
    expect(grown.items[7]).toEqual({ id: 8, order: 0, grow: 0, shrink: 1, basis: 'auto' });
    const shrunk = alignItemCount(grown, 2);
    expect(shrunk.items).toHaveLength(2);
    expect(shrunk.itemCount).toBe(2);
  });

  it('越界数量被夹取', () => {
    const state = createDefaultState();
    expect(alignItemCount(state, 99).itemCount).toBe(12);
    expect(alignItemCount(state, 0).itemCount).toBe(1);
  });
});

describe('buildItemDeclarations', () => {
  it('全部为默认值时返回 null', () => {
    expect(buildItemDeclarations({ id: 1, order: 0, grow: 0, shrink: 1, basis: 'auto' })).toBeNull();
  });

  it('仅输出非默认覆盖', () => {
    const lines = buildItemDeclarations({ id: 1, order: 2, grow: 1, shrink: 0, basis: '120px' });
    expect(lines).toEqual([
      '  order: 2;',
      '  flex-grow: 1;',
      '  flex-shrink: 0;',
      '  flex-basis: 120px;',
    ]);
  });

  it('非法 basis 回退为 auto 声明', () => {
    const lines = buildItemDeclarations({ id: 1, order: 0, grow: 0, shrink: 1, basis: 'bad' });
    expect(lines).toEqual(['  flex-basis: auto;']);
  });
});

describe('buildFlexboxCss', () => {
  it('默认状态生成完整容器规则且不含子项规则', () => {
    const { css, warnings } = buildFlexboxCss(createDefaultState());
    expect(warnings).toEqual([]);
    expect(css).toContain(`${CONTAINER_SELECTOR} {`);
    expect(css).toContain('  display: flex;');
    expect(css).toContain('  flex-direction: row;');
    expect(css).toContain('  justify-content: flex-start;');
    expect(css).toContain('  align-items: stretch;');
    expect(css).toContain('  flex-wrap: wrap;');
    expect(css).toContain('  row-gap: 12px;');
    expect(css).toContain('  column-gap: 12px;');
    expect(css).not.toContain('.flex-item-');
  });

  it('自定义容器属性被原样输出', () => {
    const state = createDefaultState();
    state.direction = 'column-reverse';
    state.justifyContent = 'space-between';
    state.alignItems = 'center';
    state.wrap = 'nowrap';
    state.rowGap = 0;
    state.columnGap = 24;
    const { css } = buildFlexboxCss(state);
    expect(css).toContain('flex-direction: column-reverse;');
    expect(css).toContain('justify-content: space-between;');
    expect(css).toContain('align-items: center;');
    expect(css).toContain('flex-wrap: nowrap;');
    expect(css).toContain('row-gap: 0px;');
    expect(css).toContain('column-gap: 24px;');
  });

  it('启用子项覆盖后只输出存在非默认值的子项规则', () => {
    const state = createDefaultState();
    state.itemOverrides = true;
    state.items[0] = { id: 1, order: 1, grow: 2, shrink: 1, basis: 'auto' };
    // 第二个子项保持全默认，不应输出规则
    state.items[2] = { id: 3, order: 0, grow: 0, shrink: 1, basis: '50%' };
    const { css } = buildFlexboxCss(state);
    expect(css).toContain('.flex-item-1 {');
    expect(css).toContain('  order: 1;');
    expect(css).toContain('  flex-grow: 2;');
    expect(css).not.toContain('.flex-item-2');
    expect(css).toContain('.flex-item-3 {');
    expect(css).toContain('  flex-basis: 50%;');
  });

  it('非法 gap 被夹取并产生警告', () => {
    const state = createDefaultState();
    state.rowGap = 999;
    const { css, warnings } = buildFlexboxCss(state);
    expect(css).toContain('row-gap: 128px;');
    expect(warnings).toHaveLength(1);
  });
});
