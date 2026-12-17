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
  Spin,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import { ClearOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { ToolComponentProps } from '../loaders';
import {
  CSV_FILE_NAME,
  DEFAULT_FIELD_FILTERS,
  DEFAULT_SAMPLE_INPUT,
  DRIFT_OPTIONS,
  ERROR_PAGE_SIZE,
  FIELD_PAGE_SIZE,
  INPUT_LIMITS,
  INPUT_ROWS,
  JSON_FILE_NAME,
  SORT_OPTIONS,
  TYPE_COLORS,
  TYPE_OPTIONS,
} from './constants';
import {
  fieldsToCsv,
  filterAndSortFields,
  reportToJson,
  type DriftFilter,
  type FieldFilters,
  type FieldStat,
  type NdjsonReport,
  type ParseError,
  type SortOrder,
  type TypeFilter,
} from './utils/ndjson';
import type { AnalyzeResponse } from './parser.worker';
import styles from './index.module.css';

function percent(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}

function downloadText(content: string, filename: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const errorColumns: ColumnsType<ParseError> = [
  { title: '原始行号', dataIndex: 'line', width: 110 },
  {
    title: '问题',
    dataIndex: 'kind',
    width: 140,
    render: (kind: ParseError['kind']) =>
      kind === 'invalid_json' ? <Tag color="red">非法 JSON</Tag> : <Tag color="orange">非对象行</Tag>,
  },
  { title: '诊断（不含原始行内容）', dataIndex: 'message' },
];

const NdjsonFieldDriftChecker: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [report, setReport] = React.useState<NdjsonReport | null>(null);
  const [workerError, setWorkerError] = React.useState<string | null>(null);
  const [analyzing, setAnalyzing] = React.useState(false);
  const [filters, setFilters] = React.useState<FieldFilters>(DEFAULT_FIELD_FILTERS);

  React.useEffect(() => {
    if (input.trim() === '') {
      setReport(null);
      setWorkerError(null);
      setAnalyzing(false);
      return;
    }

    let active = true;
    setAnalyzing(true);
    setWorkerError(null);
    setReport(null);

    const worker = new Worker(new URL('./parser.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<AnalyzeResponse>) => {
      if (!active) return;
      const response = event.data;
      setAnalyzing(false);
      if (response.ok) {
        setReport(response.report);
      } else {
        setReport(null);
        setWorkerError(response.error);
      }
      worker.terminate();
    };
    worker.onerror = (event) => {
      if (!active) return;
      setAnalyzing(false);
      setReport(null);
      setWorkerError(event.message || 'Worker 处理失败，请缩小输入后重试');
      worker.terminate();
    };
    worker.postMessage({ id: 1, text: input });

    return () => {
      active = false;
      worker.terminate();
    };
  }, [input]);

  const filteredFields = React.useMemo(
    () => filterAndSortFields(report?.fields ?? [], filters),
    [report, filters],
  );

  const hasValidObjects = (report?.summary.validObjects ?? 0) > 0;

  const handleResetFilters = () => setFilters(DEFAULT_FIELD_FILTERS);

  const handleCsvExport = () => {
    if (!report || !hasValidObjects) return;
    downloadText(
      fieldsToCsv(report.fields),
      CSV_FILE_NAME,
      'text/csv;charset=utf-8',
    );
    message.success(`已导出全部 ${report.fields.length} 个字段的 CSV 报告`);
  };

  const handleJsonExport = () => {
    if (!report || !hasValidObjects) return;
    downloadText(
      reportToJson(report),
      JSON_FILE_NAME,
      'application/json;charset=utf-8',
    );
    message.success('已导出完整 JSON 报告');
  };

  const fieldColumns: ColumnsType<FieldStat> = [
    {
      title: '顶层字段名',
      dataIndex: 'key',
      width: 230,
      fixed: 'left',
      render: (key: string) => <span className={styles.fieldKey}>{key}</span>,
    },
    {
      title: '出现次数',
      dataIndex: 'occurrences',
      width: 100,
      sorter: undefined,
    },
    {
      title: '缺失 / 缺失率',
      width: 140,
      render: (_, field) => (
        <span>
          {field.missing} <span className={styles.rate}>({percent(field.missingRate)})</span>
        </span>
      ),
    },
    {
      title: 'null / 占对象数',
      width: 160,
      render: (_, field) => (
        <Tooltip
          title={`null 占出现次数 ${percent(field.nullRate)}；占全部有效对象 ${percent(field.nullRateOfObjects)}`}
        >
          <span>
            {field.nulls}{' '}
            <span className={styles.rate}>({percent(field.nullRateOfObjects)})</span>
          </span>
        </Tooltip>
      ),
    },
    {
      title: '非 null 类型',
      dataIndex: 'types',
      width: 220,
      render: (types: FieldStat['types'], field) =>
        types.length === 0 ? (
          <Tag>仅 null</Tag>
        ) : (
          <Space size={[4, 4]} wrap>
            {types.map((type) => (
              <Tooltip key={type} title={`${type}：${field.typeCounts[type]} 次`}>
                <Tag color={TYPE_COLORS[type]}>{type}</Tag>
              </Tooltip>
            ))}
          </Space>
        ),
    },
    {
      title: '类型变化',
      dataIndex: 'typeChanges',
      width: 100,
      render: (changes: number) =>
        changes > 0 ? <Tag color="orange">{changes} 次</Tag> : <Tag color="green">0</Tag>,
    },
    {
      title: '首次 / 末次出现',
      width: 140,
      render: (_, field) => (
        <span className={styles.lineNumbers}>
          {field.firstLine === field.lastLine
            ? `L${field.firstLine}`
            : `L${field.firstLine} / L${field.lastLine}`}
        </span>
      ),
    },
    {
      title: '首个 / 末个对象',
      width: 150,
      render: (_, field) => (
        <Space size={4}>
          <Tag color={field.inFirstObject ? 'blue' : 'default'}>
            首{field.inFirstObject ? '有' : '无'}
          </Tag>
          <Tag color={field.inLastObject ? 'geekblue' : 'default'}>
            末{field.inLastObject ? '有' : '无'}
          </Tag>
        </Space>
      ),
    },
    {
      title: '首末差异',
      width: 190,
      render: (_, field) => (
        <Space size={[4, 4]} wrap>
          {field.newAfterFirst ? <Tag color="cyan">首对象后新增</Tag> : null}
          {field.missingFromLast ? <Tag color="volcano">首有末无</Tag> : null}
          {!field.newAfterFirst && !field.missingFromLast ? <span className={styles.rate}>—</span> : null}
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Typography.Paragraph type="secondary" className={styles.intro}>
        逐行分析 NDJSON 对象的顶层键，统计出现、缺失、null、类型变化与首末行。仅查看字段事实，不递归、不生成或校验 Schema；所有计算在浏览器本地 Worker 中完成。
      </Typography.Paragraph>

      <Card
        title="NDJSON 输入"
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                setInput(DEFAULT_SAMPLE_INPUT);
                handleResetFilters();
              }}
            >
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={() => setInput('')}>
              清空
            </Button>
          </Space>
        }
      >
        <Input.TextArea
          aria-label="NDJSON 输入"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={INPUT_ROWS}
          spellCheck={false}
          className={styles.editor}
          placeholder={'每行一个 JSON 对象，例如：\n{"id":1,"name":"alpha"}\n{"id":2}'}
        />
        <div className={styles.inputHint}>
          <span>空白行忽略；非法 JSON、数组、null 和标量行只记错误，不进入有效对象分母。</span>
          <span>
            上限：{INPUT_LIMITS.maxLines.toLocaleString('zh-CN')} 行 /{' '}
            {(INPUT_LIMITS.maxCharacters / 1_000_000).toFixed(0)}M 字符
          </span>
        </div>
      </Card>

      {workerError ? (
        <Alert type="error" showIcon message="无法完成分析" description={workerError} />
      ) : null}

      {analyzing ? (
        <Card>
          <Space>
            <Spin size="small" />
            <span>正在 Worker 中逐行解析与聚合…</span>
          </Space>
        </Card>
      ) : null}

      {report ? (
        <>
          {!hasValidObjects ? (
            <Alert
              type="error"
              showIcon
              message="至少需要一个有效 JSON 对象"
              description="当前没有可纳入统计的对象。请根据下方原始行号修正；空白行和错误行不会成为分母。"
            />
          ) : null}

          {report.summary.errorLines > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`已跳过 ${report.summary.errorLines} 个错误行`}
              description={`其余 ${report.summary.validObjects} 个有效对象已完成统计；错误行仍保留在错误列表和完整 JSON 报告中。`}
            />
          ) : null}

          <Row gutter={[12, 12]}>
            <Col xs={12} sm={8} md={4}>
              <Card size="small"><Statistic title="有效对象" value={report.summary.validObjects} /></Card>
            </Col>
            <Col xs={12} sm={8} md={4}>
              <Card size="small"><Statistic title="顶层字段" value={report.summary.fieldCount} /></Card>
            </Col>
            <Col xs={12} sm={8} md={4}>
              <Card size="small"><Statistic title="类型变化字段" value={report.summary.typeDriftFields} /></Card>
            </Col>
            <Col xs={12} sm={8} md={4}>
              <Card size="small"><Statistic title="首对象后新增" value={report.summary.newFields} /></Card>
            </Col>
            <Col xs={12} sm={8} md={4}>
              <Card size="small"><Statistic title="首有末无" value={report.summary.missingFromLastFields} /></Card>
            </Col>
            <Col xs={12} sm={8} md={4}>
              <Card size="small"><Statistic title="错误行" value={report.summary.errorLines} /></Card>
            </Col>
          </Row>

          <Card
            title="字段漂移明细"
            extra={
              <Space wrap>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={!hasValidObjects}
                  onClick={handleCsvExport}
                >
                  导出全部字段 CSV
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  disabled={!hasValidObjects}
                  onClick={handleJsonExport}
                >
                  完整 JSON 报告
                </Button>
              </Space>
            }
          >
            <div className={styles.filters}>
              <Input.Search
                aria-label="搜索顶层字段名"
                allowClear
                placeholder="搜索顶层字段名"
                value={filters.query}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, query: event.target.value }))
                }
                className={styles.search}
              />
              <Select<TypeFilter>
                aria-label="按字段类型筛选"
                value={filters.type}
                options={TYPE_OPTIONS}
                onChange={(type) => setFilters((current) => ({ ...current, type }))}
                className={styles.select}
              />
              <Select<DriftFilter>
                aria-label="按类型漂移筛选"
                value={filters.drift}
                options={DRIFT_OPTIONS}
                onChange={(drift) => setFilters((current) => ({ ...current, drift }))}
                className={styles.select}
              />
              <Select<SortOrder>
                aria-label="字段排序"
                value={filters.sort}
                options={SORT_OPTIONS}
                onChange={(sort) => setFilters((current) => ({ ...current, sort }))}
                className={styles.sortSelect}
              />
              <Button onClick={handleResetFilters}>重置筛选</Button>
              <Typography.Text type="secondary">
                当前 {filteredFields.length} / {report.fields.length} 个字段
              </Typography.Text>
            </div>

            <div className={styles.definitions}>
              <span>缺失率 = 缺失对象数 / 有效对象数。</span>
              <span>null 比例（占对象）= null 数 / 有效对象数；悬停可看 null / 出现次数。</span>
              <span>类型变化只比较相邻非 null 值，缺失与 null 不重置基准。</span>
            </div>

            <Table<FieldStat>
              rowKey="key"
              size="small"
              columns={fieldColumns}
              dataSource={filteredFields}
              scroll={{ x: 1430 }}
              pagination={{
                pageSize: FIELD_PAGE_SIZE,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                showTotal: (total) => `共 ${total} 个字段`,
              }}
              locale={{
                emptyText: <Empty description="没有符合搜索和筛选条件的字段" />,
              }}
            />
          </Card>

          <Card title="首个与最后一个有效对象的字段差异" size="small">
            <div className={styles.diffGroup}>
              <Typography.Text strong>首个有效对象后新增：</Typography.Text>
              {report.newFields.length > 0 ? (
                report.newFields.map((key) => <Tag color="cyan" key={key}>{key}</Tag>)
              ) : (
                <Typography.Text type="secondary">无</Typography.Text>
              )}
            </div>
            <div className={styles.diffGroup}>
              <Typography.Text strong>首有末无：</Typography.Text>
              {report.missingFromLast.length > 0 ? (
                report.missingFromLast.map((key) => <Tag color="volcano" key={key}>{key}</Tag>)
              ) : (
                <Typography.Text type="secondary">无</Typography.Text>
              )}
            </div>
            <Typography.Paragraph type="secondary" className={styles.diffNote}>
              “首有末无”只表示首个有效对象包含、最后一个有效对象不包含；字段可能在中间行反复出现或缺失，不能据此断定它已持续消失。比较行号：首对象 L{report.summary.firstObjectLine ?? '—'}，末对象 L{report.summary.lastObjectLine ?? '—'}。
            </Typography.Paragraph>
          </Card>

          <Card title={`行号错误（${report.errors.length}）`} size="small">
            {report.errors.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有非法 JSON 或非对象行" />
            ) : (
              <Table<ParseError>
                rowKey="line"
                size="small"
                columns={errorColumns}
                dataSource={report.errors}
                pagination={{ pageSize: ERROR_PAGE_SIZE, showSizeChanger: false }}
                scroll={{ x: 720 }}
              />
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
};

export default NdjsonFieldDriftChecker;
