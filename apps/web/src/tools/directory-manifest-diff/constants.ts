import type {
  ManifestStatus,
  ManifestStatusFilter,
  ModifiedKind,
} from './utils/manifest';

/** 默认修改时间容差，兼容不同文件系统的秒级 / FAT 时间精度 */
export const DEFAULT_MTIME_TOLERANCE_MS = 1000;

/** 每个目录最多读取的文件元数据条数，超出部分不参与比较 */
export const MAX_FILES_PER_SIDE = 50_000;

/** 修改时间比较方式；ignore 表示完全忽略 mtime */
export type MtimeComparisonSetting = 0 | 1000 | 2000 | 'ignore';

/** 修改时间容差选项，默认允许 ±1000ms */
export const MTIME_OPTIONS: Array<{
  label: string;
  value: MtimeComparisonSetting;
}> = [
  { label: '精确比较（0ms）', value: 0 },
  { label: '默认容差（±1000ms）', value: 1000 },
  { label: '宽松容差（±2000ms）', value: 2000 },
  { label: '忽略修改时间', value: 'ignore' },
];

/** 四类对齐状态的中文标签与表格颜色 */
export const STATUS_META: Record<
  ManifestStatus,
  { label: string; shortLabel: string; color: string }
> = {
  'only-left': { label: '仅左侧', shortLabel: '仅左', color: 'red' },
  'only-right': { label: '仅右侧', shortLabel: '仅右', color: 'green' },
  modified: { label: '已修改', shortLabel: '修改', color: 'orange' },
  unchanged: { label: '未变化', shortLabel: '未变', color: 'default' },
};

/** 状态筛选按钮，all 显示全部对齐路径 */
export const STATUS_FILTER_OPTIONS: Array<{
  label: string;
  value: ManifestStatusFilter;
}> = [
  { label: '全部', value: 'all' },
  { label: '仅左侧', value: 'only-left' },
  { label: '仅右侧', value: 'only-right' },
  { label: '已修改', value: 'modified' },
  { label: '未变化', value: 'unchanged' },
];

/** 修改类型文案 */
export const MODIFIED_KIND_LABELS: Record<ModifiedKind, string> = {
  size: '仅大小变化',
  mtime: '仅时间变化',
  both: '大小与时间均变化',
};

/** 路径输入形式示例，仅用于说明第一层根目录会被忽略 */
export const PATH_EXAMPLE = 'project/src/components/App.tsx → src/components/App.tsx';
