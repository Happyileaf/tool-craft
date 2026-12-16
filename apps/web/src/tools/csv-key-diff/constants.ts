import type { CsvDelimiter, DiffStatusFilter } from './utils/csv';

/** 旧 CSV 默认样例：双主键、字段内换行、引号与转义双引号 */
export const DEFAULT_SAMPLE_INPUT = [
  'tenant_id,user_id,name,role,email,note',
  'acme,101,Alice,admin,alice@example.com,"VIP, ""founder"""',
  'acme,102,Bob,editor,bob@example.com,"第一行\n第二行"',
  'beta,201,Carol,viewer,carol@example.com,',
  'beta,202,Dave,viewer,dave@example.com,待调整',
  'acme,103,Eve,editor,eve@example.com,即将删除',
].join('\n');

/** 新 CSV 默认样例：包含新增、删除、两处修改、未变及行顺序打乱 */
export const DEFAULT_NEW_SAMPLE_INPUT = [
  'tenant_id,user_id,name,role,email,note',
  'beta,202,Dave,admin,dave@example.com,待调整',
  'acme,101,Alice,admin,alice.new@example.com,"VIP, ""founder"""',
  'beta,201,Carol,viewer,carol@example.com,',
  'acme,104,Frank,viewer,frank@example.com,新增成员',
  'acme,102,Bob,editor,bob@example.com,"第一行\n第二行"',
].join('\n');

/** 分隔符选项，auto 同时用于新旧两份输入 */
export const DELIMITER_OPTIONS: Array<{ label: string; value: CsvDelimiter }> = [
  { label: '自动识别', value: 'auto' },
  { label: '逗号 ,', value: ',' },
  { label: '分号 ;', value: ';' },
  { label: 'Tab', value: '\t' },
  { label: '竖线 |', value: '|' },
];

/** 结果状态筛选项 */
export const STATUS_FILTER_OPTIONS: Array<{ label: string; value: DiffStatusFilter }> = [
  { label: '全部', value: 'all' },
  { label: '新增', value: 'added' },
  { label: '删除', value: 'removed' },
  { label: '修改', value: 'modified' },
  { label: '未变', value: 'unchanged' },
];

/** 状态中文文案 */
export const STATUS_LABELS = {
  added: '新增',
  removed: '删除',
  modified: '修改',
  unchanged: '未变',
} as const;

/** 状态对应颜色 */
export const STATUS_COLORS = {
  added: 'green',
  removed: 'red',
  modified: 'orange',
  unchanged: 'default',
} as const;
