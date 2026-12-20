'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Input,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  EMPTY_CONSTRAINTS_PLACEHOLDER,
  SAMPLE_CONSTRAINTS,
  SAMPLE_INPUT,
} from './constants';
import { auditRequirements, DEFAULT_FILTERS, filterAudit } from './utils/audit';
import {
  downloadTextFile,
  issuesToCsv,
  reportToJson,
} from './utils/exporters';
import type {
  AuditIssue,
  FileSide,
  IssueCategory,
  PackageGroup,
  RequirementEntry,
  SortDirection,
  SortField,
} from './utils/types';
import styles from './index.module.css';

const CATEGORY_OPTIONS: { value: IssueCategory | 'all'; label: string }[] = [
  { value: 'all', label: '全部问题类型' },
  { value: 'conflict', label: '冲突' },
  { value: 'duplicate', label: '重复' },
  { value: 'invalid', label: '无效行 / 错误' },
  { value: 'unsupported', label: '无法判定 / 未支持' },
  { value: 'information', label: '信息' },
];

const SIDE_OPTIONS = [
  { value: 'all', label: '两个来源' },
  { value: 'requirements', label: 'requirements' },
  { value: 'constraints', label: 'constraints' },
];

const SEVERITY_COLOR = {
  error: 'red',
  warning: 'orange',
  info: 'blue',
} as const;

const CATEGORY_LABEL: Record<IssueCategory, string> = {
  conflict: '冲突',
  duplicate: '重复',
  invalid: '无效',
  unsupported: '边界 / 警告',
  information: '信息',
};

function locationText(issue: AuditIssue): string {
  if (issue.locations.length === 0) return '—';
  return issue.locations
    .map((location) => {
      if (location.side === 'global') return '全局';
      const range =
        location.startLine === location.endLine
          ? `${location.startLine}`
          : `${location.startLine}-${location.endLine}`;
      return `${location.side === 'requirements' ? 'req' : 'con'}:${range}`;
    })
    .join('；');
}

function entryLocation(entry: RequirementEntry): string {
  const range = entry.startLine === entry.endLine
    ? `${entry.startLine}`
    : `${entry.startLine}-${entry.endLine}`;
  return `${entry.side}:${range}`;
}

const ISSUE_COLUMNS: ColumnsType<AuditIssue> = [
  {
    title: '级别',
    dataIndex: 'severity',
    width: 82,
    render: (severity: AuditIssue['severity'], issue) => (
      <Tag color={SEVERITY_COLOR[severity]}>{CATEGORY_LABEL[issue.category]}</Tag>
    ),
  },
  {
    title: '包 / 代码',
    width: 190,
    render: (_: unknown, issue) => (
      <div>
        <div className={styles.packageName}>{issue.packageName ?? '全局 / 指令'}</div>
        <div className={styles.code}>{issue.code}</div>
      </div>
    ),
  },
  {
    title: '位置',
    width: 190,
    render: (_: unknown, issue) => (
      <span className={styles.mono}>{locationText(issue)}</span>
    ),
  },
  {
    title: '说明与约束',
    render: (_: unknown, issue) => (
      <div>
        <div>{issue.message}</div>
        {issue.constraints.length > 0 && (
          <div className={styles.constraintList}>
            {issue.constraints.map((constraint) => (
              <Tag key={constraint}>{constraint}</Tag>
            ))}
          </div>
        )}
      </div>
    ),
  },
];

const ENTRY_COLUMNS: ColumnsType<RequirementEntry> = [
  {
    title: '来源行',
    width: 155,
    render: (_: unknown, entry) => <span className={styles.mono}>{entryLocation(entry)}</span>,
  },
  {
    title: '分类',
    dataIndex: 'kind',
    width: 120,
    render: (kind: RequirementEntry['kind'], entry) => (
      <Space size={4} wrap>
        <Tag>{kind}</Tag>
        {entry.status === 'invalid' && <Tag color="red">invalid</Tag>}
        {entry.status === 'registered' && <Tag color="orange">registered</Tag>}
      </Space>
    ),
  },
  {
    title: '规范化包名',
    dataIndex: 'name',
    width: 180,
    render: (name: string | null) => name ?? <span className={styles.muted}>—</span>,
  },
  {
    title: '原始逻辑行',
    dataIndex: 'raw',
    render: (raw: string, entry) => (
      <div>
        <div className={styles.mono}>{raw}</div>
        {entry.marker && <div className={styles.code}>marker: {entry.marker}</div>}
        {entry.reference && <div className={styles.code}>{entry.reference}</div>}
      </div>
    ),
  },
];

const PythonRequirementsAudit: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [requirements, setRequirements] = React.useState(defaultInput || SAMPLE_INPUT);
  const [constraints, setConstraints] = React.useState(defaultInput ? '' : SAMPLE_CONSTRAINTS);
  const [query, setQuery] = React.useState(DEFAULT_FILTERS.query);
  const [category, setCategory] = React.useState(DEFAULT_FILTERS.category);
  const [side, setSide] = React.useState<FileSide | 'all'>(DEFAULT_FILTERS.side);
  const [onlyWithIssues, setOnlyWithIssues] = React.useState(false);
  const [sortField, setSortField] = React.useState<SortField>(DEFAULT_FILTERS.sortField);
  const [sortDirection, setSortDirection] = React.useState<SortDirection>(
    DEFAULT_FILTERS.sortDirection,
  );

  const report = React.useMemo(
    () =>
      auditRequirements(
        requirements,
        constraints.trim() ? constraints : undefined,
      ),
    [requirements, constraints],
  );
  const filtered = React.useMemo(
    () =>
      filterAudit(report, {
        query,
        category,
        side,
        onlyWithIssues,
        sortField,
        sortDirection,
      }),
    [report, query, category, side, onlyWithIssues, sortField, sortDirection],
  );

  const handleLoadSample = (): void => {
    setRequirements(SAMPLE_INPUT);
    setConstraints(SAMPLE_CONSTRAINTS);
  };

  const handleClear = (): void => {
    setRequirements('');
    setConstraints('');
  };

  const handleCopy = async (format: 'json' | 'csv'): Promise<void> => {
    const content = format === 'json' ? reportToJson(report) : issuesToCsv(report.issues);
    await copyToClipboard(content);
    message.success(`已复制完整${format.toUpperCase()}报告（不受筛选影响）`);
  };

  const handleDownload = (format: 'json' | 'csv'): void => {
    if (format === 'json') {
      downloadTextFile(
        reportToJson(report),
        'python-requirements-audit.json',
        'application/json;charset=utf-8',
      );
    } else {
      downloadTextFile(
        issuesToCsv(report.issues),
        'python-requirements-audit-issues.csv',
        'text/csv;charset=utf-8',
      );
    }
  };

  const packageColumns: ColumnsType<PackageGroup> = [
    {
      title: '规范化包名',
      dataIndex: 'name',
      width: 210,
      render: (name: string, group) => (
        <Space direction="vertical" size={2}>
          <span className={styles.packageName}>{name}</span>
          {group.originalNames.some((original) => original !== name) && (
            <span className={styles.code}>{group.originalNames.join(' / ')}</span>
          )}
        </Space>
      ),
    },
    {
      title: '版本约束',
      dataIndex: 'constraints',
      render: (constraintsList: string[], group) => (
        <Space size={4} wrap>
          {constraintsList.length === 0 ? <Tag>未指定版本</Tag> : null}
          {constraintsList.map((constraint) => (
            <Tag key={constraint} color="blue">{constraint}</Tag>
          ))}
          {group.extras.length > 0 && <Tag>extras: {group.extras.join(',')}</Tag>}
        </Space>
      ),
    },
    {
      title: '来源',
      width: 190,
      render: (_: unknown, group) => (
        <Space size={4} wrap>
          {group.sides.map((groupSide) => (
            <Tag key={groupSide}>{groupSide}</Tag>
          ))}
          <span className={styles.code}>{group.entries.length} 条</span>
          <div className={styles.code}>
            {group.sources.map((source) =>
              source.side === 'global'
                ? 'global'
                : `${source.side}:${source.startLine}${source.endLine > source.startLine ? `-${source.endLine}` : ''}`,
            ).join('；')}
          </div>
        </Space>
      ),
    },
    {
      title: '审计状态',
      width: 125,
      render: (_: unknown, group) =>
        group.hasError ? (
          <Tag color="red">有冲突 / 错误</Tag>
        ) : group.hasWarning ? (
          <Tag color="orange">有警告</Tag>
        ) : (
          <Tag color="green">未见冲突</Tag>
        ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card
        title="Python Requirements 审计"
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>载入示例</Button>
            <Button icon={<ClearOutlined />} onClick={handleClear}>清空</Button>
          </Space>
        }
      >
        <Alert
          type="info"
          showIcon
          className={styles.notice}
          message="纯浏览器本地分析：不执行 pip、不联网、不读取被 include 的文件。"
        />
        <div className={styles.inputGrid}>
          <div>
            <label className={styles.fieldLabel} htmlFor="python-requirements-input">
              requirements（必需，支持行延续与注释）
            </label>
            <Input.TextArea
              id="python-requirements-input"
              value={requirements}
              onChange={(event) => setRequirements(event.target.value)}
              placeholder="requests==2.32.3\nrequests>=2.31,<3"
              autoSize={{ minRows: 9, maxRows: 22 }}
              className={styles.editor}
              spellCheck={false}
            />
          </div>
          <div>
            <label className={styles.fieldLabel} htmlFor="python-constraints-input">
              constraints（可选；为空时仅审计 requirements 内部）
            </label>
            <Input.TextArea
              id="python-constraints-input"
              value={constraints}
              onChange={(event) => setConstraints(event.target.value)}
              placeholder={EMPTY_CONSTRAINTS_PLACEHOLDER}
              autoSize={{ minRows: 9, maxRows: 22 }}
              className={styles.editor}
              spellCheck={false}
            />
          </div>
        </div>
      </Card>

      <Card title="审计统计">
        <div className={styles.statsGrid}>
          <Statistic title="有效需求 / 指令" value={report.summary.validEntries + report.summary.skippedDirectives} />
          <Statistic title="无效逻辑条目" value={report.summary.invalidEntries} />
          <Statistic title="唯一规范化包名" value={report.summary.uniquePackages} />
          <Statistic title="重复报告" value={report.summary.duplicates} />
          <Statistic title="冲突报告" value={report.summary.conflicts} />
          <Statistic title="错误 / 警告" value={`${report.summary.errors} / ${report.summary.warnings}`} />
        </div>
        <div className={styles.resultHint}>
          共 {report.summary.physicalLines} 个物理行、{report.summary.logicalLines} 个逻辑条目；
          已登记 {report.summary.registeredEntries} 个 URL / 可编辑项或未完全支持指令。
          筛选后显示 {filtered.issues.length} 条问题、{filtered.packages.length} 个包。
        </div>
        <Space wrap>
          <Button icon={<CopyOutlined />} onClick={() => void handleCopy('json')}>复制完整 JSON</Button>
          <Button icon={<DownloadOutlined />} onClick={() => handleDownload('json')}>下载 JSON</Button>
          <Button icon={<CopyOutlined />} onClick={() => void handleCopy('csv')}>复制完整问题 CSV</Button>
          <Button icon={<DownloadOutlined />} onClick={() => handleDownload('csv')}>下载问题 CSV</Button>
        </Space>
      </Card>

      <Card title="问题、冲突与定位">
        <div className={styles.filterBar}>
          <Input.Search
            allowClear
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索包名、代码、说明或约束"
            className={styles.searchInput}
            aria-label="搜索审计结果"
          />
          <Select
            value={category}
            options={CATEGORY_OPTIONS}
            onChange={setCategory}
            className={styles.categorySelect}
            aria-label="按问题类型筛选"
          />
          <Select value={side} options={SIDE_OPTIONS} onChange={setSide} className={styles.sideSelect} />
          <label className={styles.switchLabel}>
            <Switch size="small" checked={onlyWithIssues} onChange={setOnlyWithIssues} />
            包列表仅显示有问题项
          </label>
        </div>
        <Table<AuditIssue>
          rowKey="id"
          columns={ISSUE_COLUMNS}
          dataSource={filtered.issues}
          pagination={{ pageSize: 8, showSizeChanger: false }}
          size="small"
          locale={{ emptyText: '当前筛选条件下没有问题。' }}
          scroll={{ x: 760 }}
        />
      </Card>

      <Card
        title="包汇总"
        extra={
          <Space wrap>
            <Select<SortField>
              value={sortField}
              onChange={setSortField}
              options={[
                { value: 'name', label: '按包名' },
                { value: 'sources', label: '按条目数' },
                { value: 'constraints', label: '按约束数' },
              ]}
              className={styles.sortSelect}
            />
            <Button
              onClick={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}
            >
              {sortDirection === 'asc' ? '升序' : '降序'}
            </Button>
          </Space>
        }
      >
        <Table<PackageGroup>
          rowKey="name"
          columns={packageColumns}
          dataSource={filtered.packages}
          pagination={{ pageSize: 10, showSizeChanger: false }}
          size="small"
          scroll={{ x: 720 }}
          expandable={{
            expandedRowRender: (group) => (
              <Table<RequirementEntry>
                rowKey="id"
                columns={ENTRY_COLUMNS}
                dataSource={group.entries}
                pagination={false}
                size="small"
              />
            ),
          }}
        />
      </Card>

      <Collapse
        items={[
          {
            key: 'entries',
            label: `全部逻辑条目与原始行（${report.entries.length}，含选项、URL 和无效行）`,
            children: (
              <Table<RequirementEntry>
                rowKey="id"
                columns={ENTRY_COLUMNS}
                dataSource={report.entries}
                pagination={{ pageSize: 12, showSizeChanger: false }}
                size="small"
                scroll={{ x: 760 }}
              />
            ),
          },
        ]}
      />

      <Card title="判定边界">
        <ul className={styles.limitations}>
          {report.limitations.map((limitation) => (
            <li key={limitation}>{limitation}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

export default PythonRequirementsAudit;
