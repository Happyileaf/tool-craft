/**
 * 表格多向转换核心：以规范化中间表模型（表头 + 行数组 + 每列对齐）承接
 * GFM Markdown、CSV/TSV、JSON 对象数组、HTML <table>、LaTeX tabular 五种来源，
 * 再渲染为其余目标格式。零依赖纯函数，错误经 Result 返回而不抛异常。
 */

/** GFM 列对齐方式 */
export type ColumnAlign = 'left' | 'center' | 'right' | 'none'

/** 规范化中间表模型 */
export interface TableModel {
  /** 表头（列名），长度即列数 */
  headers: string[]
  /** 数据行，每行长度与 headers 一致，缺位补空字符串 */
  rows: string[][]
  /** 每列对齐，长度与 headers 一致；无对齐信息时为 none */
  aligns: ColumnAlign[]
}

/** 带错误信息的结果对象 */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

/** 支持的来源 / 目标格式标识 */
export type TableFormat = 'markdown' | 'csv' | 'tsv' | 'json' | 'html' | 'latex'

// ---------------------------------------------------------------------------
// 通用辅助
// ---------------------------------------------------------------------------

/**
 * 把任意行集合规整为固定列宽：缺列补空串、超宽截断由调用方保证不发生。
 *
 * @param rows - 原始行
 * @param columnCount - 目标列数
 * @returns 等宽行数组
 */
function normalizeRows(rows: string[][], columnCount: number): string[][] {
  return rows.map((row) => {
    const fixed = row.slice(0, columnCount)
    while (fixed.length < columnCount) {
      fixed.push('')
    }
    return fixed
  })
}

/**
 * 由表头与行构造中间表，对齐默认全 none。
 *
 * @param headers - 表头
 * @param rows - 数据行
 * @param aligns - 可选对齐
 * @returns 中间表或空表错误
 */
export function buildModel(
  headers: string[],
  rows: string[][],
  aligns?: ColumnAlign[],
): Result<TableModel> {
  if (headers.length === 0) {
    return { ok: false, error: '表格至少需要一列表头' }
  }
  const filledAligns: ColumnAlign[] = headers.map((_, index) => aligns?.[index] ?? 'none')
  return {
    ok: true,
    data: {
      headers: headers.slice(),
      rows: normalizeRows(rows, headers.length),
      aligns: filledAligns,
    },
  }
}

// ---------------------------------------------------------------------------
// GFM Markdown 解析
// ---------------------------------------------------------------------------

/**
 * 解析 GFM 表格单元格行，支持 `\|` 转义与首尾可选管道符。
 *
 * @param line - 一行文本
 * @returns 切分并还原转义后的单元格
 */
function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim()
  const cells: string[] = []
  let current = ''
  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index]!
    if (char === '\\' && trimmed[index + 1] === '|') {
      current += '|'
      index += 1
    } else if (char === '|') {
      cells.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current.trim())
  // 去掉首尾管道符产生的空单元
  if (cells.length > 0 && cells[0] === '') {
    cells.shift()
  }
  if (cells.length > 0 && cells[cells.length - 1] === '') {
    cells.pop()
  }
  return cells
}

/**
 * 解析分隔行 `|---|:---:|---:|` 为列对齐。
 *
 * @param line - 分隔行
 * @returns 对齐数组，非法时返回 null
 */
function parseAlignRow(line: string): ColumnAlign[] | null {
  const cells = splitMarkdownRow(line)
  if (cells.length === 0) {
    return null
  }
  return cells.map((cell) => {
    const body = cell.trim()
    if (!/^:?-+:?$/.test(body)) {
      return 'none'
    }
    const left = body.startsWith(':')
    const right = body.endsWith(':')
    if (left && right) {
      return 'center'
    }
    if (right) {
      return 'right'
    }
    if (left) {
      return 'left'
    }
    return 'none'
  })
}

/**
 * 解析 GFM Markdown 表格文本。
 *
 * @param input - Markdown 表格
 * @returns 中间表或结构错误
 */
export function parseMarkdown(input: string): Result<TableModel> {
  const lines = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
  if (lines.length < 2) {
    return { ok: false, error: 'Markdown 表格至少需要表头行与分隔行两行' }
  }
  const headers = splitMarkdownRow(lines[0]!)
  const alignCells = splitMarkdownRow(lines[1]!)
  if (headers.length === 0 || alignCells.length !== headers.length) {
    return { ok: false, error: '缺少合法的 GFM 分隔行（如 |---|:---:|）或与表头列数不一致' }
  }
  if (alignCells.some((cell) => !/^:?-+:?$/.test(cell.trim()))) {
    return { ok: false, error: `分隔行含非法单元格：${lines[1]}` }
  }
  const aligns = parseAlignRow(lines[1]!)
  if (!aligns) {
    return { ok: false, error: '缺少合法的 GFM 分隔行（如 |---|:---:|）' }
  }
  const bodyLines = lines.slice(2)
  const rows = bodyLines.map(splitMarkdownRow)
  return buildModel(headers, rows, aligns)
}

// ---------------------------------------------------------------------------
// CSV / TSV 解析（RFC 4180，支持引号、内嵌逗号/换行/双引号转义）
// ---------------------------------------------------------------------------

/**
 * 按 RFC 4180 规则解析带引号的分隔文本。
 *
 * @param input - 原始文本
 * @param delimiter - 字段分隔符（CSV 为逗号、TSV 为制表符）
 * @returns 二维字符串数组
 */
export function parseDelimited(input: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
    } else if (char === '"') {
      inQuotes = true
    } else if (char === delimiter) {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') {
        index += 1
      }
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      // 末尾换行后不应再产生空行
      if (index === input.length - 1) {
        return rows
      }
    } else {
      field += char
    }
  }
  // 收尾：文件末尾无换行时仍有未提交字段
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  // 丢弃完全为空的尾行（如末尾多余换行产生的单个空字段行）
  return rows.filter((cells, index) => {
    if (index === rows.length - 1 && cells.length === 1 && cells[0] === '') {
      return false
    }
    return true
  })
}

/**
 * 解析 CSV / TSV，首行为表头。
 *
 * @param input - 分隔文本
 * @param delimiter - 分隔符
 * @returns 中间表或行数不足错误
 */
export function parseDelimitedTable(input: string, delimiter: string): Result<TableModel> {
  const grid = parseDelimited(input, delimiter)
  if (grid.length < 1) {
    return { ok: false, error: '输入为空，无法识别表头' }
  }
  const headers = grid[0]!
  const rows = grid.slice(1)
  return buildModel(headers, rows)
}

// ---------------------------------------------------------------------------
// JSON 对象数组解析
// ---------------------------------------------------------------------------

/**
 * 解析 JSON 对象数组（或对象数组形式的 JSON 字符串）。
 * 列顺序取首个对象的键顺序，缺失键补空串，值统一以字符串呈现。
 *
 * @param input - JSON 文本
 * @returns 中间表或格式错误
 */
export function parseJsonTable(input: string): Result<TableModel> {
  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  } catch (caught) {
    return {
      ok: false,
      error: `JSON 解析失败：${caught instanceof Error ? caught.message : '未知错误'}`,
    }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, error: 'JSON 必须是非空对象数组，例如 [{"a":1},{"a":2}]' }
  }
  const headers: string[] = []
  for (const item of parsed) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, error: '数组的每个元素都必须是对象' }
    }
    for (const key of Object.keys(item as Record<string, unknown>)) {
      if (!headers.includes(key)) {
        headers.push(key)
      }
    }
  }
  const rows = (parsed as Array<Record<string, unknown>>).map((item) =>
    headers.map((key) => {
      const value = item[key]
      if (value === null || value === undefined) {
        return ''
      }
      if (typeof value === 'object') {
        return JSON.stringify(value)
      }
      return String(value)
    }),
  )
  return buildModel(headers, rows)
}

// ---------------------------------------------------------------------------
// HTML <table> 解析（零依赖，覆盖规范嵌套与常见属性）
// ---------------------------------------------------------------------------

/** 解码常见 HTML 实体 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

/** 去除 HTML 标签并压缩单元格内多余空白 */
function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

/**
 * 解析简单 HTML 表格，thead/th 作为表头，tbody/tr/td 作为数据行。
 *
 * @param input - HTML 文本
 * @returns 中间表或缺少表格错误
 */
export function parseHtmlTable(input: string): Result<TableModel> {
  if (!/<table[\s>]/i.test(input)) {
    return { ok: false, error: '未检测到 <table> 元素' }
  }
  const headerCells = Array.from(input.matchAll(/<th[\s>][\s\S]*?<\/th>/gi)).map((match) =>
    stripTags(match[0]),
  )
  const bodyRows = Array.from(input.matchAll(/<tr[\s>][\s\S]*?<\/tr>/gi))
    .map((match) =>
      Array.from(match[0].matchAll(/<td[\s>][\s\S]*?<\/td>/gi)).map((cell) => stripTags(cell[0])),
    )
    .filter((cells) => cells.length > 0)

  if (headerCells.length === 0) {
    // 无 thead 时把第一行 tr 视作表头
    if (bodyRows.length === 0) {
      return { ok: false, error: '表格中未找到任何行（tr/th/td）' }
    }
    return buildModel(bodyRows[0]!, bodyRows.slice(1))
  }
  return buildModel(headerCells, bodyRows)
}

// ---------------------------------------------------------------------------
// LaTeX tabular 解析
// ---------------------------------------------------------------------------

/** LaTeX 特殊字符反转义 */
function unescapeLatex(text: string): string {
  return text
    .replace(/\\textbackslash{}/g, '\\')
    .replace(/\\\$/g, '$')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\#/g, '#')
    .replace(/\\_/g, '_')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\textasciitilde{}/g, '~')
    .trim()
}

/**
 * 按未转义的 & 切分 LaTeX 行，`\&` 视为单元格内容而非列分隔。
 *
 * @param line - LaTeX 表格行（不含末尾 \\）
 * @returns 单元格数组
 */
function splitLatexRow(line: string): string[] {
  const cells: string[] = []
  let current = ''
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]!
    if (char === '\\' && line[index + 1] === '&') {
      current += '\\&'
      index += 1
    } else if (char === '&') {
      cells.push(unescapeLatex(current))
      current = ''
    } else {
      current += char
    }
  }
  cells.push(unescapeLatex(current))
  return cells
}

/**
 * 解析 LaTeX tabular 环境：从列说明符推断列数，按 \\ 分行、& 分列。
 *
 * @param input - LaTeX 文本
 * @returns 中间表或环境缺失错误
 */
export function parseLatexTable(input: string): Result<TableModel> {
  const specMatch = input.match(/\\begin\{tabular\}\s*\{([^}]*)\}/)
  if (!specMatch) {
    return { ok: false, error: '未找到 \\begin{tabular}{列说明符}' }
  }
  const columnCount = (specMatch[1]!.match(/[lcr]/g) ?? []).length
  if (columnCount === 0) {
    return { ok: false, error: '列说明符中缺少 l/c/r 对齐声明' }
  }
  const bodyMatch = input.match(/\\begin\{tabular\}[\s\S]*?\{[^}]*\}([\s\S]*?)\\end\{tabular\}/)
  const body = bodyMatch ? bodyMatch[1]! : ''
  const lines = body
    .split(/\\\\/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
  if (lines.length === 0) {
    return { ok: false, error: 'tabular 环境内没有数据行' }
  }
  const grid = lines.map(splitLatexRow)
  const aligns = (specMatch[1]!.match(/[lcr]/g) ?? []).map((flag) =>
    flag === 'l' ? 'left' : flag === 'c' ? 'center' : 'right',
  ) as ColumnAlign[]
  return buildModel(grid[0]!, grid.slice(1), aligns)
}

// ---------------------------------------------------------------------------
// 渲染器
// ---------------------------------------------------------------------------

/** GFM 单元格转义：管道符反斜杠转义，换行替换为 <br> */
function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
}

/**
 * 渲染为 GFM Markdown 表格，保留列对齐冒号。
 *
 * @param model - 中间表
 * @returns Markdown 文本
 */
export function toMarkdown(model: TableModel): string {
  const headerLine = `| ${model.headers.map(escapeMarkdownCell).join(' | ')} |`
  const dividerLine = `| ${model.aligns
    .map((align) => {
      if (align === 'center') {
        return ':---:'
      }
      if (align === 'right') {
        return '---:'
      }
      if (align === 'left') {
        return ':---'
      }
      return '---'
    })
    .join(' | ')} |`
  const bodyLines = model.rows.map((row) => `| ${row.map(escapeMarkdownCell).join(' | ')} |`)
  return [headerLine, dividerLine, ...bodyLines].join('\n')
}

/**
 * RFC 4180 字段编码：含分隔符、引号、换行时用双引号包裹，内部引号双写。
 *
 * @param value - 原始字段
 * @param delimiter - 分隔符
 * @returns 编码后的字段
 */
function encodeDelimitedField(value: string, delimiter: string): string {
  if (/[\"\n\r]/.test(value) || value.includes(delimiter)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

/**
 * 渲染为 CSV 或 TSV。
 *
 * @param model - 中间表
 * @param delimiter - 分隔符
 * @returns 分隔文本
 */
export function toDelimited(model: TableModel, delimiter: string): string {
  const allRows = [model.headers, ...model.rows]
  return allRows
    .map((row) => row.map((cell) => encodeDelimitedField(cell, delimiter)).join(delimiter))
    .join('\n')
}

/**
 * 渲染为 JSON 对象数组（2 空格缩进），键取表头。
 *
 * @param model - 中间表
 * @returns JSON 文本
 */
export function toJson(model: TableModel): string {
  const objects = model.rows.map((row) => {
    const record: Record<string, string> = {}
    model.headers.forEach((header, index) => {
      record[header] = row[index] ?? ''
    })
    return record
  })
  return JSON.stringify(objects, null, 2)
}

/** HTML 实体转义 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\r?\n/g, '<br>')
}

/**
 * 渲染为带 thead/tbody 与对齐 style 的 HTML 表格。
 *
 * @param model - 中间表
 * @returns HTML 文本
 */
export function toHtml(model: TableModel): string {
  const alignStyle = (align: ColumnAlign): string =>
    align === 'none' ? '' : ` style="text-align:${align};"`
  const head = `  <thead>\n    <tr>\n${model.headers
    .map(
      (header, index) => `      <th${alignStyle(model.aligns[index]!)}>${escapeHtml(header)}</th>`,
    )
    .join('\n')}\n    </tr>\n  </thead>`
  const body = `  <tbody>\n${model.rows
    .map(
      (row) =>
        `    <tr>\n${row
          .map(
            (cell, index) =>
              `      <td${alignStyle(model.aligns[index]!)}>${escapeHtml(cell)}</td>`,
          )
          .join('\n')}\n    </tr>`,
    )
    .join('\n')}\n  </tbody>`
  return `<table>\n${head}\n${body}\n</table>`
}

/** LaTeX 特殊字符转义 */
function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\r?\n/g, ' \\newline ')
}

/**
 * 渲染为 LaTeX tabular 环境，列说明符由对齐映射为 l/c/r。
 *
 * @param model - 中间表
 * @returns LaTeX 文本
 */
export function toLatex(model: TableModel): string {
  const spec = model.aligns
    .map((align) => (align === 'center' ? 'c' : align === 'right' ? 'r' : 'l'))
    .join('')
  const allRows = [model.headers, ...model.rows]
  const body = allRows
    .map((row) => row.map((cell) => escapeLatex(cell)).join(' & '))
    .join(' \\\\\n')
  return `\\begin{tabular}{${spec}}\n${body} \\\\\n\\end{tabular}`
}

/**
 * 统一入口：按来源格式解析文本。
 *
 * @param input - 原始文本
 * @param format - 来源格式
 * @returns 中间表或错误
 */
export function parseTable(input: string, format: TableFormat): Result<TableModel> {
  switch (format) {
    case 'markdown':
      return parseMarkdown(input)
    case 'csv':
      return parseDelimitedTable(input, ',')
    case 'tsv':
      return parseDelimitedTable(input, '\t')
    case 'json':
      return parseJsonTable(input)
    case 'html':
      return parseHtmlTable(input)
    case 'latex':
      return parseLatexTable(input)
    default:
      return { ok: false, error: `不支持的来源格式：${format as string}` }
  }
}

/**
 * 统一出口：把中间表渲染为目标格式。
 *
 * @param model - 中间表
 * @param format - 目标格式
 * @returns 目标文本
 */
export function renderTable(model: TableModel, format: TableFormat): string {
  switch (format) {
    case 'markdown':
      return toMarkdown(model)
    case 'csv':
      return toDelimited(model, ',')
    case 'tsv':
      return toDelimited(model, '\t')
    case 'json':
      return toJson(model)
    case 'html':
      return toHtml(model)
    case 'latex':
      return toLatex(model)
    default:
      return ''
  }
}
