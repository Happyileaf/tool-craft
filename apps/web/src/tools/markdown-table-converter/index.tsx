'use client'

import React from 'react'
import { Alert, Button, Card, Input, Select, Space, Table, message } from 'antd'
import { ClearOutlined, CopyOutlined, ReloadOutlined, SwapOutlined } from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import type { ToolComponentProps } from '../loaders'
import { parseTable, renderTable, type TableFormat, type TableModel } from './utils/table'
import { DEFAULT_MARKDOWN, FORMAT_OPTIONS, PLACEHOLDERS } from './constants'
import styles from './index.module.css'

type ResultState = { ok: true; model: TableModel } | { ok: false; error: string }

/**
 * 表格多向转换器：GFM Markdown / CSV / TSV / JSON / HTML / LaTeX 互转，
 * 所有解析与渲染均在浏览器本地完成
 */
const MarkdownTableConverter: React.FC<ToolComponentProps> = () => {
  const [sourceFormat, setSourceFormat] = React.useState<TableFormat>('markdown')
  const [targetFormat, setTargetFormat] = React.useState<TableFormat>('json')
  const [input, setInput] = React.useState<string>(DEFAULT_MARKDOWN)

  const parsed: ResultState = React.useMemo(() => {
    if (input.trim() === '') {
      return { ok: false, error: '输入为空，请粘贴表格内容或载入示例' }
    }
    const result = parseTable(input, sourceFormat)
    if (!result.ok) {
      return { ok: false, error: result.error }
    }
    return { ok: true, model: result.data }
  }, [input, sourceFormat])

  const output = React.useMemo(() => {
    if (!parsed.ok) {
      return ''
    }
    return renderTable(parsed.model, targetFormat)
  }, [parsed, targetFormat])

  const handleSourceChange = (format: TableFormat): void => {
    setSourceFormat(format)
    setInput(format === 'markdown' ? DEFAULT_MARKDOWN : '')
  }

  const swapFormats = (): void => {
    if (!parsed.ok) {
      message.warning('当前输入无法解析，不能用输出内容反向交换')
      return
    }
    const nextSource = targetFormat
    const nextTarget = sourceFormat
    setSourceFormat(nextSource)
    setTargetFormat(nextTarget)
    setInput(output)
  }

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text)
    message.success('已复制')
  }

  const previewColumns = parsed.ok
    ? parsed.model.headers.map((header, index) => ({
        title: header || `列 ${index + 1}`,
        dataIndex: String(index),
        key: String(index),
        align: (parsed.model.aligns[index] === 'none' ? undefined : parsed.model.aligns[index]) as
          'left' | 'center' | 'right' | undefined,
        render: (value: string) => <span className={styles.monoArea}>{value || '—'}</span>,
      }))
    : []

  const previewData = parsed.ok
    ? parsed.model.rows.map((row, rowIndex) => {
        const record: Record<string, string> = { key: String(rowIndex) }
        row.forEach((cell, cellIndex) => {
          record[String(cellIndex)] = cell
        })
        return record
      })
    : []

  return (
    <div className={styles.container}>
      <Card title="表格多向转换器（Markdown / CSV / TSV / JSON / HTML / LaTeX）">
        <Space wrap size="large" align="start">
          <div>
            <span className={styles.label}>来源格式</span>
            <Select
              style={{ width: 200 }}
              options={FORMAT_OPTIONS}
              value={sourceFormat}
              onChange={(value) => handleSourceChange(value as TableFormat)}
            />
          </div>
          <div style={{ paddingTop: 26 }}>
            <Button icon={<SwapOutlined />} onClick={swapFormats}>
              交换（输出变输入）
            </Button>
          </div>
          <div>
            <span className={styles.label}>目标格式</span>
            <Select
              style={{ width: 200 }}
              options={FORMAT_OPTIONS}
              value={targetFormat}
              onChange={(value) => setTargetFormat(value as TableFormat)}
            />
          </div>
        </Space>
      </Card>

      <Card title="输入">
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={9}
          className={styles.monoArea}
          placeholder={PLACEHOLDERS[sourceFormat]}
        />
        <Space wrap style={{ marginTop: 10 }}>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => setInput(sourceFormat === 'markdown' ? DEFAULT_MARKDOWN : '')}
          >
            载入示例
          </Button>
          <Button icon={<ClearOutlined />} onClick={() => setInput('')}>
            清空
          </Button>
        </Space>
      </Card>

      {!parsed.ok ? (
        <Alert type="error" showIcon message="解析失败" description={parsed.error} />
      ) : (
        <>
          <Card
            title={
              <Space>
                <span>
                  转换结果（{FORMAT_OPTIONS.find((option) => option.value === targetFormat)?.label}
                  ）
                </span>
                <Button size="small" icon={<CopyOutlined />} onClick={() => copy(output)}>
                  复制结果
                </Button>
              </Space>
            }
          >
            <Input.TextArea value={output} readOnly rows={10} className={styles.monoArea} />
          </Card>

          <Card
            title={`规范化预览（${parsed.model.rows.length} 行 × ${parsed.model.headers.length} 列）`}
          >
            <div className={styles.previewWrap}>
              <Table
                size="small"
                rowKey="key"
                pagination={false}
                columns={previewColumns}
                dataSource={previewData}
                scroll={{ x: 'max-content' }}
              />
            </div>
          </Card>
        </>
      )}

      <Alert
        type="info"
        showIcon
        message="格式约定"
        description={
          <div className={styles.hint}>
            <p>
              所有格式先解析为统一的「表头 + 数据行 +
              列对齐」中间模型，再渲染为目标格式，因此任意两种格式均可互转； 对齐信息在
              Markdown、HTML 与 LaTeX 之间保留，CSV / TSV / JSON 不含对齐声明。
            </p>
            <p>
              CSV/TSV 遵循 RFC 4180：含分隔符、引号或换行的字段用双引号包裹，内部引号双写； Markdown
              单元格内的管道符写作 <code>\|</code>；LaTeX 的 <code>&amp;</code>、<code>%</code>、
              <code>_</code> 等特殊字符自动转义与反转义。
            </p>
            <p>全部解析与渲染在浏览器本地完成，不发起任何网络请求，也不记录表格内容。</p>
          </div>
        }
      />
    </div>
  )
}

export default MarkdownTableConverter
