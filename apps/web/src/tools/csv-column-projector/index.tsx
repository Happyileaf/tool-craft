'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Space,
  Switch,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd'
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  HolderOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import type { ToolComponentProps } from '../loaders'
import { copyToClipboard } from '@/lib/utils'
import { DEFAULT_PROFILE_LIMITS } from '../csv-profile/utils/profile'
import {
  COLUMN_PAGE_SIZE,
  DEFAULT_SAMPLE_INPUT,
  MAX_RENDERED_WARNINGS,
  PREVIEW_ROW_LIMIT,
} from './constants'
import { resolveCsvColumns, type CsvColumn } from './utils/csv'
import type { ProjectionPreview, ProjectionResponse } from './projector.worker'
import styles from './index.module.css'

const PREVIEW_COLUMN_LIMIT = 30

function downloadCsv(content: string, sourceName: string) {
  const baseName = sourceName.replace(/\.csv$/i, '') || 'data'
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${baseName}-projected.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function pageCount(total: number, pageSize: number) {
  return Math.max(1, Math.ceil(total / pageSize))
}

export default function CsvColumnProjector({ defaultInput }: ToolComponentProps) {
  const [text, setText] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT)
  const [sourceName, setSourceName] = useState('data.csv')
  const [strict, setStrict] = useState(true)
  const [references, setReferences] = useState<number[] | null>(null)
  const [availableColumns, setAvailableColumns] = useState<CsvColumn[]>([])
  const [result, setResult] = useState<ProjectionPreview | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [quickReference, setQuickReference] = useState('')
  const [search, setSearch] = useState('')
  const [searchPage, setSearchPage] = useState(0)
  const [orderPage, setOrderPage] = useState(0)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const requestIdRef = useRef(0)
  const requestTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    if (requestTimerRef.current !== null) {
      window.clearTimeout(requestTimerRef.current)
    }
    workerRef.current?.terminate()
    workerRef.current = null

    if (!text.trim()) {
      setPending(false)
      setResult(null)
      setAvailableColumns([])
      setError('')
      return undefined
    }

    if (references !== null && references.length === 0) {
      setPending(false)
      setResult(null)
      setError('')
      return undefined
    }

    setError('')
    setPending(true)
    requestTimerRef.current = window.setTimeout(() => {
      const worker = new Worker(new URL('./projector.worker.ts', import.meta.url), {
        type: 'module',
      })
      workerRef.current = worker
      worker.onmessage = (event: MessageEvent<ProjectionResponse>) => {
        if (requestId !== requestIdRef.current) return
        setPending(false)
        if (!event.data.ok) {
          setError(event.data.error)
          setResult(null)
          return
        }

        const nextResult = event.data.result
        setError('')
        setResult(nextResult)
        setAvailableColumns(
          nextResult.sourceHeaders.map((name, index) => ({
            name,
            index,
            number: index + 1,
          })),
        )
      }
      worker.onerror = () => {
        if (requestId !== requestIdRef.current) return
        setPending(false)
        setError('后台处理失败，请缩小文件后重试')
        setResult(null)
      }
      worker.postMessage({
        text,
        options: {
          columns: references === null ? undefined : references,
          strict,
          source: sourceName,
          previewRows: PREVIEW_ROW_LIMIT,
        },
      })
    }, 220)

    return () => {
      if (requestTimerRef.current !== null) {
        window.clearTimeout(requestTimerRef.current)
        requestTimerRef.current = null
      }
      workerRef.current?.terminate()
      workerRef.current = null
    }
  }, [text, strict, references, sourceName])

  useEffect(
    () => () => {
      requestIdRef.current += 1
      workerRef.current?.terminate()
    },
    [],
  )

  const selectedColumns = useMemo(() => {
    if (references === null) return availableColumns
    const byIndex = new Map(availableColumns.map((column) => [column.index, column]))
    return references
      .map((index) => byIndex.get(index))
      .filter((column): column is CsvColumn => Boolean(column))
  }, [availableColumns, references])
  const selectedIndexes = useMemo(
    () => new Set(selectedColumns.map((column) => column.index)),
    [selectedColumns],
  )

  const filteredColumns = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('zh-CN')
    if (!keyword) return availableColumns
    return availableColumns.filter(
      (column) =>
        column.name.toLocaleLowerCase('zh-CN').includes(keyword) ||
        String(column.number) === keyword,
    )
  }, [availableColumns, search])

  const searchPageCount = pageCount(filteredColumns.length, COLUMN_PAGE_SIZE)
  const safeSearchPage = Math.min(searchPage, searchPageCount - 1)
  const visibleColumns = filteredColumns.slice(
    safeSearchPage * COLUMN_PAGE_SIZE,
    (safeSearchPage + 1) * COLUMN_PAGE_SIZE,
  )
  const orderPageCount = pageCount(selectedColumns.length, COLUMN_PAGE_SIZE)
  const safeOrderPage = Math.min(orderPage, orderPageCount - 1)
  const orderStart = safeOrderPage * COLUMN_PAGE_SIZE
  const visibleSelectedColumns = selectedColumns.slice(orderStart, orderStart + COLUMN_PAGE_SIZE)

  const handleTextChange = (value: string) => {
    setText(value)
    setReferences(null)
    setResult(null)
    setAvailableColumns([])
    setError('')
    setSearchPage(0)
    setOrderPage(0)
  }

  const handleLoadSample = () => {
    setSourceName('sample.csv')
    handleTextChange(DEFAULT_SAMPLE_INPUT)
  }

  const handleClear = () => {
    setSourceName('data.csv')
    handleTextChange('')
  }

  const handleUpload = (file: File) => {
    setSourceName(file.name)
    const reader = new FileReader()
    reader.onload = () => {
      handleTextChange(typeof reader.result === 'string' ? reader.result : '')
    }
    reader.onerror = () => message.error('文件读取失败，请重试')
    reader.readAsText(file, 'UTF-8')
  }

  const toggleColumn = (index: number) => {
    const current =
      references === null ? availableColumns.map((column) => column.index) : references
    setReferences(
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index],
    )
  }

  const selectAll = () => {
    setReferences(availableColumns.map((column) => column.index))
  }

  const clearSelection = () => {
    setReferences([])
    setResult(null)
    setError('')
  }

  const moveColumn = (index: number, direction: -1 | 1) => {
    const current =
      references === null ? availableColumns.map((column) => column.index) : references
    const target = index + direction
    if (target < 0 || target >= current.length) return
    const next = [...current]
    ;[next[index], next[target]] = [next[target]!, next[index]!]
    setReferences(next)
  }

  const dropColumn = (targetIndex: number) => {
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null)
      return
    }
    const current =
      references === null ? availableColumns.map((column) => column.index) : references
    const next = [...current]
    const [moved] = next.splice(draggedIndex, 1)
    if (moved !== undefined) next.splice(targetIndex, 0, moved)
    setReferences(next)
    setDraggedIndex(null)
  }

  const addQuickReference = () => {
    if (availableColumns.length === 0) {
      message.warning('请先输入并解析包含表头的 CSV')
      return
    }
    try {
      const [column] = resolveCsvColumns(
        availableColumns.map((item) => item.name),
        [quickReference],
      )
      if (!column) return
      const current = references === null ? availableColumns.map((item) => item.index) : references
      if (current.includes(column.index)) {
        message.info(`「${column.name}」已在保留列表中`)
        return
      }
      setReferences([...current, column.index])
      setQuickReference('')
    } catch (caught) {
      message.error(caught instanceof Error ? caught.message : '无法识别该列')
    }
  }

  const handleCopy = async () => {
    if (!result?.content || pending) return
    try {
      await copyToClipboard(result.content)
      message.success('已复制完整 CSV')
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限')
    }
  }

  const handleDownload = () => {
    if (!result?.content || pending) return
    downloadCsv(result.content, sourceName)
  }

  const displayedHeaders = result?.columns.slice(0, PREVIEW_COLUMN_LIMIT) ?? []
  const displayedRows = result?.previewRows ?? []
  const maxInputCharacters = DEFAULT_PROFILE_LIMITS.maxCharacters
  const emptySelection = references !== null && references.length === 0

  return (
    <div className={styles.container}>
      <Card>
        <div className={styles.toolbar}>
          <div>
            <div className={styles.title}>CSV 列选择与顺序重排</div>
            <div className={styles.subtitle}>
              保留需要的列并按新顺序输出；支持引号内逗号、双引号、CRLF
              与字段内换行。本地处理，不上传数据。
            </div>
          </div>
          <Space wrap>
            <Upload
              accept=".csv,.txt,text/csv,text/plain"
              showUploadList={false}
              beforeUpload={(file) => {
                handleUpload(file)
                return false
              }}
            >
              <Button icon={<UploadOutlined />}>上传 CSV</Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={handleClear}>
              清空
            </Button>
          </Space>
        </div>

        <div className={styles.inputHeader}>
          <span className={styles.sectionTitle}>1. 输入 CSV · {sourceName}</span>
          <span className={text.length > maxInputCharacters ? styles.counterError : styles.counter}>
            {text.length.toLocaleString('zh-CN')} / {maxInputCharacters.toLocaleString('zh-CN')}{' '}
            字符
          </span>
        </div>
        <Input.TextArea
          className={styles.textArea}
          value={text}
          onChange={(event) => handleTextChange(event.target.value)}
          placeholder={'首行必须是表头，例如：\n姓名,部门,邮箱\n张三,研发部,zhangsan@example.com'}
          spellCheck={false}
          aria-label="待处理 CSV"
        />
        <div className={styles.validationRow}>
          <Space size={8}>
            <Switch size="small" checked={strict} onChange={setStrict} aria-label="严格列数校验" />
            <span>严格校验列数（关闭后跳过异常行，并在下方列出 warning）</span>
          </Space>
          <span>默认输出 CRLF，并保留源文件 BOM；字段内容不做类型转换。</span>
        </div>
      </Card>

      {error && <Alert type="error" showIcon message="无法处理当前 CSV" description={error} />}

      {emptySelection && (
        <Alert
          type="warning"
          showIcon
          message="尚未选择任何保留列"
          description="请至少勾选一列；空列集合不能形成有效 CSV，复制和下载暂不可用。"
        />
      )}

      <Card
        title="2. 选择并排序输出列"
        extra={
          <Space wrap>
            <Button size="small" onClick={selectAll} disabled={availableColumns.length === 0}>
              全选
            </Button>
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={clearSelection}
              disabled={availableColumns.length === 0}
            >
              清空选择
            </Button>
          </Space>
        }
      >
        <div className={styles.columnGrid}>
          <section className={styles.columnPanel}>
            <div className={styles.panelTitle}>原始列（名称 / 序号）</div>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="搜索表头或原始序号，如 3"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setSearchPage(0)
              }}
            />
            <div className={styles.quickAdd}>
              <Input
                size="small"
                value={quickReference}
                onChange={(event) => setQuickReference(event.target.value)}
                onPressEnter={addQuickReference}
                placeholder="输入完整表头名称或序号后添加"
                aria-label="按表头名称或序号添加列"
              />
              <Button size="small" icon={<PlusOutlined />} onClick={addQuickReference}>
                添加
              </Button>
            </div>
            <div className={styles.columnList}>
              {visibleColumns.length > 0 ? (
                visibleColumns.map((column) => {
                  const checked = selectedIndexes.has(column.index)
                  return (
                    <label className={styles.columnOption} key={column.index}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleColumn(column.index)}
                      />
                      <Tag bordered={false}>{column.number}</Tag>
                      <span title={column.name}>{column.name || '（空表头）'}</span>
                    </label>
                  )
                })
              ) : (
                <span className={styles.muted}>
                  {availableColumns.length === 0 ? '等待有效表头…' : '没有匹配的列'}
                </span>
              )}
            </div>
            {filteredColumns.length > COLUMN_PAGE_SIZE && (
              <div className={styles.pagination}>
                <Button
                  size="small"
                  disabled={safeSearchPage === 0}
                  onClick={() => setSearchPage(safeSearchPage - 1)}
                >
                  上一页
                </Button>
                <span>
                  {safeSearchPage + 1} / {searchPageCount} 页 · 共 {filteredColumns.length} 列
                </span>
                <Button
                  size="small"
                  disabled={safeSearchPage >= searchPageCount - 1}
                  onClick={() => setSearchPage(safeSearchPage + 1)}
                >
                  下一页
                </Button>
              </div>
            )}
          </section>

          <section className={styles.columnPanel}>
            <div className={styles.panelTitle}>
              输出顺序
              <span className={styles.orderCount}>{selectedColumns.length} 列</span>
            </div>
            <div className={styles.orderList}>
              {visibleSelectedColumns.length > 0 ? (
                visibleSelectedColumns.map((column) => {
                  const globalIndex = orderStart + visibleSelectedColumns.indexOf(column)
                  return (
                    <div
                      className={`${styles.orderItem} ${draggedIndex === globalIndex ? styles.dragging : ''}`}
                      key={column.index}
                      draggable
                      onDragStart={(event) => {
                        setDraggedIndex(globalIndex)
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', String(globalIndex))
                      }}
                      onDragOver={(event) => {
                        event.preventDefault()
                        event.dataTransfer.dropEffect = 'move'
                      }}
                      onDrop={(event) => {
                        event.preventDefault()
                        dropColumn(globalIndex)
                      }}
                      onDragEnd={() => setDraggedIndex(null)}
                    >
                      <HolderOutlined className={styles.dragHandle} aria-label="拖动排序" />
                      <span className={styles.orderPosition}>{globalIndex + 1}</span>
                      <span className={styles.orderName} title={column.name}>
                        {column.name || '（空表头）'}
                      </span>
                      <Tooltip title="上移">
                        <Button
                          type="text"
                          size="small"
                          icon={<ArrowUpOutlined />}
                          disabled={globalIndex === 0}
                          onClick={() => moveColumn(globalIndex, -1)}
                          aria-label={`上移第 ${globalIndex + 1} 列`}
                        />
                      </Tooltip>
                      <Tooltip title="下移">
                        <Button
                          type="text"
                          size="small"
                          icon={<ArrowDownOutlined />}
                          disabled={globalIndex === selectedColumns.length - 1}
                          onClick={() => moveColumn(globalIndex, 1)}
                          aria-label={`下移第 ${globalIndex + 1} 列`}
                        />
                      </Tooltip>
                      <Tooltip title="移出选择">
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<ClearOutlined />}
                          onClick={() => toggleColumn(column.index)}
                          aria-label={`移除 ${column.name}`}
                        />
                      </Tooltip>
                    </div>
                  )
                })
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={emptySelection ? '请至少选择一列' : '等待有效表头'}
                />
              )}
            </div>
            {selectedColumns.length > COLUMN_PAGE_SIZE && (
              <div className={styles.pagination}>
                <Button
                  size="small"
                  disabled={safeOrderPage === 0}
                  onClick={() => setOrderPage(safeOrderPage - 1)}
                >
                  上一页
                </Button>
                <span>
                  {safeOrderPage + 1} / {orderPageCount} 页
                </span>
                <Button
                  size="small"
                  disabled={safeOrderPage >= orderPageCount - 1}
                  onClick={() => setOrderPage(safeOrderPage + 1)}
                >
                  下一页
                </Button>
              </div>
            )}
            <div className={styles.orderHint}>可拖动整行排序；键盘或触屏可使用上下移动按钮。</div>
          </section>
        </div>
      </Card>

      {result && !error && !emptySelection && (
        <>
          <div className={styles.stats}>
            <Tag color="blue">原始 {result.originalColumnCount} 列</Tag>
            <Tag color="geekblue">输出 {result.outputColumnCount} 列</Tag>
            <Tag>数据行 {result.inputRowCount}</Tag>
            <Tag color={result.skippedRowCount > 0 ? 'orange' : 'green'}>
              保留 {result.outputRowCount} 行
            </Tag>
            {result.skippedRowCount > 0 && (
              <Tag color="orange">跳过异常 {result.skippedRowCount} 行</Tag>
            )}
            {pending && <Tag color="processing">正在更新…</Tag>}
          </div>

          {result.warningCount > 0 && (
            <Alert
              type="warning"
              showIcon
              message={`已跳过 ${result.skippedRowCount} 个列数异常行，未补齐、截断或猜测字段`}
              description={
                <div className={styles.warnings}>
                  {result.warnings.slice(0, MAX_RENDERED_WARNINGS).map((warning, index) => (
                    <div key={`${warning}-${index}`}>{warning}</div>
                  ))}
                  {result.warningCount > MAX_RENDERED_WARNINGS && (
                    <div>其余 {result.warningCount - MAX_RENDERED_WARNINGS} 条异常未逐条显示。</div>
                  )}
                </div>
              }
            />
          )}

          <Card
            title="3. 输出预览"
            extra={
              <Space wrap>
                <Button
                  icon={<CopyOutlined />}
                  onClick={() => void handleCopy()}
                  disabled={pending || !result.content}
                >
                  复制完整 CSV
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={handleDownload}
                  disabled={pending || !result.content}
                >
                  下载 CSV
                </Button>
              </Space>
            }
          >
            <div className={styles.previewHint}>
              预览最多 {PREVIEW_ROW_LIMIT} 行、{PREVIEW_COLUMN_LIMIT}{' '}
              列；复制和下载始终包含全部选中行列。
            </div>
            <div className={styles.tableScroll}>
              <table className={styles.previewTable}>
                <thead>
                  <tr>
                    <th className={styles.rowNumber}>#</th>
                    {displayedHeaders.map((column) => (
                      <th key={column.index} title={`原始第 ${column.number} 列：${column.name}`}>
                        <span className={styles.previewColumnNumber}>{column.number}</span>
                        {column.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {displayedRows.length > 0 ? (
                    displayedRows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        <td className={styles.rowNumber}>{rowIndex + 1}</td>
                        {displayedHeaders.map((column, outputIndex) => (
                          <td key={column.index}>{row[outputIndex] ?? ''}</td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={displayedHeaders.length + 1} className={styles.emptyCell}>
                        表头有效，当前没有数据行；仍可复制或下载仅含表头的 CSV。
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
