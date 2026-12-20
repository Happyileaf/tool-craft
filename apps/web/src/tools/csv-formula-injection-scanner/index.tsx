'use client';

import React from 'react';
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
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import {
  FORMULA_PREFIXES,
  filterCells,
  groupRisksByColumn,
  groupRisksByRecord,
  scanCsv,
  serializeReport,
  type CellFilterOptions,
  type ColumnRiskGroup,
  type FormulaPrefix,
  type PrefixFilter,
  type RiskGroup,
  type ScannedCell,
} from './utils/scanner';
import styles from './index.module.css';

export { DEFAULT_SAMPLE_INPUT } from './constants';

const { TextArea } = Input;
const { Text } = Typography;

function downloadText(content: string, fileName: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function visualizeValue(value: string): string {
  if (value.length === 0) return '（空单元格）';
  return value.replaceAll('\t', '⇥').replaceAll('\r', '␍').replaceAll('\n', '␊\n');
}

const prefixColors: Record<FormulaPrefix, string> = {
  '=': 'volcano',
  '+': 'orange',
  '-': 'gold',
  '@': 'magenta',
};

const CsvFormulaInjectionScanner: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const sampleInput = defaultInput ?? DEFAULT_SAMPLE_INPUT;
  const [input, setInput] = React.useState(sampleInput);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [hasHeader, setHasHeader] = React.useState(true);
  const [ignoredColumns, setIgnoredColumns] = React.useState<number[]>([]);
  const [search, setSearch] = React.useState('');
  const [prefix, setPrefix] = React.useState<PrefixFilter>('all');
  const [risksOnly, setRisksOnly] = React.useState(true);
  const [activeTab, setActiveTab] = React.useState('cells');
  const [messageApi, contextHolder] = message.useMessage();

  const scanState = React.useMemo(() => {
    try {
      return { result: scanCsv(input, { hasHeader, ignoredColumns }), error: null };
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : 'CSV 解析失败，请检查输入格式',
      };
    }
  }, [input, hasHeader, ignoredColumns]);

  const result = scanState.result;
  const filterOptions: CellFilterOptions = React.useMemo(
    () => ({ search, prefix, risksOnly }),
    [search, prefix, risksOnly],
  );
  const visibleCells = React.useMemo(
    () => (result ? filterCells(result.cells, filterOptions) : []),
    [result, filterOptions],
  );
  const rowGroups = React.useMemo(() => groupRisksByRecord(visibleCells), [visibleCells]);
  const columnGroups = React.useMemo(() => groupRisksByColumn(visibleCells), [visibleCells]);
  const report = React.useMemo(
    () => (result ? serializeReport(result, visibleCells) : ''),
    [result, visibleCells],
  );

  const readFile = async (file: File) => {
    try {
      const text = await file.text();
      setInput(text);
      setFileName(file.name);
      messageApi.success(`已读取 ${file.name}`);
    } catch {
      messageApi.error('文件读取失败，请重试或改用粘贴');
    }
  };

  const loadSample = () => {
    setInput(sampleInput);
    setFileName(null);
    setIgnoredColumns([]);
    setSearch('');
    setPrefix('all');
    setRisksOnly(true);
    setActiveTab('cells');
  };

  const clearInput = () => {
    setInput('');
    setFileName(null);
  };

  const copyReport = async () => {
    if (!report) return;
    try {
      await copyToClipboard(report);
      messageApi.success(`已复制当前 ${visibleCells.length} 条结果的 JSON 报告`);
    } catch {
      messageApi.error('复制失败，请使用“导出 JSON”或检查浏览器剪贴板权限');
    }
  };

  const cellColumns: ColumnsType<ScannedCell> = [
    {
      title: '物理行 / 逻辑位置',
      key: 'location',
      width: 165,
      render: (_, cell) => (
        <div className={styles.location}>
          <span className={styles.primaryNumber}>物理第 {cell.physicalLine} 行</span>
          <span>
            记录 {cell.recordNumber} · {cell.rowNumber === 0 ? '表头' : `数据行 ${cell.rowNumber}`}
          </span>
        </div>
      ),
    },
    {
      title: '列序号 / 列名',
      key: 'column',
      width: 170,
      render: (_, cell) => (
        <div className={styles.location}>
          <span className={styles.primaryNumber}>第 {cell.column} 列</span>
          <span className={styles.columnName} title={cell.columnName}>
            {cell.columnName}
          </span>
        </div>
      ),
    },
    {
      title: '原始内容（未改写）',
      dataIndex: 'value',
      key: 'value',
      width: 260,
      render: (value: string) => (
        <>
          <pre className={styles.rawValue} title="仅可视化制表符、回车和换行；复制及导出保留原值">
            {visualizeValue(value)}
          </pre>
          {/[\t\r\n]/.test(value) && <span className={styles.controlHint}>含控制/换行字符</span>}
        </>
      ),
    },
    {
      title: '命中前缀与规范化原因',
      key: 'reason',
      render: (_, cell) =>
        cell.matchedPrefix ? (
          <div className={styles.reason}>
            <Tag color={prefixColors[cell.matchedPrefix]}>{cell.matchedPrefix}</Tag>
            <span>{cell.normalizationReason}</span>
          </div>
        ) : (
          <Text type="secondary">未命中当前规则；不代表绝对安全</Text>
        ),
    },
    {
      title: '结论',
      dataIndex: 'needsReview',
      key: 'needsReview',
      width: 125,
      render: (needsReview: boolean) =>
        needsReview ? <Tag color="warning">潜在风险 / 需复核</Tag> : <Tag>未命中</Tag>,
    },
  ];

  const rowColumns: ColumnsType<RiskGroup> = [
    { title: '物理起始行', dataIndex: 'physicalLine', width: 120 },
    { title: '逻辑记录（含表头）', dataIndex: 'recordNumber', width: 160 },
    {
      title: '数据行',
      dataIndex: 'rowNumber',
      width: 120,
      render: (rowNumber: number) => (rowNumber === 0 ? '表头' : rowNumber),
    },
    { title: '当前筛选风险单元格', dataIndex: 'count', width: 180 },
    {
      title: '命中前缀',
      dataIndex: 'prefixes',
      render: (prefixes: FormulaPrefix[]) => (
        <Space size={4} wrap>
          {prefixes.map((item) => (
            <Tag key={item} color={prefixColors[item]}>{item}</Tag>
          ))}
        </Space>
      ),
    },
  ];

  const columnSummaryColumns: ColumnsType<ColumnRiskGroup> = [
    { title: '列序号', dataIndex: 'column', width: 100 },
    { title: '列名', dataIndex: 'columnName', width: 220 },
    { title: '风险单元格', dataIndex: 'count', width: 120 },
    { title: '涉及记录', dataIndex: 'recordCount', width: 120 },
    {
      title: '命中前缀',
      dataIndex: 'prefixes',
      render: (prefixes: FormulaPrefix[]) => (
        <Space size={4} wrap>
          {prefixes.map((item) => (
            <Tag key={item} color={prefixColors[item]}>{item}</Tag>
          ))}
        </Space>
      ),
    },
  ];

  const stats = result?.summary;
  const hasVisibleResults = visibleCells.length > 0;

  return (
    <div className={styles.container}>
      {contextHolder}
      <div className={styles.headingRow}>
        <div>
          <h1 className={styles.title}>CSV 公式注入风险扫描器</h1>
          <p className={styles.subtitle}>
            逐单元格识别 =、+、-、@ 及前导空白/控制字符绕过，定位物理行、逻辑记录和列。
            所有命中均为潜在风险，需人工确认；不会执行公式或自动清洗数据。
          </p>
        </div>
        <Tag icon={<SafetyCertificateOutlined />} color="green" className={styles.localTag}>
          本地处理
        </Tag>
      </div>

      <Card size="small" title="1. 输入 CSV">
        <div className={styles.inputActions}>
          <Space wrap>
            <Upload
              accept=".csv,text/csv"
              showUploadList={false}
              beforeUpload={(file) => {
                void readFile(file);
                return false;
              }}
            >
              <Button icon={<UploadOutlined />}>上传 .csv</Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={loadSample}>
              载入默认样例
            </Button>
            <Button icon={<ClearOutlined />} onClick={clearInput}>
              清空
            </Button>
          </Space>
          <Space wrap>
            <span>首行作为表头</span>
            <Switch checked={hasHeader} onChange={setHasHeader} />
          </Space>
        </div>
        <TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          className={styles.textArea}
          rows={10}
          spellCheck={false}
          placeholder="粘贴 CSV 内容，或上传 UTF-8 编码的 .csv 文件"
          aria-label="CSV 内容"
        />
        <div className={styles.inputMeta}>
          <span>{input.length.toLocaleString()} 个字符</span>
          {fileName && <span className={styles.fileName}>文件：{fileName}</span>}
          <span>支持引号内逗号、双引号转义、字段内换行、BOM 与 CRLF；文件按 UTF-8 读取</span>
        </div>
      </Card>

      {scanState.error && (
        <Alert
          type="error"
          showIcon
          message="CSV 格式错误，无法完成解析"
          description={scanState.error}
        />
      )}

      {result?.isEmpty && (
        <Alert type="info" showIcon message="输入为空" description="请粘贴 CSV 内容或上传非空 .csv 文件；仅有 BOM 或空白也视为空输入。" />
      )}

      {result && !result.isEmpty && (
        <>
          {result.warnings.length > 0 && (
            <Alert
              type="warning"
              showIcon
              message={`发现 ${result.warnings.length} 条列数不一致警告`}
              description={
                <ul className={styles.warningList}>
                  {result.warnings.map((warning) => (
                    <li key={`${warning.recordNumber}-${warning.physicalLine}`}>{warning.message}</li>
                  ))}
                </ul>
              }
            />
          )}

          <Card size="small" title="2. 风险概览与筛选">
            <div className={styles.statsGrid}>
              <div className={styles.statCard} data-warning={stats?.riskCount ? 'true' : 'false'}>
                <span className={styles.statLabel}>潜在风险单元格</span>
                <strong className={styles.statValue}>{stats?.riskCount ?? 0}</strong>
                <span className={styles.statHint}>需人工确认，并非恶意结论</span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>涉及记录 / 列</span>
                <strong className={styles.statValue}>
                  {stats?.riskRecordCount ?? 0} / {stats?.riskColumnCount ?? 0}
                </strong>
                <span className={styles.statHint}>按逻辑记录与列序号去重</span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>已扫描单元格</span>
                <strong className={styles.statValue}>{stats?.scannedCells ?? 0}</strong>
                <span className={styles.statHint}>已排除忽略列，包含表头扫描</span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>数据行 / 总记录</span>
                <strong className={styles.statValue}>
                  {stats?.dataRowCount ?? 0} / {stats?.recordCount ?? 0}
                </strong>
                <span className={styles.statHint}>{hasHeader ? '首条记录为表头，数据行从 1 开始' : '无表头，所有记录均为数据行'}</span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>列数</span>
                <strong className={styles.statValue}>{stats?.columnCount ?? 0}</strong>
                <span className={styles.statHint}>按所有记录中的最大列数计算</span>
              </div>
            </div>

            <div className={styles.prefixCounts}>
              <Text type="secondary">前缀统计：</Text>
              {FORMULA_PREFIXES.map((item) => (
                <Tag key={item} color={prefixColors[item]}>
                  {item}：{stats?.prefixCounts[item] ?? 0}
                </Tag>
              ))}
              <Text type="secondary">忽略列后统计</Text>
            </div>

            <div className={styles.filters}>
              <Input.Search
                allowClear
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索原始内容或列名"
                className={styles.searchInput}
                aria-label="搜索原始内容或列名"
              />
              <Select<PrefixFilter>
                value={prefix}
                onChange={setPrefix}
                aria-label="按命中前缀筛选"
                options={[
                  { value: 'all', label: '全部前缀' },
                  ...FORMULA_PREFIXES.map((item) => ({ value: item, label: `仅 ${item}` })),
                ]}
                className={styles.prefixSelect}
              />
              <Select
                mode="multiple"
                allowClear
                value={ignoredColumns}
                onChange={setIgnoredColumns}
                placeholder="忽略指定列（按列序号）"
                aria-label="忽略指定列"
                maxTagCount="responsive"
                options={result.columns.map((column) => ({
                  value: column.ordinal,
                  label: `第 ${column.ordinal} 列 · ${column.name}`,
                }))}
                className={styles.ignoreSelect}
              />
              <Space className={styles.riskOnlyControl}>
                <Switch
                  checked={risksOnly}
                  onChange={setRisksOnly}
                  aria-label="仅看风险"
                />
                <span>仅看风险</span>
              </Space>
            </div>

            <div className={styles.exportBar}>
              <Text strong>
                当前可见 {visibleCells.length} 个单元格
                {risksOnly || prefix !== 'all' || search ? '（筛选后）' : ''}
                ，行/列汇总与导出均基于此集合
              </Text>
              <Space wrap>
                <Button
                  icon={<CopyOutlined />}
                  onClick={() => void copyReport()}
                  disabled={!report || !hasVisibleResults}
                >
                  复制 JSON
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  disabled={!hasVisibleResults}
                  onClick={() => downloadText(report, 'csv-formula-risk-report.json')}
                >
                  导出 JSON
                </Button>
              </Space>
            </div>
            <Text type="secondary" className={styles.exportHint}>
              导出使用 JSON 而非可执行公式的 CSV；报告包含原始值、位置、命中前缀、规范化原因、警告与统计。
            </Text>
          </Card>

          <Card size="small" title="3. 定位与汇总">
            <Alert
              className={styles.resultAlert}
              type={stats?.riskCount ? 'warning' : 'success'}
              showIcon
              message={
                stats?.riskCount
                  ? `命中 ${stats.riskCount} 个潜在风险单元格；普通负数、手机号、日期等也可能因 - 或 + 被命中，请逐项确认。`
                  : '忽略列后未命中当前前缀规则；这不是对文件安全性的保证。'
              }
            />
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  key: 'cells',
                  label: `单元格明细（${visibleCells.length}）`,
                  children: (
                    <Table<ScannedCell>
                      rowKey={(cell) => `${cell.recordNumber}-${cell.column}`}
                      columns={cellColumns}
                      dataSource={visibleCells}
                      size="small"
                      scroll={{ x: 980 }}
                      pagination={{
                        pageSize: 20,
                        showSizeChanger: true,
                        pageSizeOptions: [20, 50, 100],
                        showTotal: (total) => `共 ${total} 条`,
                      }}
                      locale={{
                        emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前筛选下没有单元格" />,
                      }}
                    />
                  ),
                },
                {
                  key: 'rows',
                  label: `按行汇总（${rowGroups.length}）`,
                  children: (
                    <Table<RiskGroup>
                      rowKey="key"
                      columns={rowColumns}
                      dataSource={rowGroups}
                      size="small"
                      pagination={{ pageSize: 20, showSizeChanger: true }}
                      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前筛选中没有风险行" /> }}
                    />
                  ),
                },
                {
                  key: 'columns',
                  label: `按列汇总（${columnGroups.length}）`,
                  children: (
                    <Table<ColumnRiskGroup>
                      rowKey="column"
                      columns={columnSummaryColumns}
                      dataSource={columnGroups}
                      size="small"
                      pagination={{ pageSize: 20, showSizeChanger: true }}
                      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前筛选中没有风险列" /> }}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      <Alert
        type="info"
        showIcon
        message="隐私与判定边界"
        description="粘贴内容和上传文件仅在当前浏览器内存中解析，不会上传、持久化或自动改写。规则会跳过开头的 Unicode 空白（含 U+FEFF）与 ASCII 控制字符（U+0000–U+001F、U+007F）后检查 =、+、-、@；单元格中间的前缀、单引号转义及其他编码不在此规则内。"
      />
    </div>
  );
};

export default CsvFormulaInjectionScanner;
