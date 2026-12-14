/**
 * 三维立体几何计算器工具内常量
 */

/** 几何体类型 */
export enum SolidTypeEnum {
  /** 长方体 */
  CUBOID = 'cuboid',
  /** 立方体 */
  CUBE = 'cube',
  /** 圆柱 */
  CYLINDER = 'cylinder',
  /** 圆锥 */
  CONE = 'cone',
  /** 球 */
  SPHERE = 'sphere',
  /** 正四棱锥 */
  SQUARE_PYRAMID = 'square-pyramid',
  /** 正 n 棱柱 */
  REGULAR_PRISM = 'regular-prism',
  /** 圆台 */
  FRUSTUM = 'frustum',
}

/** 计算模式：正向计算或已知体积反求尺寸 */
export enum CalcModeEnum {
  /** 正向计算体积与表面积 */
  FORWARD = 'forward',
  /** 已知目标体积反求一个尺寸 */
  REVERSE = 'reverse',
}

/** 尺寸字段标识 */
export type DimensionKey = 'a' | 'b' | 'c' | 'r' | 'r1' | 'r2' | 'h' | 'n';

/** 尺寸字段的输入定义 */
export interface DimensionField {
  /** 字段标识 */
  key: DimensionKey;
  /** 中文名称 */
  label: string;
  /** 展示单位 */
  unit: string;
  /** 是否为边数（整数、范围 3–20） */
  isEdgeCount?: boolean;
}

/** 几何体中文名称 */
export const SOLID_LABELS: Record<SolidTypeEnum, string> = {
  [SolidTypeEnum.CUBOID]: '长方体',
  [SolidTypeEnum.CUBE]: '立方体',
  [SolidTypeEnum.CYLINDER]: '圆柱',
  [SolidTypeEnum.CONE]: '圆锥',
  [SolidTypeEnum.SPHERE]: '球',
  [SolidTypeEnum.SQUARE_PYRAMID]: '正四棱锥',
  [SolidTypeEnum.REGULAR_PRISM]: '正 n 棱柱',
  [SolidTypeEnum.FRUSTUM]: '圆台',
};

/** 各几何体正向计算所需的尺寸输入定义 */
export const SOLID_FIELDS: Record<SolidTypeEnum, DimensionField[]> = {
  [SolidTypeEnum.CUBOID]: [
    { key: 'a', label: '长 a', unit: 'cm' },
    { key: 'b', label: '宽 b', unit: 'cm' },
    { key: 'c', label: '高 c', unit: 'cm' },
  ],
  [SolidTypeEnum.CUBE]: [{ key: 'a', label: '棱长 a', unit: 'cm' }],
  [SolidTypeEnum.CYLINDER]: [
    { key: 'r', label: '底面半径 r', unit: 'cm' },
    { key: 'h', label: '高 h', unit: 'cm' },
  ],
  [SolidTypeEnum.CONE]: [
    { key: 'r', label: '底面半径 r', unit: 'cm' },
    { key: 'h', label: '高 h', unit: 'cm' },
  ],
  [SolidTypeEnum.SPHERE]: [{ key: 'r', label: '半径 r', unit: 'cm' }],
  [SolidTypeEnum.SQUARE_PYRAMID]: [
    { key: 'a', label: '底面边长 a', unit: 'cm' },
    { key: 'h', label: '高 h', unit: 'cm' },
  ],
  [SolidTypeEnum.REGULAR_PRISM]: [
    { key: 'a', label: '底面边长 a', unit: 'cm' },
    { key: 'n', label: '底边边数 n', unit: '边', isEdgeCount: true },
    { key: 'h', label: '高 h', unit: 'cm' },
  ],
  [SolidTypeEnum.FRUSTUM]: [
    { key: 'r1', label: '上底半径 r1', unit: 'cm' },
    { key: 'r2', label: '下底半径 r2', unit: 'cm' },
    { key: 'h', label: '高 h', unit: 'cm' },
  ],
};

/** 反向模式下各几何体固定反解的尺寸字段 */
export const REVERSE_TARGET: Record<SolidTypeEnum, DimensionKey> = {
  [SolidTypeEnum.CUBOID]: 'c',
  [SolidTypeEnum.CUBE]: 'a',
  [SolidTypeEnum.CYLINDER]: 'h',
  [SolidTypeEnum.CONE]: 'h',
  [SolidTypeEnum.SPHERE]: 'r',
  [SolidTypeEnum.SQUARE_PYRAMID]: 'h',
  [SolidTypeEnum.REGULAR_PRISM]: 'h',
  [SolidTypeEnum.FRUSTUM]: 'h',
};

/** 几何体选择器选项 */
export const SOLID_OPTIONS = (Object.values(SolidTypeEnum) as SolidTypeEnum[]).map(
  (type) => ({ value: type, label: SOLID_LABELS[type] }),
);

/** 边数允许的最小值与最大值 */
export const MIN_EDGE_COUNT = 3;
export const MAX_EDGE_COUNT = 20;

/** 全部尺寸字段的空值初始态 */
export const EMPTY_DIMENSIONS: Record<DimensionKey, string> = {
  a: '',
  b: '',
  c: '',
  r: '',
  r1: '',
  r2: '',
  h: '',
  n: '',
};

/** 切换几何体后填入的示例尺寸，保证首屏即可看到结果 */
export const DEFAULT_DIMENSIONS: Record<SolidTypeEnum, Record<DimensionKey, string>> = {
  [SolidTypeEnum.CUBOID]: { ...EMPTY_DIMENSIONS, a: '3', b: '4', c: '5' },
  [SolidTypeEnum.CUBE]: { ...EMPTY_DIMENSIONS, a: '2' },
  [SolidTypeEnum.CYLINDER]: { ...EMPTY_DIMENSIONS, r: '1', h: '1' },
  [SolidTypeEnum.CONE]: { ...EMPTY_DIMENSIONS, r: '1', h: '3' },
  [SolidTypeEnum.SPHERE]: { ...EMPTY_DIMENSIONS, r: '1' },
  [SolidTypeEnum.SQUARE_PYRAMID]: { ...EMPTY_DIMENSIONS, a: '2', h: '3' },
  [SolidTypeEnum.REGULAR_PRISM]: { ...EMPTY_DIMENSIONS, a: '2', n: '3', h: '1' },
  [SolidTypeEnum.FRUSTUM]: { ...EMPTY_DIMENSIONS, r1: '1', r2: '2', h: '3' },
};

/** 反向模式默认目标体积（cm³） */
export const DEFAULT_TARGET_VOLUME = '8';

/** 1 cm³ 对应的升数 */
export const LITER_PER_CM3 = 1 / 1000;

/** 1 升对应的美制加仑数 */
export const GALLON_PER_LITER = 0.264172;

/** 展示时保留的最大小数位数 */
export const MAX_DISPLAY_DECIMALS = 6;
