'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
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
import {
  ClearOutlined,
  CopyOutlined,
  ExperimentOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useI18n } from '@/lib/i18n/i18n-provider';
import { copyToClipboard } from '@/lib/utils';
import { SAMPLE_CURRENT, SAMPLE_TEMPLATE } from './constants';
import { analyzeEnvContract, filterEnvIssues } from './diff';
import { reportToCsv, reportToJson } from './exporters';
import { toolText, type ToolMessageKey } from './i18n';
import MaskedTextArea from './masked-text-area';
import type { EnvIssue, EnvSide, IssueCategory, IssueFilter, IssueStatus } from './types';
import styles from './index.module.css';

const { Title, Text, Paragraph } = Typography;

const STATUS_COLORS: Record<IssueStatus, string> = {
  missing: 'red',
  extra: 'orange',
  'template-empty': 'gold',
  'current-empty': 'gold',
  'both-empty': 'volcano',
  duplicate: 'purple',
  invalid: 'red',
};

const EnvContractDiff: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const t = React.useCallback(
    (key: ToolMessageKey, params?: Record<string, string | number>) =>
      toolText(language, key, params),
    [language],
  );

  const [template, setTemplate] = React.useState(defaultInput || SAMPLE_TEMPLATE);
  const [current, setCurrent] = React.useState(SAMPLE_CURRENT);
  const [filter, setFilter] = React.useState<IssueFilter>('all');
  const [query, setQuery] = React.useState('');

  const report = React.useMemo(() => analyzeEnvContract({ template, current }), [template, current]);
  const visibleIssues = React.useMemo(
    () => filterEnvIssues(report.issues, filter, query),
    [report.issues, filter, query],
  );
  const hasInput = template.trim() !== '' || current.trim() !== '';
  const hasDuplicates = report.stats.duplicate > 0;

  const stats: Array<{ key: keyof typeof report.stats; label: string }> = [
    { key: 'missing', label: t('missing') },
    { key: 'extra', label: t('extra') },
    { key: 'empty', label: t('empty') },
    { key: 'duplicate', label: t('duplicate') },
    { key: 'invalid', label: t('invalid') },
    { key: 'common', label: t('common') },
  ];

  const copyReport = async (format: 'json' | 'csv') => {
    try {
      await copyToClipboard(format === 'json' ? reportToJson(report) : reportToCsv(report));
      message.success(t(format === 'json' ? 'copiedJson' : 'copiedCsv'));
    } catch {
      message.error(t('copyFailed'));
    }
  };

  const sideLabel = (side: EnvSide | 'both') => {
    if (side === 'template') return t('sideTemplate');
    if (side === 'current') return t('sideCurrent');
    return t('sideBoth');
  };

  const statusLabel = (status: IssueStatus) => t(`status${status
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')}` as ToolMessageKey);

  const renderLines = (lines: number[]) =>
    lines.length > 0 ? (
      <span className={styles.lineNumbers}>{lines.join(', ')}</span>
    ) : (
      <span className={styles.emptyLine}>—</span>
    );

  const columns: ColumnsType<EnvIssue> = [
    {
      title: t('columnKey'),
      dataIndex: 'key',
      key: 'key',
      width: 190,
      render: (key: string | null) =>
        key === null ? <Text type="secondary">—</Text> : <span className={styles.keyCell}>{key}</span>,
    },
    {
      title: t('columnStatus'),
      dataIndex: 'status',
      key: 'status',
      width: 230,
      render: (status: IssueStatus) => <Tag color={STATUS_COLORS[status]}>{statusLabel(status)}</Tag>,
    },
    {
      title: t('columnSide'),
      dataIndex: 'side',
      key: 'side',
      width: 150,
      render: (side: EnvSide | 'both') => sideLabel(side),
    },
    {
      title: t('columnTemplateLines'),
      dataIndex: 'templateLines',
      key: 'templateLines',
      width: 120,
      render: renderLines,
    },
    {
      title: t('columnCurrentLines'),
      dataIndex: 'currentLines',
      key: 'currentLines',
      width: 120,
      render: renderLines,
    },
    {
      title: t('columnDetail'),
      key: 'detail',
      render: (_, issue) =>
        issue.category === 'invalid' && issue.errorCode ? (
          <Text type="secondary">{t(`error.${issue.errorCode}`)}</Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
  ];

  const sourceMeta = (source: typeof report.template) =>
    t('sourceSummary', {
      keys: source.keyCount,
      entries: source.definitionCount,
      errors: source.errorCount,
    });

  return (
    <div className={styles.tool}>
      <Alert
        className={styles.privacy}
        type="info"
        showIcon
        message={t('privacyTitle')}
        description={t('privacyDescription')}
      />

      <div className={styles.toolbar}>
        <Space wrap>
          <Button
            icon={<ExperimentOutlined />}
            onClick={() => {
              setTemplate(SAMPLE_TEMPLATE);
              setCurrent(SAMPLE_CURRENT);
            }}
          >
            {t('loadExample')}
          </Button>
          <Button
            icon={<ClearOutlined />}
            onClick={() => {
              setTemplate('');
              setCurrent('');
            }}
          >
            {t('clearAll')}
          </Button>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
          >
            {t('resetFilters')}
          </Button>
        </Space>
        <Text type="secondary">{t('parseNote')}</Text>
      </div>

      <div className={styles.sourceGrid}>
        <Card className={styles.sourceCard} size="small" title={t('templateLabel')}>
          <MaskedTextArea
            value={template}
            onChange={setTemplate}
            ariaLabel={t('templateLabel')}
            placeholder={t('templatePlaceholder')}
          />
          <Text className={styles.sourceMeta}>{sourceMeta(report.template)}</Text>
        </Card>
        <Card className={styles.sourceCard} size="small" title={t('currentLabel')}>
          <MaskedTextArea
            value={current}
            onChange={setCurrent}
            ariaLabel={t('currentLabel')}
            placeholder={t('currentPlaceholder')}
          />
          <Text className={styles.sourceMeta}>{sourceMeta(report.current)}</Text>
        </Card>
      </div>
      <Paragraph className={styles.hint}>{t('pasteHint')}</Paragraph>

      <div className={styles.stats}>
        {stats.map(({ key, label }) => (
          <div
            key={key}
            className={`${styles.stat} ${key === 'missing' ? styles.statMissing : ''} ${
              key === 'extra' ? styles.statExtra : ''
            } ${key === 'empty' ? styles.statExtra : ''} ${
              key === 'duplicate' || key === 'invalid' ? styles.statDuplicate : ''
            }`}
          >
            <span className={styles.statValue}>{report.stats[key]}</span>
            <span className={styles.statLabel}>{label}</span>
          </div>
        ))}
      </div>

      <Alert type="info" showIcon message={t('valuesNotCompared')} />
      {hasDuplicates && <Alert type="warning" showIcon message={t('duplicateWarning')} />}

      <Card size="small">
        <div className={styles.resultHeader}>
          <Title level={4} className={styles.resultTitle}>
            {t('resultsTitle')}
          </Title>
          <div className={styles.actions}>
            <Button icon={<CopyOutlined />} onClick={() => void copyReport('json')} disabled={!hasInput}>
              {t('copyJson')}
            </Button>
            <Button icon={<CopyOutlined />} onClick={() => void copyReport('csv')} disabled={!hasInput}>
              {t('copyCsv')}
            </Button>
          </div>
        </div>
        <Paragraph className={styles.hint}>{t('exportHint')}</Paragraph>

        {report.issues.length > 0 && (
          <div className={styles.filters}>
            <Select<IssueFilter>
              value={filter}
              onChange={setFilter}
              style={{ minWidth: 190 }}
              aria-label={t('allStatuses')}
              options={[
                { value: 'all', label: t('allStatuses') },
                ...(['missing', 'extra', 'empty', 'duplicate', 'invalid'] as IssueCategory[]).map(
                  (category) => ({ value: category, label: t(category) }),
                ),
              ]}
            />
            <Input.Search
              className={styles.search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('searchPlaceholder')}
              allowClear
              aria-label={t('searchPlaceholder')}
            />
            <Text className={styles.count}>
              {t('showingCount', { visible: visibleIssues.length, total: report.issues.length })}
            </Text>
          </div>
        )}

        {report.issues.length === 0 ? (
          <Empty
            description={hasInput ? t('noIssues') : t('emptyWorkspace')}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : visibleIssues.length === 0 ? (
          <Empty description={t('noFilteredIssues')} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <Table<EnvIssue>
            rowKey={(issue) =>
              `${issue.key ?? 'invalid'}-${issue.status}-${issue.side}-${issue.templateLines.join('.')}-${issue.currentLines.join('.')}`
            }
            columns={columns}
            dataSource={visibleIssues}
            size="small"
            scroll={{ x: 900 }}
            pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 25, 50] }}
          />
        )}
      </Card>
    </div>
  );
};

export default EnvContractDiff;
