import { CONTEXT_LINE_COUNT, SECTION_PREVIEW_EDGE_LINES } from '../constants'
import type {
  ConflictBlock,
  ContextLine,
  FileContext,
  FileScanResult,
  ScanIssueSeverity,
  ScanInputFile,
  ScanIssue,
  ScanReport,
  ScanSummary,
  SectionPreview,
} from './types'

const START_MARKER = /^<{7}(?:[ \t]+(.*?))?[ \t]*$/
const SEPARATOR_MARKER = /^={7}[ \t]*$/
const END_MARKER = /^>{7}(?:[ \t]+(.*?))?[ \t]*$/
const POSSIBLE_MARKER = /<{7,}|={7,}|>{7,}|\|{7,}/

interface ParsedLine {
  number: number
  text: string
}

interface ActiveBlock {
  data: ConflictBlock
  oursStart: number
}

/**
 * 按 LF、CRLF 或 CR 拆分物理行；末尾换行不额外制造一行。
 */
export function splitPhysicalLines(text: string): string[] {
  if (text.length === 0) return []
  const lines = text.split(/\r\n?|\n/)
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function markerText(line: string): string {
  return line.charCodeAt(0) === 0xfeff ? line.slice(1) : line
}

function makeIssue(
  code: ScanIssue['code'],
  severity: ScanIssueSeverity,
  line: number | null,
  message: string,
  blockId?: string,
): ScanIssue {
  return { code, severity, line, message, ...(blockId ? { blockId } : {}) }
}

function buildPreview(
  lines: ParsedLine[],
  startLine: number | null,
  endLine: number | null,
): SectionPreview {
  if (startLine === null || endLine === null || startLine > endLine) {
    return { startLine: null, endLine: null, lineCount: 0, lines: [], omittedLines: 0 }
  }

  const range = lines.slice(startLine - 1, endLine)
  const edge = SECTION_PREVIEW_EDGE_LINES
  const visible = range.length <= edge * 2 ? range : [...range.slice(0, edge), ...range.slice(-edge)]

  return {
    startLine,
    endLine,
    lineCount: range.length,
    lines: visible.map((item) => ({ line: item.number, text: item.text })),
    omittedLines: Math.max(0, range.length - visible.length),
  }
}

function getBlockRanges(
  startLine: number,
  separatorLine: number | null,
  endLine: number | null,
  totalLines: number,
): {
  ours: [number, number]
  theirs: [number, number] | null
} {
  const lastLine = endLine ?? totalLines
  if (separatorLine === null) {
    return { ours: [startLine + 1, lastLine - (endLine === null ? 0 : 1)], theirs: null }
  }
  return {
    ours: [startLine + 1, separatorLine - 1],
    theirs: [separatorLine + 1, lastLine - (endLine === null ? 0 : 1)],
  }
}

/**
 * 扫描一个文本文件。状态机遇到异常标记后继续逐行处理，不中断后续冲突块。
 */
export function scanTextFile(name: string, text: string, id = 'paste'): FileScanResult {
  const sourceLines = splitPhysicalLines(text)
  const lines: ParsedLine[] = sourceLines.map((source, index) => ({
    number: index + 1,
    text: source,
  }))
  const issues: ScanIssue[] = []
  const blocks: ConflictBlock[] = []
  let active: ActiveBlock | null = null

  const addIssue = (issue: ScanIssue): void => {
    issues.push(issue)
    if (issue.blockId && active?.data.id === issue.blockId) active.data.issues.push(issue)
  }

  for (const item of lines) {
    const line = markerText(item.text)
    const startMatch = START_MARKER.exec(line)
    const isSeparator = SEPARATOR_MARKER.test(line)
    const endMatch = END_MARKER.exec(line)

    if (startMatch) {
      if (active) {
        addIssue(
          makeIssue(
            'nested-start',
            'error',
            item.number,
            `第 ${item.number} 行出现嵌套的 <<<<<<<；外层冲突块保持不变，该行按普通内容处理。`,
            active.data.id,
          ),
        )
        continue
      }

      const index = blocks.length + 1
      const data: ConflictBlock = {
        id: `${id}-block-${index}`,
        index,
        startLine: item.number,
        separatorLine: null,
        endLine: null,
        startLabel: startMatch[1]?.trim() ?? '',
        endLabel: '',
        status: 'unclosed',
        ours: buildPreview(lines, null, null),
        theirs: null,
        issues: [],
      }
      blocks.push(data)
      active = { data, oursStart: item.number + 1 }
      continue
    }

    if (isSeparator) {
      if (!active) {
        issues.push(
          makeIssue(
            'stray-separator',
            'suspicious',
            item.number,
            `第 ${item.number} 行的 ======= 不在冲突块内；它也可能是 Markdown 分隔线，未据此创建冲突块。`,
          ),
        )
      } else if (active.data.separatorLine !== null) {
        addIssue(
          makeIssue(
            'duplicate-separator',
            'error',
            item.number,
            `第 ${item.number} 行出现额外的 =======；当前块已在第 ${active.data.separatorLine} 行分隔，该行按 theirs 内容处理。`,
            active.data.id,
          ),
        )
      } else {
        active.data.separatorLine = item.number
      }
      continue
    }

    if (endMatch) {
      if (!active) {
        issues.push(
          makeIssue(
            'stray-end',
            'error',
            item.number,
            `第 ${item.number} 行的 >>>>>>> 没有对应的 <<<<<<< 开始标记。`,
          ),
        )
        continue
      }

      const block = active.data
      block.endLine = item.number
      block.endLabel = endMatch[1]?.trim() ?? ''
      const ranges = getBlockRanges(
        block.startLine,
        block.separatorLine,
        block.endLine,
        lines.length,
      )
      block.ours = buildPreview(lines, ...ranges.ours)
      block.theirs = ranges.theirs ? buildPreview(lines, ...ranges.theirs) : null

      if (block.separatorLine === null) {
        block.status = 'missing-separator'
        addIssue(
          makeIssue(
            'missing-separator',
            'error',
            item.number,
            `第 ${block.startLine}–${item.number} 行的冲突块缺少 =======，已在结束标记处闭合；无法可靠划分 ours/theirs。`,
            block.id,
          ),
        )
      } else {
        block.status = 'complete'
      }
      active = null
      continue
    }

    if (POSSIBLE_MARKER.test(line)) {
      issues.push(
        makeIssue(
          'suspicious-marker',
          'suspicious',
          item.number,
          `第 ${item.number} 行包含类似冲突标记的字符，但不在标准行首位置或格式不完整；未按标准标记处理。`,
          active?.data.id,
        ),
      )
      if (active && issues[issues.length - 1]) {
        active.data.issues.push(issues[issues.length - 1]!)
      }
    }
  }

  if (active) {
    const block = active.data
    const ranges = getBlockRanges(block.startLine, block.separatorLine, null, lines.length)
    block.ours = buildPreview(lines, ...ranges.ours)
    block.theirs = ranges.theirs ? buildPreview(lines, ...ranges.theirs) : null

    if (block.separatorLine === null) {
      block.status = 'missing-separator-unclosed'
      addIssue(
        makeIssue(
          'unclosed-without-separator',
          'error',
          block.startLine,
          `第 ${block.startLine} 行开始的冲突块直到输入结束都缺少 ======= 和 >>>>>>>。`,
          block.id,
        ),
      )
    } else {
      block.status = 'unclosed'
      addIssue(
        makeIssue(
          'unclosed-start',
          'error',
          block.startLine,
          `第 ${block.startLine} 行开始的冲突块缺少 >>>>>>> 结束标记。`,
          block.id,
        ),
      )
    }
  }

  const status: FileScanResult['status'] =
    text.length === 0 ? 'empty' : blocks.length > 0 || issues.some((item) => item.severity === 'error') ? 'conflict' : 'clean'

  return {
    id,
    name,
    status,
    totalLines: lines.length,
    blocks,
    issues,
    suspicious: issues.filter((item) => item.severity === 'suspicious'),
  }
}

export function createFileError(
  id: string,
  name: string,
  kind: 'binary' | 'unreadable' | 'too-large',
  message: string,
): FileScanResult {
  return {
    id,
    name,
    status: 'error',
    totalLines: 0,
    blocks: [],
    issues: [],
    suspicious: [],
    error: { kind, message },
  }
}

export function summarizeFiles(files: FileScanResult[]): ScanSummary {
  const summary: ScanSummary = {
    files: files.length,
    scannedFiles: 0,
    emptyFiles: 0,
    cleanFiles: 0,
    conflictFiles: 0,
    errorFiles: 0,
    blocks: 0,
    completeBlocks: 0,
    abnormalBlocks: 0,
    issues: 0,
    errors: 0,
    warnings: 0,
    suspicious: 0,
  }

  for (const file of files) {
    if (file.status === 'empty') summary.emptyFiles += 1
    if (file.status === 'clean') summary.cleanFiles += 1
    if (file.status === 'conflict') summary.conflictFiles += 1
    if (file.status === 'error') summary.errorFiles += 1
    if (file.status !== 'error') summary.scannedFiles += 1
    summary.blocks += file.blocks.length
    summary.completeBlocks += file.blocks.filter((block) => block.status === 'complete').length
    summary.abnormalBlocks += file.blocks.filter((block) => block.status !== 'complete').length
    summary.issues += file.issues.length
    summary.errors += file.issues.filter((issue) => issue.severity === 'error').length
    summary.warnings += file.issues.filter((issue) => issue.severity === 'warning').length
    summary.suspicious += file.suspicious.length
  }
  return summary
}

export function scanInputFiles(inputs: ScanInputFile[]): ScanReport {
  const files = inputs.map((input, index) =>
    scanTextFile(input.name, input.text, input.id ?? `file-${index + 1}`),
  )
  return { files, summary: summarizeFiles(files) }
}

export function getBlockContext(text: string, block: ConflictBlock): FileContext {
  const lines = splitPhysicalLines(text)
  const beforeStart = Math.max(1, block.startLine - CONTEXT_LINE_COUNT)
  const before: ContextLine[] = []
  for (let line = beforeStart; line < block.startLine; line += 1) {
    before.push({ line, text: lines[line - 1] ?? '' })
  }

  const after: ContextLine[] = []
  if (block.endLine !== null) {
    const end = Math.min(lines.length, block.endLine + CONTEXT_LINE_COUNT)
    for (let line = block.endLine + 1; line <= end; line += 1) {
      after.push({ line, text: lines[line - 1] ?? '' })
    }
  }
  return { before, after }
}

export function buildJsonReport(report: ScanReport): string {
  return JSON.stringify(report, null, 2)
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** 导出覆盖全部文件、冲突块与诊断，不受界面筛选影响。 */
export function buildCsvReport(report: ScanReport): string {
  const headers = [
    'file',
    'status',
    'total_lines',
    'block',
    'start_line',
    'separator_line',
    'end_line',
    'start_label',
    'end_label',
    'block_status',
    'issue_severity',
    'issue_code',
    'issue_line',
    'issue_message',
    'suspicious',
  ]
  const rows: Array<Array<string | number | null | undefined>> = [headers]

  for (const file of report.files) {
    const base = [file.name, file.status, file.totalLines]
    if (file.status === 'error') {
      rows.push([
        ...base,
        null, null, null, null, null, null, null,
        'error', file.error?.kind ?? 'unreadable', null, file.error?.message, 'false',
      ])
      continue
    }

    if (file.blocks.length === 0 && file.issues.length === 0) {
      rows.push([
        ...base,
        null, null, null, null, null, null, null, null, null, null, null,
        'false',
      ])
      continue
    }

    const blockIds = new Set<string>()
    for (const block of file.blocks) {
      blockIds.add(block.id)
      if (block.issues.length === 0) {
        rows.push([
          ...base,
          block.index,
          block.startLine,
          block.separatorLine,
          block.endLine,
          block.startLabel,
          block.endLabel,
          block.status,
          null, null, null, null, 'false',
        ])
      } else {
        for (const issue of block.issues) {
          rows.push([
            ...base,
            block.index,
            block.startLine,
            block.separatorLine,
            block.endLine,
            block.startLabel,
            block.endLabel,
            block.status,
            issue.severity,
            issue.code,
            issue.line,
            issue.message,
            issue.severity === 'suspicious' ? 'true' : 'false',
          ])
        }
      }
    }

    for (const issue of file.issues) {
      if (issue.blockId && blockIds.has(issue.blockId)) continue
      rows.push([
        ...base,
        null, null, null, null, null, null, null,
        issue.severity,
        issue.code,
        issue.line,
        issue.message,
        issue.severity === 'suspicious' ? 'true' : 'false',
      ])
    }
  }

  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`
}
