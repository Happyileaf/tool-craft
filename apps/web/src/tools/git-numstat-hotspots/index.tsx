'use client'

import React from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Collapse,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import { DEFAULT_SAMPLE_INPUT, RECOMMENDED_COMMAND } from './constants'
import {
  MAX_INPUT_CHARACTERS,
  MAX_INPUT_LINES,
  buildJsonReport,
  filterAndSortHotspots,
  hotspotsToCsv,
  parseNumstatLog,
} from './utils/parser'
import type {
  CommitSummary,
  FileHotspot,
  HotspotSortKey,
  ParseIssue,
  EntryKindFilter,
  SortDirection,
} from './utils/parser'
import styles from './index.module.css'

const PARSE_DEBOUNCE_MS = 250

interface GitNumstatHotspotsProps {
  defaultInput?: string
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

function shortHash(hash: string | null): string {
  if (!hash) return '无哈希'
  return hash.length > 12 ? hash.slice(0, 12) : hash
}

const GitNumstatHotspots: React.FC<GitNumstatHotspotsProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT)
  const [debouncedInput, setDebouncedInput] = React.useState(input)
  const [query, setQuery] = React.useState('')
  const [minCommits, setMinCommits] = React.useState(0)
  const [kind, setKind] = React.useState<EntryKindFilter>('all')
  const [sortKey, setSortKey] = React.useState<HotspotSortKey>('churn')
  const [direction, setDirection] = React.useState<SortDirection>('desc')
  const [showCommitDates, setShowCommitDates] = React.useState(false)
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(10)
  const [messageApi, contextHolder] = message.useMessage()

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedInput(input), PARSE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [input])

  const inputLineCount = React.useMemo(() => (input === '' ? 0 : input.split(/\r\n|\n|\r/).length), [input])
  const overCharacterLimit = input.length > MAX_INPUT_CHARACTERS
  const overLineLimit = inputLineCount > MAX_INPUT_LINES
  const inputExceedsLimits = overCharacterLimit || overLineLimit
  const parseInput = inputExceedsLimits ? input : debouncedInput
  const result = React.useMemo(() => parseNumstatLog(parseInput), [parseInput])
  const filteredFiles = React.useMemo(
    () => filterAndSortHotspots(result.files, { query, minCommits, kind, sortKey, direction }),
    [result.files, query, minCommits, kind, sortKey, direction],
  )

  React.useEffect(() => {
    setPage(1)
  }, [query, minCommits, kind, sortKey, direction, pageSize, debouncedInput])

  const isPending = input !== debouncedInput && !inputExceedsLimits
  const hasIssues = result.issues.length > 0
  const hasData = result.files.length > 0

  const resetFilters = () => {
    setQuery('')
    setMinCommits(0)
    setKind('all')
    setSortKey('churn')
    setDirection('desc')
  }

  const clearAll = () => {
    setInput('')
    resetFilters()
  }

  const copyCommand = async () => {
    try {
      await copyToClipboard(RECOMMENDED_COMMAND)
      messageApi.success('推荐命令已复制')
    } catch {
      messageApi.error('复制失败，请手动选择命令文本')
    }
  }

  const copyJson = async () => {
    try {
      await copyToClipboard(JSON.stringify(buildJsonReport(result), null, 2))
      messageApi.success('完整 JSON 报告已复制')
    } catch {
      messageApi.error('复制失败，请检查剪贴板权限或改用下载')
    }
  }

  const downloadJson = () => {
    downloadText(
      JSON.stringify(buildJsonReport(result), null, 2),
      'git-numstat-hotspots.json',
      'application/json;charset=utf-8',
    )
    messageApi.success('完整 JSON 已下载')
  }

  const downloadCsv = () => {
    if (result.rejected) return
    downloadText(
      `\uFEFF${hotspotsToCsv(result.files)}`,
      'git-numstat-hotspots.csv',
      'text/csv;charset=utf-8',
    )
    messageApi.success(`已下载全部 ${result.files.length} 个显示路径，不受当前筛选影响`)
  }

  const fileColumns: ColumnsType<FileHotspot> = [
    {
      title: '文件显示路径',
      dataIndex: 'displayPath',
      key: 'path',
      ellipsis: false,
      render: (path: string, file) => (
        <Space direction="vertical" size={3} className={styles.pathCell}>
          <Typography.Text className={styles.mono} copyable={{ text: path }}>
            {path}
          </Typography.Text>
          {file.rawPath !== file.displayPath ? (
            <Tooltip title={`numstat 原始路径：${file.rawPath}`}>
              <Typography.Text type="secondary" className={styles.rawPath}>
                原始表示：{file.rawPath}
              </Typography.Text>
            </Tooltip>
          ) : null}
          <Space size={4} wrap>
            {file.binaryEntries > 0 ? <Tag color="purple">二进制 × {file.binaryEntries}</Tag> : null}
            {file.renameEntries > 0 ? <Tag color="geekblue">重命名显示 × {file.renameEntries}</Tag> : null}
          </Space>
        </Space>
      ),
    },
    {
      title: '提交数',
      dataIndex: 'commitCount',
      key: 'commitCount',
      width: 92,
      align: 'right',
      render: (value: number) => <strong>{value}</strong>,
    },
    {
      title: '新增',
      dataIndex: 'additions',
      key: 'additions',
      width: 96,
      align: 'right',
      render: (value: number) => <span className={styles.additions}>+{value.toLocaleString()}</span>,
    },
    {
      title: '删除',
      dataIndex: 'deletions',
      key: 'deletions',
      width: 96,
      align: 'right',
      render: (value: number) => <span className={styles.deletions}>−{value.toLocaleString()}</span>,
    },
    {
      title: 'Churn',
      dataIndex: 'churn',
      key: 'churn',
      width: 112,
      align: 'right',
      render: (value: number) => <strong>{value.toLocaleString()}</strong>,
    },
    ...(showCommitDates
      ? [
          {
            title: '首末提交（按日志顺序）',
            key: 'commitRange',
            width: 220,
            render: (_: unknown, file: FileHotspot) => (
              <Space direction="vertical" size={1}>
                <Typography.Text className={styles.mono}>{shortHash(file.firstCommit ?? null)}</Typography.Text>
                <Typography.Text className={styles.mono}>{shortHash(file.lastCommit ?? null)}</Typography.Text>
                {(file.firstCommitDate || file.lastCommitDate) && (
                  <Typography.Text type="secondary" className={styles.dateText}>
                    {file.firstCommitDate ?? '无日期'} → {file.lastCommitDate ?? '无日期'}
                  </Typography.Text>
                )}
              </Space>
            ),
          },
        ]
      : []),
  ]

  const issueColumns: ColumnsType<ParseIssue> = [
    {
      title: '行号',
      dataIndex: 'line',
      width: 76,
      render: (line: number) => <Typography.Text code>{line}</Typography.Text>,
    },
    {
      title: '级别',
      dataIndex: 'severity',
      width: 72,
      render: (severity: ParseIssue['severity']) => (
        <Tag color={severity === 'error' ? 'red' : 'gold'}>{severity === 'error' ? '错误' : '警告'}</Tag>
      ),
    },
    {
      title: '提交',
      dataIndex: 'commit',
      width: 120,
      render: (commit: string | null) => <span className={styles.mono}>{shortHash(commit)}</span>,
    },
    { title: '原因', dataIndex: 'message' },
    {
      title: '原始行',
      dataIndex: 'raw',
      width: 280,
      render: (raw: string) => (
        <Typography.Text type="secondary" className={`${styles.mono} ${styles.rawLine}`}>
          {raw || '—'}
        </Typography.Text>
      ),
    },
  ]

  const commitColumns: ColumnsType<CommitSummary> = [
    {
      title: '序号',
      dataIndex: 'sequence',
      width: 64,
    },
    {
      title: '哈希 / 日期',
      key: 'hash',
      render: (_, commit) => (
        <Space direction="vertical" size={1}>
          <Typography.Text className={styles.mono}>{commit.hash ?? '无哈希标记'}</Typography.Text>
          {commit.date ? <Typography.Text type="secondary">{commit.date}</Typography.Text> : null}
        </Space>
      ),
    },
    {
      title: '文件条目',
      dataIndex: 'fileCount',
      width: 92,
      align: 'right',
    },
    {
      title: '新增 / 删除',
      key: 'lines',
      width: 132,
      align: 'right',
      render: (_, commit) => `+${commit.additions} / −${commit.deletions}`,
    },
    {
      title: '类型',
      key: 'type',
      width: 170,
      render: (_, commit) => (
        <Space size={4} wrap>
          {commit.isMerge ? <Tag color="purple">Merge</Tag> : null}
          {commit.fileCount === 0 ? <Tag>无文件 diff</Tag> : null}
          {commit.binaryEntries > 0 ? <Tag>{commit.binaryEntries} 二进制</Tag> : null}
        </Space>
      ),
    },
  ]

  const statsCards = [
    { label: '提交块', value: result.stats.commitCount, detail: `${result.stats.emptyCommitCount} 个无文件 diff；${result.stats.mergeCommitCount} 个 merge` },
    { label: '显示路径', value: result.stats.pathCount, detail: `${result.stats.fileEntryCount} 条文件记录` },
    { label: '新增行', value: result.stats.additions, detail: '二进制不计行数', tone: styles.additions },
    { label: '删除行', value: result.stats.deletions, detail: '仅统计 numstat 数值', tone: styles.deletions },
    { label: 'Churn', value: result.stats.churn, detail: '新增 + 删除，不是缺陷率' },
    { label: '错误 / 警告', value: `${result.stats.errorCount} / ${result.stats.warningCount}`, detail: '逐行保留行号与原因' },
  ]

  return (
    <Space direction="vertical" size="middle" className={styles.tool}>
      {contextHolder}
      <Alert
        type="info"
        showIcon
        message="只分析粘贴的 git log --numstat 输出，不连接仓库、不执行 Git"
        description="推荐使用唯一提交标记和作者日期。兼容普通 commit/hash 头；不支持 --numstat -z 的 NUL 格式。指标反映文本中的改动规模与出现频次，不代表缺陷率、质量排名或作者贡献。"
      />

      <Card
        size="small"
        title="1. 生成并粘贴 numstat 日志"
        extra={
          <Space wrap>
            <Button icon={<CopyOutlined />} onClick={copyCommand}>复制推荐命令</Button>
            <Button icon={<ExperimentOutlined />} onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>载入示例</Button>
            <Button icon={<ClearOutlined />} onClick={clearAll}>清空</Button>
          </Space>
        }
      >
        <pre className={styles.command}>{RECOMMENDED_COMMAND}</pre>
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="粘贴带提交标记的 git log --numstat 输出"
          aria-label="git log numstat 输出"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoSize={{ minRows: 9, maxRows: 22 }}
          className={styles.input}
          status={overCharacterLimit || overLineLimit ? 'error' : undefined}
        />
        <div className={styles.inputMeta}>
          <Typography.Text type={overCharacterLimit ? 'danger' : 'secondary'}>
            {input.length.toLocaleString()} / {MAX_INPUT_CHARACTERS.toLocaleString()} 字符
          </Typography.Text>
          <Typography.Text type={overLineLimit ? 'danger' : 'secondary'}>
            {inputLineCount.toLocaleString()} / {MAX_INPUT_LINES.toLocaleString()} 行
          </Typography.Text>
          <Typography.Text type="secondary">
            {isPending ? '等待输入停止后解析…' : '解析结果已更新'}
          </Typography.Text>
        </div>
      </Card>

      {result.rejected ? (
        <Alert
          type="error"
          showIcon
          message="输入超限，已整体拒绝解析"
          description={result.issues[0]?.message}
        />
      ) : null}

      {!result.rejected && result.stats.errorCount > 0 ? (
        <Alert
          type="error"
          showIcon
          message={`${result.stats.errorCount} 个无效文件行，${result.stats.warningCount} 个警告`}
          description="无效行不会进入统计或导出，但会在下方按物理行号列出；其他有效行继续解析。"
        />
      ) : null}

      {!result.rejected && result.stats.errorCount === 0 && result.stats.warningCount > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={`解析完成，存在 ${result.stats.warningCount} 个警告`}
          description="请在「行号诊断」中核对无法识别的提交块或文件行；被跳过的内容不会静默计入指标。"
        />
      ) : null}

      {!result.rejected ? (
        <Row gutter={[12, 12]}>
          {statsCards.map((card) => (
            <Col key={card.label} xs={12} md={8} xl={4}>
              <Card size="small" className={styles.statCard}>
                <Typography.Text type="secondary" className={styles.statLabel}>{card.label}</Typography.Text>
                <div className={`${styles.statValue} ${card.tone ?? ''}`}>
                  {typeof card.value === 'number' ? card.value.toLocaleString() : card.value}
                </div>
                <Typography.Text type="secondary" className={styles.statDetail}>{card.detail}</Typography.Text>
              </Card>
            </Col>
          ))}
        </Row>
      ) : null}

      <Card
        size="small"
        title="2. 搜索、筛选与排序"
        extra={
          <Space wrap>
            <Button icon={<CopyOutlined />} onClick={copyJson} disabled={result.rejected}>复制完整 JSON</Button>
            <Button icon={<DownloadOutlined />} onClick={downloadJson} disabled={result.rejected}>完整 JSON</Button>
            <Button type="primary" icon={<DownloadOutlined />} onClick={downloadCsv} disabled={result.rejected || !hasData}>
              完整 CSV（{result.files.length}）
            </Button>
          </Space>
        }
      >
        <Space wrap size="middle" className={styles.controls}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索原始或解码后的完整路径"
            aria-label="搜索文件路径"
            className={styles.searchInput}
          />
          <Space size={6}>
            <Typography.Text>最少提交数</Typography.Text>
            <InputNumber
              min={0}
              precision={0}
              value={minCommits}
              onChange={(value) => setMinCommits(value ?? 0)}
              aria-label="最小提交数"
              className={styles.numberInput}
            />
          </Space>
          <Select<EntryKindFilter>
            value={kind}
            onChange={setKind}
            aria-label="条目类型筛选"
            options={[
              { value: 'all', label: '全部条目' },
              { value: 'binary', label: '含二进制条目' },
              { value: 'rename', label: '含 Git 重命名显示' },
            ]}
            className={styles.kindSelect}
          />
          <Select<HotspotSortKey>
            value={sortKey}
            onChange={setSortKey}
            aria-label="排序指标"
            options={[
              { value: 'churn', label: '按 Churn' },
              { value: 'commitCount', label: '按提交数' },
              { value: 'additions', label: '按新增行' },
              { value: 'deletions', label: '按删除行' },
              { value: 'path', label: '按路径' },
            ]}
            className={styles.sortSelect}
          />
          <Select<SortDirection>
            value={direction}
            onChange={setDirection}
            aria-label="排序方向"
            options={[
              { value: 'desc', label: '降序' },
              { value: 'asc', label: '升序' },
            ]}
            className={styles.directionSelect}
          />
          <Space size={6}>
            <Switch checked={showCommitDates} onChange={setShowCommitDates} aria-label="显示首末提交" />
            <Typography.Text>首末提交</Typography.Text>
          </Space>
          <Button onClick={resetFilters}>重置筛选</Button>
        </Space>

        <Alert
          className={styles.semantics}
          type="info"
          showIcon
          message="同一提交内同一路径出现多次，提交频次只计 1 次，行数仍累加。聚合键是完整解码路径；numstat 中的重命名显示（包括 old => new）作为独立路径，不跨提交追溯旧名或新名。二进制只计次数，不计 0 行。"
        />

        <Table<FileHotspot>
          rowKey="displayPath"
          columns={fileColumns}
          dataSource={filteredFiles}
          size="small"
          scroll={{ x: showCommitDates ? 980 : 720 }}
          locale={{
            emptyText: result.rejected
              ? '输入未解析'
              : hasData
                ? '没有符合当前搜索与筛选条件的路径'
                : input.trim()
                  ? '未发现有效 numstat 文件行，请查看行号诊断'
                  : '粘贴日志后显示文件热点',
          }}
          pagination={{
            current: page,
            pageSize,
            total: filteredFiles.length,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showQuickJumper: true,
            showTotal: (total, range) => `第 ${range[0] ?? 0}–${range[1] ?? 0} 项，共 ${total} 个路径`,
            onChange: (nextPage, nextPageSize) => {
              setPage(nextPage)
              setPageSize(nextPageSize)
            },
          }}
        />
      </Card>

      <Collapse
        size="small"
        items={[
          {
            key: 'issues',
            label: `行号诊断（${result.issues.length}）`,
            children: hasIssues ? (
              <Table<ParseIssue>
                rowKey={(issue) => `${issue.line}-${issue.code}-${issue.raw}`}
                columns={issueColumns}
                dataSource={result.issues}
                size="small"
                scroll={{ x: 820 }}
                pagination={{ pageSize: 8, showSizeChanger: false }}
              />
            ) : (
              <Typography.Text type="secondary">没有无效行或解析警告。空行和标准提交元数据不会作为文件行处理。</Typography.Text>
            ),
          },
          {
            key: 'commits',
            label: `提交块明细（${result.commits.length}）`,
            children: (
              <Table<CommitSummary>
                rowKey={(commit) => `${commit.sequence}-${commit.hash ?? 'no-hash'}`}
                columns={commitColumns}
                dataSource={result.commits}
                size="small"
                scroll={{ x: 680 }}
                pagination={{ pageSize: 8, showSizeChanger: false }}
                locale={{ emptyText: '未识别到提交块；孤立 numstat 行只计入文件总量，不计提交频次' }}
              />
            ),
          },
        ]}
      />

      <Typography.Text type="secondary" className={styles.footerNote}>
        首末提交按所粘贴日志的遍历顺序确定，不是按日期重新排序；未提供可解析日期时仅显示哈希或块序号。完整 JSON 另含逐条文件记录、提交统计和诊断。
      </Typography.Text>
    </Space>
  )
}

export default GitNumstatHotspots
