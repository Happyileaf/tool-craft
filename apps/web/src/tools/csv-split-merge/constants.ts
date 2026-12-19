/** 默认样例包含逗号、转义双引号、字段内换行和 Unicode，便于验证解析规则。 */
export const DEFAULT_SAMPLE_INPUT = [
  'id,姓名,部门,备注',
  '1,张三,研发,"负责 CSV, 拆分与合并"',
  '2,李四,设计,"评审 ""双引号"" 与界面"',
  '3,王五,数据,"第一行\n第二行"',
  '4,赵六,研发,常规记录',
  '5,钱七,市场,😀 国际化',
  '6,孙八,运营,待归档',
  '7,周九,财务,已完成',
].join('\n');

export const DEFAULT_SAMPLE_FILE_NAME = 'employees.csv';
export const PASTED_SOURCE_NAME = '粘贴的 CSV';
export const PREVIEW_ROW_LIMIT = 5;
