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
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import { getToolMessages } from './i18n';
import {
  ALL_LEVELS,
  UNPARSED_LEVEL,
  analyzeNginxErrorLog,
  buildCsvReport,
  buildJsonReport,
  filterAnalysisByLevel,
  type LogCluster,
  type ParsedErrorLine,
  type UnparsedErrorLine,
} from './utils/parser';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const levelColors: Record<string, string> = {
  emerg: 'red',
  alert: 'volcano',
  crit: 'red',
  error: 'red',
  warn: 'gold',
  notice: 'blue',
  info: 'cyan',
  debug: 'default',
};

function colorForLevel(level: string): string {
  return levelColors[level] ?? 'default';
}

const RawLinesTable: React.FC<{
  entries: ParsedErrorLine[] | UnparsedErrorLine[];
  text: ReturnType<typeof getToolMessages>;
  showTimestamp?: boolean;
}> = ({ entries, text, showTimestamp = true }) => {
  const columns: ColumnsType<ParsedErrorLine | UnparsedErrorLine> = [
    {
      title: text.lineNumber,
      dataIndex: 'lineNumber',
      width: 76,
      render: (lineNumber: number) => <Typography.Text code>{lineNumber}</Typography.Text>,
    },
    ...(showTimestamp
      ? [
          {
            title: text.timestamp,
            dataIndex: 'timestamp',
            width: 172,
            render: (timestamp: string | undefined) => (
              <Typography.Text type={timestamp ? undefined : 'secondary'} style={monoStyle}>
                {timestamp ?? '—'}
              </Typography.Text>
            ),
          },
        ]
      : []),
    {
      title: text.rawLine,
      dataIndex: 'raw',
      render: (raw: string) => (
        <Typography.Text style={{ ...monoStyle, whiteSpace: 'pre-wrap' }}>{raw}</Typography.Text>
      ),
    },
  ];

  return (
    <Table<ParsedErrorLine | UnparsedErrorLine>
      rowKey="lineNumber"
      size="small"
      columns={columns}
      dataSource={entries}
      pagination={
        entries.length > 5 ? { pageSize: 5, hideOnSinglePage: true, size: 'small' } : false
      }
      scroll={{ x: showTimestamp ? 760 : 520, y: 260 }}
    />
  );
};

const NginxErrorLogClusterer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [normalizeNumbers, setNormalizeNumbers] = React.useState(true);
  const [selectedLevel, setSelectedLevel] = React.useState<string>(ALL_LEVELS);
  const [messageApi, contextHolder] = message.useMessage();

  const analysis = React.useMemo(
    () => analyzeNginxErrorLog(input, { normalizeNumbers }),
    [input, normalizeNumbers],
  );

  const level =
    selectedLevel !== ALL_LEVELS &&
    selectedLevel !== UNPARSED_LEVEL &&
    !analysis.levelCounts[selectedLevel]
      ? ALL_LEVELS
      : selectedLevel;
  const filtered = React.useMemo(() => filterAnalysisByLevel(analysis, level), [analysis, level]);

  const copyReport = async (format: 'JSON' | 'CSV') => {
    try {
      const report = format === 'JSON' ? buildJsonReport(analysis, level) : buildCsvReport(analysis, level);
      await copyToClipboard(report);
      messageApi.success(text.copySuccess(format));
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const downloadJson = () => {
    const blob = new Blob([buildJsonReport(analysis, level)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nginx-error-clusters-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    messageApi.success(text.downloadSuccess);
  };

  const clusterColumns: ColumnsType<LogCluster> = [
    {
      title: text.template,
      dataIndex: 'template',
      render: (_template: string, cluster) => (
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          <Typography.Text code style={{ ...monoStyle, whiteSpace: 'pre-wrap' }}>
            {cluster.template}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ ...monoStyle, fontSize: 12 }}>
            {cluster.sample}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: text.level,
      dataIndex: 'level',
      width: 92,
      render: (value: string) => <Tag color={colorForLevel(value)}>{value}</Tag>,
    },
    {
      title: text.componentStage,
      width: 190,
      render: (_: unknown, cluster) =>
        cluster.stage ? (
          <Space direction="vertical" size={0}>
            <Typography.Text>{cluster.stage}</Typography.Text>
            {cluster.component ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {cluster.component}
              </Typography.Text>
            ) : null}
          </Space>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        ),
    },
    {
      title: text.count,
      dataIndex: 'count',
      width: 82,
      sorter: (a, b) => a.count - b.count,
      defaultSortOrder: 'descend',
      render: (count: number) => <Typography.Text strong>{count}</Typography.Text>,
    },
    {
      title: text.firstLast,
      width: 190,
      render: (_: unknown, cluster) => (
        <Space direction="vertical" size={0}>
          <Typography.Text style={monoStyle}>{cluster.firstTimestamp ?? text.invalidTime}</Typography.Text>
          <Typography.Text style={monoStyle}>{cluster.lastTimestamp ?? text.invalidTime}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.lineNumbers(cluster.firstLineNumber, cluster.lastLineNumber)}
          </Typography.Text>
        </Space>
      ),
    },
  ];

  const levelOptions = [
    { value: ALL_LEVELS, label: text.allLevels(analysis.processedLines) },
    ...analysis.levels.map((item) => ({
      value: item.level,
      label: text.levelOption(item.level, item.count),
    })),
    ...(analysis.unparsedLines > 0
      ? [{ value: UNPARSED_LEVEL, label: text.unparsedOption(analysis.unparsedLines) }]
      : []),
  ];

  const showClusters = level !== UNPARSED_LEVEL;
  const showUnparsed =
    analysis.unparsedLines > 0 && (level === ALL_LEVELS || level === UNPARSED_LEVEL);

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Tag icon={<FileTextOutlined />} color="green">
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
              onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}
            >
              {text.loadSample}
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              {text.clear}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={text.placeholder}
            aria-label={text.inputAria}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 9, maxRows: 22 }}
            style={monoStyle}
          />
          <Space size={8} wrap align="center">
            <Switch
              size="small"
              checked={normalizeNumbers}
              onChange={setNormalizeNumbers}
              aria-label={text.normalizeNumbers}
            />
            <Typography.Text>{text.normalizeNumbers}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {text.normalizeNumbersHint}
            </Typography.Text>
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {text.inputHint(analysis.limits.maxLines, analysis.limits.maxCharacters)}
          </Typography.Text>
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
              disabled={analysis.status === 'empty'}
              onClick={() => void copyReport('JSON')}
            >
              {text.copyJson}
            </Button>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={analysis.status === 'empty'}
              onClick={() => void copyReport('CSV')}
            >
              {text.copyCsv}
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={analysis.status === 'empty'}
              onClick={downloadJson}
            >
              {text.downloadJson}
            </Button>
          </Space>
        }
      >
        {analysis.status === 'empty' ? (
          <Empty description={text.emptyInput} />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {analysis.truncated ? (
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                {analysis.characterTruncated ? (
                  <Alert
                    type="warning"
                    showIcon
                    message={text.truncatedCharacters(analysis.limits.maxCharacters)}
                  />
                ) : null}
                {analysis.ignoredLines > 0 ? (
                  <Alert
                    type="warning"
                    showIcon
                    message={text.truncatedLines(analysis.ignoredLines)}
                  />
                ) : null}
              </Space>
            ) : null}

            <Row gutter={[8, 8]}>
              {[
                { key: 'logLines', value: analysis.processedLines },
                { key: 'parsed', value: analysis.parsedLines },
                { key: 'clusters', value: analysis.clusters.length },
                { key: 'unparsed', value: analysis.unparsedLines },
              ].map((item) => (
                <Col key={item.key} xs={12} sm={6}>
                  <Card size="small">
                    <Statistic title={text.stats[item.key as keyof typeof text.stats]} value={item.value} />
                  </Card>
                </Col>
              ))}
            </Row>

            <div>
              <Typography.Text strong>{text.levelDistribution}</Typography.Text>
              <Space wrap size={[8, 8]} style={{ marginTop: 8 }}>
                {analysis.levels.map((item) => (
                  <Tag key={item.level} color={colorForLevel(item.level)}>
                    {item.level}: {item.count}
                  </Tag>
                ))}
                {analysis.unparsedLines > 0 ? (
                  <Tag>{`${UNPARSED_LEVEL}: ${analysis.unparsedLines}`}</Tag>
                ) : null}
              </Space>
            </div>

            <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
              <Space wrap>
                <Typography.Text strong>{text.levelFilter}</Typography.Text>
                <Select
                  size="small"
                  value={level}
                  options={levelOptions}
                  onChange={setSelectedLevel}
                  style={{ minWidth: 180 }}
                  aria-label={text.levelFilter}
                />
              </Space>
              <Typography.Text type="secondary">
                {text.filterSummary(filtered.clusters.length, filtered.entries.length)}
              </Typography.Text>
            </Space>

            {showClusters ? (
              <div>
                <Typography.Text strong>
                  {text.clustersTitle}（{filtered.clusters.length}）
                </Typography.Text>
                <Table<LogCluster>
                  style={{ marginTop: 8 }}
                  rowKey="key"
                  size="small"
                  columns={clusterColumns}
                  dataSource={filtered.clusters}
                  pagination={
                    filtered.clusters.length > 10
                      ? { pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 20, 50] }
                      : false
                  }
                  scroll={{ x: 900 }}
                  locale={{ emptyText: text.noClusters }}
                  expandable={{
                    expandedRowRender: (cluster) => (
                      <div>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {text.rawLines(cluster.entries.length)}
                        </Typography.Text>
                        <RawLinesTable entries={cluster.entries} text={text} />
                      </div>
                    ),
                    rowExpandable: (cluster) => cluster.entries.length > 0,
                  }}
                />
              </div>
            ) : null}

            {showUnparsed ? (
              <div>
                <Typography.Text strong>
                  {text.unparsedTitle}（{analysis.unparsedEntries.length}）
                </Typography.Text>
                <Alert
                  style={{ marginTop: 8 }}
                  type="warning"
                  showIcon
                  message={text.unparsedDescription}
                />
                <div style={{ marginTop: 8 }}>
                  {analysis.unparsedEntries.length === 0 ? (
                    <Typography.Paragraph type="secondary">{text.noUnparsed}</Typography.Paragraph>
                  ) : (
                    <RawLinesTable
                      entries={analysis.unparsedEntries}
                      text={text}
                      showTimestamp={false}
                    />
                  )}
                </div>
              </div>
            ) : null}
          </Space>
        )}
      </Card>

      <Alert type="info" showIcon message={text.scopeTitle} description={text.scopeDescription} />
    </Space>
  );
};

export default NginxErrorLogClusterer;
