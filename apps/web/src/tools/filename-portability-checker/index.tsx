'use client';

import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { TableProps } from 'antd';
import { useMemo, useState } from 'react';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  analyzeFilenamePaths,
  createReportText,
  filterIssues,
  formatPathForDisplay,
  issuesToCsv,
  MAX_INPUT_CHARACTERS,
  MAX_INPUT_LINES,
  MAX_SEGMENT_LENGTH,
  type IssueFilter,
  type PathIssue,
} from './utils/checker';
import styles from './index.module.css';

const SAMPLE_INPUT = `src/components/Button.tsx
src/components/button.tsx
docs/café.txt
docs/cafe\u0301.txt
CON.txt
archive/report.
folder /readme.md
../shared/config.json
assets/.env
duplicate.txt
duplicate.txt
C:\\Projects\\app\\index.ts`;

const FILTER_OPTIONS = [
  { label: '全部', value: 'all' },
  { label: '错误', value: 'error' },
  { label: '警告', value: 'warning' },
  { label: '冲突', value: 'conflict' },
];

const SEVERITY_LABELS = {
  error: '错误',
  warning: '警告',
} as const;

const SEVERITY_COLORS = {
  error: 'red',
  warning: 'gold',
} as const;

const RULE_LABELS: Record<string, string> = {
  'absolute-or-drive-path': '绝对路径 / 盘符',
  'empty-line': '空行',
  'windows-invalid-character': 'Windows 非法字符',
  'control-character': '控制字符',
  'windows-reserved-device-name': 'Windows 保留设备名',
  'trailing-dot-or-space': '段尾点或空格',
  'segment-too-long': '路径段过长',
  'dot-or-dotdot-segment': "'.' / '..' 特殊段",
  'long-full-path': '完整路径兼容性',
  'exact-duplicate': '完全重复',
  'case-conflict': '大小写折叠冲突',
  'unicode-conflict': 'NFC/NFD 冲突',
};

const monoStyle = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};

export default function FilenamePortabilityChecker({ defaultInput }: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? SAMPLE_INPUT);
  const [filter, setFilter] = useState<IssueFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [messageApi, contextHolder] = message.useMessage();

  const result = useMemo(() => analyzeFilenamePaths(input), [input]);
  const filteredIssues = useMemo(
    () => filterIssues(result.issues, filter, query),
    [result.issues, filter, query],
  );

  const handleFilterChange = (value: string | number) => {
    setFilter(value as IssueFilter);
    setPage(1);
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    setPage(1);
  };

  const handleCopy = async () => {
    if (filteredIssues.length === 0) {
      messageApi.warning('当前筛选范围内没有可复制的问题');
      return;
    }

    try {
      await copyToClipboard(createReportText(result, filteredIssues));
      messageApi.success(`已复制 ${filteredIssues.length} 条问题的报告`);
    } catch {
      messageApi.error('复制失败，请手动选择报告内容');
    }
  };

  const handleDownloadCsv = () => {
    if (filteredIssues.length === 0) {
      messageApi.warning('当前筛选范围内没有可导出的问题');
      return;
    }

    const blob = new Blob([`\uFEFF${issuesToCsv(filteredIssues)}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'filename-portability-report.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    messageApi.success(`已导出 ${filteredIssues.length} 条问题`);
  };

  const columns: TableProps<PathIssue>['columns'] = [
    {
      title: '行号',
      dataIndex: 'line',
      width: 76,
      align: 'center',
      fixed: 'left',
    },
    {
      title: '级别',
      dataIndex: 'severity',
      width: 88,
      render: (severity: PathIssue['severity'], issue) => (
        <Space direction="vertical" size={2}>
          <Tag color={SEVERITY_COLORS[severity]}>{SEVERITY_LABELS[severity]}</Tag>
          {issue.conflict ? (
            <Tag color="purple">{issue.conflict.kind === 'case' ? '大小写' : 'Unicode'}</Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: '规则',
      dataIndex: 'rule',
      width: 178,
      render: (rule: string) => RULE_LABELS[rule] ?? rule,
    },
    {
      title: '路径、位置与建议',
      key: 'details',
      render: (_, issue) => (
        <div className={styles.detailCell}>
          <div className={styles.pathText} style={monoStyle}>
            {formatPathForDisplay(issue.path) || '（空行）'}
          </div>
          <div>{issue.message}</div>
          {issue.locations.map((location) => (
            <div className={styles.locationText} key={location}>
              {location}
            </div>
          ))}
          {issue.conflict ? (
            <div className={styles.conflictPreview}>
              <div className={styles.canonicalKey} style={monoStyle}>
                规范键：{issue.conflict.canonicalKey}
              </div>
              <div>冲突路径（目录：{issue.conflict.directory}）：</div>
              <ul>
                {issue.conflict.members.slice(0, 3).map((member) => (
                  <li key={`${issue.id}-preview-${member.line}`} style={monoStyle}>
                    行 {member.line}：{formatPathForDisplay(member.path)}
                  </li>
                ))}
              </ul>
              {issue.conflict.members.length > 3 ? (
                <div className={styles.locationText}>
                  其余 {issue.conflict.members.length - 3} 条请展开本行查看。
                </div>
              ) : null}
            </div>
          ) : null}
          <div className={styles.suggestionText}>建议：{issue.suggestion}</div>
        </div>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}

      <Card className={styles.inputCard}>
        <div className={styles.sectionHeader}>
          <div>
            <Typography.Title level={5} className={styles.sectionTitle}>
              相对路径清单
            </Typography.Title>
            <Typography.Text type="secondary">
              每行一个路径，支持 / 与 \\；不会访问文件系统或读取本地文件。
            </Typography.Text>
          </div>
          <Space wrap>
            <Button icon={<ExperimentOutlined />} onClick={() => setInput(SAMPLE_INPUT)}>
              示例
            </Button>
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setInput('');
                setQuery('');
                setFilter('all');
                setPage(1);
              }}
            >
              清空
            </Button>
          </Space>
        </div>

        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={'src/index.ts\nassets/logo.png\n../shared/config.json'}
          autoSize={{ minRows: 8, maxRows: 18 }}
          maxLength={MAX_INPUT_CHARACTERS}
          className={styles.pathInput}
          aria-label="相对文件路径列表"
        />
        <div className={styles.inputMeta}>
          <span>
            {input.length.toLocaleString()} / {MAX_INPUT_CHARACTERS.toLocaleString()} 字符
          </span>
          <span>最多分析 {MAX_INPUT_LINES.toLocaleString()} 行</span>
          <span>段长度阈值 {MAX_SEGMENT_LENGTH} UTF-16 code units</span>
        </div>
      </Card>

      <Alert
        type="info"
        showIcon
        message="固定报告 Windows 风险，并检查大小写与 Unicode 冲突"
        description="Windows 非法字符、保留设备名、段尾点/空格等规则不代表 Linux 限制；Linux 通常不强制这些规则。大小写比较使用稳定的 toLowerCase，并非完整 Unicode case folding；Unicode 冲突使用完整路径 NFC/NFD 规范化，且不会把不同目录误判为同一路径。260 字符仅为长路径兼容性提示，不是所有平台的硬限制。"
      />

      {!result.normalizationSupported ? (
        <Alert
          type="warning"
          showIcon
          message="当前环境不支持可靠的 String.normalize，已跳过 NFC/NFD 冲突检查。"
        />
      ) : null}

      {result.truncated ? (
        <Alert
          type="warning"
          showIcon
          message="输入已达到处理上限，仅分析前一部分"
          description={`最多处理 ${MAX_INPUT_LINES} 行或 ${MAX_INPUT_CHARACTERS.toLocaleString()} 字符；${result.truncationReason === 'lines' ? '本次因行数上限截断。' : '本次因字符数上限截断。'}`}
        />
      ) : null}

      <div className={styles.stats}>
        <div className={styles.statCard} data-tone="blue">
          <span>路径总数</span>
          <strong>{result.stats.totalPaths}</strong>
          <small>已分析 {result.stats.totalLines} 行，空行 {result.stats.blankLines}</small>
        </div>
        <div className={styles.statCard} data-tone="red">
          <span>错误项</span>
          <strong>{result.stats.errors}</strong>
          <small>非法路径 {result.stats.illegalPaths} 个</small>
        </div>
        <div className={styles.statCard} data-tone="gold">
          <span>警告项</span>
          <strong>{result.stats.warnings}</strong>
          <small>含冲突条目与重复路径 {result.stats.duplicatePaths} 条</small>
        </div>
        <div className={styles.statCard} data-tone="purple">
          <span>冲突组</span>
          <strong>{result.stats.conflictGroups}</strong>
          <small>
            大小写 {result.stats.caseConflictGroups} · Unicode{' '}
            {result.stats.unicodeConflictGroups}
          </small>
        </div>
        <div className={styles.statCard} data-tone="red">
          <span>非法路径数</span>
          <strong>{result.stats.illegalPaths}</strong>
          <small>至少包含一个错误的去重行号</small>
        </div>
      </div>

      {result.stats.totalPaths > 0 && result.stats.issueCount === 0 ? (
        <Alert
          type="success"
          showIcon
          message="未发现当前规则覆盖的问题"
          description="这不保证路径在所有文件系统、同步工具或解压软件中都可用；仍建议在目标平台实际验证。"
        />
      ) : null}

      <Card className={styles.resultsCard}>
        <div className={styles.resultsToolbar}>
          <Space wrap>
            <Segmented options={FILTER_OPTIONS} value={filter} onChange={handleFilterChange} />
            <Input
              allowClear
              prefix={<SearchOutlined />}
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              placeholder="搜索路径、行号、规则或规范键"
              className={styles.searchInput}
              aria-label="搜索检查结果"
            />
          </Space>
          <Space wrap>
            <Button icon={<CopyOutlined />} onClick={handleCopy}>
              复制报告
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleDownloadCsv}>
              下载 CSV
            </Button>
          </Space>
        </div>

        <div className={styles.resultSummary}>
          当前显示 {filteredIssues.length} / {result.issues.length} 条问题；冲突行可展开查看同组全部路径与规范键。
        </div>

        <Table<PathIssue>
          rowKey="id"
          columns={columns}
          dataSource={filteredIssues}
          size="small"
          scroll={{ x: 980 }}
          pagination={{
            current: page,
            pageSize,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50],
            showTotal: (total) => `共 ${total} 条`,
            onChange: (nextPage, nextPageSize) => {
              setPage(nextPage);
              setPageSize(nextPageSize);
            },
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={input.length === 0 ? '请输入路径后开始检查' : '当前筛选范围内没有问题'}
              />
            ),
          }}
          expandable={{
            rowExpandable: (issue) => Boolean(issue.conflict),
            expandedRowRender: (issue) => {
              const group = issue.conflict;
              if (!group) {
                return null;
              }

              return (
                <div className={styles.conflictDetails}>
                  <Space size={6} wrap>
                    <Tag color="purple">{group.id}</Tag>
                    <span>目录：{group.directory}</span>
                  </Space>
                  <div className={styles.canonicalKey} style={monoStyle}>
                    规范键：{group.canonicalKey}
                  </div>
                  <ul>
                    {group.members.map((member) => (
                      <li key={`${group.id}-${member.line}`} style={monoStyle}>
                        行 {member.line}：{formatPathForDisplay(member.path)}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            },
          }}
        />
      </Card>
    </div>
  );
}
