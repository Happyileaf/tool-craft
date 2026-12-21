/** 默认示例覆盖引号内逗号、转义双引号和字段内换行 */
export const DEFAULT_SAMPLE_INPUT = [
  'order_id,customer,department,email,note,created_at',
  '1001,"张,三",研发部,zhangsan@example.com,"负责 ""核心"" 项目",2024-03-01',
  '1002,李雷,市场部,lilei@example.com,"第一行备注\n第二行备注",2024-04-12',
  '1003,韩梅梅,财务部,hanmeimei@example.com,待复核,2024-05-20',
  '1004,王强,研发部,wangqiang@example.com,,2024-06-08',
].join('\r\n')

export const COLUMN_PAGE_SIZE = 8
export const PREVIEW_ROW_LIMIT = 8
export const MAX_RENDERED_WARNINGS = 5
