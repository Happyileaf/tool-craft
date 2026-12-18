'use client';

import React from 'react';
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
  DeleteOutlined,
  ExperimentOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_LANGUAGE_ENTRIES } from './constants';
import { getToolMessages, type IssueFilter } from './i18n';
import { buildReport, checkI18nMessages, MAX_LANGUAGES } from './utils/checker';
import type { Issue, LanguageStatus } from './utils/types';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

interface EditorEntry {
  id: string;
  language: string;
  json: string;
}

let nextEntryId = 0;
function createEntry(language: string, json: string): EditorEntry {
  nextEntryId += 1;
  return { id: `language-${nextEntryId}`, language, json };
}

function initialEntries(defaultInput?: string): EditorEntry[] {
  if (defaultInput !== undefined && defaultInput.trim() !== '') {
    return [createEntry('zh-CN', defaultInput), createEntry('en', '')];
  }
  return DEFAULT_LANGUAGE_ENTRIES.map((entry) => createEntry(entry.language, entry.json));
}

const I18nMessagePlaceholderChecker: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [entries, setEntries] = React.useState<EditorEntry[]>(() => initialEntries(defaultInput));
  const [baseId, setBaseId] = React.useState<string>(() => entries[0]?.id ?? '');
  const [filter, setFilter] = React.useState<IssueFilter>('all');
  const [query, setQuery] = React.useState('');
  const [messageApi, contextHolder] = message.useMessage();

  const deferredEntries = React.useDeferredValue(entries);
  const deferredBaseId = React.useDeferredValue(baseId);

  const baseLanguage = React.useMemo(
    () => deferredEntries.find((entry) => entry.id === deferredBaseId)?.language,
    [deferredEntries, deferredBaseId],
  );

  const result = React.useMemo(
    () =>
      checkI18nMessages(
        deferredEntries.map((entry) => ({ language: entry.language, json: entry.json })),
        { baseLanguage },
      ),
    [deferredEntries, baseLanguage],
  );

  const formatIssue = React.useCallback((issue: Issue) => text.issue[issue.code](issue), [text]);
  const report = React.useMemo(() => buildReport(result, formatIssue), [result, formatIssue]);

  const filteredIssues = React.useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return result.issues.filter((issue) => {
      if (filter !== 'all' && issue.category !== filter) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        issue.language,
        issue.targetLanguage,
        issue.key,
        issue.pointer,
        formatIssue(issue),
        ...(issue.missingPlaceholders ?? []),
        ...(issue.extraPlaceholders ?? []),
        ...Object.values(issue.placeholders ?? {}).flat(),
      ]
        .filter(Boolean)
        .join('\n')
        .toLocaleLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [result.issues, filter, query, formatIssue]);

  const updateEntry = (id: string, patch: Partial<Omit<EditorEntry, 'id'>>) => {
    setEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  };

  const addLanguage = () => {
    setEntries((current) => {
      let suffix = current.length + 1;
      const labels = new Set(current.map((entry) => entry.language.trim()));
      while (labels.has(`lang${suffix}`)) suffix += 1;
      return [...current, createEntry(`lang${suffix}`, '')];
    });
  };

  const removeLanguage = (id: string) => {
    if (entries.length <= 2) return;
    const next = entries.filter((entry) => entry.id !== id);
    setEntries(next);
    if (id === baseId) setBaseId(next[0]?.id ?? '');
  };

  const loadSample = () => {
    const sample = DEFAULT_LANGUAGE_ENTRIES.map((entry) => createEntry(entry.language, entry.json));
    setEntries(sample);
    setBaseId(sample[0]?.id ?? '');
    setFilter('all');
    setQuery('');
  };

  const clearAll = () => {
    setEntries((current) => current.map((entry) => ({ ...entry, json: '' })));
    setFilter('all');
    setQuery('');
  };

  const copyReport = async () => {
    try {
      await copyToClipboard(report);
      messageApi.success(text.copySuccess);
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const languageStatusColors: Record<LanguageStatus, string> = {
    empty: 'default',
    valid: 'green',
    invalid: 'red',
  };

  const issueColumns: ColumnsType<Issue> = [
    {
      title: text.table.severity,
      dataIndex: 'severity',
      width: 86,
      render: (severity: Issue['severity']) => (
        <Tag color={severity === 'error' ? 'red' : 'gold'}>{text.severity[severity]}</Tag>
      ),
    },
    {
      title: text.table.language,
      width: 112,
      render: (_, issue) => (
        <Space direction="vertical" size={2}>
          <Tag color={issue.targetLanguage && issue.targetLanguage !== issue.language ? 'blue' : undefined}>
            {issue.targetLanguage ?? issue.language ?? '—'}
          </Tag>
          {issue.locationLanguage && issue.locationLanguage !== issue.targetLanguage && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.table.base}: {issue.locationLanguage}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    {
      title: text.table.key,
      width: 180,
      render: (_, issue) =>
        issue.key === undefined ? (
          <Typography.Text type="secondary">{text.table.noKey}</Typography.Text>
        ) : (
          <Typography.Text code style={monoStyle}>
            {issue.key}
          </Typography.Text>
        ),
    },
    {
      title: text.table.location,
      width: 210,
      render: (_, issue) => (
        <Space direction="vertical" size={2}>
          <Typography.Text code style={{ ...monoStyle, fontSize: 12 }}>
            {issue.pointer || '""'}
          </Typography.Text>
          {issue.code === 'json-parse' ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.table.parseLocation(issue.line, issue.column)}
            </Typography.Text>
          ) : (
            issue.line !== undefined && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {issue.locationLanguage ? `${issue.locationLanguage} · ` : ''}
                {text.table.lineColumn(issue.line, issue.column ?? 1)}
              </Typography.Text>
            )
          )}
        </Space>
      ),
    },
    {
      title: text.table.description,
      render: (_, issue) => (
        <Space direction="vertical" size={6} style={{ width: '100%' }}>
          <Typography.Text style={{ overflowWrap: 'anywhere' }}>
            {formatIssue(issue)}
          </Typography.Text>
          {issue.placeholders && (
            <Space direction="vertical" size={2} style={{ width: '100%' }}>
              {Object.entries(issue.placeholders).map(([label, tokens]) => (
                <div key={label} style={{ fontSize: 12 }}>
                  <Typography.Text type="secondary">{label}: </Typography.Text>
                  <Typography.Text code style={monoStyle}>
                    {tokens.length > 0 ? tokens.join('  ') : text.table.none}
                  </Typography.Text>
                </div>
              ))}
            </Space>
          )}
        </Space>
      ),
    },
  ];

  const statisticItems = [
    { key: 'activeLanguages' as const, value: result.stats.activeLanguages },
    { key: 'baseKeys' as const, value: result.stats.baseKeys },
    { key: 'unionKeys' as const, value: result.stats.unionKeys },
    { key: 'missingKeys' as const, value: result.stats.missingKeys },
    { key: 'extraKeys' as const, value: result.stats.extraKeys },
    { key: 'emptyValues' as const, value: result.stats.emptyValues },
    { key: 'placeholderMismatches' as const, value: result.stats.placeholderMismatches },
    { key: 'errors' as const, value: result.stats.errors },
    { key: 'warnings' as const, value: result.stats.warnings },
  ];

  const nonzeroStatKeys = new Set([
    'missingKeys',
    'extraKeys',
    'emptyValues',
    'placeholderMismatches',
    'errors',
    'warnings',
  ]);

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
            <Button size="small" icon={<ExperimentOutlined />} onClick={loadSample}>
              {text.loadSample}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={clearAll}>
              {text.clear}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.inputHint}
          </Typography.Text>

          <Row gutter={[12, 12]}>
            {entries.map((entry, index) => {
              const status = result.languages[index]?.status ?? 'empty';
              return (
                <Col key={entry.id} xs={24} xl={12}>
                  <Card
                    size="small"
                    type="inner"
                    title={
                      <Space size={6} wrap>
                        <span>{entry.language.trim() || text.languageLabel}</span>
                        <Tag color={languageStatusColors[status]}>
                          {text.languageStatus[status]}
                        </Tag>
                        {entry.id === baseId && <Tag color="blue">{text.table.base}</Tag>}
                      </Space>
                    }
                    extra={
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        disabled={entries.length <= 2}
                        aria-label={text.removeLanguage(entry.language)}
                        title={text.removeLanguage(entry.language)}
                        onClick={() => removeLanguage(entry.id)}
                      />
                    }
                  >
                    <Space direction="vertical" size={8} style={{ width: '100%' }}>
                      <Input
                        value={entry.language}
                        onChange={(event) => updateEntry(entry.id, { language: event.target.value })}
                        placeholder={text.languagePlaceholder}
                        aria-label={`${text.languageLabel} ${index + 1}`}
                        maxLength={40}
                        autoComplete="off"
                        style={{ maxWidth: 260 }}
                      />
                      <Input.TextArea
                        value={entry.json}
                        onChange={(event) => updateEntry(entry.id, { json: event.target.value })}
                        placeholder={text.jsonPlaceholder}
                        aria-label={text.jsonInput(entry.language)}
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        autoSize={{ minRows: 9, maxRows: 20 }}
                        style={monoStyle}
                      />
                    </Space>
                  </Card>
                </Col>
              );
            })}
          </Row>

          <Space wrap align="center">
            <Button
              size="small"
              icon={<PlusOutlined />}
              disabled={entries.length >= MAX_LANGUAGES}
              onClick={addLanguage}
            >
              {text.addLanguage}
            </Button>
            <Typography.Text>{text.baseLanguage}</Typography.Text>
            <Select
              size="small"
              value={baseId || undefined}
              onChange={setBaseId}
              style={{ minWidth: 180 }}
              options={entries.map((entry) => ({
                value: entry.id,
                label: entry.language.trim() || text.languagePlaceholder,
              }))}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.baseLanguageHelp}
            </Typography.Text>
          </Space>

          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.supportedFormats}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.unsupportedFormats}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.limits(result.limits.maxInputBytes, result.limits.maxKeys, MAX_LANGUAGES)}
          </Typography.Text>
        </Space>
      </Card>

      <Card
        size="small"
        title={text.resultsTitle}
        extra={
          <Space wrap>
            <Tag
              color={
                result.status === 'invalid'
                  ? 'red'
                  : result.status === 'warning'
                    ? 'gold'
                    : result.status === 'valid'
                      ? 'green'
                      : 'default'
              }
            >
              {text.status[result.status]}
            </Tag>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={result.status === 'empty'}
              onClick={() => void copyReport()}
            >
              {text.copyReport}
            </Button>
          </Space>
        }
      >
        {result.status === 'empty' ? (
          <Empty description={text.resultEmpty} />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Row gutter={[8, 8]}>
              {statisticItems.map((item) => (
                <Col key={item.key} xs={12} sm={8} lg={4} xxl={2}>
                  <Card size="small">
                    <Statistic
                      title={text.stats[item.key]}
                      value={item.value}
                      valueStyle={{
                        fontSize: 20,
                        color:
                          item.value > 0 && nonzeroStatKeys.has(item.key)
                            ? item.key === 'emptyValues' || item.key === 'warnings'
                              ? '#ad6800'
                              : '#cf1322'
                            : undefined,
                      }}
                    />
                  </Card>
                </Col>
              ))}
            </Row>

            <Alert
              type={
                result.stats.errors > 0
                  ? 'error'
                  : result.stats.warnings > 0
                    ? 'warning'
                    : 'success'
              }
              showIcon
              message={
                result.stats.errors > 0
                  ? text.invalidAlert(result.stats.errors, result.stats.warnings)
                  : result.stats.warnings > 0
                    ? text.warningAlert(result.stats.warnings)
                    : text.validAlert
              }
            />

            <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
              <Select<IssueFilter>
                value={filter}
                onChange={setFilter}
                aria-label={text.filterLabel}
                style={{ minWidth: 210 }}
                options={(
                  ['all', 'keys', 'empty', 'placeholders', 'structure', 'languages'] as IssueFilter[]
                ).map((value) => ({ value, label: text.filter[value] }))}
              />
              <Input.Search
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={text.searchPlaceholder}
                aria-label={text.searchAria}
                allowClear
                style={{ maxWidth: 380, minWidth: 240 }}
              />
            </Space>

            <div>
              <Typography.Text strong>
                {text.issuesTitle(filteredIssues.length, result.issues.length)}
              </Typography.Text>
              <Table<Issue>
                style={{ marginTop: 8 }}
                rowKey={(issue, index) =>
                  `${issue.code}-${issue.language ?? ''}-${issue.targetLanguage ?? ''}-${issue.key ?? ''}-${issue.pointer}-${index ?? 0}`
                }
                size="small"
                columns={issueColumns}
                dataSource={filteredIssues}
                locale={{
                  emptyText: result.issues.length > 0 ? text.noIssues : text.noIssuesAtAll,
                }}
                pagination={
                  filteredIssues.length > 10
                    ? { pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }
                    : false
                }
                scroll={{ x: 900 }}
              />
            </div>
          </Space>
        )}
      </Card>
    </Space>
  );
};

export default I18nMessagePlaceholderChecker;
