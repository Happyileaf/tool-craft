'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
  SwapOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_NEW_SAMPLE_INPUT,
  DEFAULT_SAMPLE_INPUT,
  DELIMITER_OPTIONS,
  STATUS_COLORS,
  STATUS_FILTER_OPTIONS,
  STATUS_LABELS,
} from './constants';
import {
  buildDiffCsv,
  buildDiffJson,
  buildSummaryText,
  compareCsvTables,
  filterDiffEntries,
  parseCsv,
  suggestKeyColumns,
  summarizeEntries,
  type CsvDelimiter,
  type CsvTable,
  type DiffEntry,
  type DiffStatus,
  type DiffStatusFilter,
  type FieldChange,
} from './utils/csv';
import styles from './index.module.css';

export { DEFAULT_NEW_SAMPLE_INPUT, DEFAULT_SAMPLE_INPUT } from './constants';

interface ParsedInputs {
  oldTable: CsvTable | null;
  newTable: CsvTable | null;
  commonColumns: string[];
  errors: string[];
}

interface ComparisonState {
  result: ReturnType<typeof compareCsvTables> | null;
  error: string | null;
}

const fieldColumns: ColumnsType<FieldChange> = [
  {
    title: '字段',
    dataIndex: 'column',
    key: 'column',
    width: 180,
    render: (column: string) => <span className={styles.fieldName}>{column}</span>,
  },
  {
    title: '旧值',
    dataIndex: 'oldValue',
    key: 'oldValue',
    render: (value: string) => <span className={styles.oldValue}>{value || '（空）'}</span>,
  },
  {
    title: '新值',
    dataIndex: 'newValue',
    key: 'newValue',
    render: (value: string) => <span className={styles.newValue}>{value || '（空）'}</span>,
  },
];

function downloadText(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function suggestSampleKeys(oldText: string, newText: string): string[] {
  try {
    const oldTable = parseCsv(oldText, 'auto', '旧 CSV');
    const newTable = parseCsv(newText, 'auto', '新 CSV');
    const newHeaders = new Set(newTable.headers);
    const commonColumns = oldTable.headers.filter((header) => newHeaders.has(header));
    return suggestKeyColumns(oldTable, newTable, commonColumns);
  } catch {
    return [];
  }
}

/**
 * 基于主键的 CSV 行级差异对比器：复合键对齐、字段级修改明细、筛选及本地导出。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选旧 CSV 默认输入
 * @returns CSV 主键差异对比界面
 */
const CsvKeyDiff: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const initialOldSample = defaultInput || DEFAULT_SAMPLE_INPUT;
  const [oldText, setOldText] = React.useState(initialOldSample);
  const [newText, setNewText] = React.useState(DEFAULT_NEW_SAMPLE_INPUT);
  const [delimiter, setDelimiter] = React.useState<CsvDelimiter>('auto');
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>(() =>
    suggestSampleKeys(initialOldSample, DEFAULT_NEW_SAMPLE_INPUT),
  );
  const [compareTouched, setCompareTouched] = React.useState(false);
  const [selectedCompare, setSelectedCompare] = React.useState<string[]>([]);
  const [statusFilter, setStatusFilter] = React.useState<DiffStatusFilter>('all');
  const [search, setSearch] = React.useState('');

  const parsed = React.useMemo<ParsedInputs>(() => {
    const errors: string[] = [];
    let oldTable: CsvTable | null = null;
    let newTable: CsvTable | null = null;

    try {
      oldTable = parseCsv(oldText, delimiter, '旧 CSV');
    } catch (error) {
      errors.push(error instanceof Error ? error.message : '旧 CSV 解析失败');
    }
    try {
      newTable = parseCsv(newText, delimiter, '新 CSV');
    } catch (error) {
      errors.push(error instanceof Error ? error.message : '新 CSV 解析失败');
    }

    const newHeaders = new Set(newTable?.headers ?? []);
    const commonColumns =
      oldTable && newTable
        ? oldTable.headers.filter((header) => newHeaders.has(header))
        : [];

    return { oldTable, newTable, commonColumns, errors };
  }, [oldText, newText, delimiter]);

  const commonSignature = JSON.stringify(parsed.commonColumns);

  // 表头交集变化时保留仍有效的主键；没有有效选择时默认使用第一个共有列。
  React.useEffect(() => {
    const nextCommon = JSON.parse(commonSignature) as string[];
    setSelectedKeys((previous) => {
      const valid = previous.filter((column) => nextCommon.includes(column));
      if (valid.length > 0) {
        return valid;
      }
      return nextCommon[0] ? [nextCommon[0]] : [];
    });
    setCompareTouched(false);
  }, [commonSignature]);

  const keySet = React.useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const compareColumns = React.useMemo(() => {
    const candidates = compareTouched
      ? selectedCompare
      : parsed.commonColumns.filter((column) => !keySet.has(column));
    return candidates.filter(
      (column) => parsed.commonColumns.includes(column) && !keySet.has(column),
    );
  }, [compareTouched, selectedCompare, parsed.commonColumns, keySet]);

  const comparison = React.useMemo<ComparisonState>(() => {
    if (parsed.errors.length > 0 || !parsed.oldTable || !parsed.newTable) {
      return { result: null, error: null };
    }
    if (parsed.commonColumns.length === 0) {
      return {
        result: null,
        error: '旧 CSV 与新 CSV 第 1 行没有共有表头，无法选择主键或比较字段',
      };
    }
    if (selectedKeys.length === 0) {
      return { result: null, error: '请至少选择一个主键列，再开始比较' };
    }

    try {
      return {
        result: compareCsvTables(parsed.oldTable, parsed.newTable, {
          keyColumns: selectedKeys,
          compareColumns,
          oldLabel: '旧 CSV',
          newLabel: '新 CSV',
        }),
        error: null,
      };
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : 'CSV 对比失败',
      };
    }
  }, [parsed, selectedKeys, compareColumns]);

  const filteredEntries = React.useMemo(() => {
    if (!comparison.result) {
      return [];
    }
    return filterDiffEntries(comparison.result.entries, { status: statusFilter, search });
  }, [comparison.result, statusFilter, search]);

  const filteredSummary = React.useMemo(
    () => summarizeEntries(filteredEntries),
    [filteredEntries],
  );

  const handleUpload = async (file: File, side: 'old' | 'new') => {
    try {
      const text = await file.text();
      if (side === 'old') {
        setOldText(text);
      } else {
        setNewText(text);
      }
      message.success(`已读取 ${file.name}`);
    } catch {
      message.error(`读取 ${file.name} 失败，请重试`);
    }
  };

  const handleSwap = () => {
    setOldText(newText);
    setNewText(oldText);
  };

  const handleLoadSample = () => {
    setOldText(initialOldSample);
    setNewText(DEFAULT_NEW_SAMPLE_INPUT);
    setDelimiter('auto');
    setSelectedKeys(suggestSampleKeys(initialOldSample, DEFAULT_NEW_SAMPLE_INPUT));
    setCompareTouched(false);
    setSelectedCompare([]);
    setStatusFilter('all');
    setSearch('');
  };

  const handleCopySummary = async () => {
    if (!comparison.result) {
      return;
    }
    try {
      await copyToClipboard(buildSummaryText(comparison.result));
      message.success('摘要已复制');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleDownloadCsv = () => {
    if (!comparison.result) {
      return;
    }
    downloadText(
      buildDiffCsv(filteredEntries),
      'csv-key-diff.csv',
      'text/csv;charset=utf-8',
    );
  };

  const handleDownloadJson = () => {
    if (!comparison.result) {
      return;
    }
    downloadText(
      buildDiffJson(comparison.result, filteredEntries),
      'csv-key-diff.json',
      'application/json;charset=utf-8',
    );
  };

  const columns: ColumnsType<DiffEntry> = [
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (status: DiffStatus) => (
        <Tag color={STATUS_COLORS[status]}>{STATUS_LABELS[status]}</Tag>
      ),
    },
    {
      title: '主键',
      dataIndex: 'key',
      key: 'key',
      render: (key: string, entry) => (
        <div>
          <div className={styles.rowKey}>{key}</div>
          <div className={styles.lineInfo}>
            旧行 {entry.oldLine ?? '—'} · 新行 {entry.newLine ?? '—'}
          </div>
        </div>
      ),
    },
    {
      title: '字段变化',
      dataIndex: 'changes',
      key: 'changes',
      width: 180,
      render: (changes: FieldChange[], entry) => {
        if (entry.status === 'unchanged') {
          return <span className={styles.muted}>所选比较字段均相同</span>;
        }
        return <span>{changes.length} 个字段</span>;
      },
    },
  ];

  const stats = comparison.result
    ? (Object.keys(STATUS_LABELS) as DiffStatus[]).map((status) => ({
        status,
        label: STATUS_LABELS[status],
        count: comparison.result?.summary[status] ?? 0,
      }))
    : [];

  const filterActive = statusFilter !== 'all' || search.trim().length > 0;

  return (
    <div className={styles.container}>
      <Card>
        <div className={styles.toolbar}>
          <div>
            <div className={styles.title}>CSV 主键差异对比</div>
            <div className={styles.subtitle}>
              按复合主键对齐，不受行顺序影响；仅比较所选字段，数据全程在浏览器本地处理。
            </div>
          </div>
          <Space wrap>
            <Button icon={<SwapOutlined />} onClick={handleSwap}>
              交换新旧
            </Button>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
          </Space>
        </div>

        <div className={styles.inputGrid}>
          {([
            ['old', '旧 CSV（基准）', oldText, setOldText, parsed.oldTable],
            ['new', '新 CSV（对比）', newText, setNewText, parsed.newTable],
          ] as const).map(([side, label, value, setValue, table]) => (
            <div className={styles.inputPanel} key={side}>
              <div className={styles.inputHeader}>
                <span className={styles.inputLabel}>{label}</span>
                <Space size={4}>
                  <Upload
                    accept=".csv,.tsv,.txt"
                    showUploadList={false}
                    beforeUpload={(file) => {
                      void handleUpload(file, side);
                      return false;
                    }}
                  >
                    <Button size="small" icon={<UploadOutlined />}>
                      上传
                    </Button>
                  </Upload>
                  <Button
                    size="small"
                    type="text"
                    icon={<ClearOutlined />}
                    onClick={() => setValue('')}
                  >
                    清空
                  </Button>
                </Space>
              </div>
              <Input.TextArea
                className={styles.textArea}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="粘贴 CSV，首行必须为表头"
                autoSize={{ minRows: 7, maxRows: 16 }}
                spellCheck={false}
              />
              <div className={styles.inputMeta}>
                {table ? (
                  <>
                    <Tag color="blue">{table.headers.length} 列</Tag>
                    <Tag color="geekblue">{table.rows.length} 行数据</Tag>
                  </>
                ) : (
                  <span>等待有效 CSV</span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className={styles.options}>
          <div className={styles.optionRow}>
            <span className={styles.optionLabel}>列分隔符</span>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              size="small"
              value={delimiter}
              onChange={(event) => setDelimiter(event.target.value as CsvDelimiter)}
              options={DELIMITER_OPTIONS}
            />
          </div>
          <div className={styles.optionRow}>
            <span className={styles.optionLabel}>主键列（至少 1 个，可多选）</span>
            <Select
              mode="multiple"
              className={styles.columnSelect}
              value={selectedKeys}
              onChange={setSelectedKeys}
              options={parsed.commonColumns.map((column) => ({ value: column, label: column }))}
              placeholder="请选择共有表头中的主键"
              maxTagCount="responsive"
            />
          </div>
          <div className={styles.optionRow}>
            <span className={styles.optionLabel}>比较字段（默认全部共有非主键列）</span>
            <Select
              mode="multiple"
              className={styles.columnSelect}
              value={compareColumns}
              onChange={(next) => {
                setSelectedCompare(next);
                setCompareTouched(true);
              }}
              options={parsed.commonColumns.map((column) => ({
                value: column,
                label: column,
                disabled: keySet.has(column),
              }))}
              placeholder="不比较任何字段时，仅有新增 / 删除 / 未变"
              maxTagCount="responsive"
            />
            <Button size="small" type="link" onClick={() => setCompareTouched(false)}>
              恢复默认
            </Button>
          </div>
        </div>

        {parsed.errors.map((error) => (
          <Alert
            key={error}
            className={styles.alert}
            type="error"
            showIcon
            message={error}
          />
        ))}
        {comparison.error ? (
          <Alert className={styles.alert} type="error" showIcon message={comparison.error} />
        ) : null}
      </Card>

      {comparison.result ? (
        <>
          <div className={styles.stats}>
            {stats.map(({ status, label, count }) => (
              <div className={styles.statCard} key={status} data-status={status}>
                <span className={styles.statLabel}>{label}</span>
                <span className={styles.statCount}>{count}</span>
              </div>
            ))}
          </div>

          <Card
            title="差异明细"
            extra={
              <Space wrap>
                <Button size="small" icon={<CopyOutlined />} onClick={handleCopySummary}>
                  复制摘要
                </Button>
                <Button size="small" icon={<DownloadOutlined />} onClick={handleDownloadCsv}>
                  导出 CSV
                </Button>
                <Button size="small" icon={<DownloadOutlined />} onClick={handleDownloadJson}>
                  导出 JSON
                </Button>
              </Space>
            }
          >
            <div className={styles.filterBar}>
              <Radio.Group
                optionType="button"
                buttonStyle="solid"
                size="small"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as DiffStatusFilter)
                }
                options={STATUS_FILTER_OPTIONS}
              />
              <Input.Search
                className={styles.searchInput}
                allowClear
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索任一主键值"
              />
            </div>

            {filterActive ? (
              <div className={styles.filterSummary}>
                当前筛选 {filteredEntries.length} 行：新增 {filteredSummary.added}、删除{' '}
                {filteredSummary.removed}、修改 {filteredSummary.modified}、未变{' '}
                {filteredSummary.unchanged}。导出仅包含当前筛选结果，不受分页影响。
              </div>
            ) : (
              <div className={styles.filterSummary}>
                新增 / 删除按全部非主键交集列展开；修改仅列出所选比较字段中的变化。导出包含全部
                {comparison.result.entries.length} 行的差异（未变行除外）。
              </div>
            )}

            <Table<DiffEntry>
              className={styles.diffTable}
              columns={columns}
              dataSource={filteredEntries}
              rowKey="keyId"
              size="small"
              pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 20, 50] }}
              locale={{
                emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有符合筛选条件的行" />,
              }}
              expandable={{
                rowExpandable: (entry) => entry.status !== 'unchanged',
                expandedRowRender: (entry) =>
                  entry.changes.length > 0 ? (
                    <Table<FieldChange>
                      columns={fieldColumns}
                      dataSource={entry.changes}
                      rowKey="column"
                      size="small"
                      pagination={false}
                    />
                  ) : (
                    <span className={styles.muted}>没有可展开的非主键共有字段。</span>
                  ),
              }}
            />
          </Card>
        </>
      ) : null}

      <div className={styles.hint}>
        解析支持双引号包裹、逗号 / 分号 / Tab / 竖线、字段内换行、CRLF 与 UTF-8 BOM。
        空主键、重复主键、空或重复表头、列数不一致都会明确报错并停止比较，不生成部分结果。
      </div>
    </div>
  );
};

export default CsvKeyDiff;
