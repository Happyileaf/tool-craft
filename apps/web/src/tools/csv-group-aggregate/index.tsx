'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  InputNumber,
  Pagination,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import type { AggregateWorkerResponse } from './aggregate.worker';
import {
  AGGREGATE_FN_LABELS,
  AGGREGATE_FUNCTIONS,
  MAX_GROUP_COLUMNS,
  formatAggregateNumber,
  isNumericAggregate,
  sortAggregateRows,
  buildCsvExport,
  buildJsonExport,
  type AggregateFunction,
  type AggregateResult,
  type AggregateRow,
  type SortSpec,
} from './utils/aggregate';
import {
  DEFAULT_GROUP_COLUMNS,
  DEFAULT_METRIC_COLUMN,
  DEFAULT_SAMPLE_INPUT,
  MAX_DECIMAL_PLACES,
  PAGE_SIZE_OPTIONS,
  PREVIEW_PAGE_SIZE,
} from './constants';
import styles from './index.module.css';

const { TextArea } = Input;

function downloadText(content: string, sourceName: string, extension: 'csv' | 'json') {
  const baseName = sourceName.replace(/\.csv$/i, '') || 'data';
  const mime = extension === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${baseName}-grouped.${extension}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function CsvGroupAggregate({ defaultInput }: ToolComponentProps) {
  const [text, setText] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [inputVersion, setInputVersion] = useState(0);
  const [sourceName, setSourceName] = useState('sample.csv');
  const [headers, setHeaders] = useState<string[]>([]);
  const [numericColumns, setNumericColumns] = useState<string[]>([]);
  const [dataRowCount, setDataRowCount] = useState(0);
  const [groups, setGroups] = useState<string[]>([]);
  const [metrics, setMetrics] = useState<Array<{ column: string; fn: AggregateFunction }>>([]);
  const [result, setResult] = useState<AggregateResult | null>(null);
  const [inspectError, setInspectError] = useState('');
  const [aggregateError, setAggregateError] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [aggregating, setAggregating] = useState(false);
  const [decimals, setDecimals] = useState(2);
  const [sort, setSort] = useState<SortSpec | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PREVIEW_PAGE_SIZE);

  const inspectWorkerRef = useRef<Worker | null>(null);
  const aggregateWorkerRef = useRef<Worker | null>(null);
  const inspectRequestIdRef = useRef(0);
  const aggregateRequestIdRef = useRef(0);
  const inspectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const requestId = inspectRequestIdRef.current + 1;
    inspectRequestIdRef.current = requestId;
    if (inspectTimerRef.current !== null) {
      window.clearTimeout(inspectTimerRef.current);
    }
    inspectWorkerRef.current?.terminate();
    inspectWorkerRef.current = null;

    if (!text.trim()) {
      setInspecting(false);
      setHeaders([]);
      setNumericColumns([]);
      setDataRowCount(0);
      setInspectError('');
      setGroups([]);
      setMetrics([]);
      return undefined;
    }

    setInspecting(true);
    setInspectError('');
    inspectTimerRef.current = window.setTimeout(() => {
      const worker = new Worker(new URL('./aggregate.worker.ts', import.meta.url), {
        type: 'module',
      });
      inspectWorkerRef.current = worker;
      worker.onmessage = (event: MessageEvent<AggregateWorkerResponse>) => {
        if (
          event.data.type !== 'inspect' ||
          event.data.requestId !== requestId ||
          requestId !== inspectRequestIdRef.current
        ) {
          return;
        }
        setInspecting(false);
        if (!event.data.ok) {
          setHeaders([]);
          setNumericColumns([]);
          setGroups([]);
          setMetrics([]);
          setDataRowCount(0);
          setInspectError(event.data.error);
          return;
        }

        const nextHeaders = event.data.headers;
        const nextNumericColumns = event.data.numericColumns;
        setHeaders(nextHeaders);
        setNumericColumns(nextNumericColumns);
        setDataRowCount(event.data.rowCount);
        setInspectError(
          event.data.rowCount === 0 ? 'CSV 表头后没有数据行，无法生成汇总结果' : '',
        );

        const preferredGroups = DEFAULT_GROUP_COLUMNS.filter((column) =>
          nextHeaders.includes(column),
        );
        const fallbackGroup = nextHeaders[0];
        const nextGroups =
          preferredGroups.length > 0
            ? preferredGroups.slice(0, MAX_GROUP_COLUMNS)
            : fallbackGroup
              ? [fallbackGroup]
              : [];
        setGroups(nextGroups);

        const metricColumn = nextNumericColumns.includes(DEFAULT_METRIC_COLUMN)
          ? DEFAULT_METRIC_COLUMN
          : nextNumericColumns[0] ?? nextHeaders.find((column) => column !== nextGroups[0]);
        if (metricColumn) {
          setMetrics([
            { column: metricColumn, fn: nextNumericColumns.includes(metricColumn) ? 'sum' : 'count' },
          ]);
        } else {
          setMetrics([]);
        }
      };
      worker.onerror = () => {
        if (requestId !== inspectRequestIdRef.current) return;
        setInspecting(false);
        setInspectError('后台解析失败，请缩小文件后重试');
      };
      worker.postMessage({ type: 'inspect', requestId, text, source: sourceName });
    }, 250);

    return () => {
      if (inspectTimerRef.current !== null) {
        window.clearTimeout(inspectTimerRef.current);
        inspectTimerRef.current = null;
      }
      inspectWorkerRef.current?.terminate();
      inspectWorkerRef.current = null;
    };
  }, [text, sourceName, inputVersion]);

  useEffect(
    () => () => {
      aggregateRequestIdRef.current += 1;
      aggregateWorkerRef.current?.terminate();
    },
    [],
  );

  const numericSet = useMemo(() => new Set(numericColumns), [numericColumns]);
  const sortedRows = useMemo(
    () => sortAggregateRows(result?.rows ?? [], sort),
    [result, sort],
  );
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = sortedRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetResult = () => {
    setResult(null);
    setAggregateError('');
    setSort(null);
    setPage(1);
  };

  const handleTextChange = (value: string) => {
    inspectRequestIdRef.current += 1;
    inspectWorkerRef.current?.terminate();
    inspectWorkerRef.current = null;
    aggregateRequestIdRef.current += 1;
    aggregateWorkerRef.current?.terminate();
    aggregateWorkerRef.current = null;
    setText(value);
    setInputVersion((version) => version + 1);
    setHeaders([]);
    setNumericColumns([]);
    setGroups([]);
    setMetrics([]);
    setDataRowCount(0);
    setInspectError('');
    setInspecting(Boolean(value.trim()));
    setAggregating(false);
    resetResult();
  };

  const handleSample = () => {
    setSourceName('sample.csv');
    handleTextChange(DEFAULT_SAMPLE_INPUT);
  };

  const handleClear = () => {
    setSourceName('data.csv');
    handleTextChange('');
  };

  const handleUpload = (file: File) => {
    setSourceName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      handleTextChange(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => message.error('文件读取失败，请重试');
    reader.readAsText(file, 'UTF-8');
  };

  const handleGroupChange = (next: string[]) => {
    if (next.length > MAX_GROUP_COLUMNS) {
      message.warning(`最多选择 ${MAX_GROUP_COLUMNS} 个分组字段`);
      return;
    }
    setGroups(next);
    resetResult();
  };

  const updateMetric = (index: number, patch: Partial<{ column: string; fn: AggregateFunction }>) => {
    setMetrics((current) => {
      const next = current.map((metric, metricIndex) =>
        metricIndex === index ? { ...metric, ...patch } : metric,
      );
      const duplicate = next.some(
        (metric, metricIndex) =>
          metricIndex !== index &&
          metric.column === next[index]?.column &&
          metric.fn === next[index]?.fn,
      );
      if (duplicate) {
        message.warning('相同目标列和聚合方式已存在，请修改后再试');
        return current;
      }
      return next;
    });
    resetResult();
  };

  const addMetric = () => {
    const candidates = [DEFAULT_METRIC_COLUMN, ...numericColumns, ...headers];
    const functions: AggregateFunction[] = ['sum', 'count', 'countNotEmpty', 'avg', 'min', 'max'];
    let addition: { column: string; fn: AggregateFunction } | null = null;

    for (const column of [...new Set(candidates)]) {
      for (const fn of functions) {
        if (isNumericAggregate(fn) && !numericSet.has(column)) continue;
        if (!metrics.some((metric) => metric.column === column && metric.fn === fn)) {
          addition = { column, fn };
          break;
        }
      }
      if (addition) break;
    }

    if (!addition) {
      message.info('当前列与聚合方式的组合均已添加');
      return;
    }
    setMetrics((current) => [...current, addition!]);
    resetResult();
  };

  const removeMetric = (index: number) => {
    setMetrics((current) => current.filter((_, metricIndex) => metricIndex !== index));
    resetResult();
  };

  const runAggregate = () => {
    if (!text.trim()) {
      message.warning('请先粘贴或上传 CSV');
      return;
    }
    if (groups.length === 0) {
      message.warning('请至少选择 1 个分组字段');
      return;
    }
    if (metrics.length === 0) {
      message.warning('请至少添加 1 个聚合项');
      return;
    }

    const requestId = aggregateRequestIdRef.current + 1;
    aggregateRequestIdRef.current = requestId;
    aggregateWorkerRef.current?.terminate();
    const worker = new Worker(new URL('./aggregate.worker.ts', import.meta.url), {
      type: 'module',
    });
    aggregateWorkerRef.current = worker;
    setAggregating(true);
    setAggregateError('');
    setResult(null);
    setSort(null);
    setPage(1);

    worker.onmessage = (event: MessageEvent<AggregateWorkerResponse>) => {
      if (
        event.data.type !== 'aggregate' ||
        event.data.requestId !== requestId ||
        requestId !== aggregateRequestIdRef.current
      ) {
        return;
      }
      setAggregating(false);
      if (!event.data.ok) {
        setAggregateError(event.data.error);
        return;
      }
      setResult(event.data.result);
    };
    worker.onerror = () => {
      if (requestId !== aggregateRequestIdRef.current) return;
      setAggregating(false);
      setAggregateError('后台聚合失败，请缩小文件后重试');
    };
    worker.postMessage({
      type: 'aggregate',
      requestId,
      text,
      source: sourceName,
      config: { groupColumns: groups, metrics },
    });
  };

  const currentCsv = () => {
    if (!result) return '';
    return buildCsvExport(result, sortedRows).content;
  };

  const handleCopyCsv = async () => {
    if (!result || aggregating) return;
    try {
      await copyToClipboard(currentCsv());
      message.success('已复制当前排序的完整 CSV 结果');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleDownloadCsv = () => {
    if (!result || aggregating) return;
    downloadText(currentCsv(), sourceName, 'csv');
  };

  const handleDownloadJson = () => {
    if (!result || aggregating) return;
    downloadText(buildJsonExport(result, sortedRows, sort), sourceName, 'json');
  };

  const sortOptions = useMemo(() => {
    if (!result) return [];
    return [
      ...result.groupColumns.map((column, index) => ({
        value: `group:${index}`,
        label: `分组：${column}`,
      })),
      { value: 'recordCount', label: '记录数' },
      ...result.metrics.map((metric, index) => ({
        value: `metric:${index}`,
        label: `指标：${metric.label}`,
      })),
    ];
  }, [result]);

  const tableColumns = useMemo<ColumnsType<AggregateRow>>(() => {
    if (!result) return [];
    const groupColumns: ColumnsType<AggregateRow> = result.groupColumns.map((column, index) => ({
      key: `group-${index}`,
      title: column,
      width: 160,
      fixed: index === 0 ? 'left' : undefined,
      render: (_, row) => {
        const value = row.groupValues[index] ?? '';
        return value === '' ? (
          <span className={styles.emptyGroup}>（空）</span>
        ) : (
          <span className={styles.groupValue} title={value}>
            {value}
          </span>
        );
      },
    }));

    const countColumn: ColumnsType<AggregateRow>[number] = {
      key: 'record-count',
      title: '记录数',
      width: 90,
      render: (_, row) => <strong>{row.recordCount.toLocaleString('zh-CN')}</strong>,
    };

    const metricColumns: ColumnsType<AggregateRow> = result.metrics.map((metric, index) => ({
      key: `metric-${index}`,
      title: metric.label,
      width: 175,
      render: (_, row) => {
        const value = row.values[index]!;
        const detail =
          metric.fn === 'count'
            ? `组内全部 ${row.recordCount} 行`
            : `有效值 ${value.validCount}；空值 ${value.emptyCount}；非数值 ${value.invalidCount}`;
        return (
          <Tooltip title={detail}>
            <div>
              {value.overflow ? (
                <span className={styles.overflowValue}>溢出</span>
              ) : (
                <span className={value.value === null ? styles.nullValue : styles.metricValue}>
                  {formatAggregateNumber(
                    value.value,
                    decimals,
                    metric.fn === 'count' || metric.fn === 'countNotEmpty',
                  )}
                </span>
              )}
              {metric.fn !== 'count' && value.skippedCount > 0 && (
                <div className={styles.skipped}>
                  跳过 {value.skippedCount}
                  {isNumericAggregate(metric.fn)
                    ? `（空 ${value.emptyCount} / 非数 ${value.invalidCount}）`
                    : '（空字符串）'}
                </div>
              )}
            </div>
          </Tooltip>
        );
      },
    }));

    return [...groupColumns, countColumn, ...metricColumns];
  }, [result, decimals]);

  const hasOverflow = result?.metrics.some((metric) => metric.overflow) ?? false;

  return (
    <div className={styles.container}>
      <Card>
        <div className={styles.headingRow}>
          <div>
            <h2 className={styles.title}>CSV 分组汇总器</h2>
            <p className={styles.subtitle}>
              按 1–3 个字段分组，对任意列计数，或对包含有限数值的列求和、均值、最小值和最大值。
              分组键不自动去空格；空字符串单独归入“（空）”组。
            </p>
          </div>
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={handleSample}>
              载入示例
            </Button>
            <Upload
              accept=".csv,text/csv"
              showUploadList={false}
              beforeUpload={(file) => {
                handleUpload(file);
                return false;
              }}
            >
              <Button icon={<UploadOutlined />}>上传 CSV</Button>
            </Upload>
            <Button icon={<ClearOutlined />} onClick={handleClear}>
              清空
            </Button>
          </Space>
        </div>

        <div className={styles.inputHeader}>
          <span className={styles.sectionTitle}>CSV 明细</span>
          <span className={styles.counter}>
            {text.length.toLocaleString('zh-CN')} 字符
            {headers.length > 0 ? ` · ${headers.length} 列 · ${dataRowCount.toLocaleString('zh-CN')} 数据行` : ''}
            {sourceName ? ` · ${sourceName}` : ''}
          </span>
        </div>
        <TextArea
          value={text}
          onChange={(event) => handleTextChange(event.target.value)}
          className={styles.textArea}
          placeholder="首行输入唯一且非空的表头，然后粘贴 CSV 数据"
          spellCheck={false}
        />
        <div className={styles.inputHint}>
          本地解析，支持 UTF-8 BOM、CRLF、引号内逗号/双引号/换行；默认上限 500 万字符、10 万数据行、100 万单元格。
        </div>
        {inspectError && <Alert className={styles.alert} type="error" showIcon message={inspectError} />}
      </Card>

      <Card
        title="汇总配置"
        extra={
          <Button
            type="primary"
            onClick={runAggregate}
            loading={aggregating}
            disabled={inspecting || headers.length === 0}
          >
            开始汇总
          </Button>
        }
      >
        <div className={styles.configGrid}>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              分组字段 <span>（1–{MAX_GROUP_COLUMNS} 个，按原始文本区分）</span>
            </label>
            <Select
              mode="multiple"
              value={groups}
              onChange={handleGroupChange}
              options={headers.map((column) => ({ value: column, label: column }))}
              placeholder="至少选择一个分组字段"
              maxTagCount="responsive"
              disabled={headers.length === 0}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>
              小数展示位数 <span>（仅界面四舍五入，导出保留原始计算值）</span>
            </label>
            <InputNumber
              min={0}
              max={MAX_DECIMAL_PLACES}
              precision={0}
              value={decimals}
              onChange={(value) => setDecimals(value ?? 2)}
            />
          </div>
        </div>

        <div className={styles.metricHeader}>
          <span className={styles.fieldLabel}>聚合项（至少一项）</span>
          <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={addMetric} disabled={headers.length === 0}>
            添加聚合项
          </Button>
        </div>
        <div className={styles.metricList}>
          {metrics.length === 0 && <div className={styles.emptyMetrics}>尚未添加聚合项，请点击“添加聚合项”。</div>}
          {metrics.map((metric, index) => (
            <div className={styles.metricRow} key={`${index}`}>
              <span className={styles.metricIndex}>{index + 1}</span>
              <Select
                value={metric.column}
                onChange={(column) => {
                  const nextFn =
                    isNumericAggregate(metric.fn) && !numericSet.has(column) ? 'count' : metric.fn;
                  updateMetric(index, { column, fn: nextFn });
                }}
                options={headers.map((column) => ({
                  value: column,
                  label: numericSet.has(column) ? `${column}（含数值）` : column,
                }))}
                placeholder="目标列"
                className={styles.columnSelect}
                showSearch
                optionFilterProp="label"
              />
              <Select
                value={metric.fn}
                onChange={(fn) => updateMetric(index, { fn })}
                options={AGGREGATE_FUNCTIONS.map((fn) => ({
                  value: fn,
                  label: AGGREGATE_FN_LABELS[fn],
                  disabled: isNumericAggregate(fn) && !numericSet.has(metric.column),
                }))}
                className={styles.functionSelect}
              />
              <Tooltip title="移除该聚合项">
                <Button
                  danger
                  type="text"
                  icon={<DeleteOutlined />}
                  onClick={() => removeMetric(index)}
                  aria-label={`移除第 ${index + 1} 个聚合项`}
                />
              </Tooltip>
            </div>
          ))}
        </div>
        {aggregateError && (
          <Alert className={styles.alert} type="error" showIcon message={aggregateError} />
        )}
      </Card>

      {result && (
        <Card>
          <div className={styles.resultToolbar}>
            <div>
              <h3 className={styles.resultTitle}>汇总结果</h3>
              <span className={styles.counter}>
                共 {result.rows.length.toLocaleString('zh-CN')} 组；复制和下载始终包含当前排序的全部结果。
              </span>
            </div>
            <Space wrap>
              <Button icon={<CopyOutlined />} onClick={handleCopyCsv}>
                复制完整 CSV
              </Button>
              <Button icon={<DownloadOutlined />} onClick={handleDownloadCsv}>
                导出 CSV
              </Button>
              <Button icon={<DownloadOutlined />} onClick={handleDownloadJson}>
                导出 JSON
              </Button>
            </Space>
          </div>

          <div className={styles.statsGrid}>
            <div className={styles.stat}>
              <span>输入行数</span>
              <strong>{result.summary.inputRows.toLocaleString('zh-CN')}</strong>
              <small>不含表头</small>
            </div>
            <div className={styles.stat}>
              <span>有效聚合行数</span>
              <strong>{result.summary.validRows.toLocaleString('zh-CN')}</strong>
              <small>通过严格列数校验并进入分组</small>
            </div>
            <div className={styles.stat}>
              <span>分组数</span>
              <strong>{result.summary.groupCount.toLocaleString('zh-CN')}</strong>
              <small>空字符串单独成组</small>
            </div>
            <div className={styles.stat} data-warning={result.summary.skippedNumericValues > 0}>
              <span>数值字段跳过值</span>
              <strong>{result.summary.skippedNumericValues.toLocaleString('zh-CN')}</strong>
              <small>
                空值 {result.summary.emptyNumericValues} · 非数值 {result.summary.invalidNumericValues}
                （按不同目标列去重）
              </small>
            </div>
          </div>

          {hasOverflow && (
            <Alert
              className={styles.alert}
              type="warning"
              showIcon
              message="部分求和或均值超出有限数值范围，对应结果留空；请检查极大数值或拆分数据，未导出 Infinity。"
            />
          )}

          <div className={styles.sortRow}>
            <span className={styles.sectionTitle}>结果排序</span>
            <Select
              allowClear
              value={sort?.key}
              onChange={(key) => {
                if (!key) {
                  setSort(null);
                } else {
                  setSort({ key, direction: sort?.direction ?? 'asc' });
                }
                setPage(1);
              }}
              options={sortOptions}
              placeholder="不排序（保持首次出现顺序）"
              className={styles.sortField}
            />
            <Select
              value={sort?.direction ?? 'asc'}
              disabled={!sort}
              onChange={(direction) => {
                if (sort) setSort({ ...sort, direction });
                setPage(1);
              }}
              options={[
                { value: 'asc', label: '升序' },
                { value: 'desc', label: '降序' },
              ]}
              className={styles.directionSelect}
            />
            {sort && <Tag>空聚合值始终排在最后；同值保持稳定顺序</Tag>}
          </div>

          <Table<AggregateRow>
            rowKey="key"
            size="small"
            bordered
            columns={tableColumns}
            dataSource={visibleRows}
            pagination={false}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: '没有可展示的分组' }}
          />
          <div className={styles.pagination}>
            <Pagination
              current={safePage}
              pageSize={pageSize}
              total={sortedRows.length}
              showSizeChanger
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              showTotal={(total) => `全部 ${total} 组`}
              onChange={(nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              }}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
