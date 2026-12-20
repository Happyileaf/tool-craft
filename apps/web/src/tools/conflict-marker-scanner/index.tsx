'use client'

import React from 'react'
import {
  Alert,
  Button,
  Card,
  Collapse,
  Empty,
  Input,
  Segmented,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import type { ToolComponentProps } from '../loaders'
import {
  BLOCK_STATUS_LABELS,
  MAX_FILE_BYTES,
  MAX_FILE_COUNT,
  MAX_PASTE_CHARACTERS,
  MAX_TOTAL_BYTES,
  SAMPLE_CONFLICT_TEXT,
  SAMPLE_FILE_NAME,
  STATUS_LABELS,
} from './constants'
import {
  buildCsvReport,
  buildJsonReport,
  createFileError,
  getBlockContext,
  scanTextFile,
  splitPhysicalLines,
  summarizeFiles,
} from './utils/parser'
import type {
  ConflictBlock,
  FileScanResult,
  ScanIssue,
  ScanReport,
  SectionPreview,
} from './utils/types'
import styles from './index.module.css'

type InputMode = 'paste' | 'files'

const STATUS_COLORS: Record<FileScanResult['status'], string> = {
  empty: 'default',
  clean: 'green',
  conflict: 'red',
  error: 'volcano',
}

const BLOCK_STATUS_COLORS: Record<ConflictBlock['status'], string> = {
  complete: 'green',
  'missing-separator': 'orange',
  unclosed: 'red',
  'missing-separator-unclosed': 'red',
}

function downloadText(content: string, filename: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function issueColor(issue: ScanIssue): string {
  if (issue.severity === 'error') return 'red'
  if (issue.severity === 'warning') return 'orange'
  return 'gold'
}

function issueLabel(issue: ScanIssue): string {
  if (issue.severity === 'error') return '错误'
  if (issue.severity === 'warning') return '警告'
  return '疑似'
}

function PreviewSection({
  title,
  preview,
  missing,
}: {
  title: string
  preview: SectionPreview | null
  missing?: string
}) {
  if (!preview) {
    return (
      <div className={styles.sectionBlock}>
        <div className={styles.sectionTitle}>{title}</div>
        <div className={styles.muted}>{missing ?? '无内容'}</div>
      </div>
    )
  }

  const firstEdge = preview.lines.slice(0, 3)
  const lastEdge = preview.lines.slice(3)
  return (
    <div className={styles.sectionBlock}>
      <div className={styles.sectionTitle}>
        {title}
        <span className={styles.muted}>
          {preview.startLine === null ? '空区段' : `第 ${preview.startLine}–${preview.endLine} 行`}
          ，共 {preview.lineCount} 行
        </span>
      </div>
      {preview.lines.length === 0 ? (
        <div className={styles.muted}>标记之间没有内容</div>
      ) : (
        <div className={styles.lineList}>
          {firstEdge.map((line) => (
            <CodeLine key={line.line} number={line.line} text={line.text} />
          ))}
          {preview.omittedLines > 0 ? (
            <div className={styles.omitted}>… 省略 {preview.omittedLines} 行 …</div>
          ) : null}
          {lastEdge.map((line) => (
            <CodeLine key={line.line} number={line.line} text={line.text} />
          ))}
        </div>
      )}
    </div>
  )
}

function CodeLine({
  number,
  text,
  kind = 'content',
}: {
  number: number
  text: string
  kind?: 'context' | 'marker' | 'content'
}) {
  const visibleText = number === 1 ? text.replace(/^\uFEFF/, '') : text
  return (
    <div className={`${styles.codeLine} ${kind === 'marker' ? styles.markerLine : ''}`}>
      <span className={styles.lineNumber}>{number}</span>
      <span className={styles.codeText}>{visibleText || ' '}</span>
    </div>
  )
}

function BlockDetails({ file, block, text }: { file: FileScanResult; block: ConflictBlock; text?: string }) {
  if (!text) {
    return <Typography.Text type="secondary">原文不可用，仅显示标记范围和诊断。</Typography.Text>
  }

  const sourceLines = splitPhysicalLines(text)
  const lineAt = (line: number): string => sourceLines[line - 1] ?? ''
  const context = getBlockContext(text, block)
  return (
    <div className={styles.blockDetails}>
      {context.before.map((line) => (
        <CodeLine key={`before-${line.line}`} number={line.line} text={line.text} kind="context" />
      ))}
      <CodeLine number={block.startLine} text={lineAt(block.startLine)} kind="marker" />
      <PreviewSection
        title="ours / 开始与分隔之间"
        preview={block.ours}
        missing="无法划分 ours 区段"
      />
      {block.separatorLine !== null ? (
        <CodeLine number={block.separatorLine} text={lineAt(block.separatorLine)} kind="marker" />
      ) : null}
      {block.separatorLine !== null ? (
        <PreviewSection
          title="theirs / 分隔与结束之间"
          preview={block.theirs}
          missing="缺少分隔符，无法划分 theirs"
        />
      ) : null}
      {block.endLine !== null ? (
        <CodeLine number={block.endLine} text={lineAt(block.endLine)} kind="marker" />
      ) : null}
      {context.after.map((line) => (
        <CodeLine key={`after-${line.line}`} number={line.line} text={line.text} kind="context" />
      ))}
      {file.issues
        .filter((issue) => issue.blockId === block.id)
        .map((issue, index) => (
          <Alert
            key={`${issue.code}-${issue.line}-${index}`}
            className={styles.blockAlert}
            type={issue.severity === 'error' ? 'error' : 'warning'}
            showIcon
            message={issue.message}
          />
        ))}
    </div>
  )
}

function countUnclosedBlocks(file: FileScanResult): number {
  return file.blocks.filter(
    (block) => block.status === 'unclosed' || block.status === 'missing-separator-unclosed',
  ).length
}

function countExtraMarkers(file: FileScanResult): number {
  return file.issues.filter((issue) =>
    ['duplicate-separator', 'stray-separator', 'stray-end'].includes(issue.code),
  ).length
}

function fileMatchesQuery(file: FileScanResult, query: string): boolean {
  if (!query) return true
  const haystack = [
    file.name,
    file.error?.message ?? '',
    ...file.issues.map((issue) => issue.message),
    ...file.blocks.flatMap((block) => [block.startLabel, block.endLabel, block.status]),
  ]
    .join('\n')
    .toLocaleLowerCase('zh-CN')
  return haystack.includes(query)
}

const ConflictMarkerScanner: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const initialText = defaultInput ?? SAMPLE_CONFLICT_TEXT
  const [mode, setMode] = React.useState<InputMode>('paste')
  const [text, setText] = React.useState(initialText)
  const [pasteName, setPasteName] = React.useState(SAMPLE_FILE_NAME)
  const [pasteResult, setPasteResult] = React.useState<FileScanResult | null>(null)
  const [pastePending, setPastePending] = React.useState(false)
  const [uploadedFiles, setUploadedFiles] = React.useState<FileScanResult[]>([])
  const [sourceTexts, setSourceTexts] = React.useState<Record<string, string>>({})
  const [reading, setReading] = React.useState(false)
  const [readingName, setReadingName] = React.useState('')
  const [uploadError, setUploadError] = React.useState('')
  const [onlyIssues, setOnlyIssues] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const pasteRequestRef = React.useRef(0)
  const fileReadRequestRef = React.useRef(0)
  const [messageApi, contextHolder] = message.useMessage()

  React.useEffect(() => {
    const requestId = ++pasteRequestRef.current
    if (mode !== 'paste' || text.length === 0 || text.length > MAX_PASTE_CHARACTERS) {
      setPastePending(false)
      setPasteResult(null)
      return undefined
    }

    setPastePending(true)
    setPasteResult(null)
    const timer = window.setTimeout(() => {
      const result = scanTextFile(pasteName.trim() || 'pasted.txt', text, 'paste')
      if (requestId === pasteRequestRef.current) {
        setPasteResult(result)
        setPastePending(false)
      }
    }, 180)

    return () => window.clearTimeout(timer)
  }, [mode, text, pasteName])

  React.useEffect(
    () => () => {
      pasteRequestRef.current += 1
      fileReadRequestRef.current += 1
    },
    [],
  )

  const files = React.useMemo(
    () => (mode === 'paste' ? (pasteResult ? [pasteResult] : []) : uploadedFiles),
    [mode, pasteResult, uploadedFiles],
  )
  const summary = React.useMemo(() => summarizeFiles(files), [files])
  const report = React.useMemo<ScanReport>(() => ({ files, summary }), [files, summary])
  const normalizedQuery = query.trim().toLocaleLowerCase('zh-CN')
  const visibleFiles = React.useMemo(
    () =>
      files.filter(
        (file) =>
          (!onlyIssues ||
            file.status === 'error' ||
            file.blocks.length > 0 ||
            file.issues.length > 0) &&
          fileMatchesQuery(file, normalizedQuery),
      ),
    [files, normalizedQuery, onlyIssues],
  )

  const pasteTooLarge = text.length > MAX_PASTE_CHARACTERS

  const resetResults = (): void => {
    fileReadRequestRef.current += 1
    setReading(false)
    setReadingName('')
    setUploadedFiles([])
    setSourceTexts({})
    setUploadError('')
  }

  const handleLoadSample = (): void => {
    resetResults()
    setMode('paste')
    setText(SAMPLE_CONFLICT_TEXT)
    setPasteName(SAMPLE_FILE_NAME)
    setOnlyIssues(false)
    setQuery('')
  }

  const handleClear = (): void => {
    resetResults()
    pasteRequestRef.current += 1
    setText('')
    setPasteName('')
    setPasteResult(null)
    setPastePending(false)
    setOnlyIssues(false)
    setQuery('')
  }

  const handleFiles = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const selected = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (selected.length === 0) return

    if (selected.length > MAX_FILE_COUNT) {
      setUploadError(`一次最多选择 ${MAX_FILE_COUNT} 个文件，本次未读取任何文件。`)
      return
    }
    const totalBytes = selected.reduce((sum, file) => sum + file.size, 0)
    if (totalBytes > MAX_TOTAL_BYTES) {
      setUploadError(
        `所选文件合计 ${(totalBytes / 1024 / 1024).toFixed(1)} MiB，超过 ${MAX_TOTAL_BYTES / 1024 / 1024} MiB 上限，本次未读取任何文件。`,
      )
      return
    }

    const requestId = ++fileReadRequestRef.current
    setUploadError('')
    setUploadedFiles([])
    setSourceTexts({})
    setReading(true)
    const nextSources: Record<string, string> = {}

    for (let index = 0; index < selected.length; index += 1) {
      const file = selected[index]!
      const id = `file-${index + 1}`
      if (requestId !== fileReadRequestRef.current) return
      setReadingName(file.name)

      if (file.size > MAX_FILE_BYTES) {
        const error = createFileError(
          id,
          file.name,
          'too-large',
          `文件为 ${(file.size / 1024 / 1024).toFixed(2)} MiB，超过单文件 ${MAX_FILE_BYTES / 1024 / 1024} MiB 上限，未扫描。`,
        )
        setUploadedFiles((current) => [...current, error])
        continue
      }

      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        if (requestId !== fileReadRequestRef.current) return
        const hasUtf16LeBom = bytes[0] === 0xff && bytes[1] === 0xfe
        if (!hasUtf16LeBom && bytes.includes(0)) {
          throw new Error('binary')
        }
        const decoder = new TextDecoder(hasUtf16LeBom ? 'utf-16le' : 'utf-8', {
          fatal: !hasUtf16LeBom,
        })
        const fileText = decoder.decode(bytes)
        if (fileText.length > MAX_PASTE_CHARACTERS) {
          const error = createFileError(
            id,
            file.name,
            'too-large',
            `解码后超过 ${MAX_PASTE_CHARACTERS.toLocaleString()} 字符上限，未扫描。`,
          )
          setUploadedFiles((current) => [...current, error])
          continue
        }

        const result = scanTextFile(file.name, fileText, id)
        nextSources[id] = fileText
        setSourceTexts({ ...nextSources })
        setUploadedFiles((current) => [...current, result])
      } catch (error) {
        const isBinary = error instanceof Error && error.message === 'binary'
        const result = createFileError(
          id,
          file.name,
          isBinary ? 'binary' : 'unreadable',
          isBinary
            ? '检测到 NUL 字节或无法按 UTF-8 解码，疑似二进制文件；未按文本扫描。'
            : '文件读取或 UTF-8 解码失败，请确认文件为文本后重试。',
        )
        setUploadedFiles((current) => [...current, result])
      }

      await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
    }

    if (requestId === fileReadRequestRef.current) {
      setReading(false)
      setReadingName('')
    }
  }

  const ensureReport = (): ScanReport | null => {
    if (files.length === 0) {
      messageApi.warning('暂无可导出的扫描结果')
      return null
    }
    return report
  }

  const copyJson = async (): Promise<void> => {
    const current = ensureReport()
    if (!current) return
    try {
      await copyToClipboard(buildJsonReport(current))
      messageApi.success(`已复制全部 ${current.files.length} 个文件的 JSON 报告`)
    } catch {
      messageApi.error('复制失败，请检查剪贴板权限或改用下载 JSON')
    }
  }

  const downloadJson = (): void => {
    const current = ensureReport()
    if (!current) return
    downloadText(
      buildJsonReport(current),
      'conflict-marker-report.json',
      'application/json;charset=utf-8',
    )
    messageApi.success('完整 JSON 报告已开始下载')
  }

  const downloadCsv = (): void => {
    const current = ensureReport()
    if (!current) return
    downloadText(
      buildCsvReport(current),
      'conflict-marker-report.csv',
      'text/csv;charset=utf-8',
    )
    messageApi.success('完整 CSV 清单已开始下载')
  }

  const blockColumns: ColumnsType<ConflictBlock> = [
    { title: '#', dataIndex: 'index', width: 52 },
    {
      title: '开始 / 分隔 / 结束行',
      key: 'lines',
      width: 190,
      render: (_, block) => (
        <span className={styles.mono}>
          {block.startLine} / {block.separatorLine ?? '—'} / {block.endLine ?? '—'}
        </span>
      ),
    },
    {
      title: 'ours 标签',
      dataIndex: 'startLabel',
      ellipsis: true,
      render: (label: string) => label || <span className={styles.muted}>（无标签）</span>,
    },
    {
      title: 'theirs 标签',
      dataIndex: 'endLabel',
      ellipsis: true,
      render: (label: string) => label || <span className={styles.muted}>（无标签）</span>,
    },
    {
      title: '区段行数 ours / theirs',
      key: 'counts',
      width: 170,
      render: (_, block) => (
        <span className={styles.mono}>
          {block.ours.lineCount} / {block.theirs?.lineCount ?? '—'}
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 160,
      render: (status: ConflictBlock['status']) => (
        <Tag color={BLOCK_STATUS_COLORS[status]}>{BLOCK_STATUS_LABELS[status]}</Tag>
      ),
    },
  ]

  const collapseItems = visibleFiles.map((file) => ({
    key: file.id,
    label: (
      <div className={styles.fileHeader}>
        <FileSearchOutlined />
        <span className={styles.fileName} title={file.name}>
          {file.name}
        </span>
        <Tag color={STATUS_COLORS[file.status]}>{STATUS_LABELS[file.status]}</Tag>
        {file.blocks.length > 0 ? <Tag>{file.blocks.length} 个冲突块</Tag> : null}
        {countUnclosedBlocks(file) > 0 ? (
          <Tag color="red">未闭合 {countUnclosedBlocks(file)}</Tag>
        ) : null}
        {countExtraMarkers(file) > 0 ? (
          <Tag color="orange">多余/孤立 {countExtraMarkers(file)}</Tag>
        ) : null}
        {file.issues.length > 0 ? <Tag color="red">{file.issues.length} 项诊断</Tag> : null}
        {file.suspicious.length > 0 ? <Tag color="gold">{file.suspicious.length} 项疑似</Tag> : null}
      </div>
    ),
    children: (
      <div className={styles.fileBody}>
        {file.error ? <Alert type="error" showIcon message={file.error.message} /> : null}
        {file.status === 'empty' ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="空文件：没有任何字符" />
        ) : null}
        {file.status === 'clean' && file.issues.length === 0 ? (
          <Alert type="success" showIcon message="未发现冲突标记或疑似标记" />
        ) : null}
        {file.issues.length > 0 ? (
          <div className={styles.issueList}>
            {file.issues.map((issue, index) => (
              <div key={`${issue.code}-${issue.line}-${index}`} className={styles.issueItem}>
                <Tag color={issueColor(issue)}>{issueLabel(issue)}</Tag>
                {issue.line !== null ? <Tag>第 {issue.line} 行</Tag> : null}
                <span>{issue.message}</span>
              </div>
            ))}
          </div>
        ) : null}
        {file.blocks.length > 0 ? (
          <Table<ConflictBlock>
            rowKey="id"
            size="small"
            columns={blockColumns}
            dataSource={file.blocks}
            pagination={false}
            scroll={{ x: 860 }}
            expandable={{
              expandedRowRender: (block) => (
                <BlockDetails
                  file={file}
                  block={block}
                  text={mode === 'paste' ? text : sourceTexts[file.id]}
                />
              ),
              rowExpandable: () => true,
            }}
          />
        ) : null}
        <Typography.Text type="secondary" className={styles.fileMeta}>
          共 {file.totalLines} 个物理行
          {file.status === 'conflict' ? '；点击冲突块左侧展开标记、ours/theirs 预览和上下文。' : ''}
        </Typography.Text>
      </div>
    ),
  }))

  return (
    <div className={styles.container}>
      {contextHolder}
      <Alert
        type="info"
        showIcon
        message="只读扫描，不解决冲突"
        description="按行首标准标记定位 <<<<<<<、=======、>>>>>>>，不会执行 Git、读取仓库或修改文件；不支持三路合并，也不判断 Git 索引中的实际解决状态。"
      />

      <Card
        title="输入文本或选择多个文件"
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={handleClear}>
              清空
            </Button>
          </Space>
        }
      >
        <Segmented<InputMode>
          value={mode}
          onChange={setMode}
          options={[
            { label: '粘贴文本', value: 'paste' },
            { label: '多文件选择', value: 'files' },
          ]}
          className={styles.modeSwitch}
        />

        {mode === 'paste' ? (
          <div>
            <Input
              value={pasteName}
              onChange={(event) => setPasteName(event.target.value)}
              placeholder="可选文件名，例如 src/app.ts"
              maxLength={240}
              className={styles.nameInput}
              aria-label="可选文件名"
            />
            <Input.TextArea
              value={text}
              onChange={(event) => setText(event.target.value)}
              autoSize={{ minRows: 10, maxRows: 24 }}
              spellCheck={false}
              className={styles.editor}
              placeholder="粘贴包含合并冲突标记的单个文件文本"
            />
            <div className={styles.inputFooter}>
              <span>仅扫描当前粘贴内容；修改后稍候自动更新。</span>
              <span className={pasteTooLarge ? styles.limitError : undefined}>
                {text.length.toLocaleString()} / {MAX_PASTE_CHARACTERS.toLocaleString()} 字符
              </span>
            </div>
            {pasteTooLarge ? (
              <Alert
                className={styles.inputAlert}
                type="error"
                showIcon
                message={`输入超过 ${MAX_PASTE_CHARACTERS.toLocaleString()} 字符上限，未扫描；请拆分或缩短后重试，不会静默截断。`}
              />
            ) : null}
            {pastePending && !pasteTooLarge ? (
              <Typography.Text type="secondary">正在更新扫描结果…</Typography.Text>
            ) : null}
          </div>
        ) : (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className={styles.hiddenInput}
              onChange={handleFiles}
            />
            <Space wrap>
              <Button
                type="primary"
                icon={<UploadOutlined />}
                loading={reading}
                onClick={() => fileInputRef.current?.click()}
              >
                选择文本文件（可多选）
              </Button>
              <Typography.Text type="secondary">
                最多 {MAX_FILE_COUNT} 个，单文件 ≤ {MAX_FILE_BYTES / 1024 / 1024} MiB，合计 ≤{' '}
                {MAX_TOTAL_BYTES / 1024 / 1024} MiB；仅本地读取。
              </Typography.Text>
            </Space>
            {reading ? (
              <Alert
                className={styles.inputAlert}
                type="info"
                showIcon
                message={`正在逐个读取和扫描：${readingName}`}
              />
            ) : null}
            {uploadError ? (
              <Alert
                className={styles.inputAlert}
                type="error"
                showIcon
                closable
                message={uploadError}
                onClose={() => setUploadError('')}
              />
            ) : null}
          </div>
        )}
      </Card>

      <Card title="扫描统计">
        <div className={styles.statsGrid}>
          {[
            ['文件数', summary.files, ''],
            ['冲突文件', summary.conflictFiles, summary.conflictFiles > 0 ? styles.errorStat : ''],
            ['冲突块', summary.blocks, ''],
            ['完整块', summary.completeBlocks, styles.successStat],
            ['异常块', summary.abnormalBlocks, summary.abnormalBlocks > 0 ? styles.errorStat : ''],
            ['诊断错误', summary.errors, summary.errors > 0 ? styles.errorStat : ''],
            ['疑似标记', summary.suspicious, summary.suspicious > 0 ? styles.warningStat : ''],
            ['读取失败/超限', summary.errorFiles, summary.errorFiles > 0 ? styles.errorStat : ''],
          ].map(([label, value, className]) => (
            <div key={label} className={`${styles.statCard} ${className}`}>
              <span className={styles.statLabel}>{label}</span>
              <span className={styles.statValue}>{value}</span>
            </div>
          ))}
        </div>
        <div className={styles.exportRow}>
          <Space wrap>
            <Button icon={<CopyOutlined />} onClick={copyJson} disabled={files.length === 0}>
              复制完整 JSON
            </Button>
            <Button icon={<DownloadOutlined />} onClick={downloadJson} disabled={files.length === 0}>
              下载 JSON
            </Button>
            <Button icon={<DownloadOutlined />} onClick={downloadCsv} disabled={files.length === 0}>
              下载 CSV 清单
            </Button>
          </Space>
          <Typography.Text type="secondary">导出包含全部扫描文件、块和诊断，不受筛选影响。</Typography.Text>
        </div>
      </Card>

      <Card
        title="文件与冲突块"
        extra={
          <Space wrap>
            <span>仅看异常文件</span>
            <Switch checked={onlyIssues} onChange={setOnlyIssues} />
            <Input
              allowClear
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              prefix={<SearchOutlined />}
              placeholder="搜索文件名、标签或诊断"
              className={styles.searchInput}
            />
          </Space>
        }
      >
        {files.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              mode === 'paste'
                ? text.length === 0
                  ? '粘贴文本或载入示例后开始扫描'
                  : pasteTooLarge
                    ? '输入超过上限，暂无扫描结果'
                    : '等待扫描结果'
                : '选择一个或多个本地文本文件后开始扫描'
            }
          />
        ) : visibleFiles.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合当前筛选条件的文件" />
        ) : (
          <Collapse
            items={collapseItems}
            defaultActiveKey={visibleFiles.slice(0, 2).map((file) => file.id)}
          />
        )}
      </Card>
    </div>
  )
}

export default ConflictMarkerScanner
