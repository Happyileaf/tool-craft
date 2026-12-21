'use client'

import React from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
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
import type { ToolComponentProps } from '../loaders'
import { MAX_INPUT_CHARACTERS, MAX_INPUT_LINES, SAMPLE_INPUT } from './constants'
import {
  CONFLICT_LABELS,
  FILTER_OPTIONS,
  GROUP_LABELS,
  KIND_LABELS,
  describeState,
  describeXY,
} from './labels'
import {
  buildCsvReport,
  buildJsonReport,
  filterEntries,
  parseGitStatusPorcelain,
} from './utils/parser'
import type { EntryFilter, ParseIssue, StatusEntry } from './utils/types'

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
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

function statusColor(entry: StatusEntry): string {
  if (entry.kind === 'unmerged') return 'red'
  if (entry.kind === 'untracked') return 'blue'
  if (entry.kind === 'ignored') return 'default'
  if (entry.kind === 'renamed' || entry.kind === 'copied') return 'purple'
  if (entry.y !== ' ' && entry.y !== '?') return 'gold'
  return 'green'
}

const GitStatusPorcelainParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_INPUT)
  const [includeIgnored, setIncludeIgnored] = React.useState(false)
  const [filter, setFilter] = React.useState<EntryFilter>('all')
  const [query, setQuery] = React.useState('')
  const [messageApi, contextHolder] = message.useMessage()

  const result = React.useMemo(
    () => parseGitStatusPorcelain(input, { includeIgnored }),
    [input, includeIgnored],
  )
  const visibleEntries = React.useMemo(
    () => filterEntries(result.entries, filter, query),
    [result.entries, filter, query],
  )

  const copyJson = async () => {
    try {
      await copyToClipboard(buildJsonReport(result))
      messageApi.success('完整 JSON 报告已复制')
    } catch {
      messageApi.error('复制失败，请检查浏览器剪贴板权限，或使用下载 JSON。')
    }
  }

  const downloadJson = () => {
    downloadText(
      buildJsonReport(result),
      'git-status-porcelain-report.json',
      'application/json;charset=utf-8',
    )
    messageApi.success('JSON 报告已下载')
  }

  const downloadCsv = () => {
    if (visibleEntries.length === 0) return
    downloadText(buildCsvReport(visibleEntries), 'git-status-entries.csv', 'text/csv;charset=utf-8')
    messageApi.success(`已下载当前筛选后的 ${visibleEntries.length} 条记录`)
  }

  const clearAll = () => {
    setInput('')
    setFilter('all')
    setQuery('')
  }

  const entryColumns: ColumnsType<StatusEntry> = [
    {
      title: '原行号',
      dataIndex: 'line',
      width: 76,
      render: (line: number) => <Typography.Text code>{line}</Typography.Text>,
    },
    {
      title: 'XY / 中文含义',
      dataIndex: 'xy',
      width: 178,
      render: (xy: string, entry) => (
        <Space direction="vertical" size={2}>
          <Tooltip title={describeXY(entry.x, entry.y)}>
            <Tag
              color={statusColor(entry)}
              style={{ ...monoStyle, marginInlineEnd: 0, width: 'fit-content' }}
            >
              {xy}
            </Tag>
          </Tooltip>
          <Typography.Text style={{ fontSize: 12 }}>
            X：
            {entry.kind === 'untracked' || entry.kind === 'ignored'
              ? '不适用'
              : describeState(entry.x)}
          </Typography.Text>
          <Typography.Text style={{ fontSize: 12 }}>
            Y：
            {entry.kind === 'untracked'
              ? '未跟踪'
              : entry.kind === 'ignored'
                ? '忽略'
                : describeState(entry.y)}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            {entry.kind === 'unmerged'
              ? '冲突，不计入普通暂存/未暂存'
              : `${entry.staged ? '已暂存' : '无暂存变更'} · ${entry.unstaged ? '有未暂存/未跟踪变更' : '无未暂存变更'}`}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '分组',
      dataIndex: 'group',
      width: 150,
      render: (group: StatusEntry['group'], entry) => (
        <Space direction="vertical" size={2}>
          <span>{GROUP_LABELS[group]}</span>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {KIND_LABELS[entry.kind]}
          </Typography.Text>
          {entry.conflict ? (
            <Typography.Text type="danger" style={{ fontSize: 12 }}>
              {CONFLICT_LABELS[entry.conflict]}
            </Typography.Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: '路径 / 重命名关系',
      key: 'path',
      render: (_, entry) => (
        <Space direction="vertical" size={2} style={{ width: '100%' }}>
          {entry.originalPath !== null ? (
            <Typography.Text type="secondary" delete={entry.kind === 'renamed'} style={monoStyle}>
              {entry.originalPath}
            </Typography.Text>
          ) : null}
          {entry.originalPath !== null ? (
            <Typography.Text type="secondary">↓</Typography.Text>
          ) : null}
          <Typography.Text style={monoStyle}>{entry.path}</Typography.Text>
        </Space>
      ),
    },
    {
      title: '原始行',
      dataIndex: 'raw',
      width: 280,
      render: (raw: string) => (
        <Typography.Text
          type="secondary"
          style={{ ...monoStyle, fontSize: 12, whiteSpace: 'pre-wrap' }}
        >
          {raw}
        </Typography.Text>
      ),
    },
  ]

  const issueColumns: ColumnsType<ParseIssue> = [
    {
      title: '原行号',
      dataIndex: 'line',
      width: 82,
      render: (line: number | null) =>
        line === null ? (
          <Typography.Text type="secondary">全局</Typography.Text>
        ) : (
          <Typography.Text code>{line}</Typography.Text>
        ),
    },
    {
      title: '级别',
      dataIndex: 'severity',
      width: 76,
      render: (severity: ParseIssue['severity']) => (
        <Tag color={severity === 'error' ? 'red' : 'gold'}>
          {severity === 'error' ? '错误' : '告警'}
        </Tag>
      ),
    },
    {
      title: '代码',
      dataIndex: 'code',
      width: 205,
      render: (code: ParseIssue['code']) => <code style={monoStyle}>{code}</code>,
    },
    {
      title: '说明',
      dataIndex: 'message',
      render: (messageText: string) => <Typography.Text>{messageText}</Typography.Text>,
    },
    {
      title: '原始行',
      dataIndex: 'raw',
      width: 260,
      render: (raw: string | null) =>
        raw === null ? (
          <Typography.Text type="secondary">—</Typography.Text>
        ) : (
          <Typography.Text
            type="secondary"
            style={{ ...monoStyle, fontSize: 12, whiteSpace: 'pre-wrap' }}
          >
            {raw}
          </Typography.Text>
        ),
    },
  ]

  const stats = result.stats
  const statsCards = [
    {
      label: '有效条目',
      value: stats.parsedEntries,
      detail: `共 ${stats.totalLines} 行，空行 ${stats.blankLines}`,
    },
    {
      label: '已暂存',
      value: stats.staged,
      detail: 'X 列非空；冲突不重复计入',
    },
    {
      label: '未暂存 / 未跟踪',
      value: stats.unstaged,
      detail: 'Y 列变更及 ??；冲突除外',
    },
    { label: '新增', value: stats.added, detail: '包含 A 与 ??，冲突除外' },
    {
      label: '修改 / 类型',
      value: stats.modified,
      detail: 'M 与 T；混合 XY 可计一次',
    },
    {
      label: '删除',
      value: stats.deleted,
      detail: '普通 D；未合并删除不重复计入',
    },
    {
      label: '重命名 / 复制',
      value: `${stats.renamed} / ${stats.copied}`,
      detail: '保留原路径与新路径',
    },
    {
      label: '未跟踪 / 忽略',
      value: `${stats.untracked} / ${stats.ignored}`,
      detail: '?? 与 !! 分开统计',
    },
    {
      label: '冲突',
      value: stats.conflicts,
      detail: 'DD、AU、UD、UA、DU、AA、UU',
    },
    {
      label: '错误 / 告警',
      value: `${stats.errorCount} / ${stats.warningCount}`,
      detail: '逐行显示原因并保留原文',
    },
  ]

  const overCharacterLimit = input.length > MAX_INPUT_CHARACTERS
  const showEmptyOutput = !result.fatal && result.entries.length === 0 && stats.errorCount === 0

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Alert
        type="info"
        showIcon
        message="只解析粘贴的 porcelain v1 文本，不执行 Git，也不访问文件系统"
        description="请使用 git status --porcelain=v1；不要加 --branch。需要忽略项时加 --ignored，需要保留中文原文可加 -c core.quotePath=false。不支持 -z 的 NUL 格式和 porcelain v2。"
      />

      <Card
        size="small"
        title="输入"
        extra={
          <Space wrap>
            <Button icon={<ExperimentOutlined />} onClick={() => setInput(SAMPLE_INPUT)}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={clearAll}>
              清空
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={
              '在此粘贴 git status --porcelain=v1 输出，例如：\nM  src/index.ts\n?? docs/new.md'
            }
            aria-label="git status porcelain v1 输出"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 8, maxRows: 20 }}
            style={monoStyle}
            status={overCharacterLimit ? 'error' : undefined}
          />
          <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
            <Typography.Text
              type={overCharacterLimit ? 'danger' : 'secondary'}
              style={{ fontSize: 12 }}
            >
              {input.length.toLocaleString()} / {MAX_INPUT_CHARACTERS.toLocaleString()}{' '}
              字符；最多解析 {MAX_INPUT_LINES.toLocaleString()} 行。超限会明确报错且不产生部分结果。
            </Typography.Text>
            <Space size={6}>
              <Switch
                checked={includeIgnored}
                onChange={setIncludeIgnored}
                aria-label="包含 !! 忽略项"
              />
              <Typography.Text>显式包含 !! 忽略项（默认关闭）</Typography.Text>
            </Space>
          </Space>
        </Space>
      </Card>

      {result.fatal ? (
        <Alert type="error" showIcon message="输入未解析" description={result.issues[0]?.message} />
      ) : null}

      {!result.fatal && stats.errorCount > 0 ? (
        <Alert
          type="error"
          showIcon
          message={`发现 ${stats.errorCount} 个错误、${stats.warningCount} 个告警`}
          description="有效行仍会继续解析；无效行不会进入统计或 CSV。请在下方「逐行问题」中核对原行号和原始内容。"
        />
      ) : null}

      {!result.fatal && stats.errorCount === 0 && stats.warningCount > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={`解析完成，存在 ${stats.warningCount} 个告警`}
          description="请结合逐行问题核对告警；有效条目和完整 JSON 仍可导出。"
        />
      ) : null}

      {showEmptyOutput ? (
        <Alert
          type={input === '' ? 'info' : 'success'}
          showIcon
          message={input === '' ? '等待输入' : '没有可展示的文件条目'}
          description={
            input === ''
              ? '粘贴状态输出后即可解析。空字符串也可表示没有变更；若要验证空输出，直接保持清空状态即可。'
              : '未发现有效状态行。若粘贴的是干净工作区的空输出，这表示没有可报告的变更；仅含空行的输入也会显示在这里。'
          }
        />
      ) : null}

      {!result.fatal ? (
        <Row gutter={[12, 12]}>
          {statsCards.map((card) => (
            <Col key={card.label} xs={12} sm={8} md={6} xl={4}>
              <Card size="small" styles={{ body: { padding: 14 } }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {card.label}
                </Typography.Text>
                <div style={{ fontSize: 24, fontWeight: 650, lineHeight: 1.35 }}>{card.value}</div>
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  {card.detail}
                </Typography.Text>
              </Card>
            </Col>
          ))}
        </Row>
      ) : null}

      <Card
        size="small"
        title="文件条目"
        extra={
          <Space wrap>
            <Button icon={<CopyOutlined />} onClick={() => void copyJson()}>
              复制完整 JSON
            </Button>
            <Button icon={<DownloadOutlined />} onClick={downloadJson}>
              下载 JSON
            </Button>
            <Button
              icon={<DownloadOutlined />}
              onClick={downloadCsv}
              disabled={visibleEntries.length === 0}
            >
              下载 CSV（当前筛选）
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap>
            <Select<EntryFilter>
              value={filter}
              onChange={setFilter}
              options={FILTER_OPTIONS}
              style={{ minWidth: 190 }}
              aria-label="按条目类型筛选"
            />
            <Input
              allowClear
              prefix={<SearchOutlined />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索路径、原路径、XY、冲突代码或原始行"
              aria-label="搜索文件条目"
              style={{ width: 360, maxWidth: '100%' }}
            />
            <Typography.Text type="secondary">
              当前显示 {visibleEntries.length} / {result.entries.length} 条；筛选不影响统计与完整
              JSON。
            </Typography.Text>
          </Space>

          <Table<StatusEntry>
            rowKey={(entry) => `${entry.line}-${entry.xy}-${entry.path}`}
            columns={entryColumns}
            dataSource={visibleEntries}
            size="small"
            scroll={{ x: 900 }}
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              pageSizeOptions: [10, 25, 50],
              showTotal: (total) => `共 ${total} 条`,
            }}
            locale={{
              emptyText: (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前筛选下没有条目" />
              ),
            }}
          />
        </Space>
      </Card>

      <Card size="small" title={`逐行问题（${result.issues.length}）`}>
        <Table<ParseIssue>
          rowKey={(item) => `${item.line ?? 'global'}-${item.code}-${item.raw ?? ''}`}
          columns={issueColumns}
          dataSource={result.issues}
          size="small"
          scroll={{ x: 850 }}
          pagination={{ pageSize: 5, showSizeChanger: false }}
          locale={{
            emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有错误或告警" />,
          }}
        />
      </Card>

      <Alert
        type="info"
        showIcon
        message="统计口径"
        description="新增、修改、删除等类别可能重叠，例如 MM 同时计入修改与暂存/未暂存；重命名和复制另计。冲突条目只计入冲突，不重复计入普通新增、删除、暂存或未暂存。CSV 仅包含当前筛选后的有效条目，JSON 始终包含全部已处理条目、逐行问题、统计和原始行号，不受搜索、筛选或分页影响。"
      />
    </Space>
  )
}

export default GitStatusPorcelainParser
