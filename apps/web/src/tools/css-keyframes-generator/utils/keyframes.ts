/**
 * CSS @keyframes 动画生成器的纯函数逻辑：关键帧合并、排序与 CSS 拼装，不触碰 DOM / React。
 */

/** 可动画属性标识 */
export type AnimatableProperty =
  | 'translateX'
  | 'translateY'
  | 'scale'
  | 'rotate'
  | 'opacity'
  | 'backgroundColor';

/** 动画填充模式 */
export type FillMode = 'none' | 'forwards' | 'backwards' | 'both';

/** 动画方向 */
export type Direction = 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';

/** 时间函数 */
export type TimingFunction = 'ease' | 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

/** 单个关键帧：偏移百分比 + 该帧上各属性的值（仅包含已启用属性） */
export interface Keyframe {
  /** 唯一 key */
  id: number;
  /** 0–100 的偏移百分比 */
  offset: number;
  /** 属性值映射，键为 AnimatableProperty */
  values: Partial<Record<AnimatableProperty, string>>;
}

/** 动画完整状态 */
export interface KeyframesState {
  /** 动画名称（标识符安全化后输出） */
  name: string;
  /** 启用的动画属性 */
  properties: AnimatableProperty[];
  /** 关键帧列表（允许乱序，生成时排序） */
  keyframes: Keyframe[];
  /** 时长（秒） */
  duration: number;
  /** 延迟（秒） */
  delay: number;
  /** 迭代次数：数字或 'infinite' */
  iterationCount: number | 'infinite';
  direction: Direction;
  fillMode: FillMode;
  timingFunction: TimingFunction;
}

/** 生成结果 */
export interface KeyframesCssResult {
  /** 完整 CSS（@keyframes + 选择器 animation 简写） */
  css: string;
  /** 安全化后的动画名 */
  safeName: string;
  /** 非阻断提示 */
  warnings: string[];
}

/** 预览目标选择器 */
export const TARGET_SELECTOR = '.animated-box';

/** 关键帧数量上下限 */
export const MIN_KEYFRAMES = 2;
export const MAX_KEYFRAMES = 10;

/** 各属性的中文标签、默认起止值与单位说明 */
export const PROPERTY_META: Record<
  AnimatableProperty,
  { label: string; start: string; end: string; unit: string }
> = {
  translateX: { label: 'translateX 水平位移', start: '0', end: '120', unit: 'px' },
  translateY: { label: 'translateY 垂直位移', start: '0', end: '-80', unit: 'px' },
  scale: { label: 'scale 缩放', start: '1', end: '1.5', unit: '' },
  rotate: { label: 'rotate 旋转', start: '0', end: '180', unit: 'deg' },
  opacity: { label: 'opacity 透明度', start: '1', end: '0.2', unit: '' },
  backgroundColor: { label: 'background-color 背景色', start: '#6366f1', end: '#0ea5e9', unit: '' },
};

/**
 * 将任意名称转换为合法 CSS 动画标识符：非法字符替换为连字符，空值回退为 animation
 *
 * @param name 原始名称
 * @returns 安全标识符
 */
export function sanitizeAnimationName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned === '' || /^[0-9]/.test(cleaned)) {
    return `animation-${cleaned || 'name'}`.replace(/-$/, '');
  }
  return cleaned;
}

/**
 * 夹取偏移百分比到 0–100
 *
 * @param offset 原始偏移
 * @param fallback 非法时回退
 * @returns 合法整数偏移
 */
export function clampOffset(offset: number, fallback = 0): number {
  if (!Number.isFinite(offset)) {
    return fallback;
  }
  return Math.min(100, Math.max(0, Math.round(offset)));
}

/**
 * 解析数值型属性值：带单位属性自动补单位；颜色与 opacity/scale 原样保留（仅做 trim）
 *
 * @param property 属性标识
 * @param raw 原始输入
 * @returns 可用于 CSS 声明的值
 */
export function resolvePropertyValue(property: AnimatableProperty, raw: string): string {
  const value = raw.trim();
  if (property === 'translateX' || property === 'translateY') {
    return /^-?\d+(?:\.\d+)?px$/.test(value) ? value : `${Number.parseFloat(value) || 0}px`;
  }
  if (property === 'rotate') {
    return /^-?\d+(?:\.\d+)?deg$/.test(value) ? value : `${Number.parseFloat(value) || 0}deg`;
  }
  return value;
}

/**
 * 把单个关键帧的属性映射为 CSS 声明行
 *
 * @param frame 关键帧
 * @param properties 启用属性
 * @returns 声明行数组
 */
export function buildFrameDeclarations(
  frame: Keyframe,
  properties: AnimatableProperty[],
): string[] {
  const transforms: string[] = [];
  const simple: string[] = [];

  properties.forEach((property) => {
    const raw = frame.values[property];
    if (raw === undefined || raw.trim() === '') {
      return;
    }
    const value = resolvePropertyValue(property, raw);
    if (property === 'translateX' || property === 'translateY' || property === 'scale' || property === 'rotate') {
      if (property === 'scale') {
        transforms.push(`scale(${value})`);
      } else if (property === 'rotate') {
        transforms.push(`rotate(${value})`);
      } else {
        transforms.push(`${property}(${value})`);
      }
    } else if (property === 'opacity') {
      simple.push(`    opacity: ${value};`);
    } else {
      simple.push(`    background-color: ${value};`);
    }
  });

  if (transforms.length > 0) {
    simple.unshift(`    transform: ${transforms.join(' ')};`);
  }
  return simple;
}

/**
 * 合并同一偏移的多个关键帧（后出现者覆盖同属性），并按偏移升序排序
 *
 * @param keyframes 原始关键帧
 * @returns 合并排序后的关键帧
 */
export function normalizeKeyframes(keyframes: Keyframe[]): Keyframe[] {
  const byOffset = new Map<number, Keyframe>();
  keyframes.forEach((frame) => {
    const offset = clampOffset(frame.offset, frame.offset);
    const existing = byOffset.get(offset);
    if (existing) {
      byOffset.set(offset, {
        ...existing,
        values: { ...existing.values, ...frame.values },
      });
    } else {
      byOffset.set(offset, { ...frame, offset, values: { ...frame.values } });
    }
  });
  return [...byOffset.values()].sort((a, b) => a.offset - b.offset);
}

/**
 * 创建默认状态：位移 + 旋转，0% 与 100% 两帧
 *
 * @returns 默认动画状态
 */
export function createDefaultState(): KeyframesState {
  return {
    name: 'boxMotion',
    properties: ['translateX', 'rotate'],
    keyframes: [
      {
        id: 1,
        offset: 0,
        values: { translateX: PROPERTY_META.translateX.start, rotate: PROPERTY_META.rotate.start },
      },
      {
        id: 2,
        offset: 100,
        values: { translateX: PROPERTY_META.translateX.end, rotate: PROPERTY_META.rotate.end },
      },
    ],
    duration: 1.2,
    delay: 0,
    iterationCount: 'infinite',
    direction: 'normal',
    fillMode: 'both',
    timingFunction: 'ease-in-out',
  };
}

/**
 * 由状态生成完整 CSS
 *
 * @param state 动画状态
 * @returns CSS 文本、安全名称与提示
 */
export function buildKeyframesCss(state: KeyframesState): KeyframesCssResult {
  const warnings: string[] = [];
  const safeName = sanitizeAnimationName(state.name);
  if (safeName !== state.name.trim()) {
    warnings.push(`动画名称已规范化为「${safeName}」以符合 CSS 标识符规则。`);
  }

  const duration = Number.isFinite(state.duration) && state.duration >= 0 ? state.duration : 1.2;
  const delay = Number.isFinite(state.delay) && state.delay >= 0 ? state.delay : 0;
  if (duration !== state.duration || delay !== state.delay) {
    warnings.push('duration / delay 必须为非负数字，已使用回退值。');
  }

  const normalized = normalizeKeyframes(state.keyframes);
  if (normalized.length < MIN_KEYFRAMES) {
    warnings.push('关键帧少于 2 个时动画可能没有可见变化，建议至少保留 0% 与 100%。');
  }

  const blocks: string[] = [`@keyframes ${safeName} {`];
  normalized.forEach((frame) => {
    const declarations = buildFrameDeclarations(frame, state.properties);
    blocks.push(`  ${frame.offset}% {`);
    if (declarations.length === 0) {
      blocks.push('    /* 该帧没有已启用属性的取值 */');
    } else {
      blocks.push(...declarations);
    }
    blocks.push('  }');
  });
  blocks.push('}');

  const iteration = state.iterationCount === 'infinite' ? 'infinite' : String(Math.max(1, Math.round(state.iterationCount)));
  blocks.push(
    '',
    `${TARGET_SELECTOR} {`,
    `  animation-name: ${safeName};`,
    `  animation-duration: ${duration}s;`,
    `  animation-timing-function: ${state.timingFunction};`,
    `  animation-delay: ${delay}s;`,
    `  animation-iteration-count: ${iteration};`,
    `  animation-direction: ${state.direction};`,
    `  animation-fill-mode: ${state.fillMode};`,
    '}',
  );

  return { css: blocks.join('\n'), safeName, warnings };
}
