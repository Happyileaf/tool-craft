import { describe, expect, it } from 'vitest'
import {
  buildModel,
  parseDelimited,
  parseDelimitedTable,
  parseHtmlTable,
  parseJsonTable,
  parseLatexTable,
  parseMarkdown,
  parseTable,
  renderTable,
  toDelimited,
  toMarkdown,
} from './table'
import { DEFAULT_MARKDOWN } from '../constants'

const SAMPLE_MD = `| name | qty | price |
|:---|:-:|---:|
| apple | 12 | 5.50 |
| banana | 8 | 3.20 |`

describe('GFM Markdown 解析与对齐', () => {
  it('正确切分表头、数据行并识别三种对齐', () => {
    const result = parseMarkdown(SAMPLE_MD)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.headers).toEqual(['name', 'qty', 'price'])
    expect(result.data.aligns).toEqual(['left', 'center', 'right'])
    expect(result.data.rows).toEqual([
      ['apple', '12', '5.50'],
      ['banana', '8', '3.20'],
    ])
  })

  it('支持单元格内 \\| 转义管道符', () => {
    const md = `| a | b |\n|---|---|\n| x \\| y | z |`
    const result = parseMarkdown(md)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.rows[0]).toEqual(['x | y', 'z'])
  })

  it('容忍无外框管道符与缺分隔行报错', () => {
    const result = parseMarkdown('a | b\n--- | ---\n1 | 2')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.headers).toEqual(['a', 'b'])
    const broken = parseMarkdown('| a | b |\n| 1 | 2 |')
    expect(broken.ok).toBe(false)
  })

  it('Markdown 往返保持表头、行数与对齐', () => {
    const parsed = parseMarkdown(SAMPLE_MD)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const rendered = toMarkdown(parsed.data)
    const reparsed = parseMarkdown(rendered)
    expect(reparsed.ok).toBe(true)
    if (!reparsed.ok) return
    expect(reparsed.data.headers).toEqual(parsed.data.headers)
    expect(reparsed.data.rows).toEqual(parsed.data.rows)
    expect(reparsed.data.aligns).toEqual(parsed.data.aligns)
    expect(rendered).toContain(':---:')
    expect(rendered).toContain('---:')
  })
})

describe('CSV / TSV 与 RFC 4180 转义', () => {
  it('parseDelimited 处理引号、内嵌逗号、换行与双引号双写', () => {
    const csv = 'name,note\n"Lee, Jr.","line1\nline2",q\n"say ""hi""",x,y'
    const grid = parseDelimited(csv, ',')
    expect(grid).toEqual([
      ['name', 'note'],
      ['Lee, Jr.', 'line1\nline2', 'q'],
      ['say "hi"', 'x', 'y'],
    ])
  })

  it('编码后再解析可还原含逗号与引号的字段', () => {
    const model = buildModel(['a', 'b'], [['1,2', 'he said "yes"']])
    expect(model.ok).toBe(true)
    if (!model.ok) return
    const csv = toDelimited(model.data, ',')
    expect(csv).toContain('"1,2"')
    expect(csv).toContain('"he said ""yes"""')
    const reparsed = parseDelimitedTable(csv, ',')
    expect(reparsed.ok).toBe(true)
    if (!reparsed.ok) return
    expect(reparsed.data.rows).toEqual(model.data.rows)
  })

  it('TSV 使用制表符且逗号无需转义', () => {
    const model = buildModel(['a'], [['x,y']])
    expect(model.ok).toBe(true)
    if (!model.ok) return
    const tsv = renderTable(model.data, 'tsv')
    expect(tsv).toBe('a\nx,y')
    const back = parseTable(tsv, 'tsv')
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.rows[0]![0]).toBe('x,y')
  })
})

describe('JSON 对象数组', () => {
  it('以首对象键为列，缺失键补空串，值字符串化', () => {
    const result = parseJsonTable('[{"a":1,"b":"x"},{"a":2,"c":true},{"a":3,"b":null}]')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.headers).toEqual(['a', 'b', 'c'])
    expect(result.data.rows).toEqual([
      ['1', 'x', ''],
      ['2', '', 'true'],
      ['3', '', ''],
    ])
  })

  it('非法 JSON 与非数组返回错误', () => {
    expect(parseJsonTable('{not json').ok).toBe(false)
    expect(parseJsonTable('{"a":1}').ok).toBe(false)
    expect(parseJsonTable('[]').ok).toBe(false)
  })

  it('模型渲染为 JSON 后可往返解析', () => {
    const model = buildModel(['k'], [['v']])
    expect(model.ok).toBe(true)
    if (!model.ok) return
    const json = renderTable(model.data, 'json')
    const back = parseJsonTable(json)
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.rows).toEqual([['v']])
  })
})

describe('HTML 表格', () => {
  const html = `<table>
  <thead><tr><th>name</th><th style="text-align:right;">qty</th></tr></thead>
  <tbody>
    <tr><td>apple</td><td style="text-align:right;">12</td></tr>
    <tr><td>a &amp; b</td><td>1</td></tr>
  </tbody>
</table>`

  it('解析 thead/tbody 并解码实体', () => {
    const result = parseHtmlTable(html)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.headers).toEqual(['name', 'qty'])
    expect(result.data.rows[1]).toEqual(['a & b', '1'])
  })

  it('渲染的 HTML 转义特殊字符并带对齐 style，往返一致', () => {
    const model = buildModel(['h<'], [['a&b"']], ['center'])
    expect(model.ok).toBe(true)
    if (!model.ok) return
    const rendered = renderTable(model.data, 'html')
    expect(rendered).toContain('&lt;')
    expect(rendered).toContain('a&amp;b&quot;')
    expect(rendered).toContain('text-align:center;')
    const back = parseHtmlTable(rendered)
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.headers).toEqual(['h<'])
    expect(back.data.rows).toEqual([['a&b"']])
  })

  it('缺少 table 元素报错', () => {
    expect(parseHtmlTable('<div>nope</div>').ok).toBe(false)
  })
})

describe('LaTeX tabular', () => {
  const latex = `\\begin{tabular}{lcr}
name & qty & price \\\\
apple & 12 & 5.50 \\\\
100\\% & a\\&b & x\\_y
\\end{tabular}`

  it('按列说明符推断列数与对齐，反转义特殊字符', () => {
    const result = parseLatexTable(latex)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.aligns).toEqual(['left', 'center', 'right'])
    expect(result.data.headers).toEqual(['name', 'qty', 'price'])
    expect(result.data.rows[1]).toEqual(['100%', 'a&b', 'x_y'])
  })

  it('渲染 LaTeX 时转义特殊字符并可往返', () => {
    const model = buildModel(['a%', 'b'], [['x&y', 'z$']], ['left', 'right'])
    expect(model.ok).toBe(true)
    if (!model.ok) return
    const rendered = renderTable(model.data, 'latex')
    expect(rendered).toContain('a\\%')
    expect(rendered).toContain('x\\&y')
    expect(rendered).toContain('z\\$')
    expect(rendered).toContain('\\begin{tabular}{lr}')
    const back = parseLatexTable(rendered)
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.rows).toEqual(model.data.rows)
  })

  it('缺少 tabular 环境报错', () => {
    expect(parseLatexTable('no latex here').ok).toBe(false)
  })
})

describe('统一入口与五格式枢纽', () => {
  it('同一中间表可渲染为全部五种目标格式', () => {
    const parsed = parseTable(SAMPLE_MD, 'markdown')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const csv = renderTable(parsed.data, 'csv')
    const tsv = renderTable(parsed.data, 'tsv')
    const json = renderTable(parsed.data, 'json')
    const html = renderTable(parsed.data, 'html')
    const latex = renderTable(parsed.data, 'latex')
    expect(csv.startsWith('name,qty,price')).toBe(true)
    expect(tsv.split('\n')[0]).toBe('name\tqty\tprice')
    expect(json).toContain('"name": "apple"')
    expect(html).toContain('<table>')
    expect(latex).toContain('\\begin{tabular}')
  })

  it('空单元格在各格式中保留', () => {
    const model = buildModel(['a', 'b'], [['', 'x']])
    expect(model.ok).toBe(true)
    if (!model.ok) return
    const csv = renderTable(model.data, 'csv')
    expect(csv.split('\n')[1]).toBe(',x')
    const md = renderTable(model.data, 'markdown')
    expect(md).toContain('|  | x |')
  })

  it('不规则行被补齐为等宽', () => {
    const result = parseDelimitedTable('a,b,c\n1,2', ',')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.rows[0]).toEqual(['1', '2', ''])
  })

  it('默认样例可解析，转义管道符保留为单元格内容', () => {
    const result = parseTable(DEFAULT_MARKDOWN, 'markdown')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.headers).toHaveLength(3)
    expect(result.data.rows[0]![0]).toBe('苹果 | 红富士')
    const csv = renderTable(result.data, 'csv')
    // CSV 以逗号分隔，管道符不是特殊字符，无需引号包裹
    expect(csv).toContain('苹果 | 红富士,12,5.50')
    // Markdown 往返仍保留转义管道符
    expect(renderTable(result.data, 'markdown')).toContain('苹果 \\| 红富士')
  })
})
