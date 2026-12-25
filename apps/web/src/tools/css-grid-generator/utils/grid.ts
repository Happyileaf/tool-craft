/**
 * CSS Grid 布局生成器的纯函数逻辑：轨道校验、命名区域矩阵校验与 CSS 拼装，不触碰 DOM / React。
 */

/** 轨道尺寸条目 */
export interface GridTrack {
  /** 轨道唯一 key */
  id: number;
  /** 原始尺寸文本，如 1fr / 120px / auto / minmax(120px, 1fr) */
  value: string;
}

/** 配置模式：轨道模板或命名区域 */
export type GridMode = 'tracks' | 'areas';

/** Grid 生成器完整状态 */
export interface GridState {
  mode: GridMode;
  /** 列轨道 */
  columns: GridTrack[];
  /** 显式行轨道，为空时不输出 grid-template-rows */
  rows: GridTrack[];
  /** 列间距（px） */
  columnGap: number;
  /** 行间距（px） */
  rowGap: number;
  /** 命名区域文本：每行一个字符串，空格分隔区域名，. 表示空单元格 */
  areasText: string;
}

/** 生成结果 */
export interface GridCssResult {
  /** 完整 CSS 文本 */
  css: string;
  /** 阻断性错误（如非法区域矩阵）；存在错误时不输出对应声明 */
  errors: string[];
  /** 非阻断警告（如非法轨道回退） */
  warnings: string[];
  /** 区域矩阵是否合法 */
  areasValid: boolean;
  /** 解析后的区域矩阵（每个单元格一个 token），非法时为 null */
  areaMatrix: string[][] | null;
  /** 矩阵中出现的命名区域（去重，保持首次出现顺序） */
  areaNames: string[];
}

/** 容器选择器 */
export const CONTAINER_SELECTOR = '.grid-container';

/** 轨道数量上下限 */
export const MIN_TRACKS = 1;
export const MAX_TRACKS = 12;

/** gap 上下限（px） */
export const MAX_GAP = 128;

/** 命名区域默认示例 */
export const DEFAULT_AREAS_TEXT = [
  '"header header header"',
  '"sidebar main main"',
  '"footer footer footer"',
].join('\n');

/**
 * 夹取整数
 *
 * @param value 原始值
 * @param min 下界
 * @param max 上界
 * @param fallback 非法时回退
 * @returns 夹取后的整数
 */
export function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * 创建轨道条目
 *
 * @param id 序号
 * @param value 尺寸文本
 * @returns 轨道对象
 */
export function createTrack(id: number, value = '1fr'): GridTrack {
  return { id, value };
}

/**
 * 创建默认状态：三列（1fr 2fr 1fr）、无显式行、12px 间距、区域示例
 *
 * @returns 默认 Grid 状态
 */
export function createDefaultState(): GridState {
  return {
    mode: 'tracks',
    columns: [createTrack(1, '1fr'), createTrack(2, '2fr'), createTrack(3, '1fr')],
    rows: [],
    columnGap: 12,
    rowGap: 12,
    areasText: DEFAULT_AREAS_TEXT,
  };
}

/** 单个轨道尺寸允许的基础形式 */
const SIMPLE_TRACK_PATTERN =
  /^(?:auto|min-content|max-content|\d+(?:\.\d+)?(?:fr|px|rem|em|%)|0)$/;

/** minmax 内部单个参数允许的形式 */
const MINMAX_ARG_PATTERN =
  /^(?:auto|min-content|max-content|\d+(?:\.\d+)?(?:fr|px|rem|em|%))$/;

/** 合法命名区域标识符 */
const AREA_NAME_PATTERN = /^[a-zA-Z][\w-]*$/;

/**
 * 校验并规范化单个轨道尺寸
 *
 * @param raw 原始文本
 * @returns 合法返回 trim 后的文本，否则返回 null
 */
export function normalizeTrack(raw: string): string | null {
  const value = raw.trim();
  if (value === '') {
    return null;
  }
  if (SIMPLE_TRACK_PATTERN.test(value)) {
    return value;
  }
  const minmaxMatch = /^minmax\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(value);
  if (minmaxMatch) {
    const first = minmaxMatch[1]?.trim();
    const second = minmaxMatch[2]?.trim();
    if (
      first &&
      second &&
      MINMAX_ARG_PATTERN.test(first) &&
      MINMAX_ARG_PATTERN.test(second)
    ) {
      return `minmax(${first}, ${second})`;
    }
  }
  return null;
}

/**
 * 解析命名区域文本为 token 矩阵，兼容带引号（"a b c"）与不带引号（a b c）两种行写法
 *
 * @param text 原始文本
 * @returns 矩阵与行级错误信息
 */
export function parseAreas(text: string): { matrix: string[][]; errors: string[] } {
  const errors: string[] = [];
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

  if (lines.length === 0) {
    return { matrix: [], errors: ['请至少填写一行命名区域。'] };
  }

  const matrix: string[][] = [];
  let expectedColumns: number | null = null;

  lines.forEach((line, rowIndex) => {
    // 去掉整行外层的一对单/双引号，再按空白拆分
    const unwrapped = line.replace(/^(['"])(.*)\1$/, '$2').trim();
    const tokens = unwrapped.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      errors.push(`第 ${rowIndex + 1} 行为空。`);
      return;
    }
    tokens.forEach((token) => {
      if (token !== '.' && !AREA_NAME_PATTERN.test(token)) {
        errors.push(`第 ${rowIndex + 1} 行的「${token}」不是合法区域名（需以字母开头，仅含字母数字、-、_）。`);
      }
    });
    if (expectedColumns === null) {
      expectedColumns = tokens.length;
    } else if (tokens.length !== expectedColumns) {
      errors.push(
        `区域矩阵必须为矩形：第 1 行有 ${expectedColumns} 列，第 ${rowIndex + 1} 行有 ${tokens.length} 列。`,
      );
    }
    matrix.push(tokens);
  });

  return { matrix, errors };
}

/**
 * 校验同名区域是否构成单个矩形（CSS Grid 要求同一命名区域连续且为矩形）
 *
 * @param matrix token 矩阵
 * @returns 错误信息数组，为空表示通过
 */
export function validateAreaRectangles(matrix: string[][]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  matrix.forEach((row) => row.forEach((token) => token !== '.' && names.add(token)));

  names.forEach((name) => {
    const positions: Array<{ row: number; col: number }> = [];
    matrix.forEach((row, rowIndex) => {
      row.forEach((token, colIndex) => {
        if (token === name) {
          positions.push({ row: rowIndex, col: colIndex });
        }
      });
    });
    const rows = positions.map((p) => p.row);
    const cols = positions.map((p) => p.col);
    const minRow = Math.min(...rows);
    const maxRow = Math.max(...rows);
    const minCol = Math.min(...cols);
    const maxCol = Math.max(...cols);
    const expectedCells = (maxRow - minRow + 1) * (maxCol - minCol + 1);
    if (positions.length !== expectedCells) {
      errors.push(`命名区域「${name}」必须构成一个连续矩形，请检查是否断开或缺失单元格。`);
    }
  });

  return errors;
}

/**
 * 提取矩阵中首次出现顺序的区域名
 *
 * @param matrix token 矩阵
 * @returns 去重后的名称数组
 */
export function extractAreaNames(matrix: string[][]): string[] {
  const names: string[] = [];
  matrix.forEach((row) =>
    row.forEach((token) => {
      if (token !== '.' && !names.includes(token)) {
        names.push(token);
      }
    }),
  );
  return names;
}

/**
 * 生成轨道模板字符串，非法轨道回退为 1fr 并记录警告
 *
 * @param tracks 轨道列表
 * @param label 轨道语义名（用于警告）
 * @param warnings 警告收集数组
 * @returns 模板值
 */
function buildTrackTemplate(tracks: GridTrack[], label: string, warnings: string[]): string {
  return tracks
    .map((track) => {
      const normalized = normalizeTrack(track.value);
      if (normalized === null) {
        warnings.push(`${label}「${track.value}」不是合法尺寸，已回退为 1fr。`);
        return '1fr';
      }
      return normalized;
    })
    .join(' ');
}

/**
 * 由 Grid 状态生成 CSS 文本与校验结果
 *
 * @param state 当前状态
 * @returns CSS、错误、警告与解析矩阵
 */
export function buildGridCss(state: GridState): GridCssResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rowGap = clampInt(state.rowGap, 0, MAX_GAP, 12);
  const columnGap = clampInt(state.columnGap, 0, MAX_GAP, 12);
  if (rowGap !== state.rowGap || columnGap !== state.columnGap) {
    warnings.push('gap 已被夹取到 0–128px 范围内的整数。');
  }

  const declarations: string[] = ['  display: grid;'];

  if (state.columns.length > 0) {
    declarations.push(
      `  grid-template-columns: ${buildTrackTemplate(state.columns, '列轨道', warnings)};`,
    );
  }
  if (state.rows.length > 0) {
    declarations.push(`  grid-template-rows: ${buildTrackTemplate(state.rows, '行轨道', warnings)};`);
  }

  let areaMatrix: string[][] | null = null;
  let areaNames: string[] = [];
  let areasValid = true;

  if (state.mode === 'areas') {
    const parsed = parseAreas(state.areasText);
    const rectangleErrors = parsed.matrix.length > 0 ? validateAreaRectangles(parsed.matrix) : [];
    errors.push(...parsed.errors, ...rectangleErrors);
    if (errors.length > 0) {
      areasValid = false;
    } else {
      areaMatrix = parsed.matrix;
      areaNames = extractAreaNames(parsed.matrix);
      const areaLines = parsed.matrix.map((row) => `    "${row.join(' ')}"`).join('\n');
      declarations.push(`  grid-template-areas:\n${areaLines};`);
    }
  }

  declarations.push(`  row-gap: ${rowGap}px;`);
  declarations.push(`  column-gap: ${columnGap}px;`);

  const blocks = [`${CONTAINER_SELECTOR} {`, ...declarations, '}'];

  if (areasValid && areaNames.length > 0) {
    areaNames.forEach((name) => {
      blocks.push('', `.grid-area-${name} {`, `  grid-area: ${name};`, '}');
    });
  }

  return {
    css: blocks.join('\n'),
    errors,
    warnings,
    areasValid,
    areaMatrix,
    areaNames,
  };
}
