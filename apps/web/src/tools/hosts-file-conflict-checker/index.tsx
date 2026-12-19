'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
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
import { DEFAULT_PAGE_SIZE, SAMPLE_HOSTS_INPUT } from './constants';
import { getToolMessages } from './i18n';
import {
  analyzeHosts,
  filterRows,
  getRowSeverity,
  rowsToCsv,
  rowsToJson,
  type DiagnosticRow,
  type HostIssue,
  type RowSeverity,
  type SeverityFilter,
} from './utils/hosts';
import styles from './index.module.css';

const SEVERITY_COLORS: Record<RowSeverity, string> = {
  error: 'red',
  warning: 'orange',
  info: 'blue',
  ok: 'green',
};

function issueIdentity(item: HostIssue): string {
  return `${item.code}:${item.lineNumber}:${item.hostname}:${item.firstLineNumber ?? ''}`;
}

const HostsFileConflictChecker: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [messageApi, contextHolder] = message.useMessage();
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_HOSTS_INPUT);
  const [severity, setSeverity] = React.useState<SeverityFilter>('all');
  const [query, setQuery] = React.useState('');

  const analysis = React.useMemo(() => analyzeHosts(input), [input]);
  const formatIssue = React.useCallback(
    (item: HostIssue) => text.issuesText[item.code](item),
    [text],
  );
  const filteredRows = React.useMemo(
    () => filterRows(analysis.rows, { severity, query }, formatIssue),
    [analysis.rows, formatIssue, query, severity],
  );

  const copy = async (format: 'JSON' | 'CSV') => {
    if (filteredRows.length === 0) return;
    const content = format === 'JSON'
      ? rowsToJson(filteredRows, formatIssue)
      : rowsToCsv(filteredRows, formatIssue);
    try {
      await copyToClipboard(content);
      messageApi.success(text.copySuccess(format));
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const resetFilters = () => {
    setSeverity('all');
    setQuery('');
  };

  const severityOptions: Array<{ value: SeverityFilter; label: string }> = [
    { value: 'all', label: text.severityAll },
    ...(['error', 'warning', 'info', 'ok'] as const).map((level) => ({
      value: level,
      label: text.severity[level],
    })),
  ];

  const columns: ColumnsType<DiagnosticRow> = [
    {
      title: text.line,
      dataIndex: 'lineNumbers',
      key: 'lineNumbers',
      width: 142,
      render: (lineNumbers: number[]) => (
        <div className={styles.lineNumbers}>
          {lineNumbers.map((lineNumber) => (
            <Tag key={lineNumber} bordered={false}>{lineNumber}</Tag>
          ))}
        </div>
      ),
    },
    {
      title: text.severityColumn,
      key: 'severity',
      width: 90,
      render: (_, row) => {
        const level = getRowSeverity(row);
        return <Tag color={SEVERITY_COLORS[level]}>{text.severity[level]}</Tag>;
      },
    },
    {
      title: text.hostname,
      dataIndex: 'hostname',
      key: 'hostname',
      width: 220,
      render: (hostname: string, row) => (
        <div className={styles.hostCell}>
          <code className={styles.mono}>{hostname || '—'}</code>
          {row.sources.length > 1 ? (
            <Typography.Text type="secondary" className={styles.sourceCount}>
              {text.sourceCount(row.sources.length)}
            </Typography.Text>
          ) : null}
        </div>
      ),
    },
    {
      title: text.ipAddresses,
      dataIndex: 'ipAddresses',
      key: 'ipAddresses',
      width: 230,
      render: (addresses: string[]) => (
        <div className={styles.addressList}>
          {addresses.map((address) => <code key={address}>{address || '—'}</code>)}
        </div>
      ),
    },
    {
      title: text.issues,
      key: 'issues',
      render: (_, row) => {
        const uniqueIssues = row.issues.filter(
          (item, index, all) => all.findIndex((other) => issueIdentity(other) === issueIdentity(item)) === index,
        );
        if (uniqueIssues.length === 0) {
          return <Typography.Text type="secondary">{text.noIssues}</Typography.Text>;
        }
        return (
          <div className={styles.issueList}>
            {uniqueIssues.map((item, index) => (
              <div key={`${issueIdentity(item)}:${index}`} className={styles.issue}>
                <Tag color={SEVERITY_COLORS[item.severity]} bordered={false}>
                  {text.severity[item.severity]}
                </Tag>
                <span>{formatIssue(item)}</span>
              </div>
            ))}
          </div>
        );
      },
    },
  ];

  const stats = analysis.stats;
  const statItems = [
    { label: text.stats.totalLines, value: stats.totalLines },
    { label: text.stats.activeLines, value: stats.activeLines },
    { label: text.stats.validLines, value: stats.validLines },
    { label: text.stats.validMappings, value: stats.validMappings },
    { label: text.stats.uniqueHosts, value: stats.uniqueHosts },
    { label: text.stats.errors, value: stats.errors, tone: 'error' },
    { label: text.stats.warnings, value: stats.warnings, tone: 'warning' },
    { label: text.stats.infos, value: stats.infos, tone: 'info' },
  ] as const;

  return (
    <div className={styles.container}>
      {contextHolder}
      <Tag icon={<SafetyCertificateOutlined />} color="green">{text.pureLocal}</Tag>

      <Card
        size="small"
        title={text.inputTitle}
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              onClick={() => {
                setInput(SAMPLE_HOSTS_INPUT);
                resetFilters();
              }}
            >
              {text.loadSample}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              {text.clear}
            </Button>
          </Space>
        }
      >
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={text.placeholder}
          aria-label={text.inputTitle}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoSize={{ minRows: 8, maxRows: 20 }}
          className={styles.editor}
        />
        <div className={styles.inputFooter}>
          <span>{text.inputHint}</span>
          <span className={styles.charCount}>{text.chars(input.length)}</span>
        </div>
        <Alert
          className={styles.scopeAlert}
          type="info"
          showIcon
          message={text.privacyTitle}
          description={text.privacyDescription}
        />
      </Card>

      <section className={styles.statsGrid} aria-label={text.resultsTitle}>
        {statItems.map((item) => (
          <div
            key={item.label}
            className={`${styles.statCard} ${'tone' in item ? styles[item.tone] ?? '' : ''}`}
          >
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </section>

      <Card
        size="small"
        title={text.resultsTitle}
        extra={
          <Space wrap>
            <Typography.Text type="secondary">
              {text.resultSummary(
                filteredRows.length,
                analysis.rows.length,
                stats.duplicateMappings,
                stats.duplicateAssignments,
              )}
            </Typography.Text>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={filteredRows.length === 0}
              onClick={() => void copy('JSON')}
            >
              {text.copyJson}
            </Button>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={filteredRows.length === 0}
              onClick={() => void copy('CSV')}
            >
              {text.copyCsv}
            </Button>
          </Space>
        }
      >
        <div className={styles.filters}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={text.searchPlaceholder}
            aria-label={text.searchPlaceholder}
            className={styles.searchInput}
          />
          <Select<SeverityFilter>
            value={severity}
            options={severityOptions}
            onChange={setSeverity}
            aria-label={text.severityColumn}
            className={styles.severitySelect}
          />
        </div>

        {input.length === 0 ? (
          <Empty description={text.emptyInput} />
        ) : analysis.stats.activeLines === 0 ? (
          <Empty description={text.emptyBlank} />
        ) : (
          <Table<DiagnosticRow>
            rowKey="key"
            size="small"
            columns={columns}
            dataSource={filteredRows}
            scroll={{ x: 980 }}
            locale={{ emptyText: text.emptyFiltered }}
            pagination={{
              defaultPageSize: DEFAULT_PAGE_SIZE,
              showSizeChanger: true,
              pageSizeOptions: [10, 25, 50, 100],
              showTotal: (total, range) => text.paginationTotal(range[0], range[1], total),
            }}
            expandable={{
              rowExpandable: (row) => row.sources.length > 0,
              expandedRowRender: (row) => (
                <div className={styles.sources}>
                  <Typography.Text type="secondary">{text.sourcesTitle}</Typography.Text>
                  {row.sources.map((source, index) => (
                    <div
                      key={`${source.lineNumber}:${source.hostname}:${index}`}
                      className={styles.source}
                    >
                      <Space size={6} wrap>
                        <Tag>{text.sourceLine} {source.lineNumber}</Tag>
                        <code className={styles.mono}>{source.ip}</code>
                        <span>→</span>
                        <code className={styles.mono}>{source.hostname}</code>
                      </Space>
                      {source.issues.length > 0 ? (
                        <div className={styles.sourceIssues}>
                          {source.issues.map((item, issueIndex) => (
                            <span key={`${issueIdentity(item)}:${issueIndex}`}>
                              [{text.severity[item.severity]}] {formatIssue(item)}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ),
            }}
          />
        )}
      </Card>
    </div>
  );
};

export default HostsFileConflictChecker;
