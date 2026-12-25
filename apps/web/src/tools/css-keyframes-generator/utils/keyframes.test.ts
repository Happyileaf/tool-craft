import { describe, expect, it } from 'vitest';
import {
  buildFrameDeclarations,
  buildKeyframesCss,
  clampOffset,
  createDefaultState,
  normalizeKeyframes,
  resolvePropertyValue,
  sanitizeAnimationName,
} from './keyframes';

describe('sanitizeAnimationName', () => {
  it('保留合法标识符', () => {
    expect(sanitizeAnimationName('boxMotion')).toBe('boxMotion');
    expect(sanitizeAnimationName('fade-in_1')).toBe('fade-in_1');
  });

  it('替换非法字符并处理数字开头', () => {
    expect(sanitizeAnimationName('my animation!')).toBe('my-animation');
    expect(sanitizeAnimationName('123move')).toBe('animation-123move');
    expect(sanitizeAnimationName('   ')).toBe('animation-name');
  });
});

describe('clampOffset', () => {
  it('夹取到 0–100 整数', () => {
    expect(clampOffset(55.4)).toBe(55);
    expect(clampOffset(-10)).toBe(0);
    expect(clampOffset(120)).toBe(100);
    expect(clampOffset(Number.NaN, 30)).toBe(30);
  });
});

describe('resolvePropertyValue', () => {
  it('为位移与旋转自动补单位', () => {
    expect(resolvePropertyValue('translateX', '120')).toBe('120px');
    expect(resolvePropertyValue('translateY', '-80px')).toBe('-80px');
    expect(resolvePropertyValue('rotate', '180')).toBe('180deg');
  });

  it('缩放、透明度与颜色原样保留', () => {
    expect(resolvePropertyValue('scale', '1.5')).toBe('1.5');
    expect(resolvePropertyValue('opacity', '0.2')).toBe('0.2');
    expect(resolvePropertyValue('backgroundColor', '#000')).toBe('#000');
  });
});

describe('buildFrameDeclarations', () => {
  it('将变换类属性合并进同一个 transform 声明', () => {
    const lines = buildFrameDeclarations(
      { id: 1, offset: 100, values: { translateX: '120px', rotate: '180deg', opacity: '0.2' } },
      ['translateX', 'rotate', 'opacity'],
    );
    expect(lines[0] ?? '').toBe('    transform: translateX(120px) rotate(180deg);');
    expect(lines).toContain('    opacity: 0.2;');
  });

  it('背景色输出独立声明', () => {
    const lines = buildFrameDeclarations(
      { id: 1, offset: 0, values: { backgroundColor: '#fff' } },
      ['backgroundColor'],
    );
    expect(lines).toEqual(['    background-color: #fff;']);
  });

  it('忽略未启用或空值属性', () => {
    const lines = buildFrameDeclarations(
      { id: 1, offset: 0, values: { opacity: '' } },
      ['translateX', 'opacity'],
    );
    expect(lines).toEqual([]);
  });
});

describe('normalizeKeyframes', () => {
  it('按偏移升序排序', () => {
    const result = normalizeKeyframes([
      { id: 1, offset: 100, values: {} },
      { id: 2, offset: 0, values: {} },
      { id: 3, offset: 50, values: {} },
    ]);
    expect(result.map((f) => f.offset)).toEqual([0, 50, 100]);
  });

  it('合并相同偏移且后者覆盖同属性', () => {
    const result = normalizeKeyframes([
      { id: 1, offset: 50, values: { opacity: '0.5', scale: '1' } },
      { id: 2, offset: 50, values: { opacity: '0.2' } },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.values).toEqual({ opacity: '0.2', scale: '1' });
  });
});

describe('buildKeyframesCss', () => {
  it('默认状态生成 @keyframes 与 animation 简写展开属性', () => {
    const { css, safeName, warnings } = buildKeyframesCss(createDefaultState());
    expect(safeName).toBe('boxMotion');
    expect(warnings).toEqual([]);
    expect(css).toContain('@keyframes boxMotion {');
    expect(css).toContain('  0% {');
    expect(css).toContain('  100% {');
    expect(css).toContain('transform: translateX(0px) rotate(0deg);');
    expect(css).toContain('transform: translateX(120px) rotate(180deg);');
    expect(css).toContain('animation-name: boxMotion;');
    expect(css).toContain('animation-duration: 1.2s;');
    expect(css).toContain('animation-iteration-count: infinite;');
    expect(css).toContain('animation-direction: normal;');
    expect(css).toContain('animation-fill-mode: both;');
  });

  it('中间帧按偏移排序并与起止帧共同输出', () => {
    const state = createDefaultState();
    state.keyframes = [
      { id: 1, offset: 100, values: { opacity: '1' } },
      { id: 2, offset: 0, values: { opacity: '0' } },
      { id: 3, offset: 50, values: { opacity: '0.5' } },
    ];
    state.properties = ['opacity'];
    const { css } = buildKeyframesCss(state);
    const offsets = [...css.matchAll(/^  (\d+)% \{$/gm)].map((m) => m[1]);
    expect(offsets).toEqual(['0', '50', '100']);
  });

  it('有限次数被取整并输出数字', () => {
    const state = createDefaultState();
    state.iterationCount = 3.6;
    const { css } = buildKeyframesCss(state);
    expect(css).toContain('animation-iteration-count: 4;');
  });

  it('非法动画名产生警告并使用安全名', () => {
    const state = createDefaultState();
    state.name = 'bad name!';
    const { css, safeName, warnings } = buildKeyframesCss(state);
    expect(safeName).toBe('bad-name');
    expect(css).toContain('@keyframes bad-name {');
    expect(warnings).toHaveLength(1);
  });
});
