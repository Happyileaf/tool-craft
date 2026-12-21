export const MAX_INPUT_CHARACTERS = 1_000_000
export const MAX_INPUT_LINES = 20_000
export const COMMIT_MARKER = '__GIT_NUMSTAT_HOTSPOT_COMMIT__'
export const RECORD_SEPARATOR = '\x1e'

export type ParseIssueSeverity = 'warning' | 'error'

export interface ParseIssue {
  line: number
  severity: ParseIssueSeverity
  code: string
  message: string
  raw: string
  commit: string | null
}

export interface CommitSummary {
  hash: string | null
  sequence: number
  date?: string
  fileCount: number
  additions: number
  deletions: number
  binaryEntries: number
  renameEntries: number
  isMerge: boolean
}

export interface FileChangeRecord {
  commit: string | null
  commitSequence: number | null
  line: number
  path: string
  rawPath: string
  displayPath: string
  additions: number | null
  deletions: number | null
  isBinary: boolean
  isRename: boolean
}

export interface FileHotspot {
  path: string
  rawPath: string
  displayPath: string
  commitCount: number
  additions: number
  deletions: number
  churn: number
  binaryEntries: number
  renameEntries: number
  firstCommit?: string
  firstCommitDate?: string
  lastCommit?: string
  lastCommitDate?: string
}

export interface ParseStats {
  commitCount: number
  nonEmptyCommitCount: number
  emptyCommitCount: number
  mergeCommitCount: number
  fileEntryCount: number
  unscopedEntryCount: number
  pathCount: number
  binaryEntryCount: number
  renameEntryCount: number
  additions: number
  deletions: number
  churn: number
  warningCount: number
  errorCount: number
}

export interface NumstatParseResult {
  files: FileHotspot[]
  records: FileChangeRecord[]
  commits: CommitSummary[]
  issues: ParseIssue[]
  stats: ParseStats
  rejected: boolean
}

interface MutableHotspot extends FileHotspot {
  commitIds: Set<string>
}

interface CommitState {
  id: string
  hash: string | null
  sequence: number | null
  date?: string
  startLine: number
  fileCount: number
  additions: number
  deletions: number
  binaryEntries: number
  renameEntries: number
  isMerge: boolean
  synthetic: boolean
  phase: 'header' | 'message' | 'files'
}

interface Boundary {
  hash: string | null
  date?: string
  warning?: string
}

const EMPTY_STATS: ParseStats = {
  commitCount: 0,
  nonEmptyCommitCount: 0,
  emptyCommitCount: 0,
  mergeCommitCount: 0,
  fileEntryCount: 0,
  unscopedEntryCount: 0,
  pathCount: 0,
  binaryEntryCount: 0,
  renameEntryCount: 0,
  additions: 0,
  deletions: 0,
  churn: 0,
  warningCount: 0,
  errorCount: 0,
}

function emptyResult(rejected = false): NumstatParseResult {
  return {
    files: [],
    records: [],
    commits: [],
    issues: [],
    stats: { ...EMPTY_STATS },
    rejected,
  }
}

function commitLabel(state: CommitState): string | null {
  if (state.synthetic) return null
  return state.hash ?? `#${state.sequence ?? ''}`
}

function isHexHash(value: string): boolean {
  return /^[0-9a-f]{4,64}$/i.test(value)
}

function parseDate(value: string | undefined): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (/^\d{9,12}$/.test(trimmed)) {
    const date = new Date(Number(trimmed) * 1000)
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
  }
  if (Number.isNaN(Date.parse(trimmed))) return undefined
  return trimmed
}

function parseBoundary(line: string): { boundary: Boundary; consumed: boolean } | null {
  let rest = ''
  let matched = false

  if (line.startsWith(COMMIT_MARKER)) {
    const remainder = line.slice(COMMIT_MARKER.length)
    if (remainder && !/^[ \t]/.test(remainder)) return null
    rest = remainder.trim()
    matched = true
  } else if (line.startsWith(RECORD_SEPARATOR)) {
    rest = line.slice(RECORD_SEPARATOR.length).trim()
    matched = true
  } else {
    const commitMatch = /^(?:commit|COMMIT)(?:[ \t]+(.*))?$/.exec(line)
    if (commitMatch) {
      rest = (commitMatch[1] ?? '').trim()
      matched = true
    } else {
      const hashMatch = /^([0-9a-f]{7,64})(?:[ \t]+(.*))?$/i.exec(line)
      if (hashMatch) {
        const remainder = hashMatch[2]?.trim() ?? ''
        if (!remainder || parseDate(remainder)) {
          return {
            consumed: true,
            boundary: { hash: hashMatch[1]!, date: parseDate(remainder) },
          }
        }
      }
    }
  }

  if (!matched) return null

  if (!rest) return { consumed: true, boundary: { hash: null } }

  const firstSeparator = rest.search(/[ \t]/)
  const firstToken = firstSeparator === -1 ? rest : rest.slice(0, firstSeparator)
  const remainder = firstSeparator === -1 ? '' : rest.slice(firstSeparator + 1).trim()

  if (isHexHash(firstToken)) {
    let date = parseDate(remainder)
    let warning: string | undefined
    if (remainder && !date && !remainder.startsWith('(')) {
      warning = `提交头中哈希后的内容不是可识别日期，已忽略：${remainder}`
    }
    return {
      consumed: true,
      boundary: { hash: firstToken, date, warning },
    }
  }

  const date = parseDate(rest)
  if (date) return { consumed: true, boundary: { hash: null, date } }

  return {
    consumed: true,
    boundary: {
      hash: null,
      warning: '无法识别提交标记后的哈希或日期，已按新的无哈希提交块处理',
    },
  }
}

function isKnownCommitHeader(line: string): boolean {
  return /^(?:tree|parent|author|committer|mergetag|gpgsig(?:-sha256)?|encoded)[ \t]/.test(line)
    || /^(?:Merge|Date|Author|Commit|AuthorDate|CommitDate):[ \t]?/.test(line)
}

function decodeQuotedPath(raw: string): { value?: string; error?: string } {
  if (!raw.includes('"')) return { value: raw }

  const bytes: number[] = []
  const escapes: Record<string, string> = {
    a: '\u0007',
    b: '\b',
    t: '\t',
    n: '\n',
    v: '\u000b',
    f: '\f',
    r: '\r',
    '\\': '\\',
    '"': '"',
  }
  let result = ''
  let quoted = false

  const flushBytes = () => {
    if (bytes.length === 0) return
    result += new TextDecoder('utf-8').decode(Uint8Array.from(bytes))
    bytes.length = 0
  }

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]!
    if (char === '"') {
      flushBytes()
      quoted = !quoted
      continue
    }

    if (!quoted || char !== '\\') {
      flushBytes()
      result += char
      continue
    }

    const next = raw[index + 1]
    if (next === undefined) return { error: '引号内存在未完成的转义' }

    if (/^[0-7]$/.test(next)) {
      const octal = raw.slice(index + 1, index + 4)
      if (!/^[0-7]{3}$/.test(octal)) {
        return { error: '八进制转义必须包含 3 位数字' }
      }
      bytes.push(Number.parseInt(octal, 8))
      index += 3
      continue
    }

    flushBytes()
    if (!(next in escapes)) return { error: `不支持的路径转义 \\${next}` }
    result += escapes[next]!
    index += 1
  }

  if (quoted) return { error: '文件路径缺少结束引号' }
  flushBytes()
  if (result.trim().length === 0) return { error: '文件路径为空' }
  return { value: result }
}

interface ParsedNumstat {
  additions: number | null
  deletions: number | null
  path: string
  displayPath: string
  isBinary: boolean
  isRename: boolean
}

export function hasGitRenameSyntax(path: string): boolean {
  if (/\{[^{}]*[ \t]+=>[ \t]+[^{}]*\}/.test(path)) return true

  const arrows = Array.from(path.matchAll(/[ \t]+=>[ \t]+/g))
  if (arrows.length !== 1) return false
  const match = arrows[0]!
  const before = path.slice(0, match.index).trim()
  const after = path.slice((match.index ?? 0) + match[0].length).trim()
  return before.length > 0 && after.length > 0
}

function parseCount(token: string): number | null | undefined {
  if (token === '-') return null
  if (!/^\d+$/.test(token)) return undefined
  const value = Number(token)
  if (!Number.isSafeInteger(value)) return undefined
  return value
}

function parseNumstatLine(line: string): { record?: ParsedNumstat; error?: string } {
  const firstTab = line.indexOf('\t')
  const secondTab = firstTab === -1 ? -1 : line.indexOf('\t', firstTab + 1)
  let addedToken: string
  let deletedToken: string
  let rawPath: string

  if (firstTab !== -1 && secondTab !== -1) {
    addedToken = line.slice(0, firstTab).trim()
    deletedToken = line.slice(firstTab + 1, secondTab).trim()
    rawPath = line.slice(secondTab + 1)
  } else {
    const match = /^(\S+)[ \t]+(\S+)[ \t]+([\s\S]+)$/.exec(line)
    if (!match) return { error: '无法拆分为新增数、删除数和文件路径' }
    addedToken = match[1]!
    deletedToken = match[2]!
    rawPath = match[3]!
  }

  if (!rawPath) return { error: '文件路径为空' }

  const additions = parseCount(addedToken)
  const deletions = parseCount(deletedToken)
  if (additions === undefined || deletions === undefined) {
    return { error: '新增/删除列必须是非负整数，二进制文件应为 - -' }
  }
  if ((additions === null) !== (deletions === null)) {
    return { error: '二进制 numstat 的新增和删除列必须同时为 -' }
  }

  const decoded = decodeQuotedPath(rawPath)
  if (decoded.error !== undefined || decoded.value === undefined) {
    return { error: decoded.error ?? '无法解码文件路径' }
  }

  const isBinary = additions === null && deletions === null
  return {
    record: {
      additions,
      deletions,
      path: rawPath,
      displayPath: decoded.value,
      isBinary,
      isRename: hasGitRenameSyntax(decoded.value),
    },
  }
}

function looksLikeNumstat(line: string): boolean {
  return /^(?:\d+|-)(?:[ \t]|$)/.test(line) || line.split('\t').length >= 3
}

/**
 * 解析带提交边界的 git log --numstat 文本。
 * 每个显示路径独立聚合，不跨提交追溯重命名，也不访问仓库。
 */
export function parseNumstatLog(input: string): NumstatParseResult {
  if (input.length > MAX_INPUT_CHARACTERS) {
    const result = emptyResult(true)
    result.issues.push({
      line: 1,
      severity: 'error',
      code: 'INPUT_TOO_LARGE',
      message: `输入超过 ${MAX_INPUT_CHARACTERS.toLocaleString()} 个字符，已整体拒绝解析；请缩小 git log 范围`,
      raw: '',
      commit: null,
    })
    result.stats.errorCount = 1
    return result
  }

  const lines = input.split(/\r\n|\n|\r/)
  if (lines.length > MAX_INPUT_LINES) {
    const result = emptyResult(true)
    result.issues.push({
      line: MAX_INPUT_LINES + 1,
      severity: 'error',
      code: 'TOO_MANY_LINES',
      message: `输入超过 ${MAX_INPUT_LINES.toLocaleString()} 行，已整体拒绝解析；请用 --since、路径或 -n 缩小范围`,
      raw: '',
      commit: null,
    })
    result.stats.errorCount = 1
    return result
  }

  const result = emptyResult()
  const hotspots = new Map<string, MutableHotspot>()
  let current: CommitState | null = null
  let commitSequence = 0
  let unscopedWarningLine: number | null = null

  const issue = (
    lineNumber: number,
    severity: ParseIssueSeverity,
    code: string,
    message: string,
    raw: string,
  ) => {
    result.issues.push({
      line: lineNumber,
      severity,
      code,
      message,
      raw,
      commit: current ? commitLabel(current) : null,
    })
    if (severity === 'error') result.stats.errorCount += 1
    else result.stats.warningCount += 1
  }

  const finalizeCommit = (state: CommitState | null) => {
    if (!state || state.synthetic) return
    const hash = state.hash
    result.commits.push({
      hash,
      sequence: state.sequence ?? result.commits.length + 1,
      ...(state.date ? { date: state.date } : {}),
      fileCount: state.fileCount,
      additions: state.additions,
      deletions: state.deletions,
      binaryEntries: state.binaryEntries,
      renameEntries: state.renameEntries,
      isMerge: state.isMerge,
    })
    result.stats.commitCount += 1
    if (state.fileCount > 0) result.stats.nonEmptyCommitCount += 1
    else result.stats.emptyCommitCount += 1
    if (state.isMerge) result.stats.mergeCommitCount += 1
  }

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1
    const rawLine = index === 0 ? lines[index]!.replace(/^\uFEFF/, '') : lines[index]!
    if (rawLine.trim() === '') {
      if (current && current.phase === 'header') current.phase = 'message'
      continue
    }

    const boundary = parseBoundary(rawLine)
    if (boundary) {
      finalizeCommit(current)
      commitSequence += 1
      current = {
        id: `commit-${commitSequence}`,
        hash: boundary.boundary.hash,
        sequence: commitSequence,
        ...(boundary.boundary.date ? { date: boundary.boundary.date } : {}),
        startLine: lineNumber,
        fileCount: 0,
        additions: 0,
        deletions: 0,
        binaryEntries: 0,
        renameEntries: 0,
        isMerge: false,
        synthetic: false,
        phase: 'header',
      }
      if (boundary.boundary.warning) {
        issue(lineNumber, 'warning', 'INVALID_COMMIT_METADATA', boundary.boundary.warning, rawLine)
      }
      continue
    }

    if (!current) {
      if (looksLikeNumstat(rawLine)) {
        current = {
          id: 'unscoped',
          hash: null,
          sequence: null,
          startLine: lineNumber,
          fileCount: 0,
          additions: 0,
          deletions: 0,
          binaryEntries: 0,
          renameEntries: 0,
          isMerge: false,
          synthetic: true,
          phase: 'files',
        }
        if (unscopedWarningLine === null) {
          unscopedWarningLine = lineNumber
          issue(
            lineNumber,
            'warning',
            'MISSING_COMMIT_BOUNDARY',
            '首个 numstat 行之前没有可识别的提交边界；这些行单独计数，不计入任何提交频次或首末提交',
            rawLine,
          )
        }
      } else {
        issue(lineNumber, 'warning', 'UNEXPECTED_LINE', '提交块之前出现无法识别的行，已跳过', rawLine)
        continue
      }
    }

    if (isKnownCommitHeader(rawLine)) {
      if (/^Merge:/.test(rawLine)) current.isMerge = true
      const dateHeader = /^(?:Date|AuthorDate|CommitDate):[ \t]*(.*)$/.exec(rawLine)
      if (dateHeader && current.phase !== 'files' && !current.date) {
        const date = parseDate(dateHeader[1])
        if (date) current.date = date
        else {
          issue(lineNumber, 'warning', 'INVALID_COMMIT_DATE', '无法识别提交日期；首末提交仍按日志顺序保留', rawLine)
        }
      }
      if (current.phase === 'files') {
        issue(lineNumber, 'warning', 'MISPLACED_COMMIT_HEADER', '文件列表之后出现提交元数据；请检查提交边界', rawLine)
      }
      continue
    }

    if (/^\s/.test(rawLine) && current.phase !== 'files') {
      continue
    }

    const parsed = parseNumstatLine(rawLine)
    if (!parsed.record) {
      const code = looksLikeNumstat(rawLine) ? 'INVALID_NUMSTAT' : 'UNRECOGNIZED_LINE'
      const message = parsed.error ?? '无法识别该行；它不会被虚构为文件或提交'
      issue(
        lineNumber,
        code === 'INVALID_NUMSTAT' ? 'error' : 'warning',
        code,
        `${message}（未计入文件统计）`,
        rawLine,
      )
      continue
    }

    const record = parsed.record
    current.phase = 'files'
    current.fileCount += 1
    result.stats.fileEntryCount += 1
    if (record.isBinary) {
      current.binaryEntries += 1
      result.stats.binaryEntryCount += 1
    } else {
      current.additions += record.additions ?? 0
      current.deletions += record.deletions ?? 0
      result.stats.additions += record.additions ?? 0
      result.stats.deletions += record.deletions ?? 0
    }
    if (record.isRename) {
      current.renameEntries += 1
      result.stats.renameEntryCount += 1
    }

    const label = commitLabel(current)
    result.records.push({
      commit: label,
      commitSequence: current.sequence,
      line: lineNumber,
      path: record.displayPath,
      rawPath: record.path,
      displayPath: record.displayPath,
      additions: record.additions,
      deletions: record.deletions,
      isBinary: record.isBinary,
      isRename: record.isRename,
    })

    let hotspot = hotspots.get(record.displayPath)
    if (!hotspot) {
      hotspot = {
        path: record.displayPath,
        rawPath: record.path,
        displayPath: record.displayPath,
        commitCount: 0,
        additions: 0,
        deletions: 0,
        churn: 0,
        binaryEntries: 0,
        renameEntries: 0,
        commitIds: new Set<string>(),
      }
      hotspots.set(record.displayPath, hotspot)
    }

    if (!current.synthetic) {
      if (!hotspot.commitIds.has(current.id)) {
        hotspot.commitIds.add(current.id)
        hotspot.commitCount += 1
      }
      if (label) {
        if (!hotspot.firstCommit) {
          hotspot.firstCommit = label
          if (current.date) hotspot.firstCommitDate = current.date
        }
        hotspot.lastCommit = label
        if (current.date) hotspot.lastCommitDate = current.date
        else delete hotspot.lastCommitDate
      }
    } else {
      result.stats.unscopedEntryCount += 1
    }

    if (record.isBinary) {
      hotspot.binaryEntries += 1
    } else {
      hotspot.additions += record.additions ?? 0
      hotspot.deletions += record.deletions ?? 0
      hotspot.churn = hotspot.additions + hotspot.deletions
    }
    if (record.isRename) hotspot.renameEntries += 1
  }

  finalizeCommit(current)

  result.files = Array.from(hotspots.values()).map(({ commitIds: _commitIds, ...file }) => file)
  result.stats.pathCount = result.files.length
  result.stats.churn = result.stats.additions + result.stats.deletions
  return result
}

export type HotspotSortKey = 'churn' | 'commitCount' | 'additions' | 'deletions' | 'path'
export type SortDirection = 'asc' | 'desc'
export type EntryKindFilter = 'all' | 'binary' | 'rename'

export interface HotspotFilterOptions {
  query?: string
  minCommits?: number
  kind?: EntryKindFilter
  sortKey?: HotspotSortKey
  direction?: SortDirection
}

export function filterAndSortHotspots(
  files: readonly FileHotspot[],
  options: HotspotFilterOptions = {},
): FileHotspot[] {
  const query = (options.query ?? '').trim().toLocaleLowerCase()
  const minCommits = Math.max(0, Math.floor(options.minCommits ?? 0))
  const kind = options.kind ?? 'all'
  const sortKey = options.sortKey ?? 'churn'
  const direction = options.direction ?? 'desc'

  const filtered = files.filter((file) => {
    if (file.commitCount < minCommits) return false
    if (kind === 'binary' && file.binaryEntries === 0) return false
    if (kind === 'rename' && file.renameEntries === 0) return false
    if (query) {
      const searchable = `${file.path}\n${file.displayPath}`.toLocaleLowerCase()
      if (!searchable.includes(query)) return false
    }
    return true
  })

  return filtered.sort((left, right) => {
    let comparison = 0
    if (sortKey === 'path') {
      comparison = left.displayPath.localeCompare(right.displayPath)
    } else {
      comparison = left[sortKey] - right[sortKey]
    }
    if (comparison === 0) comparison = left.displayPath.localeCompare(right.displayPath)
    return direction === 'asc' ? comparison : -comparison
  })
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

export function hotspotsToCsv(files: readonly FileHotspot[]): string {
  const header = [
    'path',
    'raw_path',
    'display_path',
    'commit_count',
    'additions',
    'deletions',
    'churn',
    'binary_entries',
    'rename_entries',
    'first_commit',
    'first_commit_date',
    'last_commit',
    'last_commit_date',
  ]
  const rows = files.map((file) => [
    file.path,
    file.rawPath,
    file.displayPath,
    file.commitCount,
    file.additions,
    file.deletions,
    file.churn,
    file.binaryEntries,
    file.renameEntries,
    file.firstCommit,
    file.firstCommitDate,
    file.lastCommit,
    file.lastCommitDate,
  ])
  return [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n')
}

export function buildJsonReport(result: NumstatParseResult): Record<string, unknown> {
  return {
    format: 'git-numstat-hotspots',
    version: 1,
    semantics: {
      aggregation: 'Each exact path displayed by numstat is aggregated independently; no cross-commit rename tracing.',
      churn: 'additions + deletions; binary entries contribute no line counts.',
      commitCount: 'Distinct parsed commit blocks containing a valid numstat row for this displayed path.',
      dates: 'First and last refer to log traversal order; dates are retained only when parseable.',
      scope: 'Pasted text only. No Git repository access or command execution.',
    },
    stats: result.stats,
    commits: result.commits,
    files: result.files,
    records: result.records,
    issues: result.issues,
  }
}

export function hotspotsToJson(result: NumstatParseResult): string {
  return JSON.stringify(buildJsonReport(result), null, 2)
}
