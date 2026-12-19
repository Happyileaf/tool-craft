'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  ExperimentOutlined,
  SearchOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { SAMPLE_REF_INPUT } from './constants';
import { getToolMessages } from './i18n';
import { buildCsvReport, buildJsonReport } from './utils/report';
import {
  filterRefRows,
  getRowStatus,
  validateRefLines,
  type RefIssue,
  type RefLineResult,
  type RefMode,
  type StatusFilter,
} from './utils/refValidator';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
  wordBreak: 'break-all',
};

const STATUS_COLORS = {
  valid: 'green',
  warning: 'orange',
  error: 'red',
} as const;

const GitRefNameValidator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_REF_INPUT);
  const [mode, setMode] = React.useState<RefMode>('branch');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [query, setQuery] = React.useState('');
  const [messageApi, contextHolder] = message.useMessage();

  const result = React.useMemo(() => validateRefLines(input, mode), [input, mode]);
  const rows = React.useMemo(
    () => filterRefRows(result.rows, statusFilter, query),
    [result.rows, statusFilter, query],
  );

  const formatIssue = React.useCallback(
    (issue: RefIssue): string => {
      const template =
        issue.severity === 'error' ? text.errors[issue.code] : text.warnings[issue.code];
      return template
        .replace(/\{lines\}/g, issue.relatedLines.join(', '))
        .replace(/\{ref\}/g, issue.relatedRef ?? '');
    },
    [text],
  );

  const copy = async (content: string, target: string) => {
    if (!content) return;
    try {
      await copyToClipboard(content);
      messageApi.success(text.copySuccess(target));
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const columns: ColumnsType<RefLineResult> = [
    {
      title: text.line,
      dataIndex: 'lineNumber',
      width: 72,
      render: (lineNumber: number) => <Typography.Text code>{lineNumber}</Typography.Text>,
    },
    {
      title: text.status,
      key: 'status',
      width: 92,
      render: (_, row) => {
        const status = getRowStatus(row);
        return <Tag color={STATUS_COLORS[status]}>{text.statuses[status]}</Tag>;
      },
    },
    {
      title: text.input,
      dataIndex: 'input',
      width: 220,
      render: (value: string) => <code style={monoStyle}>{value}</code>,
    },
    {
      title: text.fullRef,
      dataIndex: 'fullRef',
      width: 280,
      render: (fullRef: string | null) =>
        fullRef === null ? (
          <Typography.Text type="secondary">—</Typography.Text>
        ) : (
          <code style={monoStyle}>{fullRef}</code>
        ),
    },
    {
      title: text.issues,
      key: 'issues',
      render: (_, row) =>
        row.issues.length === 0 ? (
          <Typography.Text type="secondary">{text.noIssues}</Typography.Text>
        ) : (
          <Space direction="vertical" size={5} style={{ width: '100%' }}>
            {row.issues.map((issue, index) => (
              <div key={`${issue.code}-${index}`}>
                <Tag color={issue.severity === 'error' ? 'red' : 'orange'}>{issue.code}</Tag>
                <Typography.Text>{formatIssue(issue)}</Typography.Text>
              </div>
            ))}
          </Space>
        ),
    },
  ];

  const hasInput = input.length > 0;

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Tag icon={<SafetyCertificateOutlined />} color="green">
        {text.pureLocal}
      </Tag>

      <Card
        size="small"
        title={text.inputTitle}
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              onClick={() => setInput(SAMPLE_REF_INPUT)}
            >
              {text.loadSample}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              {text.clear}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={text.placeholder}
            aria-label={text.inputTitle}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 7, maxRows: 18 }}
            style={monoStyle}
          />
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Segmented
              value={mode}
              onChange={(value) => setMode(value as RefMode)}
              aria-label={text.modeLabel}
              options={(Object.keys(text.modes) as RefMode[]).map((value) => ({
                value,
                label: text.modes[value],
              }))}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.modeHints[mode]}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.inputHint}
            </Typography.Text>
          </Space>
          <Alert type="info" showIcon message={text.scopeNote} />
        </Space>
      </Card>

      <Card
        size="small"
        title={text.resultsTitle}
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={result.rows.length === 0}
              onClick={() => void copy(buildJsonReport(result, formatIssue), 'JSON')}
            >
              {text.copyJson}
            </Button>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={result.rows.length === 0}
              onClick={() => void copy(buildCsvReport(result, formatIssue, text.csvHeaders), 'CSV')}
            >
              {text.copyCsv}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 32px' }}>
            <Statistic title={text.statistics.total} value={result.totalCount} />
            <Statistic
              title={text.statistics.passed}
              value={result.passedCount}
              valueStyle={{ color: result.passedCount > 0 ? '#3f8600' : undefined }}
            />
            <Statistic
              title={text.statistics.errors}
              value={result.errorCount}
              valueStyle={{ color: result.errorCount > 0 ? '#cf1322' : undefined }}
            />
            <Statistic
              title={text.statistics.warnings}
              value={result.warningCount}
              valueStyle={{ color: result.warningCount > 0 ? '#d46b08' : undefined }}
            />
            <Statistic title={text.statistics.blank} value={result.blankLineCount} />
          </div>

          <Space wrap>
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={text.searchPlaceholder}
              prefix={<SearchOutlined />}
              allowClear
              style={{ width: 300, maxWidth: '100%' }}
              aria-label={text.searchPlaceholder}
            />
            <Select<StatusFilter>
              value={statusFilter}
              onChange={setStatusFilter}
              aria-label={text.filterLabel}
              style={{ width: 150 }}
              options={(Object.keys(text.filters) as StatusFilter[]).map((value) => ({
                value,
                label: text.filters[value],
              }))}
            />
            <Typography.Text type="secondary">
              {text.summary(result.passedCount, result.errorCount, result.warningCount)}
            </Typography.Text>
          </Space>

          {!hasInput ? (
            <Empty description={text.emptyInput} />
          ) : result.rows.length === 0 ? (
            <Empty description={text.blankInput} />
          ) : rows.length === 0 ? (
            <Empty description={text.noFilteredRows} />
          ) : (
            <Table<RefLineResult>
              rowKey={(row) => `${row.lineNumber}-${row.mode}`}
              size="small"
              columns={columns}
              dataSource={rows}
              pagination={rows.length > 10 ? { pageSize: 10, hideOnSinglePage: true } : false}
              scroll={{ x: 1080 }}
            />
          )}
        </Space>
      </Card>
    </Space>
  );
};

export default GitRefNameValidator;
