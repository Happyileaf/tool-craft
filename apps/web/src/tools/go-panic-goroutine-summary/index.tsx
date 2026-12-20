'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Select,
  Space,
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
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  GOROUTINE_PAGE_SIZE,
  SAMPLE_INPUT,
  STACK_GROUP_PAGE_SIZE,
} from './constants';
import { buildCsvExport, buildJsonExport } from './utils/exporters';
import { GO_PARSE_LIMITS, parseGoPanic } from './utils/parser';
import {
  DEFAULT_SIGNATURE_OPTIONS,
  buildStackSignature,
  filterGoroutines,
  getBusinessTopFunction,
  getTopFunction,
  groupStacks,
} from './utils/signature';
import type {
  Goroutine,
  GoroutineFilters,
  ParseResult,
  SignatureOptions,
  StackFrame,
  StackGroup,
} from './utils/types';
import styles from './index.module.css';

const DEFAULT_FILTERS: GoroutineFilters = {
  query: '',
  status: 'all',
  crashOnly: false,
};

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('Clipboard unavailable');
}

function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function sourceLocation(
  item: StackFrame | Goroutine['createdBy'],
): string {
  if (!item?.filePath) return '文件位置缺失';
  const column = item.columnNumber === null ? '' : `:${item.columnNumber}`;
  const offset = item.offsetHex ? ` +0x${item.offsetHex}` : '';
  return `${item.filePath}:${item.lineNumber ?? '?'}${column}${offset}`;
}

function FrameDetail({ frame, index }: { frame: StackFrame; index: number }) {
  return (
    <div className={styles.frame}>
      <div className={styles.frameHeading}>
        <span className={styles.frameIndex}>#{index + 1}</span>
        <code className={styles.frameFunction}>{frame.rawFunction}</code>
        {frame.isRuntime ? <Tag>runtime</Tag> : null}
        {frame.isStandardLibrary ? <Tag color="blue">标准库</Tag> : null}
      </div>
      <div className={styles.frameLocation}>
        <code>{sourceLocation(frame)}</code>
        <span>
          输入行 {frame.functionLine} / {frame.locationLine ?? '缺失'}
        </span>
      </div>
      {frame.packagePath ? (
        <div className={styles.framePackage}>包：{frame.packagePath}</div>
      ) : null}
    </div>
  );
}

function GoroutineDetail({ goroutine }: { goroutine: Goroutine }) {
  return (
    <div className={styles.goroutineDetail}>
      <div className={styles.detailMeta}>
        <span>
          头部输入行 <strong>{goroutine.headerLine}</strong>，结束行{' '}
          <strong>{goroutine.endLine}</strong>
        </span>
        <code>{goroutine.rawHeader}</code>
      </div>
      {goroutine.errorMessage ? (
        <Alert
          type={goroutine.errorKind === 'fatal error' ? 'error' : 'warning'}
          showIcon
          message={`${goroutine.errorKind}: ${goroutine.errorMessage}`}
        />
      ) : null}
      <div className={styles.frameList}>
        {goroutine.frames.map((frame, index) => (
          <FrameDetail key={frame.id} frame={frame} index={index} />
        ))}
        {goroutine.frames.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="没有解析到函数帧"
          />
        ) : null}
      </div>
      {goroutine.createdBy ? (
        <div className={styles.createdBy}>
          <strong>created by</strong>
          <code>{goroutine.createdBy.rawFunction}</code>
          {goroutine.createdBy.goroutineId !== null ? (
            <span>创建者 goroutine {goroutine.createdBy.goroutineId}</span>
          ) : null}
          <div>
            <code>{sourceLocation(goroutine.createdBy)}</code>
            <span>
              输入行 {goroutine.createdBy.functionLine} /{' '}
              {goroutine.createdBy.locationLine ?? '缺失'}
            </span>
          </div>
        </div>
      ) : null}
      {goroutine.originatingFrom ? (
        <div className={styles.createdBy}>
          <strong>originating from</strong>
          <code>{goroutine.originatingFrom.raw}</code>
        </div>
      ) : null}
      {goroutine.hasElisionMarker ? (
        <Tag color="purple">
          {goroutine.elisionCountExact &&
          goroutine.additionalFramesElided !== null
            ? `${goroutine.additionalFramesElided} additional frames elided`
            : '包含 additional frames elided，省略数量未知或仅为下限'}
        </Tag>
      ) : null}
      {goroutine.truncated ? (
        <Alert
          type="warning"
          showIcon
          message="该栈可能不完整"
          description={goroutine.truncationReasons.join('；')}
        />
      ) : null}
    </div>
  );
}

function StackGroupCard({ group }: { group: StackGroup }) {
  const signature = group.signature || '（没有函数帧签名）';
  return (
    <article className={styles.groupCard}>
      <div className={styles.groupHeading}>
        <strong>{group.count} 个相似栈</strong>
        <Tag>{group.status}</Tag>
        {group.errorKind ? <Tag color="error">{group.errorKind}</Tag> : null}
      </div>
      {group.errorMessage ? (
        <div className={styles.groupError}>{group.errorMessage}</div>
      ) : null}
      <div className={styles.groupFunctions}>
        <div>
          <span>顶部函数</span>
          <code>{group.topFunction ?? '无'}</code>
        </div>
        <div>
          <span>首个非 runtime / 标准库帧</span>
          <code>{group.businessTopFunction ?? '未识别'}</code>
        </div>
      </div>
      <details>
        <summary className={styles.groupSummary}>
          查看代表栈与稳定签名（{group.goroutineKeys.length} 个协程）
        </summary>
        <pre className={styles.signature}>{signature}</pre>
      </details>
    </article>
  );
}

export default function GoPanicGoroutineSummary({
  defaultInput,
}: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? SAMPLE_INPUT);
  const [filters, setFilters] = useState<GoroutineFilters>({
    ...DEFAULT_FILTERS,
  });
  const [normalization, setNormalization] = useState<SignatureOptions>({
    ...DEFAULT_SIGNATURE_OPTIONS,
  });
  const [fileTruncated, setFileTruncated] = useState(false);
  const [page, setPage] = useState(1);
  const [groupPage, setGroupPage] = useState(1);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseGoPanic(input), [input]);
  const result: ParseResult | null = parsed.ok
    ? parsed.result
    : parsed.result.reports.length > 0 || parsed.result.unrecognizedCount > 0
      ? parsed.result
      : null;
  const hasGoroutines = (result?.goroutines.length ?? 0) > 0;

  const filtered = useMemo(
    () => (result ? filterGoroutines(result.goroutines, filters) : []),
    [result, filters],
  );
  const groups = useMemo(
    () => groupStacks(filtered, normalization),
    [filtered, normalization],
  );
  const statusOptions = Object.keys(result?.stateCounts ?? {}).map((status) => ({
    value: status,
    label: `${status} (${result?.stateCounts[status] ?? 0})`,
  }));
  const visibleGroups = groups.slice(
    (groupPage - 1) * STACK_GROUP_PAGE_SIZE,
    groupPage * STACK_GROUP_PAGE_SIZE,
  );

  const updateInput = (value: string) => {
    setInput(value);
    setFileTruncated(false);
    setPage(1);
    setGroupPage(1);
  };

  const updateFilters = (patch: Partial<GoroutineFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
    setPage(1);
    setGroupPage(1);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const oversized = file.size > GO_PARSE_LIMITS.maxInputChars * 4;
      const fileToRead = oversized
        ? file.slice(0, GO_PARSE_LIMITS.maxInputChars * 4)
        : file;
      const content = await fileToRead.text();
      updateInput(content.slice(0, GO_PARSE_LIMITS.maxInputChars));
      setFileTruncated(
        oversized || content.length > GO_PARSE_LIMITS.maxInputChars,
      );
    } catch {
      messageApi.error('文件读取失败，请重试或直接粘贴日志。');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const exportContent = (format: 'json' | 'csv'): string | null => {
    if (!result) return null;
    if (format === 'json') return buildJsonExport(result);
    if (filtered.length === 0) return null;
    return buildCsvExport(filtered, result);
  };

  const handleCopy = async (format: 'json' | 'csv') => {
    const content = exportContent(format);
    if (!content) {
      messageApi.warning(
        format === 'csv' ? '当前筛选没有可导出的 goroutine。' : '暂无可导出的解析结果。',
      );
      return;
    }
    try {
      await copyText(content);
      messageApi.success(format === 'json' ? '完整 JSON 已复制。' : '当前筛选 CSV 已复制。');
    } catch {
      messageApi.error('复制失败，请检查浏览器剪贴板权限。');
    }
  };

  const handleDownload = (format: 'json' | 'csv') => {
    const content = exportContent(format);
    if (!content) {
      messageApi.warning(
        format === 'csv' ? '当前筛选没有可导出的 goroutine。' : '暂无可导出的解析结果。',
      );
      return;
    }
    if (format === 'json') {
      downloadText(
        content,
        'go-panic-goroutine-summary.json',
        'application/json;charset=utf-8',
      );
    } else {
      downloadText(
        content,
        'go-panic-goroutine-summary.csv',
        'text/csv;charset=utf-8',
      );
    }
  };

  const columns: ColumnsType<Goroutine> = [
    {
      title: '协程',
      dataIndex: 'goroutineId',
      key: 'id',
      width: 120,
      render: (_, goroutine) => (
        <div className={styles.idCell}>
          <strong>
            {goroutine.kind === 'runtime-stack'
              ? 'runtime'
              : `goroutine ${goroutine.goroutineId ?? '?'}`}
          </strong>
          {goroutine.isCrashing ? <Tag color="error">崩溃协程</Tag> : null}
          {!goroutine.isCrashing && goroutine.isCurrent ? (
            <Tag color="processing">当前协程</Tag>
          ) : null}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (status: string, goroutine) => (
        <div className={styles.statusCell}>
          <Tag color={status === 'running' ? 'error' : 'blue'}>{status}</Tag>
          {goroutine.statusDetail ? (
            <span className={styles.statusDetail}>{goroutine.statusDetail}</span>
          ) : null}
        </div>
      ),
    },
    {
      title: '顶部函数 / 首个业务候选帧',
      key: 'topFunction',
      render: (_, goroutine) => {
        const top = getTopFunction(goroutine);
        const business = getBusinessTopFunction(goroutine);
        return (
          <div className={styles.topFunctions}>
            <code>{top ?? '无函数帧'}</code>
            {business && business !== top ? (
              <span>首个非 runtime / 标准库帧：{business}</span>
            ) : null}
          </div>
        );
      },
    },
    {
      title: '创建来源',
      key: 'createdBy',
      responsive: ['lg'],
      render: (_, goroutine) =>
        goroutine.createdBy ? (
          <div className={styles.createdCell}>
            <code>{goroutine.createdBy.functionName}</code>
            <span>{goroutine.createdBy.filePath ?? '位置缺失'}</span>
          </div>
        ) : (
          <span className={styles.muted}>—</span>
        ),
    },
    {
      title: '帧数 / 诊断',
      key: 'frames',
      width: 130,
      render: (_, goroutine) => (
        <Space size={4} wrap>
          <Tag>{goroutine.frames.length} 帧</Tag>
          {goroutine.hasElisionMarker ? <Tag color="purple">有省略</Tag> : null}
          {goroutine.truncated ? <Tag color="warning">不完整</Tag> : null}
        </Space>
      ),
    },
    {
      title: '输入行',
      dataIndex: 'headerLine',
      key: 'line',
      width: 80,
      responsive: ['xl'],
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph className={styles.intro}>
        本地解析一段或多段 Go panic、fatal error 与 goroutine dump，汇总状态、关键栈和创建来源，并按可配置规则聚合相似栈。不会执行 Go、读取源码或上传日志。
      </Typography.Paragraph>

      <Card size="small" title="崩溃日志输入">
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            className={styles.fileInput}
            type="file"
            accept=".txt,.log,.out,.err,.dump,text/plain"
            aria-label="上传 Go 崩溃日志文件"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button
            icon={<UploadOutlined />}
            onClick={() => fileInputRef.current?.click()}
          >
            上传日志
          </Button>
          <Button
            icon={<FileSearchOutlined />}
            onClick={() => updateInput(SAMPLE_INPUT)}
          >
            载入示例
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input.length === 0}
            onClick={() => updateInput('')}
          >
            清空
          </Button>
          <span className={styles.inputHint}>
            最多 {GO_PARSE_LIMITS.maxInputChars.toLocaleString()} 字符 /{' '}
            {GO_PARSE_LIMITS.maxLines.toLocaleString()} 行
          </span>
        </div>
        <Input.TextArea
          className={styles.editor}
          value={input}
          onChange={(event) => updateInput(event.target.value)}
          placeholder="粘贴 panic:、fatal error: 或 goroutine N [status]: 开头的完整运行时日志"
          aria-label="Go 崩溃日志内容"
          autoSize={{ minRows: 10, maxRows: 24 }}
          spellCheck={false}
        />
        <Typography.Text type="secondary" className={styles.privacy}>
          所有解析、分组和导出均在当前浏览器内完成。首个非 runtime / 标准库帧只是静态启发式标记，不代表已确认的根因或业务源码。
        </Typography.Text>
      </Card>

      {fileTruncated ? (
        <Alert
          type="warning"
          showIcon
          message={`文件较大，仅读取并保留前 ${GO_PARSE_LIMITS.maxInputChars.toLocaleString()} 字符。`}
        />
      ) : null}

      {!parsed.ok ? (
        <Alert
          type="error"
          showIcon
          message={parsed.code === 'empty-input' ? '输入为空' : '未形成有效 Go 堆栈摘要'}
          description={parsed.error}
        />
      ) : null}

      {result && result.warnings.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={`解析告警（${result.warnings.length}）`}
          description={
            <ul className={styles.warningList}>
              {result.warnings.map((warning, index) => (
                <li key={`${warning.code}-${warning.line ?? 0}-${index}`}>
                  {warning.line ? <strong>第 {warning.line} 行：</strong> : null}
                  {warning.message}
                </li>
              ))}
            </ul>
          }
        />
      ) : null}

      {result && result.unrecognizedCount > 0 ? (
        <Card size="small" title={`未识别行诊断（${result.unrecognizedCount}）`}>
          <details>
            <summary className={styles.groupSummary}>
              查看保留的原始行号与内容
            </summary>
            <div className={styles.unrecognizedList}>
              {result.unrecognized.map((item) => (
                <div key={item.line}>
                  <span>第 {item.line} 行</span>
                  <code>{item.text}</code>
                </div>
              ))}
            </div>
          </details>
        </Card>
      ) : null}

      {result && !hasGoroutines ? (
        <Card size="small" title="完整解析结果导出">
          <div className={styles.exportBar}>
            <span className={styles.exportHint}>
              当前没有可导出的 goroutine，但仍可导出包含错误头、诊断与未识别行的完整 JSON。
            </span>
            <div className={styles.exportButtons}>
              <Button
                icon={<CopyOutlined />}
                onClick={() => void handleCopy('json')}
                aria-label="复制完整 JSON"
              >
                复制 JSON
              </Button>
              <Button
                icon={<DownloadOutlined />}
                onClick={() => handleDownload('json')}
                aria-label="下载完整 JSON"
              >
                下载 JSON
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {result && hasGoroutines ? (
        <>
          <section aria-label="goroutine 状态统计">
            <div className={styles.statsGrid}>
              <button
                type="button"
                className={styles.statCard}
                data-active={filters.status === 'all'}
                aria-pressed={filters.status === 'all'}
                aria-label={`全部 goroutine，共 ${result.stats.totalGoroutines} 个`}
                onClick={() => updateFilters({ status: 'all' })}
              >
                <span>全部 goroutine</span>
                <strong>{result.stats.totalGoroutines}</strong>
              </button>
              {Object.entries(result.stateCounts).map(([status, count]) => (
                <button
                  type="button"
                  key={status}
                  className={styles.statCard}
                  data-active={filters.status === status}
                  aria-pressed={filters.status === status}
                  aria-label={`按 ${status} 状态筛选，共 ${count} 个`}
                  onClick={() =>
                    updateFilters({
                      status: filters.status === status ? 'all' : status,
                    })
                  }
                >
                  <span>{status}</span>
                  <strong>{count}</strong>
                </button>
              ))}
            </div>
            <div className={styles.metaText}>
              <span>{result.stats.totalReports} 个日志段</span>
              <span>{result.stats.crashReports} 个错误头</span>
              <span>{result.stats.totalFrames} 个已解析帧</span>
              <span>{result.stats.totalCreatedBy} 个 created by</span>
              <span>{result.stats.elidedGoroutines} 个含省略栈</span>
              <span>{result.stats.truncatedGoroutines} 个不完整栈</span>
              {result.stats.totalRuntimeStacks > 0 ? (
                <span>{result.stats.totalRuntimeStacks} 个 runtime stack 段</span>
              ) : null}
            </div>
          </section>

          {result.reports.some((report) => report.error) ? (
            <Card size="small" title="错误头与崩溃协程">
              <div className={styles.reportList}>
                {result.reports.slice(0, 20).map((report) => (
                  <article key={report.index} className={styles.report}>
                    <div className={styles.reportHeader}>
                      <Tag color={report.error?.kind === 'fatal error' ? 'error' : 'warning'}>
                        {report.error?.kind ?? '无错误头 dump'}
                      </Tag>
                      <code>{report.error?.header ?? 'goroutine dump'}</code>
                    </div>
                    <div className={styles.reportMeta}>
                      <span>
                        输入第 {report.startLine}–{report.endLine} 行
                      </span>
                      <span>
                        崩溃协程：
                        {report.crashGoroutineId !== null
                          ? `goroutine ${report.crashGoroutineId}`
                          : report.error
                            ? '无法唯一确定，未强行指定'
                            : '不适用'}
                      </span>
                      {report.exitLine !== null ? (
                        <span>退出信息：第 {report.exitLine} 行</span>
                      ) : null}
                    </div>
                    {report.error?.detail.length ? (
                      <pre className={styles.errorDetail}>
                        {report.error.detail.join('\n')}
                      </pre>
                    ) : null}
                  </article>
                ))}
                {result.reports.length > 20 ? (
                  <Typography.Text type="secondary">
                    仅展示前 20 段；完整内容仍包含在 JSON 导出中。
                  </Typography.Text>
                ) : null}
              </div>
            </Card>
          ) : null}

          <Card size="small" title="goroutine 明细与筛选">
            <div className={styles.toolbar}>
              <Input
                className={styles.searchInput}
                prefix={<SearchOutlined />}
                allowClear
                value={filters.query}
                onChange={(event) => updateFilters({ query: event.target.value })}
                placeholder="搜索 ID、状态、函数、包或文件路径"
                aria-label="搜索 goroutine"
              />
              <Select
                className={styles.statusSelect}
                value={filters.status}
                onChange={(status) => updateFilters({ status })}
                options={[{ value: 'all', label: '全部状态' }, ...statusOptions]}
                aria-label="按 goroutine 状态筛选"
              />
              <Checkbox
                checked={filters.crashOnly}
                onChange={(event) =>
                  updateFilters({ crashOnly: event.target.checked })
                }
              >
                仅崩溃协程
              </Checkbox>
              <Button onClick={() => updateFilters({ ...DEFAULT_FILTERS })}>
                重置筛选
              </Button>
            </div>

            <div className={styles.exportBar}>
              <span className={styles.exportHint}>
                当前筛选 {filtered.length} / {result.goroutines.length} 项；CSV 按筛选后的全部 goroutine 逐帧导出，不受分页或展开状态影响。JSON 始终是完整解析结果，不受筛选影响。
              </span>
              <div className={styles.exportButtons}>
                <Button
                  icon={<CopyOutlined />}
                  disabled={!result}
                  onClick={() => void handleCopy('json')}
                  aria-label="复制完整 JSON"
                >
                  复制 JSON
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={!result}
                  onClick={() => handleDownload('json')}
                  aria-label="下载完整 JSON"
                >
                  下载 JSON
                </Button>
                <Button
                  icon={<CopyOutlined />}
                  disabled={filtered.length === 0}
                  onClick={() => void handleCopy('csv')}
                  aria-label="复制当前筛选结果 CSV"
                >
                  复制 CSV
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  disabled={filtered.length === 0}
                  onClick={() => handleDownload('csv')}
                  aria-label="下载当前筛选结果 CSV"
                >
                  下载 CSV
                </Button>
              </div>
            </div>

            <Table<Goroutine>
              className={styles.table}
              size="small"
              rowKey="id"
              columns={columns}
              dataSource={filtered}
              scroll={{ x: 900 }}
              pagination={{
                current: page,
                pageSize: GOROUTINE_PAGE_SIZE,
                showSizeChanger: false,
                showTotal: (count) => `共 ${count} 项`,
                onChange: setPage,
              }}
              locale={{
                emptyText: <Empty description="没有符合当前筛选条件的 goroutine" />,
              }}
              expandable={{
                expandedRowRender: (goroutine) => (
                  <GoroutineDetail goroutine={goroutine} />
                ),
                rowExpandable: () => true,
                expandIcon: ({ expanded, onExpand, record }) => (
                  <Button
                    type="text"
                    size="small"
                    aria-label={`${expanded ? '收起' : '展开'} goroutine ${record.goroutineId ?? 'runtime'} 栈详情`}
                    aria-expanded={expanded}
                    onClick={(event) => onExpand(record, event)}
                  >
                    {expanded ? '收起' : '展开'}
                  </Button>
                ),
              }}
            />
          </Card>

          <Card size="small" title="相似栈分组与稳定签名">
            <div className={styles.normalization}>
              <span className={styles.normalizationTitle}>归一化选项</span>
              <Checkbox
                checked={normalization.normalizePaths}
                onChange={(event) => {
                  setNormalization((previous) => ({
                    ...previous,
                    normalizePaths: event.target.checked,
                  }));
                  setGroupPage(1);
                }}
              >
                仅保留文件名（忽略目录）
              </Checkbox>
              <Checkbox
                checked={normalization.normalizeArguments}
                onChange={(event) => {
                  setNormalization((previous) => ({
                    ...previous,
                    normalizeArguments: event.target.checked,
                  }));
                  setGroupPage(1);
                }}
              >
                归一化函数参数
              </Checkbox>
              <Checkbox
                checked={normalization.normalizeLineNumbers}
                onChange={(event) => {
                  setNormalization((previous) => ({
                    ...previous,
                    normalizeLineNumbers: event.target.checked,
                  }));
                  setGroupPage(1);
                }}
              >
                归一化源码行号
              </Checkbox>
            </div>
            <Typography.Paragraph className={styles.normalizationHint}>
              分组键同时包含错误类型、完整错误消息和 goroutine
              状态，不会合并不同错误或状态。创建来源不参与栈签名；关闭对应归一化后，目录、参数或行号不同的栈会分开。签名仅使用已解析字段，不使用随机哈希。
            </Typography.Paragraph>
            {groups.length > 0 ? (
              <>
                <div className={styles.groupList}>
                  {visibleGroups.map((group) => (
                    <StackGroupCard key={group.id} group={group} />
                  ))}
                </div>
                {groups.length > STACK_GROUP_PAGE_SIZE ? (
                  <Select
                    className={styles.groupPageSelect}
                    aria-label="相似栈分组分页"
                    value={groupPage}
                    onChange={setGroupPage}
                    options={Array.from(
                      { length: Math.ceil(groups.length / STACK_GROUP_PAGE_SIZE) },
                      (_, index) => ({
                        value: index + 1,
                        label: `第 ${index + 1} / ${Math.ceil(groups.length / STACK_GROUP_PAGE_SIZE)} 页`,
                      }),
                    )}
                  />
                ) : null}
              </>
            ) : (
              <Empty description="当前筛选没有可分组的栈" />
            )}
          </Card>
        </>
      ) : null}

      {!input.trim() ? (
        <Card>
          <Empty description="粘贴日志或载入示例后开始分析" />
        </Card>
      ) : null}
    </div>
  );
}
