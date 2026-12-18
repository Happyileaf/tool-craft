'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { LanguageEnum, useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  KEYSPACE_PAGE_SIZE,
  MAX_INPUT_CHARACTERS,
  MAX_ISSUE_ROWS,
  MAX_KEYSPACE_ROWS,
  MAX_RAW_ROWS,
  PARSE_DEBOUNCE_MS,
  RAW_PAGE_SIZE,
  SAMPLE_REDIS_INFO,
} from './constants';
import { toolText, type ToolMessageKey } from './i18n';
import {
  filterRawFields,
  parseRedisInfo,
  UNSECTIONED_FILTER,
} from './utils/parser';
import type {
  InfoField,
  KeyspaceEntry,
  ParseIssue,
  RedisDerivedMetrics,
  RedisInfoSummary,
  WorkerResponse,
} from './utils/types';
import styles from './index.module.css';

type SummaryKey = keyof RedisInfoSummary;
type MetricFormat =
  | 'text'
  | 'integer'
  | 'bytes'
  | 'ratio'
  | 'boolean'
  | 'progress'
  | 'status';

interface SummaryMetric {
  key: SummaryKey;
  format: MetricFormat;
}

interface MetricGroup {
  title: ToolMessageKey;
  metrics: SummaryMetric[];
}

const SUMMARY_GROUPS: MetricGroup[] = [
  {
    title: 'serverGroup',
    metrics: [
      { key: 'redis_version', format: 'text' },
      { key: 'redis_mode', format: 'text' },
      { key: 'os', format: 'text' },
      { key: 'uptime_in_days', format: 'integer' },
      { key: 'uptime_in_seconds', format: 'integer' },
    ],
  },
  {
    title: 'clientsGroup',
    metrics: [
      { key: 'connected_clients', format: 'integer' },
      { key: 'blocked_clients', format: 'integer' },
    ],
  },
  {
    title: 'memoryGroup',
    metrics: [
      { key: 'used_memory', format: 'bytes' },
      { key: 'used_memory_peak', format: 'bytes' },
      { key: 'used_memory_rss', format: 'bytes' },
      { key: 'mem_fragmentation_ratio', format: 'ratio' },
    ],
  },
  {
    title: 'persistenceGroup',
    metrics: [
      { key: 'rdb_bgsave_in_progress', format: 'progress' },
      { key: 'rdb_last_bgsave_status', format: 'status' },
      { key: 'aof_enabled', format: 'boolean' },
      { key: 'aof_rewrite_in_progress', format: 'progress' },
      { key: 'aof_last_bgrewrite_status', format: 'status' },
      { key: 'aof_last_write_status', format: 'status' },
    ],
  },
  {
    title: 'statsGroup',
    metrics: [
      { key: 'total_connections_received', format: 'integer' },
      { key: 'total_commands_processed', format: 'integer' },
      { key: 'keyspace_hits', format: 'integer' },
      { key: 'keyspace_misses', format: 'integer' },
      { key: 'expired_keys', format: 'integer' },
      { key: 'evicted_keys', format: 'integer' },
    ],
  },
];

type DerivedKey = keyof RedisDerivedMetrics;

const DERIVED_METRICS: Array<{
  key: DerivedKey;
  format: 'percent' | 'integer' | 'rate';
  hint?: ToolMessageKey;
}> = [
  { key: 'hitRate', format: 'percent', hint: 'hitRateHint' },
  { key: 'totalKeyspaceKeys', format: 'integer' },
  { key: 'totalKeyspaceExpires', format: 'integer' },
  { key: 'commandsPerSecond', format: 'rate' },
  { key: 'connectionsPerSecond', format: 'rate' },
];

function formatBytes(value: number): string {
  if (value === 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(value) / Math.log(1024)),
  );
  const scaled = value / 1024 ** index;
  return `${scaled.toLocaleString(undefined, {
    maximumFractionDigits: index === 0 ? 0 : 2,
  })} ${units[index]}`;
}

function shorten(value: string, maxLength = 360): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value;
}

const EMPTY_RESULT = parseRedisInfo('');

export default function RedisInfoSummaryTool({
  defaultInput,
}: ToolComponentProps) {
  const { language } = useI18n();
  const locale = language === LanguageEnum.ZH ? 'zh-CN' : 'en-US';
  const t = (key: ToolMessageKey, params: Record<string, string | number> = {}) =>
    toolText(language, key, params);

  const initialInput = defaultInput ?? SAMPLE_REDIS_INFO;
  const [input, setInput] = useState(initialInput);
  const [result, setResult] = useState(() => EMPTY_RESULT);
  const [parsedInput, setParsedInput] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(
    initialInput.length > 0 && initialInput.length <= MAX_INPUT_CHARACTERS,
  );
  const [parseFailed, setParseFailed] = useState(false);
  const [workerFallback, setWorkerFallback] = useState(false);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('all');
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    let disposed = false;
    let worker: Worker | null = null;

    setParseFailed(false);

    if (input.length > MAX_INPUT_CHARACTERS || input.trim() === '') {
      setResult(EMPTY_RESULT);
      setParsedInput(null);
      setIsParsing(false);
      return () => {
        disposed = true;
      };
    }

    setIsParsing(true);

    const isCurrent = () =>
      !disposed && requestId === requestIdRef.current;

    const runMainThreadFallback = () => {
      if (!isCurrent()) return;
      worker?.terminate();
      worker = null;
      setWorkerFallback(true);
      try {
        const parsed = parseRedisInfo(input);
        if (!isCurrent()) return;
        setResult(parsed);
        setParsedInput(input);
        setParseFailed(false);
      } catch {
        if (!isCurrent()) return;
        setResult(EMPTY_RESULT);
        setParsedInput(null);
        setParseFailed(true);
      } finally {
        if (isCurrent()) setIsParsing(false);
      }
    };

    const timer = window.setTimeout(() => {
      if (!isCurrent()) return;
      try {
        worker = new Worker(new URL('./parser.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          const response = event.data;
          if (!isCurrent() || response.id !== requestId) return;
          if (!response.result || response.error) {
            runMainThreadFallback();
            return;
          }
          setResult(response.result);
          setParsedInput(input);
          setParseFailed(false);
          setIsParsing(false);
        };
        worker.onerror = (event) => {
          event.preventDefault();
          runMainThreadFallback();
        };
        worker.postMessage({ id: requestId, input });
      } catch {
        runMainThreadFallback();
      }
    }, PARSE_DEBOUNCE_MS);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input]);

  const inputTooLarge = input.length > MAX_INPUT_CHARACTERS;
  const filteredFields = useMemo(
    () => filterRawFields(result.fields, { query, section }),
    [result.fields, query, section],
  );
  const visibleFields = filteredFields.slice(0, MAX_RAW_ROWS);
  const visibleKeyspace = result.keyspace.slice(0, MAX_KEYSPACE_ROWS);
  const visibleIssues = result.issues.slice(0, MAX_ISSUE_ROWS);

  useEffect(() => {
    if (
      section !== 'all' &&
      section !== UNSECTIONED_FILTER &&
      !result.sections.includes(section)
    ) {
      setSection('all');
    }
  }, [result.sections, section]);

  const resetFilters = () => {
    setQuery('');
    setSection('all');
  };

  const loadSample = () => {
    fileReadIdRef.current += 1;
    setInput(SAMPLE_REDIS_INFO);
    resetFilters();
  };

  const clearInput = () => {
    fileReadIdRef.current += 1;
    setInput('');
    resetFilters();
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    const readId = ++fileReadIdRef.current;
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      setInput(text);
      resetFilters();
    } catch {
      if (readId === fileReadIdRef.current) {
        messageApi.error(t('readFileFailed'));
      }
    }
  };

  const copyJson = async () => {
    if (!result.hasValidFields || parsedInput !== input) return;
    try {
      await copyToClipboard(JSON.stringify(result, null, 2));
      messageApi.success(t('copied'));
    } catch {
      messageApi.error(t('copyFailed'));
    }
  };

  const renderInteger = (value: number | null) =>
    value === null ? (
      <span className={styles.unknown}>{t('unknown')}</span>
    ) : (
      value.toLocaleString(locale, { maximumFractionDigits: 2 })
    );

  const renderSummaryValue = (metric: SummaryMetric) => {
    const value = result.summary[metric.key];
    if (value === null) {
      return <span className={styles.unknown}>{t('unknown')}</span>;
    }

    if (typeof value === 'string') {
      if (metric.format === 'status') {
        const ok = value.trim().toLowerCase() === 'ok';
        return (
          <Tag color={ok ? 'green' : 'red'}>
            {ok ? t('statusOk') : value}
          </Tag>
        );
      }
      return <strong className={styles.textValue}>{value}</strong>;
    }

    if (metric.format === 'boolean') {
      return (
        <Tag color={value > 0 ? 'green' : 'default'}>
          {value > 0 ? t('enabled') : t('disabled')}
        </Tag>
      );
    }
    if (metric.format === 'progress') {
      return (
        <Tag color={value > 0 ? 'processing' : 'default'}>
          {value > 0 ? t('inProgress') : t('idle')}
        </Tag>
      );
    }
    if (metric.format === 'bytes') {
      return (
        <>
          <strong>{formatBytes(value)}</strong>
          <small>{value.toLocaleString(locale)} B</small>
        </>
      );
    }
    if (metric.format === 'ratio') {
      return (
        <strong>
          {value.toLocaleString(locale, { maximumFractionDigits: 6 })}
        </strong>
      );
    }
    return <strong>{renderInteger(value)}</strong>;
  };

  const renderDerivedValue = (metric: (typeof DERIVED_METRICS)[number]) => {
    const value = result.derived[metric.key];
    if (value === null) {
      return <span className={styles.unknown}>{t('unknown')}</span>;
    }
    if (metric.format === 'percent') {
      return (
        <strong>
          {(value * 100).toLocaleString(locale, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
          %
        </strong>
      );
    }
    return (
      <strong>
        {value.toLocaleString(locale, {
          maximumFractionDigits: metric.format === 'rate' ? 2 : 0,
        })}
      </strong>
    );
  };

  const keyspaceColumns: ColumnsType<KeyspaceEntry> = [
    {
      title: t('database'),
      dataIndex: 'database',
      width: 120,
      render: (database: string) => <code>{database}</code>,
    },
    {
      title: t('keys'),
      dataIndex: 'keys',
      width: 150,
      render: renderInteger,
    },
    {
      title: t('expires'),
      dataIndex: 'expires',
      width: 180,
      render: renderInteger,
    },
    {
      title: t('avgTtl'),
      dataIndex: 'avgTtl',
      render: renderInteger,
    },
  ];

  const fieldColumns: ColumnsType<InfoField> = [
    {
      title: t('line'),
      dataIndex: 'line',
      width: 76,
    },
    {
      title: t('section'),
      dataIndex: 'section',
      width: 140,
      ellipsis: true,
      render: (sectionName: string | null) =>
        sectionName ?? (
          <Typography.Text type="secondary">{t('unsectioned')}</Typography.Text>
        ),
    },
    {
      title: t('key'),
      dataIndex: 'key',
      width: 260,
      render: (key: string) => <code className={styles.mono}>{key}</code>,
    },
    {
      title: t('value'),
      dataIndex: 'value',
      render: (value: string) => (
        <code className={styles.rawValue} title={value}>
          {shorten(value)}
        </code>
      ),
    },
  ];

  const issueMessage = (issue: ParseIssue): string => {
    if (issue.code === 'malformed-line') return t('malformedLine');
    if (issue.code === 'invalid-number') return t('invalidNumber');
    return t('invalidKeyspace');
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        {t('intro')}
      </Typography.Paragraph>

      <Card
        size="small"
        title={t('inputTitle')}
        extra={
          <span className={styles.hint}>
            {t('inputExtra', { limit: MAX_INPUT_CHARACTERS })}
          </span>
        }
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.log,.info,text/plain"
            className={styles.fileInput}
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <Button
            icon={<UploadOutlined />}
            onClick={() => fileInputRef.current?.click()}
          >
            {t('upload')}
          </Button>
          <Button icon={<FileSearchOutlined />} onClick={loadSample}>
            {t('sample')}
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input === ''}
            onClick={clearInput}
          >
            {t('clear')}
          </Button>
          <Button
            className={styles.copyButton}
            type="primary"
            ghost
            icon={<CopyOutlined />}
            disabled={
              !result.hasValidFields ||
              parsedInput !== input ||
              inputTooLarge
            }
            onClick={() => void copyJson()}
          >
            {t('copyJson')}
          </Button>
        </div>
        <Input.TextArea
          aria-label={t('inputTitle')}
          value={input}
          onChange={(event) => {
            fileReadIdRef.current += 1;
            setInput(event.target.value);
          }}
          placeholder={t('placeholder')}
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {isParsing ? (
        <div className={styles.parsing} role="status" aria-live="polite">
          <Spin size="small" />
          <Typography.Text type="secondary">{t('parsing')}</Typography.Text>
        </div>
      ) : null}
      {workerFallback ? (
        <Alert
          type="warning"
          showIcon
          message={t('workerFallback')}
        />
      ) : null}
      {inputTooLarge ? (
        <Alert
          type="error"
          showIcon
          message={t('inputTooLargeTitle')}
          description={t('inputTooLargeDescription', {
            characters: input.length,
            limit: MAX_INPUT_CHARACTERS,
          })}
        />
      ) : null}
      {parseFailed && !inputTooLarge ? (
        <Alert
          type="error"
          showIcon
          message={t('parseFailedTitle')}
          description={t('parseFailedDescription')}
        />
      ) : null}

      {result.status === 'empty' &&
      !inputTooLarge &&
      !parseFailed &&
      input.trim() === '' ? (
        <Alert
          type="info"
          showIcon
          message={t('emptyTitle')}
          description={t('emptyDescription')}
        />
      ) : null}
      {result.status === 'invalid' ? (
        <Alert
          type="warning"
          showIcon
          message={t('invalidTitle')}
          description={t('invalidDescription')}
        />
      ) : null}
      {result.status === 'partial' ? (
        <Alert
          type="warning"
          showIcon
          message={t('partialTitle')}
          description={t('partialDescription', {
            fields: result.fields.length,
            issues: result.totalIssues,
          })}
        />
      ) : null}

      {result.hasValidFields ? (
        <Card
          size="small"
          title={t('summaryTitle')}
          extra={
            <span className={styles.hint}>
              {t('statsMeta', {
                sections: result.sections.length,
                fields: result.fields.length,
                lines: result.stats.totalLines,
              })}
            </span>
          }
        >
          {SUMMARY_GROUPS.map((group) => (
            <section className={styles.group} key={group.title}>
              <h3 className={styles.groupTitle}>{t(group.title)}</h3>
              <div className={styles.metricGrid}>
                {group.metrics.map((metric) => (
                  <div className={styles.metricCard} key={metric.key}>
                    <span className={styles.metricLabel}>{t(metric.key)}</span>
                    <div className={styles.metricValue}>
                      {renderSummaryValue(metric)}
                    </div>
                    <code className={styles.metricKey}>{metric.key}</code>
                  </div>
                ))}
              </div>
            </section>
          ))}

          <section className={styles.group}>
            <h3 className={styles.groupTitle}>{t('derivedTitle')}</h3>
            <div className={styles.derivedGrid}>
              {DERIVED_METRICS.map((metric) => (
                <div className={styles.metricCard} key={metric.key}>
                  <span className={styles.metricLabel}>{t(metric.key)}</span>
                  <div className={styles.metricValue}>
                    {renderDerivedValue(metric)}
                  </div>
                  {metric.hint ? (
                    <small className={styles.metricHint}>{t(metric.hint)}</small>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        </Card>
      ) : null}

      {result.hasValidFields ? (
        <Card size="small" title={t('keyspaceTitle')}>
          {result.keyspace.length > MAX_KEYSPACE_ROWS ? (
            <Alert
              className={styles.limitAlert}
              type="info"
              showIcon
              message={t('keyspaceLimit', {
                shown: visibleKeyspace.length,
                total: result.keyspace.length,
              })}
            />
          ) : null}
          <Table<KeyspaceEntry>
            rowKey="line"
            size="small"
            columns={keyspaceColumns}
            dataSource={visibleKeyspace}
            scroll={{ x: 640 }}
            pagination={{
              pageSize: KEYSPACE_PAGE_SIZE,
              showSizeChanger: false,
              showTotal: (count) => t('totalRows', { count }),
            }}
            locale={{ emptyText: <Empty description={t('keyspaceEmpty')} /> }}
          />
        </Card>
      ) : null}

      {result.hasValidFields ? (
        <Card
          size="small"
          title={t('rawTitle')}
          extra={
            <span className={styles.hint}>
              {t('rawCount', {
                shown: visibleFields.length,
                matched: filteredFields.length,
                total: result.fields.length,
              })}
            </span>
          }
        >
          <div className={styles.filterBar}>
            <Input.Search
              allowClear
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('searchFields')}
              aria-label={t('searchFields')}
              className={styles.searchInput}
            />
            <Select
              aria-label={t('section')}
              value={section}
              onChange={setSection}
              className={styles.sectionSelect}
              options={[
                { value: 'all', label: t('allSections') },
                { value: UNSECTIONED_FILTER, label: t('unsectioned') },
                ...result.sections.map((name) => ({ value: name, label: name })),
              ]}
            />
          </div>
          {filteredFields.length > MAX_RAW_ROWS ? (
            <Alert
              className={styles.limitAlert}
              type="info"
              showIcon
              message={t('rawLimit', { limit: MAX_RAW_ROWS })}
            />
          ) : null}
          <Table<InfoField>
            rowKey="id"
            size="small"
            columns={fieldColumns}
            dataSource={visibleFields}
            scroll={{ x: 860 }}
            pagination={{
              pageSize: RAW_PAGE_SIZE,
              showSizeChanger: false,
              showTotal: (count) => t('totalRows', { count }),
            }}
            locale={{ emptyText: t('noMatchingFields') }}
          />
        </Card>
      ) : null}

      {result.issues.length > 0 ? (
        <Card
          size="small"
          title={t('issuesTitle')}
          extra={<Tag color="orange">{result.totalIssues}</Tag>}
        >
          <div className={styles.issueList}>
            {visibleIssues.map((issue, index) => (
              <div
                className={styles.issue}
                key={`${issue.line}-${issue.code}-${index}`}
              >
                <Tag color="orange">{t('issueAt', { line: issue.line })}</Tag>
                <span>{issueMessage(issue)}</span>
                <code title={issue.raw}>{shorten(issue.raw, 220)}</code>
              </div>
            ))}
          </div>
          {result.issuesTruncated ? (
            <Typography.Text type="secondary" className={styles.moreIssues}>
              {t('moreIssues', {
                shown: result.issues.length,
                total: result.totalIssues,
              })}
            </Typography.Text>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
