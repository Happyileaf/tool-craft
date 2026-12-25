/**
 * Flexbox 布局生成器的纯函数逻辑：状态归一化与 CSS 文本拼装，不触碰 DOM / React。
 */

/** flex-direction 可选值 */
export type FlexDirection = 'row' | 'row-reverse' | 'column' | 'column-reverse';

/** justify-content 可选值 */
export type JustifyContent =
  | 'flex-start'
  | 'center'
  | 'flex-end'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';

/** align-items 可选值 */
export type AlignItems = 'stretch' | 'flex-start' | 'center' | 'flex-end' | 'baseline';

/** flex-wrap 可选值 */
export type FlexWrap = 'nowrap' | 'wrap' | 'wrap-reverse';

/** 单个子项的覆盖配置（未启用的字段不输出） */
export interface FlexItemState {
  /** 子项唯一 key */
  id: number;
  /** 排列顺序，默认 0 */
  order: number;
  /** 放大比例，默认 0 */
  grow: number;
  /** 缩小比例，默认 1 */
  shrink: number;
  /** 初始主轴尺寸，'auto' 或合法 CSS 长度 */
  basis: string;
}

/** Flexbox 容器与子项的完整状态 */
export interface FlexboxState {
  direction: FlexDirection;
  justifyContent: JustifyContent;
  alignItems: AlignItems;
  wrap: FlexWrap;
  /** 行间距（px），同时映射为 row-gap */
  rowGap: number;
  /** 列间距（px），同时映射为 column-gap */
  columnGap: number;
  /** 子项数量 */
  itemCount: number;
  /** 逐子项配置，数组长度始终与 itemCount 对齐 */
  items: FlexItemState[];
  /** 是否启用逐子项覆盖；关闭时只输出容器规则 */
  itemOverrides: boolean;
}

/** 生成的 CSS 结果 */
export interface FlexboxCssResult {
  /** 容器与子项的完整 CSS 文本 */
  css: string;
  /** 生成过程中的非阻断性提示（如非法值回退） */
  warnings: string[];
}

/** 容器选择器名 */
export const CONTAINER_SELECTOR = '.flex-container';

/** 子项选择器前缀 */
export const ITEM_SELECTOR_PREFIX = '.flex-item-';

/** 子项数量上下限 */
export const MIN_ITEMS = 1;
export const MAX_ITEMS = 12;

/** gap 上下限（px） */
export const MAX_GAP = 128;

/**
 * 将数值限制在整数区间内
 *
 * @param value 原始输入
 * @param min 下界
 * @param max 上界
 * @param fallback 无法解析时的回退值
 * @returns 夹取后的整数
 */
export function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value);
  return Math.min(max, Math.max(min, rounded));
}

/**
 * 创建一个默认子项
 *
 * @param id 子项序号（从 1 开始）
 * @returns 默认子项状态
 */
export function createDefaultItem(id: number): FlexItemState {
  return { id, order: 0, grow: 0, shrink: 1, basis: 'auto' };
}

/**
 * 创建默认 Flexbox 状态
 *
 * @returns 带有 5 个子项的默认状态
 */
export function createDefaultState(): FlexboxState {
  const itemCount = 5;
  return {
    direction: 'row',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    wrap: 'wrap',
    rowGap: 12,
    columnGap: 12,
    itemCount,
    items: Array.from({ length: itemCount }, (_, index) => createDefaultItem(index + 1)),
    itemOverrides: false,
  };
}

/**
 * 按目标子项数量对齐 items 数组：多出的截断，不足的追加默认项
 *
 * @param state 原始状态
 * @param itemCount 目标数量（调用方应先夹取）
 * @returns 对齐后的新状态
 */
export function alignItemCount(state: FlexboxState, itemCount: number): FlexboxState {
  const count = clampInt(itemCount, MIN_ITEMS, MAX_ITEMS, state.itemCount);
  const items = Array.from({ length: count }, (_, index) => {
    const existing = state.items[index];
    return existing ? { ...existing } : createDefaultItem(index + 1);
  });
  return { ...state, itemCount: count, items };
}

/**
 * 校验 flex-basis 文本：接受 'auto' 或非负 px / % / rem 长度
 *
 * @param basis 原始 basis 文本
 * @returns 合法则返回规范化文本，否则返回 null
 */
export function normalizeBasis(basis: string): string | null {
  const trimmed = basis.trim();
  if (trimmed === '' || trimmed === 'auto') {
    return 'auto';
  }
  if (/^(0|\d+(?:\.\d+)?(?:px|%|rem))$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * 构造单个子项的非默认声明；全部为默认值时返回 null
 *
 * @param item 子项状态
 * @returns 声明行数组（不含选择器与花括号），无覆盖时为 null
 */
export function buildItemDeclarations(item: FlexItemState): string[] | null {
  const declarations: string[] = [];
  if (item.order !== 0) {
    declarations.push(`  order: ${item.order};`);
  }
  if (item.grow !== 0) {
    declarations.push(`  flex-grow: ${item.grow};`);
  }
  if (item.shrink !== 1) {
    declarations.push(`  flex-shrink: ${item.shrink};`);
  }
  const basis = normalizeBasis(item.basis);
  if (basis === null) {
    declarations.push('  flex-basis: auto;');
  } else if (basis !== 'auto') {
    declarations.push(`  flex-basis: ${basis};`);
  }
  return declarations.length > 0 ? declarations : null;
}

/**
 * 由 Flexbox 状态生成完整可粘贴的 CSS 文本
 *
 * @param state 当前状态
 * @returns CSS 文本与非阻断提示
 */
export function buildFlexboxCss(state: FlexboxState): FlexboxCssResult {
  const warnings: string[] = [];
  const rowGap = clampInt(state.rowGap, 0, MAX_GAP, 12);
  const columnGap = clampInt(state.columnGap, 0, MAX_GAP, 12);
  if (rowGap !== state.rowGap || columnGap !== state.columnGap) {
    warnings.push('gap 已被夹取到 0–128px 范围内的整数。');
  }

  const containerDeclarations: string[] = [
    '  display: flex;',
    `  flex-direction: ${state.direction};`,
    `  justify-content: ${state.justifyContent};`,
    `  align-items: ${state.alignItems};`,
    `  flex-wrap: ${state.wrap};`,
    `  row-gap: ${rowGap}px;`,
    `  column-gap: ${columnGap}px;`,
  ];

  const blocks: string[] = [`${CONTAINER_SELECTOR} {`, ...containerDeclarations, '}'];

  if (state.itemOverrides) {
    state.items.forEach((item, index) => {
      const declarations = buildItemDeclarations(item);
      if (declarations) {
        blocks.push('', `${ITEM_SELECTOR_PREFIX}${index + 1} {`, ...declarations, '}');
      }
    });
  }

  return { css: blocks.join('\n'), warnings };
}
