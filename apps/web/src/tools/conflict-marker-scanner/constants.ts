export const MAX_PASTE_CHARACTERS = 1_000_000
export const MAX_FILE_BYTES = 2_000_000
export const MAX_TOTAL_BYTES = 8_000_000
export const MAX_FILE_COUNT = 20

export const SECTION_PREVIEW_EDGE_LINES = 3
export const CONTEXT_LINE_COUNT = 3

export const SAMPLE_FILE_NAME = 'src/merge-example.ts'

export const SAMPLE_CONFLICT_TEXT = `import { formatName } from './format'

const enabled = true

<<<<<<< HEAD
const label = formatName('ours')
saveDraft(label)
=======
const label = formatName('theirs')
publish(label)
>>>>>>> feature/publish

function unchanged() {
  return enabled
}

<<<<<<< main
const retryCount = 2
=======
const retryCount = 5
const retryDelay = 300
>>>>>>> fix/retry
`

export const STATUS_LABELS = {
  empty: '空文件',
  clean: '无冲突',
  conflict: '有冲突',
  error: '无法读取',
} as const

export const BLOCK_STATUS_LABELS = {
  complete: '完整',
  'missing-separator': '缺少分隔符',
  unclosed: '缺少结束标记',
  'missing-separator-unclosed': '缺少分隔符和结束标记',
} as const
