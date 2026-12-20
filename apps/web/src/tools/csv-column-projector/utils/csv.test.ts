import { describe, expect, it } from 'vitest'
import { parseCsv } from '../../csv-split-merge/utils/csv'
import { DEFAULT_SAMPLE_INPUT } from '../constants'
import { projectCsvColumns, resolveCsvColumns } from './csv'

const FIXED_CSV = [
  'name,age,city,note',
  '张三,30,北京,"你好, ""世界"""',
  '李四,25,上海,"第一行\n第二行"',
  '王五,41,深圳,普通文本',
].join('\r\n')

function parseOutput(content: string) {
  return parseCsv(content.replace(/^\uFEFF/, ''), '输出 CSV')
}

describe('projectCsvColumns 固定验收', () => {
  it('按指定名称重排列，保持每行字段对应关系、行数与字段文本', () => {
    const result = projectCsvColumns(FIXED_CSV, {
      columns: ['city', 'name', 'note'],
    })

    expect(result.columns.map((column) => column.name)).toEqual(['city', 'name', 'note'])
    expect(result.rows).toEqual([
      ['北京', '张三', '你好, "世界"'],
      ['上海', '李四', '第一行\n第二行'],
      ['深圳', '王五', '普通文本'],
    ])
    expect(result.inputRowCount).toBe(3)
    expect(result.outputRowCount).toBe(3)
    expect(result.skippedRowCount).toBe(0)

    const output = parseOutput(result.content)
    expect(output.headers).toEqual(['city', 'name', 'note'])
    expect(output.rows).toEqual(result.rows)
    expect(result.content).not.toContain('age')
  })

  it('支持原始序号选择、去重并保留首次出现的顺序', () => {
    const result = projectCsvColumns(FIXED_CSV, {
      columns: [3, '1', 3, 1, 'note'],
    })

    expect(result.columns.map((column) => column.number)).toEqual([3, 1, 4])
    expect(result.rows[0]).toEqual(['北京', '张三', '你好, "世界"'])
  })

  it('数字文本优先匹配真实表头，其次才作为原始序号', () => {
    const result = projectCsvColumns('id,2,name\n1,a,张三\n', { columns: ['2', 1] })
    expect(result.columns.map((column) => column.index)).toEqual([1, 0])
    expect(result.rows).toEqual([['a', '1']])
  })

  it('默认示例可直接完整解析并重排', () => {
    const result = projectCsvColumns(DEFAULT_SAMPLE_INPUT, {
      columns: ['order_id', 'note', 'customer'],
    })
    expect(result.outputRowCount).toBe(4)
    expect(result.rows[1]).toEqual(['1002', '第一行备注\n第二行备注', '李雷'])
    expect(parseOutput(result.content).rows).toEqual(result.rows)
  })

  it('全选时保持原始列顺序，空选择明确报错', () => {
    const all = projectCsvColumns(FIXED_CSV)
    expect(all.columns.map((column) => column.index)).toEqual([0, 1, 2, 3])
    expect(all.rows).toHaveLength(3)

    expect(() => projectCsvColumns(FIXED_CSV, { columns: [] })).toThrow(/至少选择一列/)
  })

  it('预览只截取前 N 行，完整 content 仍包含全部数据', () => {
    const result = projectCsvColumns(FIXED_CSV, {
      columns: ['name'],
      previewRows: 2,
    })

    expect(result.previewRows).toEqual([['张三'], ['李四']])
    expect(result.rows).toHaveLength(3)
    expect(parseOutput(result.content).rows).toEqual([['张三'], ['李四'], ['王五']])
  })
})

describe('RFC 4180、BOM 与原始表头', () => {
  it('正确处理 BOM、CRLF、引号内逗号、双引号和 CRLF 字段内换行', () => {
    const input =
      '\uFEFFid,"显,示","引号""列","多行"\r\n' +
      '1,"a,b","他说""你好""","line1\r\nline2"\r\n' +
      '2,c,d,e'
    const result = projectCsvColumns(input, {
      columns: ['多行', '显,示', '引号"列'],
    })

    expect(result.hasBom).toBe(true)
    expect(result.content.startsWith('\uFEFF')).toBe(true)
    expect(result.content).toContain('\r\n')
    expect(parseOutput(result.content).rows).toEqual([
      ['line1\r\nline2', 'a,b', '他说"你好"'],
      ['e', 'c', 'd'],
    ])
  })

  it('可关闭输出 BOM 或改用 LF，不改变字段值', () => {
    const result = projectCsvColumns('a,b\r\n1,2\r\n', {
      columns: ['b'],
      includeBom: false,
      lineEnding: 'lf',
    })

    expect(result.content.startsWith('\uFEFF')).toBe(false)
    expect(result.content).toBe('b\n2\n')
  })

  it('保留表头两侧空白，名称匹配同时容忍首尾空白', () => {
    const result = projectCsvColumns(' a ,b\r\n1,2\r\n', { columns: ['a'] })

    expect(result.sourceHeaders).toEqual([' a ', 'b'])
    expect(result.columns[0]?.name).toBe(' a ')
    expect(parseOutput(result.content).headers).toEqual([' a '])
  })

  it('仅表头时输出合法的一行 CSV', () => {
    const result = projectCsvColumns('a,b\r\n', { columns: ['b'] })
    expect(result.inputRowCount).toBe(0)
    expect(result.outputRowCount).toBe(0)
    expect(parseOutput(result.content).headers).toEqual(['b'])
    expect(parseOutput(result.content).rows).toEqual([])
  })
})

describe('明确错误、行号与非严格警告', () => {
  it.each([
    ['', /第 1 行：CSV 内容为空/],
    ['  \r\n', /第 1 行：CSV 内容为空/],
    ['a,,c\r\n1,2,3\r\n', /第 1 行.*表头不能为空/],
    ['a,b,a\r\n1,2,3\r\n', /第 1 行.*表头「a」重复/],
    ['a,b\r\n1,2\r\n3\r\n', /第 3 行.*期望 2 列，实际 1 列/],
    ['a,b\r\n1,2,3\r\n', /第 2 行.*期望 2 列，实际 3 列/],
    ['a,b\r\n1,"未闭合\r\n', /第 2 行.*引号|quote|闭合/i],
  ])('拒绝无效输入：%j', (input, message) => {
    expect(() => projectCsvColumns(input)).toThrow(message)
  })

  it('非严格模式跳过异常行并保留行号 warning，不补齐或截断正常行', () => {
    const input = 'a,b\r\n1,2\r\n坏行\r\n3,4,5\r\n6,7\r\n'
    const result = projectCsvColumns(input, { strict: false, columns: ['a'] })

    expect(result.inputRowCount).toBe(4)
    expect(result.outputRowCount).toBe(2)
    expect(result.skippedRowCount).toBe(2)
    expect(result.rows).toEqual([['1'], ['6']])
    expect(result.warnings.join('\n')).toMatch(/第 3 行/)
    expect(result.warnings.join('\n')).toMatch(/第 4 行/)
    expect(parseOutput(result.content).rows).toEqual([['1'], ['6']])
  })

  it('未知名称、越界序号和非法序号均不产生部分成功结果', () => {
    expect(() => projectCsvColumns(FIXED_CSV, { columns: ['missing'] })).toThrow(/未找到.*missing/)
    expect(() => projectCsvColumns(FIXED_CSV, { columns: [5] })).toThrow(/1–4/)
    expect(() => projectCsvColumns(FIXED_CSV, { columns: [0] })).toThrow(/序号 0 无效/)
    expect(() => resolveCsvColumns(['a'], ['0'])).toThrow(/从 1 开始/)
  })

  it('大文本在解析前按现有字符上限拒绝，并支持测试收紧上限', () => {
    expect(() =>
      projectCsvColumns('a,b\n1,2\n', {
        limits: { maxCharacters: 3 },
      }),
    ).toThrow(/输入过大.*3 个字符/)
  })
})
