'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType, TableProps } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './sample';
import { getCspMessages } from './i18n';
import type { CspMessages } from './i18n';
import {
  ALL_FILTER_VALUE,
  DEFAULT_CSP_FILTERS,
  DEFAULT_CSP_SORT,
  DIAGNOSTIC_RENDER_LIMIT,
  GROUP_RENDER_LIMIT,
  MISSING_FILTER_VALUE,
  filterGroups,
  groupsToCsv,
  groupsToJson,
  parseCspReports,
  sortGroups,
  type CspDiagnostic,
  type CspGroup,
  type CspSortField,
  type CspSortOrder,
} from './utils/report';
import styles from './index.module.css';

const { TextArea } = Input;
const { Paragraph, Text } = Typography;

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function displayValue(value: string | number | null, missing: string) {
  if (value === '' || value === null) return missing;
  return String(value);
}

function SampleDetails({
  group,
  messages,
}: {
  group: CspGroup;
  messages: CspMessages;
}) {
  const { sample } = group;
  const t = messages.table;
  const d = messages.diagnostics;
  const location = [
    sample.source.path,
    sample.source.line === null ? null : t.line.replace('{line}', String(sample.source.line)),
  ]
    .filter(Boolean)
    .join(' · ');

  const items = [
    { key: 'effective', label: t.effective, children: displayValue(sample.effectiveDirective, t.notPresent) },
    { key: 'violated', label: t.violated, children: displayValue(sample.violatedDirective, t.notPresent) },
    { key: 'line', label: t.lineNumber, children: displayValue(sample.lineNumber, t.notPresent) },
    { key: 'column', label: t.columnNumber, children: displayValue(sample.columnNumber, t.notPresent) },
    { key: 'status', label: t.statusCode, children: displayValue(sample.statusCode, t.notPresent) },
    { key: 'disposition', label: t.disposition, children: displayValue(sample.disposition, t.notPresent) },
    { key: 'referrer', label: t.referrer, children: displayValue(sample.referrer, t.notPresent) },
    {
      key: 'policy',
      label: t.originalPolicy,
      children: (
        <pre className={styles.samplePre}>
          {displayValue(sample.originalPolicy, t.notPresent)}
        </pre>
      ),
    },
    {
      key: 'script',
      label: t.scriptSample,
      children: (
        <pre className={styles.samplePre}>
          {displayValue(sample.scriptSample, t.notPresent)}
        </pre>
      ),
    },
  ];

  return (
    <div className={styles.sampleDetails}>
      <div className={styles.sampleHeading}>
        <Text strong>{t.sampleTitle}</Text>
        <Text type="secondary" className={styles.mono}>
          {t.sourceLocation}: {location}
        </Text>
      </div>
      <Descriptions size="small" bordered column={{ xs: 1, sm: 2, lg: 3 }} items={items} />
      <div className={styles.documents}>
        <Text strong>{t.documentsTitle.replace('{count}', String(group.documents.length))}</Text>
        {group.documents.length === 0 ? (
          <Text type="secondary">{t.noDocuments}</Text>
        ) : (
          <Space size={[4, 6]} wrap>
            {group.documents.map((documentUrl) => (
              <Tag key={documentUrl} className={styles.mono}>
                {documentUrl}
              </Tag>
            ))}
          </Space>
        )}
      </div>
      {sample.missingFields.length > 0 && (
        <Space size={[4, 6]} wrap>
          {sample.missingFields.map((field) => (
            <Tag color="orange" key={field}>
              {d.field[field]}
            </Tag>
          ))}
        </Space>
      )}
    </div>
  );
}

const CspViolationReportAggregator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const messages = getCspMessages(language);
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const deferredInput = React.useDeferredValue(input);
  const [directive, setDirective] = React.useState(DEFAULT_CSP_FILTERS.directive);
  const [documentFilter, setDocumentFilter] = React.useState(DEFAULT_CSP_FILTERS.document);
  const [query, setQuery] = React.useState(DEFAULT_CSP_FILTERS.query);
  const [sort, setSort] = React.useState(DEFAULT_CSP_SORT);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);

  const analysis = React.useMemo(() => parseCspReports(deferredInput), [deferredInput]);
  const filters = React.useMemo(
    () => ({ directive, document: documentFilter, query }),
    [directive, documentFilter, query],
  );
  const filtered = React.useMemo(
    () => filterGroups(analysis.groups, filters),
    [analysis.groups, filters],
  );
  const sortedGroups = React.useMemo(
    () => sortGroups(filtered, sort),
    [filtered, sort],
  );
  const renderedGroups = React.useMemo(
    () => sortedGroups.slice(0, GROUP_RENDER_LIMIT),
    [sortedGroups],
  );

  React.useEffect(() => {
    setPage(1);
  }, [deferredInput, directive, documentFilter, query, sort]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(renderedGroups.length / pageSize)));
  const pageGroups = renderedGroups.slice((safePage - 1) * pageSize, safePage * pageSize);
  const reportCount = filtered.reduce((sum, group) => sum + group.count, 0);
  const jsonExport = React.useMemo(
    () => groupsToJson(analysis, sortedGroups, filters),
    [analysis, sortedGroups, filters],
  );
  const csvExport = React.useMemo(() => groupsToCsv(sortedGroups), [sortedGroups]);

  const directiveOptions = React.useMemo(() => {
    const values = [...new Set(analysis.groups.map((group) => group.directive))].sort();
    return [
      { value: ALL_FILTER_VALUE, label: messages.filters.allDirectives },
      ...values.map((value) => ({
        value: value || MISSING_FILTER_VALUE,
        label: value || messages.filters.missing,
      })),
    ];
  }, [analysis.groups, messages.filters]);

  const documentOptions = React.useMemo(() => {
    const values = new Set<string>();
    for (const group of analysis.groups) {
      if (group.documentUrl) values.add(group.documentUrl);
      for (const documentUrl of group.documents) values.add(documentUrl);
    }
    return [
      { value: ALL_FILTER_VALUE, label: messages.filters.allDocuments },
      ...[...values].sort().map((value) => ({ value, label: value })),
      ...(analysis.groups.some((group) => !group.documentUrl)
        ? [{ value: MISSING_FILTER_VALUE, label: messages.filters.missing }]
        : []),
    ];
  }, [analysis.groups, messages.filters]);

  const hasActiveFilters =
    directive !== ALL_FILTER_VALUE || documentFilter !== ALL_FILTER_VALUE || query.trim() !== '';

  function resetFilters() {
    setDirective(DEFAULT_CSP_FILTERS.directive);
    setDocumentFilter(DEFAULT_CSP_FILTERS.document);
    setQuery(DEFAULT_CSP_FILTERS.query);
  }

  async function readFile(file: File) {
    try {
      setInput(await file.text());
      resetFilters();
    } catch {
      message.error(messages.readFileError);
    }
    return false;
  }

  function formatJson() {
    try {
      setInput(JSON.stringify(JSON.parse(input), null, 2));
    } catch {
      message.error(messages.parseError);
    }
  }

  async function copyJson() {
    if (sortedGroups.length === 0 && analysis.total === 0) {
      message.warning(messages.export.noData);
      return;
    }
    try {
      await copyToClipboard(jsonExport);
      message.success(messages.export.copied);
    } catch {
      message.error(messages.export.copyFailed);
    }
  }

  function downloadJson() {
    if (analysis.total === 0) {
      message.warning(messages.export.noData);
      return;
    }
    download(jsonExport, `${messages.export.fileName}.json`, 'application/json;charset=utf-8');
  }

  function downloadCsv() {
    if (sortedGroups.length === 0) {
      message.warning(messages.export.noData);
      return;
    }
    download(csvExport, `${messages.export.fileName}.csv`, 'text/csv;charset=utf-8');
  }

  const columns: TableColumnsType<CspGroup> = [
    {
      title: messages.table.directive,
      dataIndex: 'directive',
      key: 'directive',
      sorter: true,
      sortOrder: sort.field === 'directive' ? sort.order : null,
      render: (value: string) =>
        value ? <Tag color="blue">{value}</Tag> : <Text type="secondary">{messages.filters.missing}</Text>,
    },
    {
      title: messages.table.blockedUri,
      dataIndex: 'blockedUri',
      key: 'blockedUri',
      sorter: true,
      sortOrder: sort.field === 'blockedUri' ? sort.order : null,
      ellipsis: true,
      render: (value: string) => (
        <span className={styles.mono} title={value}>
          {value || messages.filters.missing}
        </span>
      ),
    },
    {
      title: messages.table.documentUrl,
      dataIndex: 'documentUrl',
      key: 'documentUrl',
      sorter: true,
      sortOrder: sort.field === 'documentUrl' ? sort.order : null,
      ellipsis: true,
      render: (value: string) => (
        <span className={styles.mono} title={value}>
          {value || messages.filters.missing}
        </span>
      ),
    },
    {
      title: messages.table.sourceFile,
      dataIndex: 'sourceFile',
      key: 'sourceFile',
      sorter: true,
      sortOrder: sort.field === 'sourceFile' ? sort.order : null,
      ellipsis: true,
      render: (value: string) => (
        <span className={styles.mono} title={value}>
          {value || messages.filters.missing}
        </span>
      ),
    },
    {
      title: messages.table.count,
      dataIndex: 'count',
      key: 'count',
      width: 110,
      align: 'right',
      sorter: true,
      sortOrder: sort.field === 'count' ? sort.order : null,
      render: (value: number) => <Text strong>{value}</Text>,
    },
    {
      title: messages.table.documentCount,
      dataIndex: 'documentCount',
      key: 'documentCount',
      width: 120,
      align: 'right',
      sorter: true,
      sortOrder: sort.field === 'documentCount' ? sort.order : null,
    },
  ];

  const handleTableChange: TableProps<CspGroup>['onChange'] = (
    _pagination,
    _tableFilters,
    sorter,
  ) => {
    const currentSorter = Array.isArray(sorter) ? sorter[0] : sorter;
    const field = currentSorter?.field;
    const order = currentSorter?.order;
    const validFields: CspSortField[] = [
      'count',
      'documentCount',
      'directive',
      'blockedUri',
      'documentUrl',
      'sourceFile',
    ];
    if (
      typeof field === 'string' &&
      validFields.includes(field as CspSortField) &&
      (order === 'ascend' || order === 'descend')
    ) {
      setSort({ field: field as CspSortField, order: order as CspSortOrder });
    } else {
      setSort(DEFAULT_CSP_SORT);
    }
  };

  const errorDiagnostics = analysis.diagnostics.filter((item) => item.severity === 'error');
  const warningDiagnostics = analysis.diagnostics.filter((item) => item.severity === 'warning');
  const visibleDiagnostics = analysis.diagnostics.slice(0, DIAGNOSTIC_RENDER_LIMIT);

  function renderDiagnostic(diagnostic: CspDiagnostic) {
    const isError = diagnostic.severity === 'error';
    const title = isError
      ? diagnostic.code === 'invalid-json'
        ? messages.diagnostics.invalidJson
        : messages.diagnostics.invalidItem
      : messages.diagnostics.missingFields.replace(
          '{fields}',
          (diagnostic.fields ?? []).map((field) => messages.diagnostics.field[field]).join(', '),
        );
    const line = diagnostic.line === null
      ? ''
      : messages.diagnostics.lineSuffix.replace('{line}', String(diagnostic.line));
    const location = messages.diagnostics.location
      .replace('{path}', diagnostic.path)
      .replace('{line}', line);

    return (
      <div className={styles.diagnostic} key={diagnostic.id} data-severity={diagnostic.severity}>
        <div className={styles.diagnosticTitle}>
          <Tag color={isError ? 'red' : 'orange'}>{isError ? 'ERROR' : 'WARNING'}</Tag>
          <Text>{title}</Text>
        </div>
        {diagnostic.reason && (
          <Paragraph className={styles.diagnosticDetail}>
            {messages.diagnostics.reason[diagnostic.reason]}
          </Paragraph>
        )}
        {diagnostic.detail && (
          <Paragraph className={styles.diagnosticDetail} type="secondary">
            {diagnostic.detail}
          </Paragraph>
        )}
        <Text type="secondary" className={styles.diagnosticLocation}>
          {location}
        </Text>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <Paragraph type="secondary" className={styles.intro}>
        {messages.description}
      </Paragraph>

      <Card
        title={messages.inputTitle}
        extra={
          <Space wrap>
            <input
              id="csp-report-file"
              type="file"
              accept=".json,.ndjson,.txt,application/json,application/x-ndjson"
              className={styles.fileInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readFile(file);
                event.target.value = '';
              }}
            />
            <Button
              icon={<UploadOutlined />}
              onClick={() => document.getElementById('csp-report-file')?.click()}
            >
              {messages.upload}
            </Button>
            <Button icon={<FileSearchOutlined />} onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>
              {messages.loadSample}
            </Button>
            <Button onClick={formatJson} disabled={!input.trim()}>
              {messages.format}
            </Button>
            <Button
              icon={<ClearOutlined />}
              onClick={() => setInput('')}
              disabled={!input}
            >
              {messages.clear}
            </Button>
          </Space>
        }
      >
        <TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={messages.inputPlaceholder}
          rows={10}
          spellCheck={false}
          className={styles.editor}
          aria-label={messages.inputTitle}
        />
        <div className={styles.privacy}>
          <Text type="secondary">{messages.privacyNote}</Text>
          {input !== deferredInput && <Spin size="small" />}
        </div>
      </Card>

      {analysis.emptyInput ? (
        <Card>
          <Empty description={messages.emptyInput} />
        </Card>
      ) : (
        <>
          <div className={styles.statsGrid}>
            {[
              [messages.stats.total, analysis.total, messages.stats.totalHint],
              [messages.stats.valid, analysis.valid, messages.stats.validHint],
              [messages.stats.invalid, analysis.invalid, messages.stats.invalidHint],
              [messages.stats.groups, analysis.groupCount, messages.stats.groupsHint],
            ].map(([title, value, hint]) => (
              <Card key={String(title)} size="small" className={styles.statCard}>
                <Statistic title={title} value={value as number} />
                <Text type="secondary" className={styles.statHint}>
                  {hint}
                </Text>
              </Card>
            ))}
          </div>

          {analysis.valid === 0 && (
            <Alert type="warning" showIcon message={messages.noValidReports} />
          )}

          <Card
            title={messages.diagnostics.title}
            extra={
              <Space wrap>
                {errorDiagnostics.length > 0 && (
                  <Tag color="red">
                    {messages.diagnostics.errorCount.replace('{count}', String(errorDiagnostics.length))}
                  </Tag>
                )}
                {warningDiagnostics.length > 0 && (
                  <Tag color="orange">
                    {messages.diagnostics.warningCount.replace('{count}', String(warningDiagnostics.length))}
                  </Tag>
                )}
              </Space>
            }
          >
            {analysis.diagnostics.length === 0 ? (
              <Text type="secondary">{messages.diagnostics.empty}</Text>
            ) : (
              <div className={styles.diagnosticList}>{visibleDiagnostics.map(renderDiagnostic)}</div>
            )}
            {analysis.diagnostics.length > DIAGNOSTIC_RENDER_LIMIT && (
              <Alert
                className={styles.limitAlert}
                type="info"
                showIcon
                message={messages.diagnostics.more
                  .replace('{limit}', String(DIAGNOSTIC_RENDER_LIMIT))
                  .replace('{total}', String(analysis.diagnostics.length))}
              />
            )}
          </Card>

          <Card>
            <div className={styles.filterBar}>
              <Select
                value={directive}
                onChange={setDirective}
                options={directiveOptions}
                aria-label={messages.filters.directive}
                className={styles.filterSelect}
              />
              <Select
                value={documentFilter}
                onChange={setDocumentFilter}
                options={documentOptions}
                aria-label={messages.filters.document}
                className={styles.documentSelect}
                showSearch
                optionFilterProp="label"
              />
              <Input.Search
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={messages.filters.search}
                allowClear
                className={styles.searchInput}
              />
              <Button onClick={resetFilters} disabled={!hasActiveFilters}>
                {messages.filters.reset}
              </Button>
            </div>

            <div className={styles.resultBar}>
              <Text type="secondary">
                {messages.filters.result
                  .replace('{groups}', String(filtered.length))
                  .replace('{reports}', String(reportCount))}
              </Text>
              <Space wrap>
                <Button icon={<CopyOutlined />} onClick={() => void copyJson()}>
                  {messages.export.copy}
                </Button>
                <Button icon={<DownloadOutlined />} onClick={downloadJson}>
                  {messages.export.json}
                </Button>
                <Button icon={<DownloadOutlined />} type="primary" onClick={downloadCsv}>
                  {messages.export.csv}
                </Button>
              </Space>
            </div>

            {sortedGroups.length > GROUP_RENDER_LIMIT && (
              <Alert
                className={styles.limitAlert}
                type="info"
                showIcon
                message={messages.table.renderLimit
                  .replace('{limit}', String(GROUP_RENDER_LIMIT))
                  .replace('{total}', String(sortedGroups.length))}
              />
            )}

            <Table<CspGroup>
              rowKey="key"
              columns={columns}
              dataSource={pageGroups}
              onChange={handleTableChange}
              locale={{ emptyText: messages.table.empty }}
              scroll={{ x: 960 }}
              expandable={{
                expandedRowRender: (group) => (
                  <SampleDetails group={group} messages={messages} />
                ),
                rowExpandable: () => true,
                expandRowByClick: false,
                expandIconColumnIndex: 0,
              }}
              pagination={{
                current: safePage,
                pageSize,
                total: renderedGroups.length,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                onChange: (nextPage, nextPageSize) => {
                  setPage(nextPage);
                  setPageSize(nextPageSize);
                },
                showTotal: (start, end) =>
                  messages.table.paginationTotal
                    .replace('{start}', String(start))
                    .replace('{end}', String(end))
                    .replace('{total}', String(renderedGroups.length)),
              }}
            />
          </Card>
        </>
      )}
    </div>
  );
};

export default CspViolationReportAggregator;
