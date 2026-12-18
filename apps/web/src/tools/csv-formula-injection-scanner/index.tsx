'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_LIMITS, DEFAULT_SAMPLE, PAGE_SIZE_OPTIONS } from './constants';
import { filterRows } from './utils/filter';
import {
  RISK_REPORT_BOM,
  buildRiskReportCsv,
} from './utils/report';
import { assertFileSizeWithinLimits } from './utils/scan';
import type {
  RiskFinding,
  RiskLevel,
  ScanResponse,
  ScanResult,
  ScannedRow,
} from './utils/types';
import styles from './index.module.css';

export const DEFAULT_SAMPLE_INPUT = DEFAULT_SAMPLE;

const LEVEL_META: Record<RiskLevel, { label: string; color: string }> = {
  high: { label: '高风险', color: 'red' },
  medium: { label: '需确认', color: 'orange' },
  low: { label: '低风险', color: 'gold' },
};

const findingColumns: ColumnsType<RiskFinding> = [
  {
    title: '列',
    key: 'column',
    width: 180,
    render: (_, finding) => (
      <div className={styles.columnCell}>
        <strong>{finding.columnLetter}</strong>
        <span>{finding.columnName}</span>
        <span className={styles.muted}>索引 {finding.columnIndex}</span>
      </div>
    ),
  },
  {
    title: '触发',
    key: 'trigger',
    width: 100,
    render: (_, finding) => (
      <Tag color={LEVEL_META[finding.level].color}>{finding.triggerLabel}</Tag>
    ),
  },
  {
    title: '风险级别 / 原因',
    key: 'reason',
    render: (_, finding) => (
      <div className={styles.reasonCell}>
        <Tag color={LEVEL_META[finding.level].color}>{LEVEL_META[finding.level].label}</Tag>
        <span>{finding.reason}</span>
      </div>
    ),
  },
  {
    title: '值预览（控制字符可视化 / 截断）',
    dataIndex: 'valuePreview',
    key: 'valuePreview',
    width: 300,
    render: (value: string, finding) => (
      <code className={styles.valuePreview}>
        {value || '（空）'}
        {finding.valueTruncated ? '（已截断）' : ''}
      </code>
    ),
  },
];

function downloadReport(result: ScanResult): void {
  const blob = new Blob([RISK_REPORT_BOM + buildRiskReportCsv(result.findings)], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  anchor.href = url;
  anchor.download = `csv-formula-risk-report-${timestamp}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const CsvFormulaInjectionScanner: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [fileName, setFileName] = React.useState('');
  const [hasHeader, setHasHeader] = React.useState(true);
  const [result, setResult] = React.useState<ScanResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [column, setColumn] = React.useState('all');
  const [riskOnly, setRiskOnly] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const fileReadIdRef = React.useRef(0);
  const columnRef = React.useRef(column);
  columnRef.current = column;

  React.useEffect(() => {
    if (input.length === 0) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let worker: Worker | null = null;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./parser.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (event: MessageEvent<ScanResponse>) => {
          if (cancelled) return;
          const response = event.data;
          if (response.error) {
            setError(response.error);
          } else if (response.result) {
            setResult(response.result);
            setPage(1);
            const currentColumn = columnRef.current;
            if (
              currentColumn !== 'all' &&
              response.result.columns.length <= Number(currentColumn)
            ) {
              setColumn('all');
            }
          }
          setLoading(false);
        };
        worker.onerror = (event) => {
          if (cancelled) return;
          event.preventDefault();
          setError('扫描 Worker 运行失败，请缩短输入或刷新页面后重试。');
          setLoading(false);
        };
        worker.postMessage({ id: 1, input, hasHeader });
      } catch (workerError) {
        if (!cancelled) {
          setError(workerError instanceof Error ? workerError.message : '无法启动扫描 Worker');
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input, hasHeader]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const readId = ++fileReadIdRef.current;
    try {
      assertFileSizeWithinLimits(file.size, DEFAULT_LIMITS);
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      setFileName(file.name);
      setInput(text);
      setResult(null);
      setError(null);
      setPage(1);
    } catch (fileError) {
      if (readId !== fileReadIdRef.current) return;
      setError(fileError instanceof Error ? fileError.message : '文件读取失败');
    }
  };

  const filteredRows = React.useMemo(() => {
    if (!result) return [];
    return filterRows(result.rows, result.findings, query, column, riskOnly);
  }, [result, query, column, riskOnly]);

  const findingsById = React.useMemo(
    () => new Map(result?.findings.map((finding) => [finding.id, finding]) ?? []),
    [result],
  );

  const stats = result
    ? [
        { label: '数据行', value: result.stats.dataRows.toLocaleString() },
        { label: '扫描单元格', value: result.stats.cells.toLocaleString() },
        { label: '风险单元格', value: result.stats.riskCells.toLocaleString() },
        { label: '风险总数', value: result.stats.findings.toLocaleString() },
        { label: '高风险', value: result.stats.highRisk.toLocaleString() },
        { label: '列数', value: result.columns.length.toLocaleString() },
      ]
    : [];

  const rowColumns: ColumnsType<ScannedRow> = [
    {
      title: '数据行',
      dataIndex: 'dataRowNumber',
      key: 'dataRowNumber',
      width: 90,
      render: (value: number) => <strong>{value}</strong>,
    },
    {
      title: '物理起始行',
      dataIndex: 'physicalStartLine',
      key: 'physicalStartLine',
      width: 110,
    },
    {
      title: '记录 / 偏移',
      key: 'location',
      width: 120,
      render: (_, row) => (
        <span className={styles.muted}>
          #{row.recordNumber} / {row.startOffset}
        </span>
      ),
    },
    {
      title: '原始行定位预览',
      dataIndex: 'rawPreview',
      key: 'rawPreview',
      render: (value: string, row) => (
        <code className={styles.rawPreview}>
          {value || '（空行）'}
          {row.rawTruncated ? '（已截断）' : ''}
        </code>
      ),
    },
    {
      title: '列数',
      dataIndex: 'columnCount',
      key: 'columnCount',
      width: 80,
    },
    {
      title: '风险',
      key: 'riskCount',
      width: 100,
      render: (_, row) =>
        row.riskCount > 0 ? (
          <Tag color="red">{row.riskCount} 处</Tag>
        ) : (
          <Tag color="green">未命中</Tag>
        ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card size="small">
        <div className={styles.privacyLine}>
          <FileSearchOutlined />
          <span>文件仅在浏览器本地读取和扫描，不上传、不修改原 CSV。</span>
        </div>
        <Input.TextArea
          value={input}
          onChange={(event) => {
            setFileName('');
            setInput(event.target.value);
          }}
          rows={8}
          showCount
          className={styles.editor}
          placeholder="粘贴 CSV 文本，或选择本地 .csv 文件…"
          aria-label="CSV 输入"
        />
        <div className={styles.inputToolbar}>
          <Space wrap>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              className={styles.hiddenFileInput}
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
              选择本地 CSV 文件
            </Button>
            <Checkbox checked={hasHeader} onChange={(event) => setHasHeader(event.target.checked)}>
              首行作为表头
            </Checkbox>
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setInput('');
                setFileName('');
                setResult(null);
                setError(null);
              }}
            >
              清空
            </Button>
            <Button
              onClick={() => {
                setInput(DEFAULT_SAMPLE_INPUT);
                setFileName('');
              }}
            >
              载入示例
            </Button>
          </Space>
          <span className={styles.muted}>
            {fileName ? `已选择：${fileName} · ` : ''}上限 10 MiB / 500 万字符 / 5 万行 / 500
            列 / 100 万单元格
          </span>
        </div>
      </Card>

      <Alert
        type="info"
        showIcon
        message="确定性检测规则"
        description={
          <div className={styles.ruleText}>
            跳过单元格开头的普通空格后，首字符为 <code>= + - @</code> 时报告；Tab、CR、LF、NUL、零宽等前导不可见字符按高风险单独提示。
            <code>-123</code>、<code>-1.5</code>、<code>-10%</code>
            、科学计数及完整的常见负数日期/日期时间不误报；<code>+861…</code> 为需确认，
            <code>-hello</code>、<code>=CMD</code>、<code>@SUM</code> 等仍报告。
            公式分隔符只在字段起始处判断，不解析或执行公式。
          </div>
        }
      />

      {error && <Alert type="error" showIcon message="无法完成扫描" description={error} />}

      {loading && <Alert type="info" showIcon message="正在本地扫描 CSV…" />}

      {result && !error && (
        <>
          <div className={styles.statsGrid}>
            {stats.map((item) => (
              <Card size="small" key={item.label}>
                <div className={styles.statValue}>{item.value}</div>
                <div className={styles.statLabel}>{item.label}</div>
              </Card>
            ))}
          </div>

          {result.warnings.map((warning) => (
            <Alert key={warning} type="warning" showIcon message={warning} />
          ))}

          <Card
            size="small"
            title="扫描结果"
            extra={
              <Tooltip
                title={
                  result.findingsTruncated
                    ? '仅导出保留的前 5000 条风险明细；完整数量见汇总与警告。'
                    : '导出全部已保留风险，不受当前搜索、列筛选和分页影响。'
                }
              >
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  disabled={result.findings.length === 0}
                  onClick={() => downloadReport(result)}
                >
                  导出风险 CSV（{result.findings.length.toLocaleString()} 条）
                </Button>
              </Tooltip>
            }
          >
            <div className={styles.filters}>
              <Input.Search
                allowClear
                placeholder="搜索行内容、列名、触发字符或原因"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                className={styles.searchInput}
              />
              <Select
                value={column}
                className={styles.columnSelect}
                onChange={(value) => {
                  setColumn(value);
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: '全部列' },
                  ...result.columns.map((item) => ({
                    value: String(item.index),
                    label: `${item.letter} · ${item.name}`,
                  })),
                ]}
                showSearch
                optionFilterProp="label"
              />
              <label className={styles.riskSwitch}>
                <Switch
                  checked={riskOnly}
                  onChange={(checked) => {
                    setRiskOnly(checked);
                    setPage(1);
                  }}
                />
                只看有风险的数据行
              </label>
              <span className={styles.muted}>
                当前 {filteredRows.length.toLocaleString()} 行；风险明细最多保留 5,000 条
              </span>
            </div>

            <Table<ScannedRow>
              rowKey="dataRowNumber"
              size="small"
              columns={rowColumns}
              dataSource={filteredRows}
              loading={loading}
              scroll={{ x: 900 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={riskOnly ? '没有符合筛选条件的风险行' : '没有符合条件的数据行'}
                  />
                ),
              }}
              pagination={{
                current: Math.min(page, Math.max(1, Math.ceil(filteredRows.length / pageSize))),
                pageSize,
                pageSizeOptions: PAGE_SIZE_OPTIONS,
                showSizeChanger: true,
                showQuickJumper: true,
                showTotal: (total) => `共 ${total.toLocaleString()} 行`,
                onChange: (nextPage, nextPageSize) => {
                  setPage(nextPage);
                  setPageSize(nextPageSize);
                },
              }}
              expandable={{
                rowExpandable: (row) => row.riskCount > 0,
                expandedRowRender: (row) => {
                  const findings = row.findingIds
                    .map((id) => findingsById.get(id))
                    .filter((finding): finding is RiskFinding => Boolean(finding));
                  return (
                    <div className={styles.expanded}>
                      {row.riskCount > findings.length && (
                        <Alert
                          type="warning"
                          showIcon
                          message={`本行共 ${row.riskCount} 处风险，仅保留 ${findings.length} 处明细；请拆分文件后重新扫描。`}
                        />
                      )}
                      <Table<RiskFinding>
                        rowKey="id"
                        size="small"
                        columns={findingColumns}
                        dataSource={findings}
                        pagination={false}
                        scroll={{ x: 760 }}
                      />
                    </div>
                  );
                },
              }}
            />
          </Card>
        </>
      )}

      {!result && !loading && !error && (
        <Card>
          <Empty description="输入 CSV 后自动扫描；所有结果仅在当前页面生成。" />
        </Card>
      )}
    </div>
  );
};

export default CsvFormulaInjectionScanner;
