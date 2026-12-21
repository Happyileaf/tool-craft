export type FileScanStatus = 'empty' | 'clean' | 'conflict' | 'error'

export type ScanIssueSeverity = 'error' | 'warning' | 'suspicious'

export type ScanIssueCode =
  | 'nested-start'
  | 'duplicate-separator'
  | 'stray-separator'
  | 'stray-end'
  | 'missing-separator'
  | 'unclosed-start'
  | 'unclosed-without-separator'
  | 'missing-separator-at-end'
  | 'suspicious-marker'

export interface ScanIssue {
  code: ScanIssueCode
  severity: ScanIssueSeverity
  line: number | null
  endLine?: number
  blockId?: string
  message: string
}

export interface SectionPreview {
  startLine: number | null
  endLine: number | null
  lineCount: number
  lines: Array<{ line: number; text: string }>
  omittedLines: number
}

export interface ConflictBlock {
  id: string
  index: number
  startLine: number
  separatorLine: number | null
  endLine: number | null
  startLabel: string
  endLabel: string
  status: 'complete' | 'missing-separator' | 'unclosed' | 'missing-separator-unclosed'
  ours: SectionPreview
  theirs: SectionPreview | null
  issues: ScanIssue[]
}

export interface ContextLine {
  line: number
  text: string
}

export interface FileScanResult {
  id: string
  name: string
  status: FileScanStatus
  totalLines: number
  blocks: ConflictBlock[]
  issues: ScanIssue[]
  suspicious: ScanIssue[]
  error?: {
    kind: 'binary' | 'unreadable' | 'too-large'
    message: string
  }
}

export interface ScanSummary {
  files: number
  scannedFiles: number
  emptyFiles: number
  cleanFiles: number
  conflictFiles: number
  errorFiles: number
  blocks: number
  completeBlocks: number
  abnormalBlocks: number
  issues: number
  errors: number
  warnings: number
  suspicious: number
}

export interface ScanReport {
  summary: ScanSummary
  files: FileScanResult[]
}

export interface ScanInputFile {
  id?: string
  name: string
  text: string
}

export interface FileContext {
  before: ContextLine[]
  after: ContextLine[]
}
