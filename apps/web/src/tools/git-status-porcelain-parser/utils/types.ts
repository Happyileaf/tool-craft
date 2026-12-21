export type EntryKind = 'ordinary' | 'renamed' | 'copied' | 'untracked' | 'ignored' | 'unmerged'

export type ConflictCode =
  | 'both-deleted'
  | 'added-by-us'
  | 'deleted-by-them'
  | 'added-by-them'
  | 'deleted-by-us'
  | 'both-added'
  | 'both-modified'

export type IssueSeverity = 'error' | 'warning'

export type IssueCode =
  | 'input-too-large'
  | 'too-many-lines'
  | 'nul-unsupported'
  | 'whitespace-only-line'
  | 'invalid-format'
  | 'unsupported-v2'
  | 'unsupported-branch-header'
  | 'invalid-xy'
  | 'missing-path'
  | 'unterminated-quote'
  | 'invalid-escape'
  | 'trailing-content-after-quote'
  | 'missing-rename-arrow'
  | 'empty-rename-source'
  | 'empty-rename-target'
  | 'ambiguous-rename-arrow'
  | 'ignored-disabled'

export interface ParseIssue {
  line: number | null
  severity: IssueSeverity
  code: IssueCode
  message: string
  raw: string | null
}

export interface StatusEntry {
  line: number
  raw: string
  x: string
  y: string
  xy: string
  kind: EntryKind
  path: string
  originalPath: string | null
  quoted: boolean
  conflict: ConflictCode | null
  group: EntryGroup
  staged: boolean
  unstaged: boolean
}

export interface ParseStats {
  totalLines: number
  blankLines: number
  parsedEntries: number
  errorCount: number
  warningCount: number
  added: number
  modified: number
  deleted: number
  renamed: number
  copied: number
  untracked: number
  ignored: number
  conflicts: number
  staged: number
  unstaged: number
}

export interface ParseResult {
  entries: StatusEntry[]
  issues: ParseIssue[]
  stats: ParseStats
  fatal: boolean
  emptyInput: boolean
}

export interface ParseOptions {
  includeIgnored?: boolean
  maxInputCharacters?: number
  maxInputLines?: number
}

export type EntryGroup =
  'added' | 'modified' | 'deleted' | 'renamed' | 'copied' | 'untracked' | 'ignored' | 'conflicts'

export type EntryFilter =
  | 'all'
  | 'staged'
  | 'unstaged'
  | 'added'
  | 'modified'
  | 'deleted'
  | 'renamed-copied'
  | 'untracked'
  | 'ignored'
  | 'conflicts'
