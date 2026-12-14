/** 表格多向转换器的常量、选项与样例 */

import type { TableFormat } from './utils/table'

/** 默认载入的 GFM Markdown 表格样例（含三种对齐与转义管道符） */
export const DEFAULT_MARKDOWN = `| 名称 | 数量 | 单价（元） |
|:---|:-:|---:|
| 苹果 \\| 红富士 | 12 | 5.50 |
| 香蕉 | 8 | 3.20 |
| 葡萄（"提子"） | 2 | 18.00 |`

/** 格式选项，value 与 TableFormat 对应 */
export const FORMAT_OPTIONS: Array<{ label: string; value: TableFormat }> = [
  { label: 'GFM Markdown', value: 'markdown' },
  { label: 'CSV（逗号）', value: 'csv' },
  { label: 'TSV（制表符）', value: 'tsv' },
  { label: 'JSON 对象数组', value: 'json' },
  { label: 'HTML <table>', value: 'html' },
  { label: 'LaTeX tabular', value: 'latex' },
]

/** 输入占位提示，按格式区分 */
export const PLACEHOLDERS: Record<TableFormat, string> = {
  markdown: '粘贴 GFM Markdown 表格，需包含表头行与 |---| 分隔行',
  csv: '粘贴 CSV 文本，首行为表头，支持双引号包裹与 "" 转义（RFC 4180）',
  tsv: '粘贴 TSV 文本，字段以制表符分隔，首行为表头',
  json: '粘贴 JSON 对象数组，如 [{"名称":"苹果","数量":12}]',
  html: '粘贴包含 <table>、<thead>、<tbody> 的 HTML 片段',
  latex: '粘贴 \\begin{tabular}{lcr} ... \\end{tabular} 环境',
}
