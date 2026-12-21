'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Empty,
  Input,
  Select,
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
  FileSearchOutlined,
  PlayCircleOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import { analysisToJson, metricsToCsv } from './exporters';
import {
  MAX_INPUT_CHARS,
  MAX_LINES,
  analyzePrometheusText,
  filterAndSortMetrics,
} from './parser';
import type {
  AnalysisDiagnostic,
  AnalysisResult,
  LabelCardinality,
  MetricCardinality,
  MetricSortMode,
} from './types';
import styles from './index.module.css';

const PREVIEW_VALUE_LIMIT = 20;

function downloadText(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function LabelValues({ values }: { values: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const visibleValues = expanded ? values : values.slice(0, PREVIEW_VALUE_LIMIT);
  const remaining = values.length - PREVIEW_VALUE_LIMIT;

  return (
    <div className={styles.valueList}>
      {visibleValues.map((value) => (
        <code
          key={value}
          className={styles.valueChip}
          title={value === '' ? '空字符串' : value}
        >
          {value === '' ? '""' : value}
        </code>
      ))}
      {remaining > 0 ? (
        <Button
          type="link"
          size="small"
          className={styles.moreButton}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? '收起' : `展开其余 ${remaining} 个值`}
        </Button>
      ) : null}
    </div>
  );
}

function LabelDetails({ labels }: { labels: LabelCardinality[] }) {
  if (labels.length === 0) {
    return <Typography.Text type="secondary">该指标没有标签。</Typography.Text>;
  }

  return (
    <div className={styles.labelDetails}>
      {labels.map((label) => (
        <section key={label.name} className={styles.labelItem}>
          <div className={styles.labelHeading}>
            <code className={styles.labelName}>{label.name}</code>
            <Tag>{label.distinctValues} 个不同值</Tag>
          </div>
          <LabelValues values={label.values} />
        </section>
      ))}
    </div>
  );
}

function DiagnosticList({
  diagnostics,
  totalCount,
  severity,
}: {
  diagnostics: AnalysisDiagnostic[];
  totalCount: number;
  severity: 'warning' | 'error';
}) {
  if (totalCount === 0) {
    return <Typography.Text type="secondary">没有{severity === 'error' ? '错误' : '警告'}。</Typography.Text>;
  }

  return (
    <div className={styles.diagnosticList}>
      {totalCount > diagnostics.length ? (
        <Alert
          type={severity === 'error' ? 'error' : 'warning'}
          showIcon
          message={`共 ${totalCount} 条，以下仅保留前 ${diagnostics.length} 条；汇总计数未截断。`}
        />
      ) : null}
      {diagnostics.map((diagnostic, index) => (
        <div key={`${diagnostic.line}-${index}`} className={styles.diagnosticItem}>
          <div className={styles.diagnosticHeading}>
            <Tag color={severity === 'error' ? 'red' : 'orange'}>第 {diagnostic.line} 行</Tag>
            <span>{diagnostic.message}</span>
          </div>
          {diagnostic.raw ? <pre className={styles.rawLine}>{diagnostic.raw}</pre> : null}
        </div>
      ))}
    </div>
  );
}

const PrometheusCardinalityAnalyzer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [result, setResult] = useState<AnalysisResult>(() =>
    analyzePrometheusText(defaultInput ?? DEFAULT_SAMPLE_INPUT),
  );
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<MetricSortMode>('series-desc');
  const [isDirty, setIsDirty] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);

  const runAnalysis = (text: string) => {
    try {
      setResult(analyzePrometheusText(text));
      setIsDirty(false);
      setParseError(null);
    } catch (error) {
      setParseError(error instanceof Error ? error.message : '解析失败，请检查输入后重试');
    }
  };

  const filteredMetrics = useMemo(
    () => filterAndSortMetrics(result.metrics, query, sortMode),
    [result.metrics, query, sortMode],
  );

  const readFile = async (file: File | undefined) => {
    const readId = ++fileReadIdRef.current;
    if (!file) return;
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      setInput(text);
      runAnalysis(text);
    } catch {
      if (readId === fileReadIdRef.current) {
        messageApi.error('本地文件读取失败，请重试或直接粘贴内容');
      }
    }
  };

  const handleCopyJson = async () => {
    try {
      await copyToClipboard(analysisToJson(result));
      messageApi.success('已复制完整 JSON 分析结果');
    } catch {
      messageApi.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleCsv = () => {
    downloadText(
      `\uFEFF${metricsToCsv(filteredMetrics)}`,
      'prometheus-cardinality.csv',
      'text/csv;charset=utf-8',
    );
    messageApi.success(`已导出当前筛选的 ${filteredMetrics.length} 个指标`);
  };

  const columns: ColumnsType<MetricCardinality> = [
    {
      title: '指标名',
      dataIndex: 'name',
      key: 'name',
      ellipsis: true,
      render: (name: string) => (
        <code className={styles.metricName} title={name}>
          {name}
        </code>
      ),
    },
    {
      title: '序列数',
      dataIndex: 'seriesCount',
      key: 'seriesCount',
      width: 110,
      align: 'right',
      sorter: (a, b) => a.seriesCount - b.seriesCount,
      render: (count: number) => <strong className={styles.numeric}>{count}</strong>,
    },
    {
      title: '标签数',
      dataIndex: 'labelCount',
      key: 'labelCount',
      width: 100,
      align: 'right',
      sorter: (a, b) => a.labelCount - b.labelCount,
    },
    {
      title: '最大标签基数',
      dataIndex: 'maxLabelCardinality',
      key: 'maxLabelCardinality',
      width: 140,
      align: 'right',
      sorter: (a, b) => a.maxLabelCardinality - b.maxLabelCardinality,
      render: (count: number) => <span className={styles.numeric}>{count}</span>,
    },
  ];

  const { summary } = result;
  const stats: Array<{
    label: string;
    value: string | number;
    tone?: 'warning' | 'error';
    title?: string;
  }> = [
    { label: '总指标数', value: summary.totalMetrics },
    { label: '总序列数', value: summary.totalSeries },
    {
      label: '标签总数',
      value: summary.totalLabels,
      title: '各指标的不同标签名数量之和，不跨指标合并同名标签',
    },
    { label: '有效样本行', value: summary.sampleCount },
    {
      label: '警告 / 重复样本',
      value: `${summary.warningCount} / ${summary.duplicateSampleCount}`,
      tone: 'warning',
    },
    { label: '错误（无效行已跳过）', value: summary.errorCount, tone: 'error' },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        解析单次 Prometheus / OpenMetrics 文本 exposition，按指标名和完整标签集去重，
        统计序列数与每个标签的不同取值。所有处理均在浏览器本地完成。
      </Typography.Paragraph>

      <Alert
        type="info"
        showIcon
        message="仅表示本次抓取快照"
        description="结果不代表跨时间增长、历史峰值或完整集群基数；本工具不连接 Prometheus、不执行 PromQL，也不设置高基数阈值。le 等标签按普通标签保留。"
      />

      <Card
        size="small"
        title="1. 输入 exposition 文本"
        extra={<span className={styles.privacy}>支持粘贴或上传纯文本快照</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.prom,.exposition,text/plain"
            className={styles.hiddenInput}
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
            上传文本
          </Button>
          <Button
            icon={<FileSearchOutlined />}
            onClick={() => {
              fileReadIdRef.current += 1;
              setInput(DEFAULT_SAMPLE_INPUT);
              runAnalysis(DEFAULT_SAMPLE_INPUT);
            }}
          >
            载入示例
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input === ''}
            onClick={() => {
              fileReadIdRef.current += 1;
              setInput('');
              runAnalysis('');
            }}
          >
            清空
          </Button>
          <Button
            type="primary"
            icon={<PlayCircleOutlined />}
            onClick={() => runAnalysis(input)}
          >
            分析快照
          </Button>
        </div>
        <Input.TextArea
          aria-label="Prometheus exposition 文本"
          value={input}
          onChange={(event) => {
            fileReadIdRef.current += 1;
            setInput(event.target.value);
            setIsDirty(true);
            setParseError(null);
          }}
          placeholder={'例如：\nhttp_requests_total{method="GET",status="200"} 128\nup 1'}
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          className={styles.editor}
        />
        <div className={styles.inputFooter}>
          <span>
            {input.length.toLocaleString()} 字符；上限 {MAX_INPUT_CHARS.toLocaleString()} 字符 /{' '}
            {MAX_LINES.toLocaleString()} 行
          </span>
          <span>{isDirty ? '输入已修改，点击“分析快照”更新结果' : '结果与当前输入同步'}</span>
        </div>
        {parseError ? (
          <Alert className={styles.inlineAlert} type="error" showIcon message={parseError} />
        ) : null}
      </Card>

      {summary.truncated ? (
        <Alert
          type="warning"
          showIcon
          message="输入已达到处理上限，仅统计已扫描部分"
          description={`已扫描 ${summary.scannedLineCount.toLocaleString()} 行。${summary.inputTruncated ? '字符数超过上限，尾部未纳入；' : ''}${summary.lineLimitHit ? '行数超过上限，后续行未纳入；' : ''}请拆分快照后分析。`}
        />
      ) : null}

      <div className={styles.statsGrid} aria-label="基数分析汇总">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className={`${styles.statCard} ${stat.tone === 'warning' ? styles.warning : ''} ${stat.tone === 'error' ? styles.error : ''}`}
            title={stat.title}
          >
            <span className={styles.statLabel}>{stat.label}</span>
            <span className={styles.statValue}>{stat.value}</span>
          </div>
        ))}
      </div>

      <Card
        size="small"
        title="2. 指标与标签基数"
        extra={
          <div className={styles.exportActions}>
            <Button
              icon={<CopyOutlined />}
              disabled={isDirty}
              onClick={() => void handleCopyJson()}
            >
              复制 JSON
            </Button>
            <Button icon={<DownloadOutlined />} disabled={isDirty} onClick={handleCsv}>
              下载 CSV
            </Button>
          </div>
        }
      >
        <div className={styles.filters}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            aria-label="搜索指标名"
            placeholder="按指标名搜索"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={styles.searchInput}
          />
          <Select<MetricSortMode>
            aria-label="指标排序方式"
            value={sortMode}
            onChange={setSortMode}
            className={styles.sortSelect}
            options={[
              { value: 'series-desc', label: '按序列数从高到低' },
              { value: 'max-label-desc', label: '按最大标签基数从高到低' },
              { value: 'name-asc', label: '按指标名排序' },
            ]}
          />
        </div>
        <Table<MetricCardinality>
          columns={columns}
          dataSource={filteredMetrics}
          rowKey="name"
          size="small"
          scroll={{ x: 720 }}
          pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 个指标` }}
          expandable={{
            expandedRowRender: (metric) => <LabelDetails labels={metric.labels} />,
            rowExpandable: () => true,
          }}
          locale={{ emptyText: <Empty description={query ? '没有匹配的指标' : '暂无有效样本'} /> }}
        />
        <Typography.Paragraph type="secondary" className={styles.exportHint}>
          CSV 导出当前筛选结果，每个指标的每个标签占一行；无标签指标保留一行。标签值以 JSON
          数组写入“不同值清单”列，JSON 复制包含完整结果与诊断。
        </Typography.Paragraph>
      </Card>

      <Card size="small" title="3. 警告与错误">
        <Collapse
          defaultActiveKey={summary.errorCount > 0 ? ['errors'] : []}
          items={[
            {
              key: 'errors',
              label: `错误 ${summary.errorCount} 条（无效行已跳过）`,
              children: (
                <DiagnosticList diagnostics={result.errors} totalCount={summary.errorCount} severity="error" />
              ),
            },
            {
              key: 'warnings',
              label: `警告 ${summary.warningCount} 条（重复样本不重复计序列）`,
              children: (
                <DiagnosticList
                  diagnostics={result.warnings}
                  totalCount={summary.warningCount}
                  severity="warning"
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
};

export { analyzePrometheusText } from './parser';
export { analysisToJson, metricsToCsv } from './exporters';
export { DEFAULT_SAMPLE_INPUT, defaultSampleInput } from './constants';
export type { AnalysisResult, MetricCardinality, LabelCardinality } from './types';

export default PrometheusCardinalityAnalyzer;
