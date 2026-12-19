import type { CsvDelimiter, InferredType } from './utils/profile';

/** 默认样例覆盖空值、空白、整数、小数、布尔、日期、引号换行与完全重复行 */
export const DEFAULT_SAMPLE_INPUT = [
  'id,score,ratio,active,joined_at,city,note',
  '1,90,1.5,true,2024-01-02,上海,"优先,处理"',
  '2,80,2.25,false,2024-02-03,北京,"第二行\n第三行"',
  '3,,0.5,true,2024-03-04,,',
  '4,70,,false,2024-04-05,深圳,   ',
  '5,90,3.75,true,2024-05-06,上海,"他说 ""你好"""',
  '6,60,8,false,not-a-date,杭州,普通',
  '2,80,2.25,false,2024-02-03,北京,"第二行\n第三行"',
].join('\n');

export const DELIMITER_OPTIONS: Array<{ label: string; value: CsvDelimiter }> = [
  { label: '自动识别', value: 'auto' },
  { label: '逗号 ,', value: ',' },
  { label: '分号 ;', value: ';' },
  { label: 'Tab', value: '\t' },
];

export const TYPE_LABELS: Record<InferredType, string> = {
  integer: '整数',
  number: '数值',
  boolean: '布尔',
  date: '日期',
  string: '字符串',
  mixed: '混合',
  empty: '全缺失',
};

export const TYPE_COLORS: Record<InferredType, string> = {
  integer: 'blue',
  number: 'cyan',
  boolean: 'purple',
  date: 'geekblue',
  string: 'default',
  mixed: 'orange',
  empty: 'red',
};
