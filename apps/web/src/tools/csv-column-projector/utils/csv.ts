/**
 * CSV 列选择与顺序重排核心：复用现有 CSV 解析校验和 RFC 4180 序列化，
 * 仅按原始列索引投影，不推断或改写数据类型与字段文本。
 */

import { serializeCsv } from '../../csv-split-merge/utils/csv'
import {
  DEFAULT_PROFILE_LIMITS,
  parseCsv as parseProfileCsv,
  type ColumnAnomaly,
  type ProfileLimits,
} from '../../csv-profile/utils/profile'

export interface CsvColumn {
  /** 从 0 开始的原始列索引 */
  index: number
  /** 从 1 开始、用于界面展示的原始序号 */
  number: number
  /** 未 trim 的原始表头文本 */
  name: string
}

export interface CsvProjectionOptions {
  /** 表头名称（字符串）或从 1 开始的原始序号（数字/数字字符串）；省略表示全部列 */
  columns?: Array<string | number>
  /** 默认 true；false 时跳过列数异常行并给出警告，不补齐或截断字段 */
  strict?: boolean
  source?: string
  includeBom?: boolean
  lineEnding?: 'crlf' | 'lf'
  previewRows?: number
  limits?: Partial<ProfileLimits>
}

export interface CsvProjectionResult {
  sourceHeaders: string[]
  columns: CsvColumn[]
  rows: string[][]
  previewRows: string[][]
  content: string
  hasBom: boolean
  originalColumnCount: number
  outputColumnCount: number
  /** 表头之后的全部记录数，包括非严格模式下被跳过的异常行 */
  inputRowCount: number
  outputRowCount: number
  skippedRowCount: number
  warningCount: number
  /** 最多保留 50 条警告，完整数量见 warningCount */
  warnings: string[]
}

const MAX_REPORTED_WARNINGS = 50

/**
 * 读取首条记录的原始表头字段。parseProfileCsv 为校验会 trim 表头，
 * 列投影必须保留输出表头的原始文本，因此这里只扫描首条记录并按同一 CSV 规则解码。
 */
function readRawHeaders(text: string): string[] {
  const input = text.startsWith('\uFEFF') ? text.slice(1) : text
  const headers: string[] = []
  let field = ''
  let quoted = false
  let closedQuote = false

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]

    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
          closedQuote = true
        }
      } else {
        if (char === '\r' && input[index + 1] === '\n') {
          field += '\r\n'
          index += 1
        } else {
          field += char
        }
      }
      continue
    }

    if (char === '"' && field.length === 0 && !closedQuote) {
      quoted = true
      continue
    }

    if (char === ',') {
      headers.push(field)
      field = ''
      closedQuote = false
      continue
    }

    if (char === '\r' || char === '\n') {
      headers.push(field)
      return headers
    }

    field += char
  }

  headers.push(field)
  return headers
}

function normalizeParseError(error: unknown): Error {
  const message = error instanceof Error ? error.message : 'CSV 解析失败'
  return new Error(
    message
      .replaceAll('未生成部分统计', '未生成结果')
      .replace('未静默截断或生成部分统计', '未生成结果'),
  )
}

export function resolveCsvColumns(
  headers: string[],
  references: Array<string | number> | undefined,
): CsvColumn[] {
  const selectedIndexes: number[] = []
  const seen = new Set<number>()
  const exactNames = new Map(headers.map((header, index) => [header, index]))
  const trimmedNames = new Map(headers.map((header, index) => [header.trim(), index]))

  const addIndex = (index: number) => {
    if (!seen.has(index)) {
      seen.add(index)
      selectedIndexes.push(index)
    }
  }

  if (references === undefined) {
    headers.forEach((_, index) => addIndex(index))
  } else if (references.length === 0) {
    throw new Error('请至少选择一列；未选择任何列时无法生成有效 CSV')
  } else {
    for (const reference of references) {
      if (typeof reference === 'number') {
        if (!Number.isSafeInteger(reference) || reference < 1 || reference > headers.length) {
          throw new Error(`列序号 ${String(reference)} 无效：请输入 1–${headers.length} 之间的整数`)
        }
        addIndex(reference - 1)
        continue
      }

      const name = reference.trim()
      if (!name) {
        throw new Error('列名或序号不能为空')
      }

      const exactIndex = exactNames.get(name)
      if (exactIndex !== undefined) {
        addIndex(exactIndex)
        continue
      }

      const trimmedIndex = trimmedNames.get(name)
      if (trimmedIndex !== undefined) {
        addIndex(trimmedIndex)
        continue
      }

      if (/^\d+$/.test(name)) {
        const number = Number(name)
        if (Number.isSafeInteger(number) && number >= 1 && number <= headers.length) {
          addIndex(number - 1)
          continue
        }
        if (number === 0) {
          throw new Error('列序号从 1 开始，不能使用 0')
        }
        throw new Error(`列序号 ${name} 超出范围：当前共有 ${headers.length} 列（从 1 开始）`)
      }

      throw new Error(`未找到要保留的列「${reference}」；请使用现有表头名称或 1 开始的列序号`)
    }
  }

  return selectedIndexes.map((index) => ({
    index,
    number: index + 1,
    name: headers[index] ?? '',
  }))
}

/**
 * 将 CSV 投影为指定列顺序。所有输出行与预览共用同一份索引映射；
 * 完整 content 包含全部输出数据，而不是仅包含 previewRows 中的记录。
 */
export function projectCsvColumns(
  text: string,
  options: CsvProjectionOptions = {},
): CsvProjectionResult {
  const source = options.source ?? 'CSV'
  const limits: ProfileLimits = {
    ...DEFAULT_PROFILE_LIMITS,
    ...options.limits,
  }
  const input = text.replace(/^\uFEFF/, '')

  if (input.trim().length === 0) {
    throw new Error(`${source} 第 1 行：CSV 内容为空，请提供表头`)
  }
  if (input.length > limits.maxCharacters) {
    throw new Error(
      `${source} 输入过大：最多支持 ${limits.maxCharacters.toLocaleString('zh-CN')} 个字符，当前为 ${input.length.toLocaleString('zh-CN')}；请拆分文件后重试，未生成结果`,
    )
  }

  let parsed: ReturnType<typeof parseProfileCsv>
  try {
    parsed = parseProfileCsv(text, {
      delimiter: ',',
      strict: options.strict ?? true,
      source,
      limits,
    })
  } catch (error) {
    throw normalizeParseError(error)
  }

  const sourceHeaders = readRawHeaders(text)
  const columns = resolveCsvColumns(sourceHeaders, options.columns)
  const skippedByRow = new Map<number, ColumnAnomaly>()
  parsed.anomalies.forEach((anomaly) => skippedByRow.set(anomaly.rowIndex, anomaly))

  const rows: string[][] = []
  parsed.rows.forEach((row, rowIndex) => {
    if (skippedByRow.has(rowIndex)) return
    rows.push(columns.map((column) => row[column.index] ?? ''))
  })

  const includeBom = options.includeBom ?? text.startsWith('\uFEFF')
  const content = serializeCsv([columns.map((column) => column.name), ...rows], {
    includeBom,
    lineEnding: options.lineEnding ?? 'crlf',
  })
  const previewLimit = Number.isFinite(options.previewRows)
    ? Math.max(0, Math.floor(options.previewRows ?? 8))
    : 8
  const warnings = parsed.anomalies
    .slice(0, MAX_REPORTED_WARNINGS)
    .map((anomaly) => `${source} ${anomaly.message}`)

  return {
    sourceHeaders,
    columns,
    rows,
    previewRows: rows.slice(0, previewLimit),
    content,
    hasBom: text.startsWith('\uFEFF'),
    originalColumnCount: sourceHeaders.length,
    outputColumnCount: columns.length,
    inputRowCount: parsed.rows.length,
    outputRowCount: rows.length,
    skippedRowCount: parsed.anomalies.length,
    warningCount: parsed.anomalies.length,
    warnings,
  }
}
