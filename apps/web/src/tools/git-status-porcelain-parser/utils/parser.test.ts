import { describe, expect, it } from 'vitest'
import { MAX_INPUT_LINES, SAMPLE_INPUT } from '../constants'
import { CONFLICT_LABELS, GROUP_LABELS, describeXY } from '../labels'
import {
  buildCsvReport,
  buildJsonReport,
  entryMatchesFilter,
  filterEntries,
  parseGitStatusPorcelain,
} from './parser'

describe('parseGitStatusPorcelain · XY 与原始行号', () => {
  it('解析暂存区、工作区及混合状态，保留 XY、路径和物理行号', () => {
    const input = [
      'M  staged.ts',
      ' M worktree.ts',
      'MM both.ts',
      'A  added.ts',
      ' D deleted.ts',
      'T  type-change.ts',
    ].join('\n')

    const result = parseGitStatusPorcelain(input)

    expect(result.fatal).toBe(false)
    expect(result.stats.errorCount).toBe(0)
    expect(result.entries.map((entry) => entry.line)).toEqual([1, 2, 3, 4, 5, 6])
    expect(result.entries.map((entry) => entry.xy)).toEqual(['M ', ' M', 'MM', 'A ', ' D', 'T '])
    expect(result.entries[2]).toMatchObject({
      x: 'M',
      y: 'M',
      path: 'both.ts',
    })
    expect(result.stats.staged).toBe(4)
    expect(result.stats.unstaged).toBe(3)
    expect(result.stats.modified).toBe(4)
    expect(result.stats.added).toBe(1)
    expect(result.stats.deleted).toBe(1)
  })

  it('解析未跟踪与忽略项，并分别计数', () => {
    const defaultIgnored = parseGitStatusPorcelain('!! build/output.log')
    const result = parseGitStatusPorcelain('?? untracked file.txt\n!! build/output.log', {
      includeIgnored: true,
    })

    expect(result.entries).toMatchObject([
      { line: 1, xy: '??', kind: 'untracked', path: 'untracked file.txt' },
      { line: 2, xy: '!!', kind: 'ignored', path: 'build/output.log' },
    ])
    expect(result.stats.untracked).toBe(1)
    expect(result.stats.ignored).toBe(1)
    expect(defaultIgnored.stats.warningCount).toBe(1)
    expect(result.stats.added).toBe(1)
    expect(result.stats.unstaged).toBe(1)
    expect(result.stats.staged).toBe(0)
  })

  it('关闭 includeIgnored 时将 !! 作为告警跳过，而不是当作已解析条目', () => {
    const result = parseGitStatusPorcelain('?? a.ts\n!! secret.log\n!! dist/', {
      includeIgnored: false,
    })

    expect(result.entries.map((entry) => entry.path)).toEqual(['a.ts'])
    expect(result.stats.ignored).toBe(0)
    expect(result.stats.warningCount).toBe(2)
    expect(result.issues).toMatchObject([
      { line: 2, severity: 'warning', code: 'ignored-disabled' },
      { line: 3, severity: 'warning', code: 'ignored-disabled' },
    ])
  })

  it('支持重命名后继续修改的 RM，并输出明确分组与暂存标记', () => {
    const result = parseGitStatusPorcelain(
      [
        'RM old-worktree.ts -> new-worktree.ts',
        ' A intent-to-add.ts',
        '?? untracked.ts',
        'UU conflict.ts',
      ].join('\n'),
    )

    expect(result.entries[0]).toMatchObject({
      xy: 'RM',
      kind: 'renamed',
      group: 'renamed',
      originalPath: 'old-worktree.ts',
      path: 'new-worktree.ts',
      staged: true,
      unstaged: true,
    })
    expect(result.entries[1]).toMatchObject({
      group: 'added',
      staged: false,
      unstaged: true,
    })
    expect(result.entries[2]).toMatchObject({
      group: 'untracked',
      staged: false,
      unstaged: true,
    })
    expect(result.entries[3]).toMatchObject({
      group: 'conflicts',
      staged: false,
      unstaged: false,
    })
  })

  it('逐项覆盖验收固定样例 M/M/MM/A/D/D/??/!!/R/C/UU/AA 的分组和数量', () => {
    const input = [
      'M  m-staged.ts',
      ' M m-worktree.ts',
      'MM mm-mixed.ts',
      'A  a-added.ts',
      'D  d-staged.ts',
      ' D d-worktree.ts',
      '?? untracked.ts',
      '!! ignored.log',
      'R  old-r.ts -> new-r.ts',
      'C  old-c.ts -> new-c.ts',
      'UU both-modified.ts',
      'AA both-added.ts',
    ].join('\n')
    const result = parseGitStatusPorcelain(input, { includeIgnored: true })

    expect(result.stats.errorCount).toBe(0)
    expect(result.entries.map((entry) => entry.xy)).toEqual([
      'M ',
      ' M',
      'MM',
      'A ',
      'D ',
      ' D',
      '??',
      '!!',
      'R ',
      'C ',
      'UU',
      'AA',
    ])
    expect(result.entries.map((entry) => entry.group)).toEqual([
      'modified',
      'modified',
      'modified',
      'added',
      'deleted',
      'deleted',
      'untracked',
      'ignored',
      'renamed',
      'copied',
      'conflicts',
      'conflicts',
    ])
    expect(result.stats).toMatchObject({
      parsedEntries: 12,
      added: 2,
      modified: 3,
      deleted: 2,
      renamed: 1,
      copied: 1,
      untracked: 1,
      ignored: 1,
      conflicts: 2,
      staged: 6,
      unstaged: 4,
    })
    expect(result.entries[8]).toMatchObject({
      originalPath: 'old-r.ts',
      path: 'new-r.ts',
    })
    expect(result.entries[9]).toMatchObject({
      originalPath: 'old-c.ts',
      path: 'new-c.ts',
    })
  })

  it('拒绝字母有效但组合不符合 v1 语义的 XY，且不影响后续合法行', () => {
    const result = parseGitStatusPorcelain(
      ['MA impossible.ts', 'DM impossible.ts', ' R no-arrow.ts', '?? ok.ts'].join('\n'),
    )

    expect(result.entries.map((entry) => entry.path)).toEqual(['ok.ts'])
    expect(
      result.issues.filter((item) => item.code === 'invalid-xy').map((item) => item.line),
    ).toEqual([1, 2, 3])
  })

  it('识别七种未合并状态与冲突名称，且不计入普通暂存/未暂存', () => {
    const input = [
      'DD dd.ts',
      'AU au.ts',
      'UD ud.ts',
      'UA ua.ts',
      'DU du.ts',
      'AA aa.ts',
      'UU uu.ts',
    ].join('\n')
    const result = parseGitStatusPorcelain(input)

    expect(result.entries.map((entry) => entry.conflict)).toEqual([
      'both-deleted',
      'added-by-us',
      'deleted-by-them',
      'added-by-them',
      'deleted-by-us',
      'both-added',
      'both-modified',
    ])
    expect(result.stats.conflicts).toBe(7)
    expect(result.stats.deleted).toBe(0)
    expect(result.stats.added).toBe(0)
    expect(result.stats.staged).toBe(0)
    expect(result.stats.unstaged).toBe(0)
    expect(result.entries.every((entry) => entry.kind === 'unmerged')).toBe(true)
  })
})

describe('parseGitStatusPorcelain · 重命名、复制与引号路径', () => {
  it('按「原路径 -> 新路径」解析 R/C，绝不交换两端', () => {
    const result = parseGitStatusPorcelain(
      ['R  old/name.ts -> new/name.ts', 'C  source.ts -> copies/target.ts'].join('\n'),
    )

    expect(result.entries[0]).toMatchObject({
      kind: 'renamed',
      originalPath: 'old/name.ts',
      path: 'new/name.ts',
    })
    expect(result.entries[1]).toMatchObject({
      kind: 'copied',
      originalPath: 'source.ts',
      path: 'copies/target.ts',
    })
    expect(result.stats.renamed).toBe(1)
    expect(result.stats.copied).toBe(1)
  })

  it('支持两端带空格、箭头、转义双引号和八进制 UTF-8 的引号路径', () => {
    const line =
      'R  "src/old name.ts" -> "src/new -> \\"quoted\\" \\344\\270\\255\\346\\226\\207.ts"'
    const result = parseGitStatusPorcelain(line)

    expect(result.stats.errorCount).toBe(0)
    expect(result.entries[0]?.originalPath).toBe('src/old name.ts')
    expect(result.entries[0]?.path).toBe('src/new -> "quoted" 中文.ts')
    expect(result.entries[0]?.quoted).toBe(true)
  })

  it('引号内箭头不会被误认为重命名分隔符', () => {
    const result = parseGitStatusPorcelain('R  "a -> b.ts" -> "c -> d.ts"')

    expect(result.entries[0]?.originalPath).toBe('a -> b.ts')
    expect(result.entries[0]?.path).toBe('c -> d.ts')
    expect(result.issues).toHaveLength(0)
  })

  it('普通条目中的箭头保留为文件名，不按重命名拆分', () => {
    const result = parseGitStatusPorcelain('?? a -> b.txt')

    expect(result.entries[0]?.path).toBe('a -> b.txt')
    expect(result.entries[0]?.originalPath).toBeNull()
  })

  it('未加引号且有多个候选箭头时按第一个拆分并产生告警', () => {
    const result = parseGitStatusPorcelain('R  old -> weird -> name.ts')

    expect(result.entries[0]?.originalPath).toBe('old')
    expect(result.entries[0]?.path).toBe('weird -> name.ts')
    expect(result.issues).toMatchObject([
      { line: 1, severity: 'warning', code: 'ambiguous-rename-arrow' },
    ])
  })

  it('报告缺少箭头、空路径、未闭合引号和引号后多余内容，并继续处理后续行', () => {
    const input = [
      'R  old.ts',
      'R   -> new.ts',
      'C  old.ts -> ',
      '?? "unclosed.ts',
      'M  "closed.ts" trailing',
      '?? after-errors.ts',
    ].join('\n')
    const result = parseGitStatusPorcelain(input)

    expect(result.entries.map((entry) => entry.path)).toEqual(['after-errors.ts'])
    expect(result.issues.map((item) => item.code)).toEqual([
      'missing-rename-arrow',
      'empty-rename-source',
      'empty-rename-target',
      'unterminated-quote',
      'trailing-content-after-quote',
    ])
    expect(result.issues.map((item) => item.line)).toEqual([1, 2, 3, 4, 5])
    expect(result.issues[0]?.raw).toBe('R  old.ts')
    expect(result.stats.errorCount).toBe(5)
  })

  it('报告无效转义', () => {
    const result = parseGitStatusPorcelain('?? "bad\\qname.txt"')
    expect(result.issues[0]).toMatchObject({
      line: 1,
      code: 'invalid-escape',
      severity: 'error',
    })
    expect(result.entries).toHaveLength(0)
  })
})

describe('parseGitStatusPorcelain · 无效行、空输入与格式边界', () => {
  it('无效 XY、错误分隔符和过短行不会中断其他有效行', () => {
    const input = ['XX bad.ts', 'M\ttab.ts', 'M ', '?? good.ts'].join('\n')
    const result = parseGitStatusPorcelain(input)

    expect(result.entries.map((entry) => entry.line)).toEqual([4])
    expect(result.issues.map((item) => item.code)).toEqual([
      'invalid-xy',
      'invalid-format',
      'invalid-format',
    ])
    expect(result.issues.map((item) => item.line)).toEqual([1, 2, 3])
  })

  it('明确拒绝分支头和 porcelain v2 行，同时保留普通条目', () => {
    const result = parseGitStatusPorcelain(
      ['## main...origin/main', '1 M. N... 100644 100644 100644 abc def file.ts', '?? ok.ts'].join(
        '\n',
      ),
    )

    expect(result.entries.map((entry) => entry.path)).toEqual(['ok.ts'])
    expect(result.issues.map((item) => item.code)).toEqual([
      'unsupported-branch-header',
      'unsupported-v2',
    ])
  })

  it('空字符串表示没有物理行，不等同于含空白的无效行', () => {
    const empty = parseGitStatusPorcelain('')
    const trailingNewline = parseGitStatusPorcelain('M  a.ts\n')

    expect(empty.emptyInput).toBe(true)
    expect(empty.stats.totalLines).toBe(0)
    expect(empty.issues).toHaveLength(0)
    expect(trailingNewline.stats.totalLines).toBe(1)
    expect(trailingNewline.entries).toHaveLength(1)
  })

  it('空行跳过且保留后续原始行号；只含空白的行报错', () => {
    const result = parseGitStatusPorcelain('\n   \n?? a.ts\n\n')

    expect(result.stats.blankLines).toBe(2)
    expect(result.stats.totalLines).toBe(4)
    expect(result.entries[0]?.line).toBe(3)
    expect(result.issues).toMatchObject([
      { line: 2, code: 'whitespace-only-line', severity: 'error' },
    ])
  })

  it('兼容 CRLF，并移除每行末尾 CR 而不破坏普通路径', () => {
    const result = parseGitStatusPorcelain('M  a.ts\r\n?? b file.txt\r\n')
    expect(result.entries.map((entry) => entry.path)).toEqual(['a.ts', 'b file.txt'])
    expect(result.entries.map((entry) => entry.raw)).toEqual(['M  a.ts', '?? b file.txt'])
  })

  it('NUL 终止格式给出明确的不支持错误', () => {
    const result = parseGitStatusPorcelain('M  a.ts\0?? b.ts\0')
    expect(result.fatal).toBe(true)
    expect(result.entries).toHaveLength(0)
    expect(result.issues[0]?.code).toBe('nul-unsupported')
    expect(result.issues[0]?.message).toContain('-z')
  })

  it('字符数超过上限时快速失败且不产生部分条目', () => {
    const accepted = parseGitStatusPorcelain('M  a', { maxInputCharacters: 4 })
    const rejected = parseGitStatusPorcelain('M  ab', {
      maxInputCharacters: 4,
    })

    expect(accepted.entries).toHaveLength(1)
    expect(rejected.fatal).toBe(true)
    expect(rejected.entries).toHaveLength(0)
    expect(rejected.issues[0]?.code).toBe('input-too-large')
  })

  it('行数超过上限时快速失败，恰好达到上限可解析', () => {
    const atLimit = parseGitStatusPorcelain(
      Array.from({ length: MAX_INPUT_LINES }, () => 'M  a.ts').join('\n'),
    )
    const overLimit = parseGitStatusPorcelain(
      Array.from({ length: MAX_INPUT_LINES + 1 }, () => 'M  a.ts').join('\n'),
    )

    expect(atLimit.fatal).toBe(false)
    expect(atLimit.stats.totalLines).toBe(MAX_INPUT_LINES)
    expect(overLimit.fatal).toBe(true)
    expect(overLimit.issues[0]?.code).toBe('too-many-lines')
  })

  it('内置示例可完整解析且包含主要状态', () => {
    const result = parseGitStatusPorcelain(SAMPLE_INPUT)
    expect(result.fatal).toBe(false)
    expect(result.stats.errorCount).toBe(0)
    expect(result.stats.renamed).toBe(1)
    expect(result.stats.copied).toBe(1)
    expect(result.stats.untracked).toBe(1)
    expect(result.stats.ignored).toBe(0)
    expect(result.stats.conflicts).toBe(1)
    expect(result.entries[4]?.path).toBe('src/new -> name.ts')
    expect(result.entries[5]?.path).toBe('src/copy "quoted".ts')
    expect(result.entries[6]?.path).toBe('docs/中文.md')
  })
})

describe('中文状态含义', () => {
  it('为 X/Y 和冲突代码提供可读中文，而不是只显示原始字母', () => {
    expect(describeXY('M', 'D')).toContain('X（暂存区）：修改')
    expect(describeXY('M', 'D')).toContain('Y（工作区）：删除')
    expect(CONFLICT_LABELS['both-modified']).toContain('双方修改')
    expect(CONFLICT_LABELS['added-by-us']).toContain('我方新增')
    expect(GROUP_LABELS['renamed']).toBe('重命名')
    expect(GROUP_LABELS['untracked']).toBe('未跟踪')
  })
})

describe('筛选、搜索与导出', () => {
  const result = parseGitStatusPorcelain(
    [
      'M  staged.ts',
      ' M work.ts',
      '?? untracked.ts',
      '!! ignored.log',
      'UU conflict.ts',
      'R  old.ts -> new.ts',
    ].join('\n'),
    { includeIgnored: true },
  )

  it('按暂存、未暂存、类型和冲突筛选', () => {
    const byFilter = (filter: Parameters<typeof filterEntries>[1]) =>
      filterEntries(result.entries, filter).map((entry) => entry.path)

    expect(byFilter('staged')).toEqual(['staged.ts', 'new.ts'])
    expect(byFilter('unstaged')).toEqual(['work.ts', 'untracked.ts'])
    expect(byFilter('untracked')).toEqual(['untracked.ts'])
    expect(byFilter('ignored')).toEqual(['ignored.log'])
    expect(byFilter('conflicts')).toEqual(['conflict.ts'])
    expect(byFilter('renamed-copied')).toEqual(['new.ts'])
    expect(entryMatchesFilter(result.entries[5]!, 'deleted')).toBe(false)
  })

  it('搜索覆盖路径、原路径、XY、冲突代码和原始行', () => {
    expect(filterEntries(result.entries, 'all', 'old.ts').map((entry) => entry.line)).toEqual([6])
    expect(
      filterEntries(result.entries, 'all', 'both-modified').map((entry) => entry.line),
    ).toEqual([5])
    expect(filterEntries(result.entries, 'all', 'UU').map((entry) => entry.line)).toEqual([5])
    expect(filterEntries(result.entries, 'all', '不存在的文件')).toHaveLength(0)
  })

  it('JSON 报告包含条目、问题、统计和原始行号，且不依赖当前筛选', () => {
    const json = buildJsonReport(result)
    const report = JSON.parse(json) as ReturnType<typeof parseGitStatusPorcelain>

    expect(report.entries).toHaveLength(6)
    expect(report.stats.parsedEntries).toBe(6)
    expect(report.entries[0]).toMatchObject({ line: 1, raw: 'M  staged.ts' })
    expect(report.issues).toEqual([])
    expect(json).toContain('"originalPath": "old.ts"')
  })

  it('CSV 转义逗号、双引号和换行，并保留原始行字段', () => {
    const csv = buildCsvReport([
      {
        ...result.entries[0]!,
        path: 'a,"b".ts',
        raw: 'M  a,"b".ts',
      },
    ])
    const lines = csv.split('\r\n')

    expect(lines[0]).toContain('line,xy,x,y,kind,group,staged,unstaged,path,original_path')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('"a,""b"".ts"')
    expect(lines[1]?.endsWith('"M  a,""b"".ts"')).toBe(true)
  })

  it('CSV 对包含换行的路径加引号', () => {
    const csv = buildCsvReport([{ ...result.entries[0]!, path: 'line\nbreak.ts' }])
    expect(csv).toContain('"line\nbreak.ts"')
  })
})
