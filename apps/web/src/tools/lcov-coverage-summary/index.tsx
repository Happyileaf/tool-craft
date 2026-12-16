'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Dropdown,
  Empty,
  Input,
  InputNumber,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import { DEFAULT_SAMPLE_INPUT, DEFAULT_THRESHOLD, SORT_OPTIONS } from './constants';
import {
  buildFileRows,
  buildJsonExport,
  buildMarkdownExport,
  formatMetric,
  formatPercent,
  parseLcov,
  validateThreshold,
  type CoverageMetric,
  type CoverageReport,
  type CoverageSortMode,
  type FileCoverageRow,
} from './utils/lcov';
import styles from './index.module.css';

type ExportFormat = 'json' | 'markdown';

interface ParseState {
  report: CoverageReport | null;
  error: string | null;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function MetricValue({ metric }: { metric: CoverageMetric }) {
  return (
    <div className={styles.metricValue}>
      <strong>{formatPercent(metric.percent)}</strong>
      <span>{formatMetric(metric)} 个对象</span>
    </div>
  );
}

function FileDetails({ file }: { file: FileCoverageRow }) {
  return (
    <div className={styles.details}>
      <section className={styles.detailSection}>
        <h4>未覆盖行</h4>
        {file.uncoveredLines.length > 0 ? (
          <div className={styles.lineList}>
            {file.uncoveredLines.map((item) => (
              <Tag key={item.line} className={styles.lineTag}>
                {item.line}
                <span> ×{item.hits}</span>
              </Tag>
            ))}
          </div>
        ) : (
          <p className={styles.emptyDetail}>
            {file.lines.found === 0 ? '该文件没有 DA/LF 行记录。' : '没有执行次数为 0 的行。'}
          </p>
        )}
      </section>

      <section className={styles.detailSection}>
        <h4>未覆盖分支</h4>
        {file.uncoveredBranches.length > 0 ? (
          <div className={styles.branchTableWrap}>
            <table className={styles.detailTable}>
              <thead>
                <tr>
                  <th>源文件行</th>
                  <th>Block</th>
                  <th>Branch</th>
                  <th>taken</th>
                </tr>
              </thead>
              <tbody>
                {file.uncoveredBranches.map((branch) => (
                  <tr key={`${branch.line}:${branch.block}:${branch.branch}`}>
                    <td>{branch.line}</td>
                    <td>{branch.block}</td>
                    <td>{branch.branch}</td>
                    <td><code>{branch.taken}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.emptyDetail}>
            {file.branches.found === 0 ? '该文件没有 BRDA/BRF 分支记录。' : '没有 taken 为 0 或 - 的分支。'}
          </p>
        )}
      </section>

      <section className={styles.detailSection}>
        <h4>函数覆盖明细</h4>
        {file.functionDetails.length > 0 ? (
          <div className={styles.branchTableWrap}>
            <table className={styles.detailTable}>
              <thead>
                <tr>
                  <th>函数名</th>
                  <th>定义行</th>
                  <th>执行次数</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {file.functionDetails.map((fn) => (
                  <tr key={`${fn.line ?? 'unknown'}:${fn.name}`}>
                    <td className={styles.functionName}>{fn.name}</td>
                    <td>{fn.line ?? '—'}</td>
                    <td>{fn.hits}</td>
                    <td>
                      <Tag color={fn.covered ? 'success' : 'default'}>
                        {fn.covered ? '已覆盖' : '未覆盖'}
                      </Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.emptyDetail}>该文件没有 FN/FNDA 函数记录。</p>
        )}
      </section>
    </div>
  );
}

const LcovCoverageSummary: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [thresholdInput, setThresholdInput] = React.useState<number | null>(DEFAULT_THRESHOLD);
  const [query, setQuery] = React.useState('');
  const [sortMode, setSortMode] = React.useState<CoverageSortMode>('line-asc');
  const [reading, setReading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const selectionIdRef = React.useRef(0);

  const parsed = React.useMemo<ParseState>(() => {
    if (!input.trim()) return { report: null, error: null };
    try {
      return { report: parseLcov(input), error: null };
    } catch (error) {
      return { report: null, error: errorMessage(error, 'LCOV 内容解析失败。') };
    }
  }, [input]);

  const thresholdError = React.useMemo(() => {
    if (thresholdInput === null) return '请输入 0 到 100 的行覆盖率阈值。';
    try {
      validateThreshold(thresholdInput);
      return null;
    } catch (error) {
      return errorMessage(error, '阈值无效。');
    }
  }, [thresholdInput]);

  const rows = React.useMemo(() => {
    if (!parsed.report || thresholdError || thresholdInput === null) return [];
    return buildFileRows(parsed.report.files, thresholdInput, query, sortMode);
  }, [parsed.report, query, sortMode, thresholdError, thresholdInput]);

  const exportContent = React.useCallback(
    (format: ExportFormat): string | null => {
      if (!parsed.report || thresholdError || thresholdInput === null) return null;
      const files = buildFileRows(parsed.report.files, thresholdInput, query, sortMode);
      return format === 'json'
        ? buildJsonExport(parsed.report, thresholdInput, files)
        : buildMarkdownExport(parsed.report, thresholdInput, files);
    },
    [parsed.report, query, sortMode, thresholdError, thresholdInput],
  );

  async function handleFile(selected: File): Promise<void> {
    const selectionId = ++selectionIdRef.current;
    setReading(true);
    try {
      const text = await selected.text();
      if (selectionId !== selectionIdRef.current) return;
      setInput(text);
      setFileName(selected.name);
    } catch {
      if (selectionId === selectionIdRef.current) {
        message.error('文件读取失败，请重新选择或直接粘贴内容。');
      }
    } finally {
      if (selectionId === selectionIdRef.current) setReading(false);
    }
  }

  function resetSample(): void {
    selectionIdRef.current += 1;
    setReading(false);
    setInput(DEFAULT_SAMPLE_INPUT);
    setFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function copyExport(format: ExportFormat): Promise<void> {
    const content = exportContent(format);
    if (content === null) {
      message.warning('请先修复输入或阈值错误');
      return;
    }
    try {
      await copyToClipboard(content);
      message.success(`${format === 'json' ? 'JSON' : 'Markdown'} 已复制`);
    } catch {
      message.error('复制失败，请重试或使用下载');
    }
  }

  function downloadExport(format: ExportFormat): void {
    const content = exportContent(format);
    if (content === null) {
      message.warning('请先修复输入或阈值错误');
      return;
    }
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `lcov-summary.${format === 'json' ? 'json' : 'md'}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    message.success(`${format === 'json' ? 'JSON' : 'Markdown'} 已开始下载`);
  }

  const columns: ColumnsType<FileCoverageRow> = [
    {
      title: '源文件',
      dataIndex: 'path',
      key: 'path',
      width: '30%',
      render: (path: string, file) => (
        <div className={styles.pathCell}>
          <span className={styles.filePath}>{path}</span>
          {file.lowCoverage ? <Tag color="red">低于 {thresholdInput}%</Tag> : null}
        </div>
      ),
    },
    {
      title: '行覆盖率',
      key: 'lines',
      sorter: (a, b) => (a.lines.percent ?? Number.POSITIVE_INFINITY) - (b.lines.percent ?? Number.POSITIVE_INFINITY),
      render: (_, file) => (
        <span className={file.lowCoverage ? styles.lowMetric : undefined}>
          <strong>{formatPercent(file.lines.percent)}</strong>
          <small>{formatMetric(file.lines)}</small>
        </span>
      ),
    },
    {
      title: '分支覆盖率',
      key: 'branches',
      render: (_, file) => (
        <span>
          <strong>{formatPercent(file.branches.percent)}</strong>
          <small>{formatMetric(file.branches)}</small>
        </span>
      ),
    },
    {
      title: '函数覆盖率',
      key: 'functions',
      render: (_, file) => (
        <span>
          <strong>{formatPercent(file.functions.percent)}</strong>
          <small>{formatMetric(file.functions)}</small>
        </span>
      ),
    },
    {
      title: '未覆盖行',
      key: 'uncovered',
      width: 110,
      render: (_, file) => (
        <Tag color={file.uncoveredLines.length > 0 ? 'orange' : 'success'}>
          {file.uncoveredLines.length} 行
        </Tag>
      ),
    },
  ];

  const report = parsed.report;
  const lowCount = report && thresholdInput !== null && !thresholdError
    ? report.files.filter((file) => file.lines.percent !== null && file.lines.percent < thresholdInput).length
    : 0;
  const exportMenu = {
    items: [
      { key: 'copy-json', label: '复制 JSON' },
      { key: 'download-json', label: '下载 JSON' },
      { type: 'divider' as const },
      { key: 'copy-markdown', label: '复制 Markdown' },
      { key: 'download-markdown', label: '下载 Markdown' },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'copy-json') void copyExport('json');
      else if (key === 'copy-markdown') void copyExport('markdown');
      else if (key === 'download-json') downloadExport('json');
      else if (key === 'download-markdown') downloadExport('markdown');
    },
  };

  return (
    <div className={styles.container}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>LCOV COVERAGE SUMMARY</span>
        <Typography.Paragraph>
          粘贴或上传单个 <code>.info</code>，在浏览器本机汇总行、分支与函数覆盖，定位低覆盖文件和未覆盖明细。
          报告不会上传，也不会执行测试或访问代码仓库。
        </Typography.Paragraph>
      </div>

      <Card
        title="1. LCOV 输入"
        extra={
          <Space wrap>
            <Button icon={<UploadOutlined />} loading={reading} onClick={() => fileInputRef.current?.click()}>
              上传单个 .info
            </Button>
            <Button icon={<ReloadOutlined />} onClick={resetSample}>恢复示例</Button>
          </Space>
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".info,.lcov,text/plain"
          className={styles.hiddenInput}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            if (selected) void handleFile(selected);
          }}
        />
        <Input.TextArea
          id="lcov-input"
          aria-label="LCOV .info 内容"
          value={input}
          onChange={(event) => {
            selectionIdRef.current += 1;
            setReading(false);
            setInput(event.target.value);
            setFileName(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
          }}
          autoSize={{ minRows: 10, maxRows: 22 }}
          className={styles.mono}
          spellCheck={false}
          placeholder={'TN:可选报告名\nSF:src/example.ts\nDA:1,1\nDA:2,0\nend_of_record'}
        />
        <div className={styles.inputMeta}>
          <span>{fileName ? `已读取：${fileName}` : '直接粘贴后立即解析'}</span>
          <span>{input.length.toLocaleString()} 个字符</span>
        </div>
      </Card>

      {!input.trim() ? (
        <Alert type="info" showIcon message="等待 LCOV 内容" description="粘贴报告或上传文件后，这里会实时生成覆盖率摘要。" />
      ) : null}
      {parsed.error ? (
        <Alert
          type="error"
          showIcon
          message="LCOV 格式有误，暂不生成摘要"
          description={parsed.error}
        />
      ) : null}

      {report ? (
        <>
          <div className={styles.metricGrid}>
            {([
              ['行覆盖率', report.lines],
              ['分支覆盖率', report.branches],
              ['函数覆盖率', report.functions],
            ] as const).map(([label, metric]) => (
              <Card key={label} size="small" className={styles.metricCard}>
                <span className={styles.metricLabel}>{label}</span>
                <MetricValue metric={metric} />
              </Card>
            ))}
          </div>

          <Card
            title="2. 文件覆盖与未覆盖明细"
            extra={<Tag icon={<FileSearchOutlined />}>{report.files.length} 个 SF</Tag>}
          >
            <div className={styles.toolbar}>
              <div className={styles.control}>
                <label htmlFor="coverage-threshold">行覆盖率阈值</label>
                <InputNumber
                  id="coverage-threshold"
                  min={0}
                  max={100}
                  step={1}
                  precision={2}
                  value={thresholdInput}
                  status={thresholdError ? 'error' : undefined}
                  addonAfter="%"
                  onChange={(value) => setThresholdInput(value)}
                />
              </div>
              <div className={styles.control}>
                <label htmlFor="coverage-sort">文件排序</label>
                <Select
                  id="coverage-sort"
                  value={sortMode}
                  options={SORT_OPTIONS}
                  onChange={(value: CoverageSortMode) => setSortMode(value)}
                />
              </div>
              <div className={`${styles.control} ${styles.searchControl}`}>
                <label htmlFor="coverage-filter">文件名筛选</label>
                <Input
                  id="coverage-filter"
                  allowClear
                  prefix={<SearchOutlined />}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="例如 src/utils"
                />
              </div>
              <div className={styles.toolbarStats}>
                {thresholdError ? (
                  <span className={styles.thresholdError}>{thresholdError}</span>
                ) : (
                  <span>
                    共 {report.files.length} 个文件，<strong>{lowCount}</strong> 个低于 {thresholdInput}%；
                    当前显示 {rows.length} 个
                  </span>
                )}
              </div>
            </div>

            <Table<FileCoverageRow>
              rowKey={(file) => `${file.path}:${file.sourceStartLine}`}
              columns={columns}
              dataSource={rows}
              pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 个文件` }}
              scroll={{ x: 860 }}
              locale={{
                emptyText: thresholdError ? (
                  <Empty description="请先修正阈值" />
                ) : (
                  <Empty description={query ? '没有匹配该文件名的文件' : '暂无文件记录'} />
                ),
              }}
              expandable={{
                expandedRowRender: (file) => <FileDetails file={file} />,
                rowExpandable: (file) =>
                  file.uncoveredLines.length > 0 ||
                  file.uncoveredBranches.length > 0 ||
                  file.functionDetails.length > 0,
              }}
              rowClassName={(file) => (file.lowCoverage ? styles.lowRow : '')}
            />
          </Card>

          <Card title="3. 导出当前结果" size="small">
            <div className={styles.exportBar}>
              <span>
                导出包含总体汇总和当前筛选后的 {rows.length} 个文件；JSON 含完整函数及未覆盖明细，Markdown 含摘要表与明细列表。
              </span>
              <Space wrap>
                <Button
                  icon={<CopyOutlined />}
                  disabled={Boolean(thresholdError)}
                  onClick={() => void copyExport('json')}
                >
                  复制 JSON
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={Boolean(thresholdError)}
                  onClick={() => downloadExport('json')}
                >
                  下载 JSON
                </Button>
                <Dropdown menu={exportMenu} trigger={['click']}>
                  <Button>更多导出格式</Button>
                </Dropdown>
              </Space>
            </div>
          </Card>

          <Alert
            type="success"
            showIcon
            icon={<CheckCircleOutlined />}
            message="所有解析与汇总均在当前浏览器完成"
            description="总体覆盖率由各文件 hit/found 计数求和后相除，不取文件百分比的平均值；分母为 0 的指标显示“—”。导出内容不会上传。"
          />
        </>
      ) : null}
    </div>
  );
};

export default LcovCoverageSummary;
