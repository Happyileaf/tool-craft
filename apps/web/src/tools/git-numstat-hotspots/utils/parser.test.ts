import { describe, expect, it } from 'vitest'
import {
  COMMIT_MARKER,
  MAX_INPUT_CHARACTERS,
  MAX_INPUT_LINES,
  buildJsonReport,
  filterAndSortHotspots,
  hotspotsToCsv,
  parseNumstatLog,
} from './parser'

function log(...blocks: string[]): string {
  return blocks.join('\n')
}

function marker(hash: string, date?: string): string {
  return `${COMMIT_MARKER} ${hash}${date ? ` ${date}` : ''}`
}

describe('parseNumstatLog 提交边界与聚合', () => {
  it('解析推荐 marker、新增删除、churn、提交频次与首末提交', () => {
    const input = log(
      marker('aaaaaaa', '2026-01-01T00:00:00Z'),
      '3\t2\tsrc/a.ts',
      '1\t0\tsrc/b.ts',
      marker('bbbbbbb', '2026-01-02T00:00:00Z'),
      '5\t7\tsrc/a.ts',
      '-\t-\tassets/logo.png',
      marker('ccccccc', '2026-01-03T00:00:00Z'),
      '2\t1\tsrc/a.ts',
    )

    const result = parseNumstatLog(input)

    expect(result.issues).toEqual([])
    expect(result.stats).toMatchObject({
      commitCount: 3,
      nonEmptyCommitCount: 3,
      emptyCommitCount: 0,
      fileEntryCount: 5,
      pathCount: 3,
      additions: 11,
      deletions: 10,
      churn: 21,
      binaryEntryCount: 1,
    })
    expect(result.files).toHaveLength(3)
    expect(result.files.find((file) => file.path === 'src/a.ts')).toMatchObject({
      commitCount: 3,
      additions: 10,
      deletions: 10,
      churn: 20,
      firstCommit: 'aaaaaaa',
      firstCommitDate: '2026-01-01T00:00:00Z',
      lastCommit: 'ccccccc',
      lastCommitDate: '2026-01-03T00:00:00Z',
    })
    expect(result.files.find((file) => file.path === 'assets/logo.png')).toMatchObject({
      commitCount: 1,
      additions: 0,
      deletions: 0,
      churn: 0,
      binaryEntries: 1,
    })
  })

  it('同一提交中同一路径出现多次只计一次提交频次，但行数均累加', () => {
    const result = parseNumstatLog(log(
      marker('aaaaaaa'),
      '1\t2\tsrc/a.ts',
      '4\t3\tsrc/a.ts',
      marker('bbbbbbb'),
      '1\t1\tsrc/a.ts',
    ))

    expect(result.files[0]).toMatchObject({
      commitCount: 2,
      additions: 6,
      deletions: 6,
      churn: 12,
    })
    expect(result.commits[0]).toMatchObject({ fileCount: 2, additions: 5, deletions: 5 })
  })

  it('识别空提交和默认没有 diff 的 merge 提交，不虚构文件', () => {
    const result = parseNumstatLog(log(
      marker('aaaaaaa'),
      'Merge: 1111111 2222222',
      '    Merge branch .feature.',
      marker('bbbbbbb'),
      '    empty commit message',
      marker('ccccccc'),
      '1\t0\tsrc/only.ts',
    ))

    expect(result.stats).toMatchObject({
      commitCount: 3,
      emptyCommitCount: 2,
      nonEmptyCommitCount: 1,
      mergeCommitCount: 1,
      fileEntryCount: 1,
      pathCount: 1,
    })
    expect(result.commits[0]).toMatchObject({ isMerge: true, fileCount: 0 })
    expect(result.commits[1]).toMatchObject({ fileCount: 0 })
    expect(result.issues).toEqual([])
  })

  it('兼容普通 commit/hash 头、作者日期与提交说明', () => {
    const input = [
      'commit aaaaaaabbbbbbb',
      'Author: A <a@example.com>',
      'Date:   Thu Jan 1 00:00:00 2026 +0000',
      '',
      '    subject',
      '',
      '2\t1\tsrc/a.ts',
      'bbbbbbb Jan 2 00:00:00 2026 +0000',
      '4\t2\tsrc/a.ts',
    ].join('\n')

    const result = parseNumstatLog(input)

    expect(result.stats.commitCount).toBe(2)
    expect(result.files[0]).toMatchObject({
      commitCount: 2,
      additions: 6,
      deletions: 3,
      firstCommitDate: 'Thu Jan 1 00:00:00 2026 +0000',
      lastCommitDate: 'Jan 2 00:00:00 2026 +0000',
    })
    expect(result.issues).toEqual([])
  })

  it('兼容罕见 RS 记录分隔符和无 hash 的重复 marker', () => {
    const input = `${'\x1e'}aaaaaaa\n1\t0\ta.ts\n${'\x1e'}bbbbbbb\n2\t0\ta.ts\n${COMMIT_MARKER}\n3\t0\ta.ts`
    const result = parseNumstatLog(input)

    expect(result.stats.commitCount).toBe(3)
    expect(result.files[0]?.commitCount).toBe(3)
    expect(result.commits[2]?.hash).toBeNull()
    expect(result.issues).toEqual([])
  })

  it('没有提交边界的孤立 numstat 不伪造提交频次，并给出行号警告', () => {
    const result = parseNumstatLog('1\t2\tloose.ts\n3\t4\tloose.ts')

    expect(result.stats).toMatchObject({
      commitCount: 0,
      unscopedEntryCount: 2,
      fileEntryCount: 2,
      pathCount: 1,
    })
    expect(result.files[0]).toMatchObject({ commitCount: 0, additions: 4, deletions: 6 })
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0]).toMatchObject({
      line: 1,
      severity: 'warning',
      code: 'MISSING_COMMIT_BOUNDARY',
      commit: null,
    })
  })
})

describe('parseNumstatLog 路径与异常行', () => {
  it('支持二进制、普通重命名和花括号重命名，且不跨提交追溯', () => {
    const result = parseNumstatLog(log(
      marker('aaaaaaa'),
      '-\t-\told => new',
      '0\t9\tsrc/{old => new}/file.ts',
      marker('bbbbbbb'),
      '2\t0\tnew',
      '1\t1\tsrc/new/file.ts',
    ))

    expect(result.stats).toMatchObject({ binaryEntryCount: 1, renameEntryCount: 2, pathCount: 4 })
    expect(result.files.map((file) => file.path)).toEqual([
      'old => new',
      'src/{old => new}/file.ts',
      'new',
      'src/new/file.ts',
    ])
    expect(result.files.find((file) => file.path === 'old => new')).toMatchObject({
      commitCount: 1,
      renameEntries: 1,
      binaryEntries: 1,
    })
    expect(result.files.find((file) => file.path === 'new')?.commitCount).toBe(1)
  })

  it('普通、双引号和八进制转义形式解码为同一路径后合并，同提交仍只计一次提交', () => {
    const result = parseNumstatLog([
      marker('aaaaaaa'),
      '1\t1\tsrc/a.ts',
      '2\t2\t"src/a.ts"',
      String.raw`3	3	"src/\141.ts"`,
      marker('bbbbbbb'),
      String.raw`4	4	"src/\141.ts"`,
    ].join('\n'))

    expect(result.files).toHaveLength(1)
    expect(result.files[0]).toMatchObject({
      path: 'src/a.ts',
      displayPath: 'src/a.ts',
      commitCount: 2,
      additions: 10,
      deletions: 10,
      churn: 20,
    })
    expect(result.records).toHaveLength(4)
    expect(result.records[0]?.path).toBe('src/a.ts')
    expect(result.records[0]?.rawPath).toBe('src/a.ts')
    expect(result.records[2]?.path).toBe('src/a.ts')
    expect(result.records[2]?.rawPath).toBe(String.raw`"src/\141.ts"`)
  })

  it('普通文件名中的无分隔空格箭头不判为重命名', () => {
    const result = parseNumstatLog([
      marker('aaaaaaa'),
      '1\t0\tsrc/array=>map.ts',
      '1\t0\tsrc/=>.ts',
      '1\t0\tsrc/{literal}.ts',
      '2\t0\tsrc/old.ts => src/new.ts',
      '3\t0\tsrc/{old => new}/file.ts',
    ].join('\n'))

    const files = new Map(result.files.map((file) => [file.path, file]))
    expect(files.get('src/array=>map.ts')?.renameEntries).toBe(0)
    expect(files.get('src/=>.ts')?.renameEntries).toBe(0)
    expect(files.get('src/{literal}.ts')?.renameEntries).toBe(0)
    expect(files.get('src/old.ts => src/new.ts')?.renameEntries).toBe(1)
    expect(files.get('src/{old => new}/file.ts')?.renameEntries).toBe(1)
  })

  it('按 numstat 显示路径独立聚合，不把旧路径和新路径合并', () => {
    const result = parseNumstatLog(log(
      marker('aaaaaaa'),
      '0\t5\tsrc/old.ts => src/new.ts',
      marker('bbbbbbb'),
      '2\t1\tsrc/new.ts',
    ))

    expect(result.files).toHaveLength(2)
    expect(result.files.find((file) => file.path === 'src/old.ts => src/new.ts')).toMatchObject({
      commitCount: 1,
      additions: 0,
      deletions: 5,
      renameEntries: 1,
    })
    expect(result.files.find((file) => file.path === 'src/new.ts')).toMatchObject({
      commitCount: 1,
      additions: 2,
      deletions: 1,
    })
  })

  it('支持空格、双引号、反斜杠、箭头和八进制 UTF-8 路径', () => {
    const input = log(
      marker('aaaaaaa'),
      '1\t1\tdocs/file with spaces.md',
      String.raw`2	3	"src/\"quoted\" \\name.ts"`,
      String.raw`4	0	"docs/\344\270\255\346\226\207.md"`,
      String.raw`5	5	"src/old => new/\"x\".ts"`,
      '6\t6\told name => new name',
    )

    const result = parseNumstatLog(input)

    expect(result.stats.fileEntryCount).toBe(5)
    expect(result.issues).toEqual([])
    expect(result.files.map((file) => file.displayPath)).toEqual(expect.arrayContaining([
      'docs/file with spaces.md',
      'src/"quoted" \\name.ts',
      'docs/中文.md',
      'src/old => new/"x".ts',
      'old name => new name',
    ]))
  })

  it('无法解析的行带物理行号和原因，有效行继续处理', () => {
    const input = [
      marker('aaaaaaa'),
      '1\t2\tgood.ts',
      'nope\t2\tbad-count.ts',
      '1\t2',
      'this is not a numstat row',
      '1\t2\t"unterminated.ts',
      '-\t2\thalf-binary.ts',
      '3\t4\tafter-errors.ts',
    ].join('\n')

    const result = parseNumstatLog(input)

    expect(result.records.map((record) => record.path)).toEqual(['good.ts', 'after-errors.ts'])
    expect(result.issues.map((issue) => issue.line)).toEqual([3, 4, 5, 6, 7])
    expect(result.issues[0]).toMatchObject({ severity: 'error', code: 'INVALID_NUMSTAT', line: 3 })
    expect(result.issues[2]).toMatchObject({ severity: 'warning', code: 'UNRECOGNIZED_LINE', line: 5 })
    expect(result.issues.every((issue) => issue.message.length > 0)).toBe(true)
    expect(result.stats.errorCount).toBe(4)
    expect(result.stats.warningCount).toBe(1)
    expect(result.stats.fileEntryCount).toBe(2)
    expect(result.stats.additions).toBe(4)
  })

  it('超过字符或行数上限时整体拒绝，不返回截断统计', () => {
    const oversized = parseNumstatLog('a'.repeat(MAX_INPUT_CHARACTERS + 1))
    expect(oversized.rejected).toBe(true)
    expect(oversized.files).toEqual([])
    expect(oversized.issues[0]?.code).toBe('INPUT_TOO_LARGE')

    const tooManyLines = parseNumstatLog(Array.from({ length: MAX_INPUT_LINES + 1 }, () => '').join('\n'))
    expect(tooManyLines.rejected).toBe(true)
    expect(tooManyLines.commits).toEqual([])
    expect(tooManyLines.issues[0]?.code).toBe('TOO_MANY_LINES')
    expect(tooManyLines.issues[0]?.line).toBe(MAX_INPUT_LINES + 1)
  })
})

describe('筛选、排序与导出', () => {
  const input = log(
    marker('aaaaaaa'),
    '10\t2\tsrc/high.ts',
    '1\t1\tsrc/old.ts => src/renamed.ts',
    '-\t-\tassets/image.png',
    marker('bbbbbbb'),
    '20\t3\tsrc/high.ts',
    '1\t4\tsrc/low.ts',
    marker('ccccccc'),
    '1\t1\tsrc/high.ts',
    '1\t1\tsrc/low.ts',
  )

  it('搜索、最小提交数、类型和排序共同生效', () => {
    const result = parseNumstatLog(input)

    expect(filterAndSortHotspots(result.files, { minCommits: 2 }).map((file) => file.path)).toEqual([
      'src/high.ts',
      'src/low.ts',
    ])
    expect(filterAndSortHotspots(result.files, { query: 'HIGH' }).map((file) => file.path)).toEqual(['src/high.ts'])
    expect(filterAndSortHotspots(result.files, { kind: 'binary' }).map((file) => file.path)).toEqual(['assets/image.png'])
    expect(filterAndSortHotspots(result.files, { kind: 'rename' }).map((file) => file.path)).toEqual([
      'src/old.ts => src/renamed.ts',
    ])

    const byCommits = filterAndSortHotspots(result.files, { sortKey: 'commitCount', direction: 'desc' })
    expect(byCommits[0]?.path).toBe('src/high.ts')
    expect(byCommits[0]?.commitCount).toBe(3)

    const byAdditions = filterAndSortHotspots(result.files, { sortKey: 'additions', direction: 'desc' })
    expect(byAdditions[0]?.path).toBe('src/high.ts')
    expect(byAdditions[0]?.additions).toBe(31)

    const ascending = filterAndSortHotspots(result.files, { sortKey: 'deletions', direction: 'asc' })
    expect(ascending[0]?.deletions).toBe(0)
  })

  it('CSV 转义逗号、双引号、换行并导出全部列和全部文件', () => {
    const result = parseNumstatLog(log(
      marker('aaaaaaa'),
      '1\t2\t"src/a,\\"quoted\\".ts"',
      '3\t4\tplain.ts',
    ))

    const csv = hotspotsToCsv(result.files)
    const lines = csv.split('\r\n')

    expect(lines[0]).toContain('path,raw_path,display_path,commit_count,additions,deletions,churn')
    expect(lines).toHaveLength(3)
    expect(csv).toContain('"src/a,""quoted"".ts","""src/a,\\""quoted\\"".ts""","src/a,""quoted"".ts",1,1,2,3')
    expect(csv).toContain('plain.ts,plain.ts,plain.ts,1,3,4,7')

    const newlineResult = parseNumstatLog(`${marker('aaaaaaa')}\n1\t0\t"docs/a\\nb.ts"`)
    const newlineCsv = hotspotsToCsv(newlineResult.files)
    expect(newlineCsv).toContain('"docs/a\nb.ts"')
  })

  it('JSON 报告包含全部聚合、原始记录、提交、警告和口径说明', () => {
    const result = parseNumstatLog(log(
      marker('aaaaaaa'),
      '1\t0\ta.ts',
      'bad line',
      marker('bbbbbbb'),
      '2\t0\tb.ts',
    ))
    const report = buildJsonReport(result) as {
      stats: { pathCount: number }
      files: unknown[]
      records: unknown[]
      commits: unknown[]
      issues: unknown[]
      semantics: { churn: string }
    }

    expect(report.stats.pathCount).toBe(2)
    expect(report.files).toHaveLength(2)
    expect(report.records).toHaveLength(2)
    expect(report.commits).toHaveLength(2)
    expect(report.issues).toHaveLength(1)
    expect(report.semantics.churn).toContain('additions + deletions')
    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
  })
})
