'use client'

import React from 'react'
import { Alert, Button, Card, Space, Table, Tag, message } from 'antd'
import type { TableColumnsType } from 'antd'
import {
  ClearOutlined,
  CopyOutlined,
  FileSearchOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import type { ToolComponentProps } from '../loaders'
import {
  buildSampleSqliteHeader,
  parseSqliteHeader,
  SQLITE_HEADER_SIZE,
  type SqliteHeaderField,
  type SqliteHeaderFieldGroup,
  type SqliteHeaderResult,
} from './utils/sqliteHeader'
import styles from './index.module.css'

interface SourceState {
  name: string
  fileSize?: number
  bytesRead: number
  demo: boolean
}

const GROUP_META: Array<{
  key: SqliteHeaderFieldGroup
  title: string
  description: string
}> = [
  {
    key: 'basic',
    title: '基础信息',
    description: '文件签名、页大小、日志模式与 B-tree 载荷参数',
  },
  {
    key: 'schema',
    title: '模式、存储与编码',
    description: '数据库规模、空闲页、schema、缓存、文本编码与 vacuum',
  },
  {
    key: 'version',
    title: '版本与计数',
    description: '变更计数、用户版本、应用 ID 与 SQLite 版本信息',
  },
]

const HEX_KEYS = new Set(['applicationId'])

function formatValue(record: SqliteHeaderField): React.ReactNode {
  const value = record.value
  if (record.key === 'magic') {
    return <code className={styles.mono}>{JSON.stringify(value)}</code>
  }

  const numericValue = typeof value === 'number' ? value : Number.NaN
  const hex = HEX_KEYS.has(record.key)
    ? `0x${(numericValue >>> 0).toString(16).toUpperCase().padStart(8, '0')}`
    : null

  return (
    <Space size={6} wrap>
      <span className={styles.mono}>{String(value)}</span>
      {record.rawValue !== undefined && (
        <Tag className={styles.rawTag}>原始值 {String(record.rawValue)}</Tag>
      )}
      {hex && <span className={styles.hexValue}>{hex}</span>}
    </Space>
  )
}

const columns: TableColumnsType<SqliteHeaderField> = [
  {
    title: '字段',
    dataIndex: 'label',
    key: 'label',
    width: 190,
    render: (label: string, record) => (
      <div className={styles.fieldName}>
        <span>{label}</span>
        <code>{record.key}</code>
      </div>
    ),
  },
  {
    title: '偏移（字节）',
    key: 'offset',
    width: 120,
    render: (_, record) => (
      <span className={styles.offset}>
        {record.offset}–{record.offset + record.length - 1}
        <span className={styles.length}>（{record.length} B）</span>
      </span>
    ),
  },
  {
    title: '原值 / 当前值',
    key: 'value',
    width: 230,
    render: (_, record) => formatValue(record),
  },
  {
    title: '含义',
    dataIndex: 'meaning',
    key: 'meaning',
    render: (meaning: string) => <span className={styles.meaning}>{meaning}</span>,
  },
]

/**
 * SQLite 文件头查看器：仅通过 file.slice(0, 100).arrayBuffer() 读取头部，
 * 不上传文件，也不读取后续 B-tree、表、索引或记录。
 */
const SqliteHeaderParser: React.FC<ToolComponentProps> = (_props) => {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [bytes, setBytes] = React.useState<Uint8Array | null>(() => buildSampleSqliteHeader())
  const [source, setSource] = React.useState<SourceState | null>({
    name: '内置演示头（不是数据库文件）',
    bytesRead: SQLITE_HEADER_SIZE,
    demo: true,
  })
  const [readError, setReadError] = React.useState<string | null>(null)
  const [reading, setReading] = React.useState(false)

  const parsed = React.useMemo<{
    result: SqliteHeaderResult | null
    error: string | null
  }>(() => {
    if (!bytes) return { result: null, error: null }
    try {
      return { result: parseSqliteHeader(bytes), error: null }
    } catch (caught) {
      return {
        result: null,
        error: caught instanceof Error ? caught.message : 'SQLite 头部解析失败',
      }
    }
  }, [bytes])

  const readHeader = async (file: File): Promise<void> => {
    setReading(true)
    setReadError(null)
    try {
      // 关键隐私与性能边界：只请求前 100 字节，不调用 file.arrayBuffer()。
      const headerBuffer = await file.slice(0, 100).arrayBuffer()
      const headerBytes = new Uint8Array(headerBuffer)
      setBytes(headerBytes)
      setSource({
        name: file.name,
        fileSize: file.size,
        bytesRead: headerBytes.length,
        demo: false,
      })
    } catch {
      setBytes(null)
      setSource(null)
      setReadError('读取文件前 100 字节失败，请重新选择文件后重试。')
    } finally {
      setReading(false)
    }
  }

  const loadSample = (): void => {
    setReadError(null)
    setBytes(buildSampleSqliteHeader())
    setSource({
      name: '内置演示头（不是数据库文件）',
      bytesRead: SQLITE_HEADER_SIZE,
      demo: true,
    })
  }

  const clear = (): void => {
    setReadError(null)
    setBytes(null)
    setSource(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const copyFieldsJson = async (): Promise<void> => {
    if (!parsed.result) return
    const payload = {
      source: source?.name ?? null,
      headerBytesRead: source?.bytesRead ?? SQLITE_HEADER_SIZE,
      fields: parsed.result.fields,
      warnings: parsed.result.warnings,
    }
    try {
      await copyToClipboard(JSON.stringify(payload, null, 2))
      message.success('字段 JSON 已复制')
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限')
    }
  }

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div className={styles.privacyLine}>
            <Tag color="blue">只读前 100 字节</Tag>
            <span className={styles.muted}>文件在本机处理，绝不上传，也不会读取整库</span>
          </div>

          <div className={styles.toolbar}>
            <Space wrap>
              <Button
                type="primary"
                icon={<UploadOutlined />}
                loading={reading}
                onClick={() => inputRef.current?.click()}
              >
                {source && !source.demo
                  ? '重新选择数据库文件'
                  : '选择 .db / .sqlite / .sqlite3 文件'}
              </Button>
              <Button icon={<FileSearchOutlined />} onClick={loadSample}>
                载入演示头
              </Button>
              <Button
                icon={<ClearOutlined />}
                onClick={clear}
                disabled={!source && !bytes && !readError}
              >
                清空
              </Button>
            </Space>
            <Button
              icon={<CopyOutlined />}
              onClick={() => void copyFieldsJson()}
              disabled={!parsed.result}
            >
              复制字段 JSON
            </Button>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".db,.sqlite,.sqlite3"
            className={styles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void readHeader(file)
              event.target.value = ''
            }}
          />

          {source && (
            <div className={styles.sourceBar}>
              <div className={styles.sourceText}>
                {source.demo ? <Tag color="orange">演示</Tag> : <Tag color="green">本地文件</Tag>}
                <span className={styles.fileName}>{source.name}</span>
              </div>
              <span className={styles.muted}>
                {source.fileSize !== undefined && (
                  <>完整文件 {source.fileSize.toLocaleString()} 字节 · </>
                )}
                实际仅读取 {source.bytesRead} / {SQLITE_HEADER_SIZE} 字节
              </span>
            </div>
          )}

          {readError && (
            <Alert type="error" showIcon message="文件读取失败" description={readError} />
          )}
          {parsed.error && (
            <Alert
              type="error"
              showIcon
              message="无法解析 SQLite 头部"
              description={parsed.error}
            />
          )}

          {parsed.result && (
            <div className={styles.results}>
              {parsed.result.warnings.length > 0 && (
                <Alert
                  type="warning"
                  showIcon
                  message={`头部告警（${parsed.result.warnings.length} 条）`}
                  description={
                    <ul className={styles.warningList}>
                      {parsed.result.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  }
                />
              )}

              {GROUP_META.map((group) => {
                const groupFields = parsed.result!.fields.filter(
                  (field) => field.group === group.key,
                )
                return (
                  <section key={group.key} className={styles.group}>
                    <div className={styles.groupHeading}>
                      <h3>{group.title}</h3>
                      <span>{group.description}</span>
                    </div>
                    <Table<SqliteHeaderField>
                      className={styles.fieldTable}
                      size="small"
                      rowKey="key"
                      columns={columns}
                      dataSource={groupFields}
                      pagination={false}
                      scroll={{ x: 760 }}
                    />
                  </section>
                )
              })}
            </div>
          )}

          {!source && !readError && !parsed.error && (
            <div className={styles.emptyState}>
              <ReloadOutlined />
              <span>请选择数据库文件，或载入内置 100 字节演示头。</span>
            </div>
          )}
        </Space>
      </Card>

      <Alert
        type="info"
        showIcon
        message="解析边界与安全说明"
        description={
          <div className={styles.hint}>
            <p>
              本工具只解释偏移 0–99 的 database
              header。不会读取文件其余部分，因此不解析任何表、索引、视图或记录， 也不会核对
              B-tree、页内容、 freelist、schema SQL、校验和或实际文件长度，不能据此验证整库完整性。
            </p>
            <p>
              文件不足 100 字节或 magic 不符会直接报错；pageSize、textEncoding、schemaFormat
              异常仅给出警告并继续展示其他字段。pageSize 原始值 1 按 SQLite 规范表示 65536 字节。
            </p>
            <p>
              内置演示头是手工构造的 100 字节样本，仅用于展示字段，
              <strong>不是完整数据库</strong>， 不能由 SQLite 打开或用于查询。
            </p>
          </div>
        }
      />
    </div>
  )
}

export default SqliteHeaderParser
