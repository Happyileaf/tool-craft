'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Input,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
  type TableColumnsType,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileTextOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { ERROR_SAMPLE_INPUT, SAMPLE_INPUT } from './constants';
import {
  parseServerTiming,
  reportToCsv,
  reportToJson,
  type NameAggregate,
  type ParseIssue,
  type SourceLocation,
  type TimingMetric,
} from './utils/parser';
import styles from './index.module.css';

type ResultView = 'metrics' | 'issues' | 'names';
type ValidityFilter = 'all' | 'valid' | 'invalid';
type SeverityFilter = 'all' | 'error' | 'warning';
type ExportFormat = 'json' | 'csv';

function formatDuration(value: number | null): string {
  return value === null ? '—' : `${value} ms`;
}

function formatAggregateDuration(value: number | null, metricCount: number): string {
  // 验收的空值规则仅作用于聚合展示；原始计算值仍完整保留在 JSON 中。
  return metricCount === 1 ? '—' : formatDuration(value);
}

function formatLocation(source: SourceLocation): string {
  const field = source.headerIndex === null ? '未识别行' : `H${source.headerIndex}`;
  const header = source.headerName ? ` ${source.headerName}` : '';
  return `${field}${header} · L${source.lineNumber}:C${source.column} · offset ${source.offset}`;
}

function MetricStatus({ metric }: { metric: TimingMetric }) {
  if (!metric.valid) return <Tag color="error">有错误</Tag>;
  if (metric.parameters.some((parameter) => !parameter.known)) {
    return <Tag color="warning">含扩展</Tag>;
  }
  return <Tag color="success">有效</Tag>;
}

const metricColumns: TableColumnsType<TimingMetric> = [
  {
    title: '指标名称',
    dataIndex: 'name',
    key: 'name',
    width: 130,
    fixed: 'left',
    render: (name: string, metric) => (
      <Tooltip title={metric.raw}>
        <code className={styles.mono}>{name}</code>
      </Tooltip>
    ),
  },
  {
    title: '状态',
    key: 'status',
    width: 92,
    render: (_, metric) => <MetricStatus metric={metric} />,
  },
  {
    title: 'desc 解码值',
    dataIndex: 'description',
    key: 'description',
    width: 190,
    render: (description: string | null, metric) =>
      description === null ? (
        <span className={styles.muted}>
          {metric.parameters.some((parameter) => parameter.name === 'desc') ? '未采用（重复或非法）' : '—'}
        </span>
      ) : (
        <span className={styles.wrapText}>{description}</span>
      ),
  },
  {
    title: '原始 dur',
    key: 'durationRaw',
    width: 125,
    render: (_, metric) => {
      const durations = metric.parameters.filter((parameter) => parameter.name === 'dur');
      if (metric.durationRaw !== null) {
        return <code className={styles.mono}>{metric.durationRaw}</code>;
      }
      if (durations.length > 1) return <span className={styles.muted}>{durations.length} 个重复值</span>;
      return <span className={styles.muted}>—</span>;
    },
  },
  {
    title: '毫秒值',
    dataIndex: 'durationMs',
    key: 'durationMs',
    width: 120,
    render: (durationMs: number | null) => (
      <span className={styles.duration}>{formatDuration(durationMs)}</span>
    ),
  },
  {
    title: '参数顺序与原值',
    key: 'parameters',
    width: 300,
    render: (_, metric) => (
      <div className={styles.parameters}>
        <div className={styles.parameterOrder}>
          {metric.parameterOrder.length > 0 ? metric.parameterOrder.join(' → ') : '无参数'}
        </div>
        <div className={styles.parameterTags}>
          {metric.parameters.map((parameter, index) => (
            <Tooltip
              key={`${parameter.source.offset}-${parameter.name}-${index}`}
              title={`${parameter.source.lineNumber}:${parameter.source.column} · ${
                parameter.valid ? '语法有效' : '参数无效或重复'
              }${parameter.known ? '' : ' · 未知扩展，仅保留'}`}
            >
              <Tag color={!parameter.valid ? 'error' : parameter.known ? 'default' : 'gold'}>
                {parameter.rawName}={parameter.rawValue || '∅'}
              </Tag>
            </Tooltip>
          ))}
        </div>
      </div>
    ),
  },
  {
    title: '来源',
    key: 'source',
    width: 220,
    render: (_, metric) => (
      <span className={styles.sourceText}>
        {formatLocation(metric.source)}
      </span>
    ),
  },
];

const issueColumns: TableColumnsType<ParseIssue> = [
  {
    title: '级别',
    dataIndex: 'severity',
    key: 'severity',
    width: 82,
    render: (severity: ParseIssue['severity']) => (
      <Tag color={severity === 'error' ? 'error' : 'warning'}>
        {severity === 'error' ? '错误' : '警告'}
      </Tag>
    ),
  },
  {
    title: '类型',
    dataIndex: 'code',
    key: 'code',
    width: 175,
    render: (code: string) => <code className={styles.mono}>{code}</code>,
  },
  {
    title: '说明',
    dataIndex: 'message',
    key: 'message',
    width: 390,
    render: (message: string) => <span className={styles.wrapText}>{message}</span>,
  },
  {
    title: '关联指标',
    dataIndex: 'metricId',
    key: 'metricId',
    width: 115,
    render: (metricId: string | null) => metricId ?? <span className={styles.muted}>全局 / 无</span>,
  },
  {
    title: '字段 / 行 / 列 / 偏移',
    key: 'location',
    width: 280,
    render: (_, issue) => <code className={styles.sourceText}>{formatLocation(issue.source)}</code>,
  },
];

const nameColumns: TableColumnsType<NameAggregate> = [
  {
    title: '指标名称',
    dataIndex: 'name',
    key: 'name',
    width: 150,
    render: (name: string) => <code className={styles.mono}>{name}</code>,
  },
  { title: '出现次数', dataIndex: 'count', key: 'count', width: 100 },
  { title: '无错误指标', dataIndex: 'validCount', key: 'validCount', width: 110 },
  { title: '时长样本', dataIndex: 'durationSampleCount', key: 'durationSampleCount', width: 100 },
  {
    title: '总耗时',
    dataIndex: 'totalDurationMs',
    key: 'totalDurationMs',
    width: 130,
    render: (value: number | null, aggregate) =>
      formatAggregateDuration(value, aggregate.count),
  },
  {
    title: '最大 dur',
    dataIndex: 'maxDurationMs',
    key: 'maxDurationMs',
    width: 130,
    render: (value: number | null, aggregate) =>
      formatAggregateDuration(value, aggregate.count),
  },
  {
    title: '平均（≥2 样本）',
    dataIndex: 'averageDurationMs',
    key: 'averageDurationMs',
    width: 160,
    render: formatDuration,
  },
  {
    title: '来源行',
    key: 'sources',
    render: (_, aggregate) => (
      <Tooltip
        title={aggregate.sources
          .map((source) => `H${source.headerIndex ?? '?'} L${source.lineNumber}:C${source.column}`)
          .join('\n')}
      >
        <span className={styles.wrapText}>
          {aggregate.sources.map((source) => `L${source.lineNumber}`).join('、')}
        </span>
      </Tooltip>
    ),
  },
];

const ServerTimingParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_INPUT);
  const [view, setView] = React.useState<ResultView>('metrics');
  const [nameQuery, setNameQuery] = React.useState('');
  const [validity, setValidity] = React.useState<ValidityFilter>('all');
  const [severity, setSeverity] = React.useState<SeverityFilter>('all');
  const [copying, setCopying] = React.useState<ExportFormat | null>(null);

  const result = React.useMemo(() => parseServerTiming(input), [input]);
  const { summary } = result;
  const query = nameQuery.trim().toLowerCase();

  const metricNameById = React.useMemo(() => {
    const names = new Map<string, string>();
    for (const metric of result.metrics) names.set(metric.id, metric.name);
    return names;
  }, [result.metrics]);

  const filteredMetrics = React.useMemo(
    () =>
      result.metrics.filter((metric) => {
        if (query && !metric.name.toLowerCase().includes(query)) return false;
        if (validity === 'valid' && !metric.valid) return false;
        if (validity === 'invalid' && metric.valid) return false;
        return true;
      }),
    [query, result.metrics, validity],
  );

  const allIssues = React.useMemo(
    () => [...result.errors, ...result.warnings],
    [result.errors, result.warnings],
  );

  const filteredIssues = React.useMemo(
    () =>
      allIssues.filter((issue) => {
        if (severity !== 'all' && issue.severity !== severity) return false;
        if (query) {
          const metricName = issue.metricId ? metricNameById.get(issue.metricId) : undefined;
          if (!metricName?.toLowerCase().includes(query)) return false;
        }
        return true;
      }),
    [allIssues, metricNameById, query, severity],
  );

  const filteredNames = React.useMemo(
    () => (query ? summary.names.filter((item) => item.name.toLowerCase().includes(query)) : summary.names),
    [query, summary.names],
  );

  const hasReport = result.metrics.length > 0 || allIssues.length > 0;

  const handleCopy = async (format: ExportFormat) => {
    setCopying(format);
    try {
      const text = format === 'json' ? reportToJson(result) : reportToCsv(result);
      await copyToClipboard(text);
      message.success(`已复制完整 ${format.toUpperCase()} 报告（不受筛选影响）`);
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限或使用下载按钮。');
    } finally {
      setCopying(null);
    }
  };

  const handleDownload = (format: ExportFormat) => {
    const text = format === 'json' ? reportToJson(result) : reportToCsv(result);
    const blob = new Blob([format === 'csv' ? `\uFEFF${text}` : text], {
      type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `server-timing-report.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className={styles.container}>
      <Card title="HTTP Server-Timing 解析器">
        <p className={styles.hint}>
          每行可粘贴一个裸字段值，也可粘贴完整的 <code>Server-Timing:</code> 头行；支持重复 header、
          多 metric、quoted-string 与转义。仅在本地解析，不发起请求，也不采集 Resource Timing。
        </p>
        <div className={styles.inputToolbar}>
          <Space wrap>
            <Button icon={<FileTextOutlined />} onClick={() => setInput(SAMPLE_INPUT)}>
              合法示例
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => setInput(ERROR_SAMPLE_INPUT)}>
              错误示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={() => setInput('')}>
              清空
            </Button>
          </Space>
          <label className={styles.inputLabel} htmlFor="server-timing-input">
            Server-Timing 字段或原始头（每行一个）
          </label>
        </div>
        <Input.TextArea
          id="server-timing-input"
          aria-label="Server-Timing 字段或原始头，每行一个"
          className={styles.monoInput}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={'db;dur=12.5;desc="query, primary"\nServer-Timing: cache;dur=2;desc=hit'}
          autoSize={{ minRows: 6, maxRows: 16 }}
          spellCheck={false}
        />
      </Card>

      <div className={styles.statGrid} aria-live="polite" aria-atomic="true">
        <div className={styles.statCard}>
          <div className={styles.statValue}>{summary.metricCount}</div>
          <div className={styles.statLabel}>metric 出现次数（{summary.validMetricCount} 个无错误）</div>
        </div>
        <div className={`${styles.statCard} ${summary.errorCount > 0 ? styles.statError : ''}`}>
          <div className={styles.statValue}>{summary.errorCount}</div>
          <div className={styles.statLabel}>错误诊断</div>
        </div>
        <div className={`${styles.statCard} ${summary.warningCount > 0 ? styles.statWarning : ''}`}>
          <div className={styles.statValue}>{summary.warningCount}</div>
          <div className={styles.statLabel}>警告（含未知扩展参数）</div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>
            {formatAggregateDuration(summary.totalDurationMs, summary.metricCount)}
          </div>
          <div className={styles.statLabel}>总 dur（{summary.durationSampleCount} 个有效样本）</div>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statValue}>
            {formatAggregateDuration(summary.maxDurationMs, summary.metricCount)}
          </div>
          <div className={styles.statLabel}>最大 dur</div>
        </div>
      </div>

      {summary.errorCount > 0 && (
        <Alert
          type="error"
          showIcon
          message={`发现 ${summary.errorCount} 个错误；合法 metric 与原值仍保留`}
          description="非法 dur、重复关键参数或引号错误不会被静默修正。重复 dur / desc 不参与单值汇总，请在参数列或诊断中核对。"
        />
      )}
      {summary.errorCount === 0 && summary.warningCount > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`发现 ${summary.warningCount} 个未知扩展参数警告`}
          description="未知参数按原名、原顺序和原值保留，但不解释其含义，也不影响 dur / desc 的有效性。"
        />
      )}

      <Card
        title="解析结果"
        extra={
          <Space wrap className={styles.exportButtons}>
            <Button
              size="small"
              icon={<CopyOutlined />}
              loading={copying === 'json'}
              disabled={!hasReport || copying !== null}
              onClick={() => handleCopy('json')}
            >
              复制 JSON
            </Button>
            <Button
              size="small"
              icon={<CopyOutlined />}
              loading={copying === 'csv'}
              disabled={!hasReport || copying !== null}
              onClick={() => handleCopy('csv')}
            >
              复制 CSV
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={!hasReport || copying !== null}
              onClick={() => handleDownload('json')}
            >
              下载 JSON
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={!hasReport || copying !== null}
              onClick={() => handleDownload('csv')}
            >
              下载 CSV
            </Button>
          </Space>
        }
      >
        <p className={styles.hint}>
          总计、最大值和同名聚合仅覆盖唯一、合法且未重复的 dur；它们是所上报样本的聚合，
          不代表一次请求的耗时分解。按验收规则，只有一个 metric 时总/最大聚合及单行同名聚合显示“—”；
          无 dur 时也显示“—”而非 0，表格中的单条 dur 不受影响。平均仅在至少两个有效时长样本时显示。
          导出保留精确聚合值且始终包含全部指标与诊断，不受下列筛选影响。
        </p>
        <div className={styles.resultToolbar}>
          <Segmented<ResultView>
            aria-label="结果视图"
            value={view}
            onChange={setView}
            options={[
              { label: `指标 ${result.metrics.length}`, value: 'metrics' },
              { label: `诊断 ${allIssues.length}`, value: 'issues' },
              { label: `同名汇总 ${summary.names.length}`, value: 'names' },
            ]}
          />
          {view !== 'issues' ? (
            <Input.Search
              allowClear
              value={nameQuery}
              onChange={(event) => setNameQuery(event.target.value)}
              placeholder="按指标名称筛选"
              aria-label="按指标名称筛选"
              className={styles.nameSearch}
            />
          ) : (
            <Space wrap>
              <Input.Search
                allowClear
                value={nameQuery}
                onChange={(event) => setNameQuery(event.target.value)}
                placeholder="按关联指标名筛选"
                aria-label="按关联指标名筛选诊断"
                className={styles.nameSearch}
              />
              <Select<SeverityFilter>
                aria-label="按诊断级别筛选"
                value={severity}
                onChange={setSeverity}
                className={styles.severitySelect}
                options={[
                  { label: '全部级别', value: 'all' },
                  { label: '仅错误', value: 'error' },
                  { label: '仅警告', value: 'warning' },
                ]}
              />
            </Space>
          )}
          {view === 'metrics' && (
            <Select<ValidityFilter>
              aria-label="按指标有效性筛选"
              value={validity}
              onChange={setValidity}
              className={styles.validitySelect}
              options={[
                { label: '全部指标', value: 'all' },
                { label: '仅无错误指标', value: 'valid' },
                { label: '仅有错误指标', value: 'invalid' },
              ]}
            />
          )}
        </div>

        {view === 'metrics' && (
          <Table<TimingMetric>
            size="small"
            rowKey="id"
            columns={metricColumns}
            dataSource={filteredMetrics}
            scroll={{ x: 1377 }}
            pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }}
            locale={{ emptyText: input.trim() === '' ? '输入为空；粘贴 Server-Timing 后开始解析。' : '没有符合当前筛选条件的指标。' }}
          />
        )}
        {view === 'issues' && (
          <Table<ParseIssue>
            size="small"
            rowKey="id"
            columns={issueColumns}
            dataSource={filteredIssues}
            scroll={{ x: 1037 }}
            pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }}
            locale={{ emptyText: '没有符合当前筛选条件的诊断。' }}
          />
        )}
        {view === 'names' && (
          <Table<NameAggregate>
            size="small"
            rowKey="name"
            columns={nameColumns}
            dataSource={filteredNames}
            scroll={{ x: 1040 }}
            pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }}
            locale={{ emptyText: '暂无可汇总的指标名称。' }}
          />
        )}
      </Card>
    </div>
  );
};

export default ServerTimingParser;
