'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import {
  ClearOutlined,
  DownloadOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
  ExperimentOutlined,
} from '@ant-design/icons';
import { LanguageEnum, useI18n } from '@/lib/i18n';
import type { ToolComponentProps } from '../loaders';
import { SAMPLE_HTTP, SAMPLE_ISSUES_HTTP } from './constants';
import { diagnosticText, toolText, type ToolMessageKey } from './i18n';
import { analysisToCsv, analysisToJson } from './utils/exporters';
import { filterDiagnostics, filterRequests, filterVariables } from './utils/filter';
import { maskVariableValues, mergeMaskedEdit } from './utils/masking';
import { analyzeHttpFile } from './utils/parser';
import type {
  Diagnostic,
  DiagnosticFilter,
  ReferenceLocation,
  RequestSummary,
  VariableUsage,
} from './utils/types';
import styles from './index.module.css';

const { TextArea } = Input;
const { Text } = Typography;

function methodColor(method: string | null): string {
  switch (method?.toUpperCase()) {
    case 'GET':
      return 'blue';
    case 'POST':
      return 'green';
    case 'PUT':
    case 'PATCH':
      return 'orange';
    case 'DELETE':
      return 'red';
    default:
      return 'default';
  }
}

function downloadFile(content: string, extension: string): void {
  const blob = new Blob([content], {
    type: extension === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `http-variable-report.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function HttpFileVariableChecker({ defaultInput }: ToolComponentProps) {
  const { language: locale } = useI18n();
  const [input, setInput] = useState(defaultInput ?? SAMPLE_HTTP);
  const [showValues, setShowValues] = useState(false);
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState<DiagnosticFilter>('all');
  const [activeTab, setActiveTab] = useState('requests');
  const [messageApi, contextHolder] = message.useMessage();
  const editorRef = useRef<TextAreaRef>(null);
  const editorValue = showValues ? input : maskVariableValues(input);

  const handleEditorChange = (next: string) => {
    if (showValues) {
      setInput(next);
      return;
    }
    const merged = mergeMaskedEdit(input, next);
    if (merged !== null) {
      setInput(merged);
    } else {
      const textArea = editorRef.current?.resizableTextArea?.textArea;
      if (textArea) textArea.value = editorValue;
      editorRef.current?.focus();
    }
  };

  const t = (key: ToolMessageKey, params?: Record<string, string | number>) =>
    toolText(locale, key, params);

  const analysis = useMemo(() => analyzeHttpFile(input), [input]);
  const requests = useMemo(() => filterRequests(analysis.requests, query), [analysis.requests, query]);
  const variables = useMemo(() => filterVariables(analysis.variables, query), [analysis.variables, query]);
  const diagnostics = useMemo(
    () => filterDiagnostics(analysis.diagnostics, query, severity),
    [analysis.diagnostics, query, severity],
  );

  const issueCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const diagnostic of analysis.diagnostics) {
      if (!diagnostic.requestId) continue;
      counts.set(diagnostic.requestId, (counts.get(diagnostic.requestId) ?? 0) + 1);
    }
    return counts;
  }, [analysis.diagnostics]);

  const hasFilters = query.trim() !== '' || severity !== 'all';
  const resetFilters = () => {
    setQuery('');
    setSeverity('all');
  };

  const exportReport = (format: 'json' | 'csv') => {
    try {
      downloadFile(format === 'json' ? analysisToJson(analysis) : analysisToCsv(analysis), format);
    } catch {
      messageApi.error(t('downloadFailed'));
    }
  };

  const locationLabel = (location: ReferenceLocation) =>
    t(location === 'url' ? 'locationUrl' : location === 'header' ? 'locationHeader' : 'locationBody');

  const requestColumns: ColumnsType<RequestSummary> = [
    {
      title: t('method'),
      dataIndex: 'method',
      width: 104,
      render: (method: string | null) => (
        <Tag color={methodColor(method)} className={styles.methodTag}>
          {method ?? '—'}
        </Tag>
      ),
    },
    {
      title: t('requestName'),
      dataIndex: 'name',
      width: 190,
      render: (name: string, request) => (
        <div className={styles.nameCell}>
          <Text strong>{name || t('unnamed')}</Text>
          <Text type="secondary" className={styles.mono}>
            #{request.index} · {t('line')} {request.line ?? request.separatorLine ?? '—'}
          </Text>
        </div>
      ),
    },
    {
      title: t('maskedUrl'),
      dataIndex: 'urlMasked',
      ellipsis: true,
      render: (url: string | null) =>
        url ? (
          <code className={styles.url}>{url}</code>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: t('referencesColumn'),
      dataIndex: 'references',
      width: 76,
      align: 'right',
      render: (references: RequestSummary['references']) => references.length,
    },
    {
      title: t('issuesColumn'),
      key: 'issues',
      width: 76,
      align: 'right',
      render: (_, request) => {
        const count = issueCounts.get(request.id) ?? 0;
        return count > 0 ? <Tag color="red">{count}</Tag> : <span className={styles.muted}>0</span>;
      },
    },
  ];

  const variableColumns: ColumnsType<VariableUsage> = [
    {
      title: t('referenceName'),
      dataIndex: 'name',
      render: (name: string, variable) => (
        <Space size={6} wrap>
          <Text code className={styles.variableName}>{name}</Text>
          {variable.builtin && <Tag color="geekblue">{t('builtin')}</Tag>}
          {variable.unresolvedCount > 0 && <Tag color="red">{t('undefined')}</Tag>}
        </Space>
      ),
    },
    {
      title: t('definitionsCount'),
      dataIndex: 'definitions',
      width: 110,
      align: 'right',
      render: (definitions: VariableUsage['definitions']) => definitions.length,
    },
    {
      title: t('occurrences'),
      dataIndex: 'referenceCount',
      width: 100,
      align: 'right',
    },
    {
      title: t('status'),
      key: 'status',
      width: 120,
      render: (_, variable) =>
        variable.unresolvedCount > 0 ? (
          <Text type="danger">{variable.unresolvedCount} {t('undefined')}</Text>
        ) : variable.referenceCount > 0 ? (
          <Text type="success">{t('resolved')}</Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
  ];

  const diagnosticColumns: ColumnsType<Diagnostic> = [
    {
      title: t('severity'),
      dataIndex: 'severity',
      width: 96,
      render: (item: Diagnostic['severity']) => (
        <Tag color={item === 'error' ? 'red' : 'gold'}>
          {item === 'error' ? t('error') : t('warning')}
        </Tag>
      ),
    },
    {
      title: t('diagnostic'),
      dataIndex: 'code',
      render: (_, diagnostic) => (
        <div className={styles.diagnosticMessage}>
          <span>{diagnosticText(locale, diagnostic.code, diagnostic.params)}</span>
          <code>{diagnostic.code}</code>
        </div>
      ),
    },
    {
      title: t('request'),
      dataIndex: 'requestName',
      width: 180,
      ellipsis: true,
      render: (name: string) => name || '—',
    },
    {
      title: t('diagnosticPosition'),
      key: 'position',
      width: 100,
      render: (_, diagnostic) => (
        <Text className={styles.mono} type="secondary">
          {diagnostic.line}:{diagnostic.column ?? 0}
        </Text>
      ),
    },
  ];

  const stats: Array<{ key: ToolMessageKey; value: number; danger?: boolean }> = [
    { key: 'requests', value: analysis.stats.requests },
    { key: 'validRequests', value: analysis.stats.validRequests },
    { key: 'definitions', value: analysis.stats.definitions },
    { key: 'references', value: analysis.stats.references },
    { key: 'undefinedReferences', value: analysis.stats.undefinedReferences, danger: analysis.stats.undefinedReferences > 0 },
    { key: 'errors', value: analysis.stats.errors, danger: analysis.stats.errors > 0 },
    { key: 'warnings', value: analysis.stats.warnings },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Card
        className={styles.editorCard}
        title={<span className={styles.cardTitle}><FileTextOutlined />{t('inputTitle')}</span>}
        extra={
          <Space wrap size={6}>
            <Button size="small" icon={<ExperimentOutlined />} onClick={() => setInput(SAMPLE_HTTP)}>
              {t('loadSample')}
            </Button>
            <Button size="small" onClick={() => setInput(SAMPLE_ISSUES_HTTP)}>
              {t('loadIssues')}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              {t('clear')}
            </Button>
          </Space>
        }
      >
        <TextArea
          ref={editorRef}
          value={editorValue}
          onChange={(event) => handleEditorChange(event.target.value)}
          placeholder={t('placeholder')}
          spellCheck={false}
          autoSize={{ minRows: 12, maxRows: 24 }}
          className={styles.editor}
          aria-label={t('inputTitle')}
        />
        <div className={styles.editorFooter}>
          <span className={styles.hint}>{t('inputHint')}</span>
          <Space size={8} wrap>
            <SafetyCertificateOutlined className={styles.privacyIcon} />
            <Switch size="small" checked={showValues} onChange={setShowValues} />
            <Text type={showValues ? 'warning' : 'secondary'} className={styles.valueToggleLabel}>
              {t('showValues')}
            </Text>
          </Space>
        </div>
        {showValues ? (
          <Alert className={styles.valueWarning} type="warning" showIcon message={t('valuesVisible')} />
        ) : (
          <Text className={styles.hint}>{t('valuesHidden')}</Text>
        )}
      </Card>

      <section className={styles.stats} aria-label={t('issues')}>
        {stats.map((stat) => (
          <div key={stat.key} className={styles.stat}>
            <span className={stat.danger ? styles.statDanger : undefined}>{stat.value}</span>
            <Text type="secondary">{t(stat.key)}</Text>
          </div>
        ))}
      </section>

      <Card className={styles.resultsCard}>
        <div className={styles.resultToolbar}>
          <Input.Search
            allowClear
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('searchPlaceholder')}
            className={styles.search}
          />
          {activeTab === 'diagnostics' && (
            <Select<DiagnosticFilter>
              value={severity}
              onChange={setSeverity}
              className={styles.severitySelect}
              options={[
                { value: 'all', label: t('allSeverities') },
                { value: 'error', label: t('errorOnly') },
                { value: 'warning', label: t('warningOnly') },
              ]}
            />
          )}
          {hasFilters && <Button onClick={resetFilters}>{t('resetFilters')}</Button>}
          <Space>
            <Button icon={<DownloadOutlined />} onClick={() => exportReport('json')} disabled={!input}>
              JSON
            </Button>
            <Button icon={<DownloadOutlined />} onClick={() => exportReport('csv')} disabled={!input}>
              CSV
            </Button>
          </Space>
        </div>
        <div className={styles.exportHint}>{t('exportHint')}</div>

        {!input.trim() ? (
          <Empty description={t('emptyInput')} className={styles.emptyState} />
        ) : (
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: 'requests',
                label: `${t('requestTab')} (${requests.length}${query ? `/${analysis.requests.length}` : ''})`,
                children: (
                  <Table<RequestSummary>
                    rowKey="id"
                    size="middle"
                    columns={requestColumns}
                    dataSource={requests}
                    pagination={{ pageSize: 8, showSizeChanger: false, hideOnSinglePage: true }}
                    locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noRequests')} /> }}
                    expandable={{
                      rowExpandable: (request) => request.references.length > 0,
                      expandedRowRender: (request) => (
                        <div className={styles.referenceList}>
                          <Text type="secondary" className={styles.referenceCaption}>
                            {t('requestDetail', { count: request.references.length })}
                          </Text>
                          {request.references.map((reference, index) => (
                            <div key={`${reference.line}-${reference.column}-${index}`} className={styles.referenceRow}>
                              <Text code>{reference.name}</Text>
                              <Tag>{locationLabel(reference.location)}</Tag>
                              <Text type="secondary" className={styles.mono}>
                                {t('line')} {reference.line}:{reference.column}
                              </Text>
                              {reference.builtin ? (
                                <Tag color="geekblue">{t('builtin')}</Tag>
                              ) : reference.resolved ? (
                                <Text type="success">{t('resolved')}</Text>
                              ) : (
                                <Text type="danger">{t('undefined')}</Text>
                              )}
                            </div>
                          ))}
                        </div>
                      ),
                    }}
                  />
                ),
              },
              {
                key: 'variables',
                label: `${t('variableTab')} (${variables.length})`,
                children: (
                  <Table<VariableUsage>
                    rowKey="name"
                    size="middle"
                    columns={variableColumns}
                    dataSource={variables}
                    pagination={{ pageSize: 8, showSizeChanger: false, hideOnSinglePage: true }}
                    locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noVariables')} /> }}
                    expandable={{
                      rowExpandable: (variable) => variable.definitions.length > 0 || variable.references.length > 0,
                      expandedRowRender: (variable) => (
                        <div className={styles.variableDetails}>
                          {variable.definitions.map((definition, index) => (
                            <div key={`definition-${index}`} className={styles.definitionRow}>
                              <Tag color={definition.scope === 'global' ? 'purple' : 'cyan'}>
                                {definition.scope === 'global' ? t('global') : t('requestScope')}
                              </Tag>
                              <Text type="secondary" className={styles.mono}>
                                {t('definedAt', {
                                  scope: definition.scope === 'global' ? t('global') : t('requestScope'),
                                  line: definition.line,
                                  column: definition.column,
                                })}
                              </Text>
                              {definition.requestId && (
                                <Text type="secondary">
                                  {analysis.requests.find((request) => request.id === definition.requestId)?.name || definition.requestId}
                                </Text>
                              )}
                              <code className={styles.definitionValue}>
                                {showValues ? definition.value : t('hiddenValue')}
                              </code>
                            </div>
                          ))}
                          <div className={styles.referenceList}>
                            {variable.references.map((reference, index) => (
                              <div key={`${reference.requestId}-${reference.line}-${reference.column}-${index}`} className={styles.referenceRow}>
                                <Text>{reference.requestName}</Text>
                                <Tag>{locationLabel(reference.location)}</Tag>
                                <Text type="secondary" className={styles.mono}>
                                  {reference.line}:{reference.column}
                                </Text>
                                {!reference.resolved && <Text type="danger">{t('undefined')}</Text>}
                              </div>
                            ))}
                          </div>
                        </div>
                      ),
                    }}
                  />
                ),
              },
              {
                key: 'diagnostics',
                label: `${t('diagnosticTab')} (${diagnostics.length}${hasFilters ? `/${analysis.stats.diagnostics}` : ''})`,
                children: (
                  <Table<Diagnostic>
                    rowKey="id"
                    size="middle"
                    columns={diagnosticColumns}
                    dataSource={diagnostics}
                    pagination={{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description={hasFilters ? t('noDiagnosticsFiltered') : t('noDiagnostics')}
                        >
                          {!hasFilters && <Text type="secondary">{t('noDiagnosticsHint')}</Text>}
                        </Empty>
                      ),
                    }}
                  />
                ),
              },
            ]}
          />
        )}
        <Text type="secondary" className={styles.parseNote}>{t('parseNote')}</Text>
      </Card>
    </div>
  );
}
