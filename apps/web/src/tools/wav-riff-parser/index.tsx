'use client'

import React from 'react'
import type { ToolComponentProps } from '../loaders'
import { Alert, Button, Card, Empty, Space, Table, Tag, Tooltip } from 'antd'
import {
  ClearOutlined,
  AudioOutlined,
  FileOutlined,
  PlayCircleOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import { cn } from '@/lib/utils'
import { parseWav, createSampleWav, type ParseWavResult, type WavChunk } from './utils/wav'
import styles from './index.module.css'

interface LoadedWav {
  name: string
  size: number
  demo: boolean
  result: ParseWavResult
}

interface FmtFieldRow {
  key: string
  field: string
  value: React.ReactNode
  note: string
}

function formatDuration(seconds: number): string {
  if (seconds === 0) return '0 s'
  if (seconds < 0.001) return `${seconds.toExponential(3)} s`
  if (seconds < 60) return `${seconds.toFixed(3)} s`
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds - minutes * 60
  return `${minutes} 分 ${remaining.toFixed(3)} 秒`
}

function formatBytes(value: number): string {
  return `${value.toLocaleString()} B`
}

const WavRiffParser: React.FC<ToolComponentProps> = (_props) => {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [readError, setReadError] = React.useState<string | null>(null)
  const [loaded, setLoaded] = React.useState<LoadedWav | null>(null)

  const loadBytes = React.useCallback((name: string, bytes: Uint8Array, demo = false) => {
    setLoaded({ name, size: bytes.byteLength, demo, result: parseWav(bytes) })
    setReadError(null)
  }, [])

  const handleFile = React.useCallback(
    async (file: File) => {
      setLoading(true)
      setReadError(null)
      try {
        const buffer = await file.arrayBuffer()
        loadBytes(file.name, new Uint8Array(buffer))
      } catch {
        setReadError('文件读取失败，请确认文件可访问后重试。')
      } finally {
        setLoading(false)
      }
    },
    [loadBytes],
  )

  const clear = (): void => {
    setLoaded(null)
    setReadError(null)
    setIsDragging(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  const result = loaded?.result ?? null
  const fmt = result?.fmt ?? null
  const data = result?.data ?? null
  const allWarnings = result
    ? [...result.warnings, ...result.chunks.flatMap((chunk) => chunk.warnings)]
    : []

  const summary = result
    ? [
        {
          label: '音频格式',
          value: fmt?.formatTagName ?? '未解析',
          mono: false,
        },
        { label: '声道', value: fmt ? `${fmt.channels} ch` : '—', mono: true },
        { label: '采样率', value: fmt ? `${fmt.sampleRate.toLocaleString()} Hz` : '—', mono: true },
        { label: '位深', value: fmt ? `${fmt.bitsPerSample} bit` : '—', mono: true },
        {
          label: '时长（按 data 声明大小）',
          value: result.duration === null ? '—' : formatDuration(result.duration),
          mono: true,
        },
        {
          label: 'data 字节数',
          value: data ? formatBytes(data.declaredSize) : '—',
          mono: true,
        },
      ]
    : []

  const fmtRows: FmtFieldRow[] = fmt
    ? [
        {
          key: 'formatTag',
          field: 'formatTag',
          value: (
            <span className={styles.mono}>
              0x{fmt.formatTag.toString(16).padStart(4, '0').toUpperCase()}
            </span>
          ),
          note: fmt.formatTagName,
        },
        {
          key: 'channels',
          field: 'channels',
          value: <span className={styles.mono}>{fmt.channels}</span>,
          note: '声道数',
        },
        {
          key: 'sampleRate',
          field: 'sampleRate',
          value: <span className={styles.mono}>{fmt.sampleRate.toLocaleString()} Hz</span>,
          note: '采样率',
        },
        {
          key: 'byteRate',
          field: 'byteRate',
          value: <span className={styles.mono}>{fmt.byteRate.toLocaleString()} B/s</span>,
          note: '平均字节率',
        },
        {
          key: 'blockAlign',
          field: 'blockAlign',
          value: <span className={styles.mono}>{fmt.blockAlign} B</span>,
          note: '每个采样帧的块对齐大小',
        },
        {
          key: 'bitsPerSample',
          field: 'bitsPerSample',
          value: <span className={styles.mono}>{fmt.bitsPerSample} bit</span>,
          note: '每个采样的位数',
        },
      ]
    : []

  const chunkColumns = [
    {
      title: '#',
      dataIndex: 'index',
      width: 52,
      render: (value: number) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: 'Chunk ID',
      dataIndex: 'id',
      width: 112,
      render: (value: string) => (
        <Tooltip title={`原始 ID：${JSON.stringify(value)}`}>
          <Tag
            className={styles.chunkId}
            color={value === 'fmt ' ? 'blue' : value === 'data' ? 'green' : 'default'}
          >
            {value.trim() || '(空白)'}
          </Tag>
        </Tooltip>
      ),
    },
    {
      title: 'chunk 偏移',
      dataIndex: 'offset',
      width: 104,
      render: (value: number) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: '声明大小',
      dataIndex: 'declaredSize',
      width: 112,
      render: (value: number) => <span className={styles.mono}>{value.toLocaleString()}</span>,
    },
    {
      title: '数据区偏移',
      dataIndex: 'dataOffset',
      width: 116,
      render: (value: number) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: '实际可用 / 数据结束',
      key: 'available',
      width: 164,
      render: (_: unknown, record: WavChunk) => (
        <span className={cn(styles.mono, record.truncated && styles.badNumber)}>
          {record.availableSize.toLocaleString()} / {record.dataEnd.toLocaleString()}
        </span>
      ),
    },
    {
      title: 'Padding',
      key: 'padding',
      width: 132,
      render: (_: unknown, record: WavChunk) => {
        if (record.declaredPadding === 0) return <span className={styles.muted}>无（偶数）</span>
        if (record.availablePadding === 0) return <Tag color="red">pad 缺失</Tag>
        return (
          <span className={styles.mono}>
            偏移 {record.paddingOffset}
            <span className={styles.muted}>
              {' '}
              · 0x{record.paddingByte?.toString(16).padStart(2, '0')}
            </span>
          </span>
        )
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 230,
      render: (_: unknown, record: WavChunk) => (
        <Space direction="vertical" size={4}>
          <Space size={4} wrap>
            {record.truncated || record.paddingTruncated ? (
              <Tag color="red">截断</Tag>
            ) : (
              <Tag color="green">完整</Tag>
            )}
            {record.outsideRiff ? <Tag color="orange">超出 RIFF</Tag> : null}
            {record.id !== 'fmt ' && record.id !== 'data' ? (
              <span className={styles.muted}>仅跳过容器</span>
            ) : null}
          </Space>
          {record.warnings.map((warning) => (
            <span key={warning} className={styles.chunkWarning}>
              {warning}
            </span>
          ))}
        </Space>
      ),
    },
  ]

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">本地只读解析 · 不上传文件 · 不解码或播放音频</Tag>

          <div className={styles.actions}>
            <Button
              icon={<UploadOutlined />}
              onClick={() => inputRef.current?.click()}
              loading={loading}
            >
              选择 WAV 文件
            </Button>
            <Button
              icon={<PlayCircleOutlined />}
              onClick={() => loadBytes('sample-44byte.wav', createSampleWav(), true)}
            >
              载入演示文件
            </Button>
            <Button icon={<ClearOutlined />} onClick={clear} disabled={!loaded && !readError}>
              清空
            </Button>
          </div>

          <button
            type="button"
            className={isDragging ? styles.dropzoneActive : styles.dropzone}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setIsDragging(false)
              const file = event.dataTransfer.files[0]
              if (file) void handleFile(file)
            }}
          >
            <AudioOutlined className={styles.dropIcon} />
            <span>{loading ? '正在读取文件……' : '点击选择，或将 .wav / .wave 文件拖到此处'}</span>
            <span className={styles.dropHint}>仅读取 ArrayBuffer，不会修改原文件</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".wav,.wave,audio/wav"
            className={styles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void handleFile(file)
              event.target.value = ''
            }}
          />

          {readError ? <Alert type="error" showIcon message={readError} /> : null}

          {loaded && result ? (
            <>
              <div className={styles.fileBar}>
                <FileOutlined />
                <span className={styles.fileName}>{loaded.name}</span>
                <span className={styles.mono}>{loaded.size.toLocaleString()} 字节</span>
                {loaded.demo ? <Tag>内置演示</Tag> : null}
              </div>

              {result.riffEnd !== null ? (
                <div className={styles.riffMeta}>
                  RIFF 声明大小{' '}
                  <span className={styles.mono}>{result.riffSize?.toLocaleString()}</span> 字节，
                  声明结束偏移{' '}
                  <span className={styles.mono}>{result.riffEnd.toLocaleString()}</span>
                </div>
              ) : null}

              {result.errors.map((error) => (
                <Alert key={error} type="error" showIcon message={error} />
              ))}
              {allWarnings.map((warning) => (
                <Alert key={warning} type="warning" showIcon message={warning} />
              ))}

              {result.chunks.length > 0 ? (
                <>
                  <div className={styles.summaryGrid}>
                    {summary.map((item) => (
                      <div key={item.label} className={styles.summaryCell}>
                        <span className={styles.summaryLabel}>{item.label}</span>
                        <span className={cn(styles.summaryValue, item.mono && styles.mono)}>
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <Card type="inner" size="small" title="fmt 基础字段（前 16 字节）">
                    {fmt ? (
                      <Table<FmtFieldRow>
                        size="small"
                        rowKey="key"
                        pagination={false}
                        columns={[
                          {
                            title: '字段',
                            dataIndex: 'field',
                            width: 170,
                            render: (value: string) => <span className={styles.mono}>{value}</span>,
                          },
                          { title: '值', dataIndex: 'value', width: 230 },
                          { title: '说明', dataIndex: 'note', className: styles.muted },
                        ]}
                        dataSource={fmtRows}
                      />
                    ) : (
                      <span className={styles.muted}>
                        没有可完整读取的至少 16 字节 fmt 基础字段。
                      </span>
                    )}
                    {fmt?.formatTag === 0xfffe ? (
                      <p className={styles.hint}>
                        Extensible 仅显示格式标签，不展开 cbSize、有效位数、声道掩码与 SubFormat
                        扩展。
                      </p>
                    ) : null}
                  </Card>

                  <Card
                    type="inner"
                    size="small"
                    title={`Chunk 列表（${result.chunks.length} 个）`}
                  >
                    <Table<WavChunk>
                      size="small"
                      rowKey="index"
                      columns={chunkColumns}
                      dataSource={result.chunks}
                      pagination={
                        result.chunks.length > 50 ? { pageSize: 50, showSizeChanger: false } : false
                      }
                      scroll={{ x: 1120 }}
                    />
                  </Card>
                </>
              ) : result.errors.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="RIFF 中没有可解析的 chunk"
                />
              ) : null}
            </>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="选择文件或载入演示后，在此查看 WAV 结构"
            />
          )}

          <Alert
            type="info"
            showIcon
            message="解析范围"
            description="支持 RIFF/WAVE 的 fmt、data 与任意其他 chunk 边界；LIST、fact、JUNK 等不深入解码。RIFX/RF64 不支持，也不提供音频解码、播放或导出。data 截断时，时长仍按声明大小计算，可能大于实际数据对应的时长。"
          />
        </Space>
      </Card>
    </div>
  )
}

export default WavRiffParser
