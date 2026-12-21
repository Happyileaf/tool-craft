import type { ConflictCode, EntryFilter, EntryGroup, EntryKind } from './utils/types'

export const KIND_LABELS: Record<EntryKind, string> = {
  ordinary: '普通变更',
  renamed: '重命名',
  copied: '复制',
  untracked: '未跟踪',
  ignored: '忽略',
  unmerged: '未合并',
}

export const CONFLICT_LABELS: Record<ConflictCode, string> = {
  'both-deleted': '双方删除（DD）',
  'added-by-us': '我方新增（AU）',
  'deleted-by-them': '对方删除（UD）',
  'added-by-them': '对方新增（UA）',
  'deleted-by-us': '我方删除（DU）',
  'both-added': '双方新增（AA）',
  'both-modified': '双方修改（UU）',
}

export const GROUP_LABELS: Record<EntryGroup, string> = {
  added: '新增',
  modified: '修改 / 类型变更',
  deleted: '删除',
  renamed: '重命名',
  copied: '复制',
  untracked: '未跟踪',
  ignored: '忽略',
  conflicts: '冲突',
}

export const FILTER_OPTIONS: Array<{ value: EntryFilter; label: string }> = [
  { value: 'all', label: '全部条目' },
  { value: 'staged', label: '已暂存' },
  { value: 'unstaged', label: '未暂存 / 未跟踪' },
  { value: 'added', label: '新增' },
  { value: 'modified', label: '修改 / 类型变更' },
  { value: 'deleted', label: '删除' },
  { value: 'renamed-copied', label: '重命名 / 复制' },
  { value: 'untracked', label: '未跟踪' },
  { value: 'ignored', label: '忽略项' },
  { value: 'conflicts', label: '冲突' },
]

const STATE_LABELS: Record<string, string> = {
  ' ': '无状态',
  M: '修改',
  T: '文件类型变更',
  A: '新增',
  D: '删除',
  R: '重命名',
  C: '复制',
  '?': '未跟踪',
  '!': '忽略',
  U: '未合并',
}

export function describeState(state: string): string {
  return STATE_LABELS[state] ?? '未知状态'
}

export function describeXY(x: string, y: string): string {
  return `X（暂存区）：${describeState(x)}；Y（工作区）：${describeState(y)}`
}
