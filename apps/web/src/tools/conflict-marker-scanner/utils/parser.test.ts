import { describe, expect, it } from 'vitest'
import { SAMPLE_CONFLICT_TEXT } from '../constants'
import {
  buildCsvReport,
  buildJsonReport,
  createFileError,
  getBlockContext,
  scanInputFiles,
  scanTextFile,
  splitPhysicalLines,
  summarizeFiles,
} from './parser'

function codes(text: string): string[] {
  return scanTextFile('fixture.txt', text).issues.map((issue) => issue.code)
}

describe('固定样例与正常多冲突', () => {
  it('正确给出两个块的标签、物理行号、范围和 ours/theirs 内容', () => {
    const file = scanTextFile('sample.ts', SAMPLE_CONFLICT_TEXT)

    expect(file.status).toBe('conflict')
    expect(file.issues).toEqual([])
    expect(file.blocks).toHaveLength(2)
    expect(file.blocks[0]).toMatchObject({
      startLine: 5,
      separatorLine: 8,
      endLine: 11,
      startLabel: 'HEAD',
      endLabel: 'feature/publish',
      status: 'complete',
    })
    expect(file.blocks[0]?.ours).toMatchObject({ lineCount: 2, startLine: 6, endLine: 7 })
    expect(file.blocks[0]?.theirs).toMatchObject({ lineCount: 2, startLine: 9, endLine: 10 })
    expect(file.blocks[1]).toMatchObject({
      startLine: 17,
      separatorLine: 19,
      endLine: 22,
      startLabel: 'main',
      endLabel: 'fix/retry',
    })
    expect(file.blocks[1]?.theirs?.lineCount).toBe(2)
  })

  it('多文件独立计数，汇总文件数和总块数准确', () => {
    const report = scanInputFiles([
      { name: 'a.ts', text: '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> branch' },
      {
        name: 'b.ts',
        text: [
          '<<<<<<< one',
          'a1',
          '=======',
          'b1',
          '>>>>>>> two',
          'middle',
          '<<<<<<< three',
          'a2',
          '=======',
          'b2',
          '>>>>>>> four',
        ].join('\n'),
      },
      { name: 'clean.ts', text: 'export const ok = true\n' },
    ])

    expect(report.summary).toMatchObject({
      files: 3,
      scannedFiles: 3,
      conflictFiles: 2,
      cleanFiles: 1,
      blocks: 3,
      completeBlocks: 3,
      abnormalBlocks: 0,
      issues: 0,
    })
    expect(report.files.map((file) => file.name)).toEqual(['a.ts', 'b.ts', 'clean.ts'])
    expect(report.files[1]?.blocks.map((block) => block.startLine)).toEqual([1, 7])
  })

  it('保留块前后三行上下文', () => {
    const text = ['c1', 'c2', 'c3', 'c4', '<<<<<<< HEAD', 'a', '=======', 'b', '>>>>>>> x', 'd1', 'd2'].join('\n')
    const file = scanTextFile('context.txt', text)
    const context = getBlockContext(text, file.blocks[0]!)

    expect(context.before.map((line) => line.line)).toEqual([2, 3, 4])
    expect(context.after.map((line) => line.line)).toEqual([10, 11])
  })
})

describe('缺失、多余、嵌套与错乱顺序', () => {
  it('缺少 ======= 和 >>>>>>> 时分别诊断，且保留块范围', () => {
    const missingBoth = scanTextFile(
      'bad.txt',
      ['before', '<<<<<<< HEAD', 'ours only', 'tail'].join('\n'),
    )
    expect(missingBoth.blocks[0]).toMatchObject({
      startLine: 2,
      separatorLine: null,
      endLine: null,
      status: 'missing-separator-unclosed',
    })
    expect(codes(['<<<<<<< HEAD', 'ours'].join('\n'))).toContain('unclosed-without-separator')

    const missingSeparator = scanTextFile(
      'bad.txt',
      ['<<<<<<< HEAD', 'ours?', '>>>>>>> branch', 'next'].join('\n'),
    )
    expect(missingSeparator.blocks[0]).toMatchObject({
      startLine: 1,
      separatorLine: null,
      endLine: 3,
      status: 'missing-separator',
    })
    expect(missingSeparator.issues.map((issue) => issue.code)).toEqual(['missing-separator'])
  })

  it('缺少结束标记时报告未闭合，不吞掉后续文本行号', () => {
    const file = scanTextFile(
      'unclosed.txt',
      ['<<<<<<< HEAD', 'ours', '=======', 'theirs', 'last line'].join('\n'),
    )
    expect(file.blocks[0]).toMatchObject({
      startLine: 1,
      separatorLine: 3,
      endLine: null,
      status: 'unclosed',
    })
    expect(file.blocks[0]?.theirs).toMatchObject({ startLine: 4, endLine: 5, lineCount: 2 })
    expect(file.issues[0]).toMatchObject({ code: 'unclosed-start', line: 1 })
  })

  it('多余结束标记、额外分隔线和嵌套开始均产生诊断，后续块仍可扫描', () => {
    const text = [
      '>>>>>>> orphan',
      '<<<<<<< HEAD',
      '<<<<<<< nested',
      'ours',
      '=======',
      'extra',
      '=======',
      'theirs',
      '>>>>>>> branch',
      '>>>>>>> another-orphan',
      '<<<<<<< next',
      'a',
      '=======',
      'b',
      '>>>>>>> end',
    ].join('\n')
    const file = scanTextFile('messy.txt', text)

    expect(file.blocks).toHaveLength(2)
    expect(file.blocks[0]?.status).toBe('complete')
    expect(file.blocks[1]?.startLine).toBe(11)
    expect(file.issues.map((issue) => issue.code)).toEqual([
      'stray-end',
      'nested-start',
      'duplicate-separator',
      'stray-end',
    ])
    expect(file.issues.every((issue) => issue.line !== null)).toBe(true)
  })

  it('块外 ======= 作为疑似项而不是标准冲突块', () => {
    const file = scanTextFile('md.md', ['标题', '', '=======', '', '正文'].join('\n'))
    expect(file.blocks).toHaveLength(0)
    expect(file.status).toBe('clean')
    expect(file.suspicious[0]).toMatchObject({ code: 'stray-separator', line: 3 })
  })
})

describe('误报边界与行号', () => {
  it('行内字符串、缩进标记和不完整长标记只进入疑似项', () => {
    const text = [
      'const marker = "<<<<<<< HEAD"',
      '  >>>>>>> indented',
      '<<<<<<<< HEAD',
      '>>>>>>>branch',
      'ordinary ======= text',
    ].join('\n')
    const file = scanTextFile('similar.txt', text)

    expect(file.blocks).toHaveLength(0)
    expect(file.status).toBe('clean')
    expect(file.suspicious.map((issue) => issue.line)).toEqual([1, 2, 3, 4, 5])
    expect(codes(text)).not.toContain('nested-start')
  })

  it('CRLF、CR 与末尾换行均不污染标签或物理行号', () => {
    const crlf = scanTextFile(
      'crlf.ts',
      '\uFEFFbefore\r\n<<<<<<< HEAD\r\na\r\n=======\r\nb\r\n>>>>>>> feature/x\r\nafter\r\n',
    )
    expect(crlf.totalLines).toBe(7)
    expect(crlf.blocks[0]).toMatchObject({
      startLine: 2,
      separatorLine: 4,
      endLine: 6,
      startLabel: 'HEAD',
      endLabel: 'feature/x',
    })

    const cr = scanTextFile('cr.txt', 'a\r<<<<<<< HEAD\rx\r=======\ry\r>>>>>>> b')
    expect(cr.blocks[0]?.startLine).toBe(2)
    expect(cr.blocks[0]?.endLine).toBe(6)
    expect(splitPhysicalLines('a\n')).toEqual(['a'])
    expect(splitPhysicalLines('')).toEqual([])
  })

  it('空输入、无冲突文本、空文件和读取失败状态可区分，错误文件不影响后续汇总', () => {
    expect(scanTextFile('empty', '').status).toBe('empty')
    expect(scanTextFile('clean', 'hello\nworld\n')).toMatchObject({
      status: 'clean',
      totalLines: 2,
      blocks: [],
    })
    expect(scanTextFile('blank', '   \n\t\n').status).toBe('clean')

    const files = [
      scanTextFile('empty.txt', ''),
      createFileError('binary', 'image.png', 'binary', '疑似二进制'),
      scanTextFile('ok.txt', '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x'),
    ]
    const summary = summarizeFiles(files)
    expect(files[1]?.status).toBe('error')
    expect(files[1]?.error?.kind).toBe('binary')
    expect(files[2]?.blocks).toHaveLength(1)
    expect(summary).toMatchObject({ files: 3, scannedFiles: 2, errorFiles: 1, blocks: 1 })
  })
})

describe('报告导出', () => {
  it('JSON 与 CSV 包含全部文件，而不是只包含异常或当前筛选文件', () => {
    const report = scanInputFiles([
      { name: 'a.ts', text: '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x' },
      { name: 'b.ts', text: 'clean' },
      { name: 'c.ts', text: '>>>>>>> orphan' },
    ])

    const json = buildJsonReport(report)
    expect(json).toContain('a.ts')
    expect(json).toContain('b.ts')
    expect(json).toContain('c.ts')
    const error = createFileError('binary', 'image.png', 'binary', '疑似二进制')
    const csv = buildCsvReport({ ...report, files: [...report.files, error] })
    expect(csv).toContain('a.ts')
    expect(csv).toContain('b.ts')
    expect(csv).toContain('c.ts')
    expect(csv).toContain('image.png')
    expect(csv).toContain('stray-end')
    const rows = csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n')
    expect(rows).toHaveLength(5)
    expect(rows.map((row) => row.split(',').length)).toEqual(Array(5).fill(15))
  })

  it('CSV 正确转义文件名和诊断中的逗号、引号', () => {
    const report = scanInputFiles([{ name: 'a,"quoted".ts', text: '>>>>>>> x' }])
    const csv = buildCsvReport(report)
    expect(csv).toContain('"a,""quoted"".ts"')
  })
})
