import { MAX_INPUT_CHARACTERS, MAX_INPUT_LINES } from '../constants'
import type {
  ConflictCode,
  EntryFilter,
  EntryGroup,
  EntryKind,
  IssueCode,
  ParseIssue,
  ParseOptions,
  ParseResult,
  ParseStats,
  StatusEntry,
} from './types'

const UNMERGED_STATUS: Record<string, ConflictCode> = {
  DD: 'both-deleted',
  AU: 'added-by-us',
  UD: 'deleted-by-them',
  UA: 'added-by-them',
  DU: 'deleted-by-us',
  AA: 'both-added',
  UU: 'both-modified',
}

const OCTAL_DIGITS = new Set(['0', '1', '2', '3', '4', '5', '6', '7'])

function createEmptyStats(): ParseStats {
  return {
    totalLines: 0,
    blankLines: 0,
    parsedEntries: 0,
    errorCount: 0,
    warningCount: 0,
    added: 0,
    modified: 0,
    deleted: 0,
    renamed: 0,
    copied: 0,
    untracked: 0,
    ignored: 0,
    conflicts: 0,
    staged: 0,
    unstaged: 0,
  }
}

function issue(
  line: number | null,
  severity: ParseIssue['severity'],
  code: IssueCode,
  message: string,
  raw: string | null,
): ParseIssue {
  return { line, severity, code, message, raw }
}

function splitPhysicalLines(input: string): string[] {
  if (input === '') return []
  const lines = input.split('\n')
  if (input.endsWith('\n')) lines.pop()
  return lines.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
}

interface QuotedPathSuccess {
  ok: true
  value: string
  end: number
}

interface PathFailure {
  ok?: false
  code: IssueCode
  message: string
}

type PathParseResult = QuotedPathSuccess | PathFailure

function isOctalAt(text: string, index: number): boolean {
  return (
    OCTAL_DIGITS.has(text.charAt(index)) &&
    OCTAL_DIGITS.has(text.charAt(index + 1)) &&
    OCTAL_DIGITS.has(text.charAt(index + 2))
  )
}

function decodeQuotedPath(raw: string, start: number): PathParseResult {
  let closing = -1
  for (let index = start + 1; index < raw.length; index += 1) {
    const char = raw.charAt(index)
    if (char === '\\') {
      index += 1
    } else if (char === '"') {
      closing = index
      break
    }
  }

  if (closing === -1) {
    return {
      ok: false,
      code: 'unterminated-quote',
      message: '路径以双引号开头，但没有找到未转义的结束引号。',
    }
  }

  const inner = raw.slice(start + 1, closing)
  let value = ''
  let index = 0
  const decoder = new TextDecoder('utf-8')

  while (index < inner.length) {
    const char = inner.charAt(index)
    if (char !== '\\') {
      value += char
      index += 1
      continue
    }

    const escaped = inner.charAt(index + 1)
    const simpleEscapes: Record<string, string> = {
      a: '\x07',
      b: '\b',
      f: '\f',
      n: '\n',
      r: '\r',
      t: '\t',
      v: '\v',
      '\\': '\\',
      '"': '"',
      '/': '/',
    }

    if (escaped in simpleEscapes) {
      value += simpleEscapes[escaped]
      index += 2
      continue
    }

    if (isOctalAt(inner, index + 1)) {
      const bytes: number[] = []
      while (isOctalAt(inner, index + 1)) {
        bytes.push(Number.parseInt(inner.slice(index + 1, index + 4), 8))
        index += 4
      }
      value += decoder.decode(Uint8Array.from(bytes))
      continue
    }

    return {
      ok: false,
      code: 'invalid-escape',
      message: `引号路径包含无法识别的转义序列 \\${escaped || '?'}。`,
    }
  }

  return { ok: true, value, end: closing + 1 }
}

function parsePathPart(raw: string, start: number): PathParseResult {
  if (raw.charAt(start) === '"') return decodeQuotedPath(raw, start)
  return { ok: true, value: raw.slice(start), end: raw.length }
}

function findUnquotedArrow(raw: string): number[] {
  const positions: number[] = []
  let quoted = false
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw.charAt(index)
    if (char === '\\' && quoted) {
      index += 1
      continue
    }
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (!quoted && raw.startsWith(' -> ', index)) positions.push(index)
  }
  return positions
}

interface PathsResult {
  path: string
  originalPath: string | null
  quoted: boolean
  warnings: Array<{ code: IssueCode; message: string }>
}

function parsePaths(
  body: string,
  renamedOrCopied: boolean,
): { ok: true; paths: PathsResult } | { ok: false; failure: PathFailure } {
  if (!renamedOrCopied) {
    const parsed = parsePathPart(body, 0)
    if (!parsed.ok) return { ok: false, failure: parsed }
    if (parsed.end !== body.length) {
      return {
        ok: false,
        failure: {
          code: 'trailing-content-after-quote',
          message: '结束引号后仍有多余内容；普通条目应在引号后结束。',
        },
      }
    }
    if (parsed.value === '') {
      return {
        ok: false,
        failure: { code: 'missing-path', message: '状态码后缺少文件路径。' },
      }
    }
    return {
      ok: true,
      paths: {
        path: parsed.value,
        originalPath: null,
        quoted: body.startsWith('"'),
        warnings: [],
      },
    }
  }

  const warnings: PathsResult['warnings'] = []
  let arrowIndex = -1
  let sourceRaw = ''
  let targetRaw = ''
  let sourceQuoted = false

  if (body.startsWith('"')) {
    const source = decodeQuotedPath(body, 0)
    if (!source.ok) return { ok: false, failure: source }
    sourceQuoted = true
    if (!body.startsWith(' -> ', source.end)) {
      return {
        ok: false,
        failure: {
          code: 'missing-rename-arrow',
          message: '重命名/复制条目必须使用「原路径 -> 新路径」分隔两个路径。',
        },
      }
    }
    arrowIndex = source.end
    sourceRaw = body.slice(0, source.end)
    targetRaw = body.slice(source.end + 4)
  } else {
    const arrows = findUnquotedArrow(body)
    if (arrows.length === 0) {
      return {
        ok: false,
        failure: {
          code: 'missing-rename-arrow',
          message: '重命名/复制条目缺少「 -> 」箭头。',
        },
      }
    }
    arrowIndex = arrows[0] ?? -1
    sourceRaw = body.slice(0, arrowIndex)
    targetRaw = body.slice(arrowIndex + 4)
    if (arrows.length > 1) {
      warnings.push({
        code: 'ambiguous-rename-arrow',
        message: '未加引号的路径中存在多个「 -> 」，已按第一个箭头拆分；请结合原始行核对。',
      })
    }
  }

  const source = parsePathPart(sourceRaw, 0)
  if (!source.ok) return { ok: false, failure: source }
  if (source.end !== sourceRaw.length) {
    return {
      ok: false,
      failure: {
        code: 'trailing-content-after-quote',
        message: '原路径的结束引号后存在无法识别的内容。',
      },
    }
  }

  const target = parsePathPart(targetRaw, 0)
  if (!target.ok) return { ok: false, failure: target }
  if (target.end !== targetRaw.length) {
    return {
      ok: false,
      failure: {
        code: 'trailing-content-after-quote',
        message: '新路径的结束引号后存在多余内容。',
      },
    }
  }

  if (source.value === '') {
    return {
      ok: false,
      failure: {
        code: 'empty-rename-source',
        message: '重命名/复制条目的原路径为空。',
      },
    }
  }
  if (target.value === '') {
    return {
      ok: false,
      failure: {
        code: 'empty-rename-target',
        message: '重命名/复制条目的新路径为空。',
      },
    }
  }

  return {
    ok: true,
    paths: {
      path: target.value,
      originalPath: source.value,
      quoted: sourceQuoted || targetRaw.startsWith('"'),
      warnings,
    },
  }
}

function isConflict(xy: string): xy is keyof typeof UNMERGED_STATUS {
  return Object.prototype.hasOwnProperty.call(UNMERGED_STATUS, xy)
}

function isValidOrdinaryXY(x: string, y: string): boolean {
  if (x === ' ') return y === 'M' || y === 'T' || y === 'D' || y === 'A'
  if (x === 'D') return y === ' '
  if (x === 'M' || x === 'T' || x === 'A' || x === 'R' || x === 'C') {
    return y === ' ' || y === 'M' || y === 'T' || y === 'D'
  }
  return false
}

function entryKind(x: string, y: string, conflict: ConflictCode | null): EntryKind {
  if (conflict) return 'unmerged'
  if (x === '?' && y === '?') return 'untracked'
  if (x === '!' && y === '!') return 'ignored'
  if (x === 'R' || y === 'R') return 'renamed'
  if (x === 'C' || y === 'C') return 'copied'
  return 'ordinary'
}

function hasStagedChange(x: string, kind: EntryKind): boolean {
  if (kind === 'unmerged') return false
  return x !== ' ' && x !== '?' && x !== '!'
}

function hasUnstagedChange(y: string, kind: EntryKind): boolean {
  if (kind === 'unmerged') return false
  if (kind === 'untracked') return true
  return y !== ' ' && y !== '?' && y !== '!'
}

function entryGroup(x: string, y: string, kind: EntryKind): EntryGroup {
  if (kind === 'unmerged') return 'conflicts'
  if (kind === 'untracked') return 'untracked'
  if (kind === 'ignored') return 'ignored'
  if (kind === 'renamed') return 'renamed'
  if (kind === 'copied') return 'copied'
  if (x === 'A' || y === 'A') return 'added'
  if (x === 'D' || y === 'D') return 'deleted'
  return 'modified'
}

/**
 * 解析 `git status --porcelain=v1` 文本。只做静态文本解析，不执行 Git。
 */
export function parseGitStatusPorcelain(input: string, options: ParseOptions = {}): ParseResult {
  const includeIgnored = options.includeIgnored ?? false
  const maxInputCharacters = options.maxInputCharacters ?? MAX_INPUT_CHARACTERS
  const maxInputLines = options.maxInputLines ?? MAX_INPUT_LINES
  const stats = createEmptyStats()
  const issues: ParseIssue[] = []
  const entries: StatusEntry[] = []
  const emptyInput = input === ''

  const failGlobally = (code: IssueCode, message: string): ParseResult => {
    issues.push(issue(null, 'error', code, message, null))
    stats.errorCount = 1
    return { entries, issues, stats, fatal: true, emptyInput }
  }

  if (input.length > maxInputCharacters) {
    return failGlobally(
      'input-too-large',
      `输入为 ${input.length.toLocaleString()} 个字符，超过 ${maxInputCharacters.toLocaleString()} 字符上限；未解析任何行。`,
    )
  }

  const lines = splitPhysicalLines(input)
  stats.totalLines = lines.length

  if (lines.length > maxInputLines) {
    return failGlobally(
      'too-many-lines',
      `输入包含 ${lines.length.toLocaleString()} 行，超过 ${maxInputLines.toLocaleString()} 行上限；未解析任何行。`,
    )
  }

  if (input.includes('\0')) {
    return failGlobally(
      'nul-unsupported',
      '检测到 NUL 字符。本工具不支持 -z / NUL 终止格式，请使用普通换行分隔的 porcelain v1 输出。',
    )
  }

  lines.forEach((raw, index) => {
    const lineNumber = index + 1

    if (raw === '') {
      stats.blankLines += 1
      return
    }
    if (raw.trim() === '') {
      issues.push(
        issue(
          lineNumber,
          'error',
          'whitespace-only-line',
          '此行只包含空白，不是有效的 porcelain 条目；原始行号已保留。',
          raw,
        ),
      )
      return
    }
    if (raw.startsWith('##')) {
      issues.push(
        issue(
          lineNumber,
          'error',
          'unsupported-branch-header',
          '检测到分支头（## ...）。请使用不带 --branch 的 --porcelain=v1 输出；分支头不会被当作文件条目。',
          raw,
        ),
      )
      return
    }
    if (/^(?:[12u] |\? |! |# )/.test(raw)) {
      issues.push(
        issue(
          lineNumber,
          'error',
          'unsupported-v2',
          '此行疑似 porcelain v2 或其他格式。本工具只支持 v1 的 XY 路径格式，请改用 --porcelain=v1。',
          raw,
        ),
      )
      return
    }
    if (raw.length < 3) {
      issues.push(
        issue(lineNumber, 'error', 'invalid-format', '行长度不足，缺少 XY 状态和路径。', raw),
      )
      return
    }
    if (raw.charAt(2) !== ' ') {
      issues.push(
        issue(
          lineNumber,
          'error',
          'invalid-format',
          '第 3 个字符必须是空格；正确格式为「XY 路径」，例如「M  src/index.ts」。',
          raw,
        ),
      )
      return
    }

    const x = raw.charAt(0)
    const y = raw.charAt(1)
    const xy = raw.slice(0, 2)
    const body = raw.slice(3)
    const conflict = isConflict(xy) ? (UNMERGED_STATUS[xy] ?? null) : null
    const specialStatus = xy === '??' || xy === '!!'
    const validStatus = conflict !== null || specialStatus || isValidOrdinaryXY(x, y)

    if (!validStatus) {
      issues.push(
        issue(
          lineNumber,
          'error',
          'invalid-xy',
          `无法识别 XY 状态「${xy}」；请检查是否混入普通 git status 文本、v2 输出或其他日志。`,
          raw,
        ),
      )
      return
    }

    if (xy === '!!' && !includeIgnored) {
      issues.push(
        issue(
          lineNumber,
          'warning',
          'ignored-disabled',
          '已按当前设置忽略 !! 忽略项；开启「包含忽略项」后可查看和导出。',
          raw,
        ),
      )
      return
    }

    const parsedPaths = parsePaths(body, x === 'R' || x === 'C')
    if (!parsedPaths.ok) {
      issues.push(
        issue(lineNumber, 'error', parsedPaths.failure.code, parsedPaths.failure.message, raw),
      )
      return
    }

    const kind = entryKind(x, y, conflict)
    const staged = hasStagedChange(x, kind)
    const unstaged = hasUnstagedChange(y, kind)
    const group = entryGroup(x, y, kind)
    const entry: StatusEntry = {
      line: lineNumber,
      raw,
      x,
      y,
      xy,
      kind,
      path: parsedPaths.paths.path,
      originalPath: parsedPaths.paths.originalPath,
      quoted: parsedPaths.paths.quoted,
      conflict,
      group,
      staged,
      unstaged,
    }

    for (const warning of parsedPaths.paths.warnings) {
      issues.push(issue(lineNumber, 'warning', warning.code, warning.message, raw))
    }

    entries.push(entry)
    stats.parsedEntries += 1
    if (kind === 'unmerged') {
      stats.conflicts += 1
    } else {
      if (x === 'A' || y === 'A' || kind === 'untracked') stats.added += 1
      if (x === 'M' || x === 'T' || y === 'M' || y === 'T') stats.modified += 1
      if (x === 'D' || y === 'D') stats.deleted += 1
      if (kind === 'renamed') stats.renamed += 1
      if (kind === 'copied') stats.copied += 1
      if (kind === 'untracked') stats.untracked += 1
      if (kind === 'ignored') stats.ignored += 1
      if (staged) stats.staged += 1
      if (unstaged) stats.unstaged += 1
    }
  })

  stats.errorCount = issues.filter((item) => item.severity === 'error').length
  stats.warningCount = issues.filter((item) => item.severity === 'warning').length

  return { entries, issues, stats, fatal: false, emptyInput }
}

export function entryMatchesFilter(entry: StatusEntry, filter: EntryFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'staged':
      return entry.staged
    case 'unstaged':
      return entry.unstaged
    case 'added':
      return (
        entry.kind !== 'unmerged' &&
        (entry.x === 'A' || entry.y === 'A' || entry.kind === 'untracked')
      )
    case 'modified':
      return (
        entry.kind !== 'unmerged' &&
        (entry.x === 'M' || entry.x === 'T' || entry.y === 'M' || entry.y === 'T')
      )
    case 'deleted':
      return entry.kind !== 'unmerged' && (entry.x === 'D' || entry.y === 'D')
    case 'renamed-copied':
      return entry.kind === 'renamed' || entry.kind === 'copied'
    case 'untracked':
      return entry.kind === 'untracked'
    case 'ignored':
      return entry.kind === 'ignored'
    case 'conflicts':
      return entry.kind === 'unmerged'
  }
}

export function filterEntries(
  entries: StatusEntry[],
  filter: EntryFilter,
  query = '',
): StatusEntry[] {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  return entries.filter((entry) => {
    if (!entryMatchesFilter(entry, filter)) return false
    if (!normalizedQuery) return true
    const searchable = [
      entry.line,
      entry.xy,
      entry.kind,
      entry.path,
      entry.originalPath ?? '',
      entry.conflict ?? '',
      entry.raw,
    ]
      .join('\n')
      .toLocaleLowerCase()
    return searchable.includes(normalizedQuery)
  })
}

export function buildJsonReport(result: ParseResult): string {
  return JSON.stringify(result, null, 2)
}

function escapeCsvCell(value: string | number | null | boolean): string {
  const text = value === null ? '' : String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

const CSV_COLUMNS: Array<{
  key: string
  get: (entry: StatusEntry) => string | number | null | boolean
}> = [
  { key: 'line', get: (entry) => entry.line },
  { key: 'xy', get: (entry) => entry.xy },
  { key: 'x', get: (entry) => entry.x },
  { key: 'y', get: (entry) => entry.y },
  { key: 'kind', get: (entry) => entry.kind },
  { key: 'group', get: (entry) => entry.group },
  { key: 'staged', get: (entry) => entry.staged },
  { key: 'unstaged', get: (entry) => entry.unstaged },
  { key: 'path', get: (entry) => entry.path },
  { key: 'original_path', get: (entry) => entry.originalPath },
  { key: 'quoted', get: (entry) => entry.quoted },
  { key: 'conflict', get: (entry) => entry.conflict },
  { key: 'raw', get: (entry) => entry.raw },
]

export function buildCsvReport(entries: StatusEntry[]): string {
  const header = CSV_COLUMNS.map((column) => column.key).join(',')
  const rows = entries.map((entry) =>
    CSV_COLUMNS.map((column) => escapeCsvCell(column.get(entry))).join(','),
  )
  return [header, ...rows].join('\r\n')
}
