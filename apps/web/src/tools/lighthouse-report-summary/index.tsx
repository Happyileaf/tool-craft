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
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { LanguageEnum, useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './sample';
import {
  AUDIT_RENDER_LIMIT,
  CATEGORY_IDS,
  CATEGORY_NAMES,
  DEFAULT_AUDIT_FILTERS,
  METRIC_NAMES,
  SCORE_FILTERS,
  filterAudits,
  formatNumericValue,
  formatScoreWithRaw,
  parseLighthouseReport,
  reportToJson,
  reportToMarkdown,
  type AuditFilters,
  type CategoryFilter,
  type CoreMetric,
  type LighthouseAudit,
  type ParseLighthouseResult,
  type ReportWarningCode,
  type ScoreFilter,
  type WorkerResponse,
} from './utils/report';
import type { ReportErrorCode } from './utils/report';
import styles from './index.module.css';

interface ToolMessages {
  intro: string;
  inputTitle: string;
  upload: string;
  sample: string;
  clear: string;
  inputLabel: string;
  inputPlaceholder: string;
  waiting: string;
  waitingDescription: string;
  invalidReport: string;
  emptyInput: string;
  invalidJson: string;
  invalidRoot: string;
  emptyReport: string;
  fileReadError: string;
  copySuccess: string;
  copyError: string;
  copyMarkdown: string;
  copyJson: string;
  url: string;
  fetchTime: string;
  categoriesTitle: string;
  categoriesHint: string;
  unknown: string;
  notIncluded: string;
  categoryFilterLabel: string;
  allCategories: string;
  metricsTitle: string;
  metric: string;
  score: string;
  displayValue: string;
  numericValue: string;
  missingMetric: string;
  scoreFilterLabel: string;
  critical: string;
  low: string;
  all: string;
  searchLabel: string;
  searchPlaceholder: string;
  resetFilters: string;
  auditsTitle: string;
  auditsAllTitle: string;
  shownCount: string;
  noMatchingAudits: string;
  noAudits: string;
  auditId: string;
  categories: string;
  noCategory: string;
  nodes: string;
  numeric: string;
  display: string;
  auditRenderLimit: string;
  nodesLimit: string;
  warningMissingCategories: string;
  warningMissingAudits: string;
  parsing: string;
  workerFallback: string;
  localOnly: string;
}

const messages: Record<'zh' | 'en', ToolMessages> = {
  zh: {
    intro: '在浏览器本地汇总已有 Lighthouse JSON。不会重新运行检测、上传报告或自动修复问题。',
    inputTitle: 'Lighthouse JSON',
    upload: '上传 JSON',
    sample: '载入示例',
    clear: '清空',
    inputLabel: '粘贴 Lighthouse JSON 报告',
    inputPlaceholder: '粘贴 lighthouse 报告 JSON，或上传 .json 文件…',
    waiting: '等待报告输入',
    waitingDescription: '粘贴或上传 Lighthouse JSON 后，这里会显示类别分数、核心指标和低分审计。',
    invalidReport: '无法读取报告',
    emptyInput: '请先粘贴或上传 Lighthouse JSON 报告。',
    invalidJson: 'JSON 语法无效，请检查报告是否完整。',
    invalidRoot: '报告顶层必须是 JSON 对象。',
    emptyReport: '报告中没有 categories 或 audits，无法生成摘要。',
    fileReadError: '文件读取失败，请重试或直接粘贴内容。',
    copySuccess: '已复制到剪贴板',
    copyError: '复制失败，请手动选择文本后重试。',
    copyMarkdown: '复制 Markdown',
    copyJson: '复制 JSON',
    url: 'URL',
    fetchTime: '生成时间',
    categoriesTitle: '类别评分',
    categoriesHint: '点击类别可筛选审计，再次点击取消筛选。',
    unknown: '未知',
    notIncluded: '报告未提供此类别',
    categoryFilterLabel: '按类别筛选审计',
    allCategories: '全部类别',
    metricsTitle: '核心指标',
    metric: '指标',
    score: '评分',
    displayValue: '显示值',
    numericValue: '数值',
    missingMetric: '报告未提供此审计',
    scoreFilterLabel: '按分数筛选',
    critical: '低于 0.5',
    low: '低于 0.9',
    all: '全部分数',
    searchLabel: '搜索审计',
    searchPlaceholder: '搜索标题、ID、显示值、类别或节点…',
    resetFilters: '重置筛选',
    auditsTitle: '低分 / 失败审计',
    auditsAllTitle: '审计明细',
    shownCount: '显示 {shown} / 筛选 {filtered} / 总计 {total}',
    noMatchingAudits: '没有符合当前筛选条件的审计。',
    noAudits: '报告中没有可展示的审计。',
    auditId: '审计 ID',
    categories: '关联类别',
    noCategory: '未被已知类别引用',
    nodes: '节点摘要',
    numeric: '数值',
    display: '显示值',
    auditRenderLimit: '结果较多，仅渲染前 {count} 条审计；复制内容也仅包含当前可见的这 {count} 条。',
    nodesLimit: '每条审计最多展示 3 个节点摘要，详情读取有数量和字符上限。',
    warningMissingCategories: '报告未提供五个标准类别，或 categories 结构无法识别；类别分数均显示为未知。',
    warningMissingAudits: '报告未提供可读取的 audits；核心指标与审计列表可能为空。',
    parsing: '正在解析报告…',
    workerFallback: 'Web Worker 未能完成解析，已改用主线程解析；页面可能短暂卡顿。',
    localOnly: '仅解析已提供的报告，不代表当前线上状态，也不提供自动修复。',
  },
  en: {
    intro: 'Summarize an existing Lighthouse JSON locally in your browser. No rerun, upload, or automatic fixes.',
    inputTitle: 'Lighthouse JSON',
    upload: 'Upload JSON',
    sample: 'Load sample',
    clear: 'Clear',
    inputLabel: 'Paste Lighthouse JSON report',
    inputPlaceholder: 'Paste a Lighthouse JSON report or upload a .json file…',
    waiting: 'Waiting for a report',
    waitingDescription: 'Paste or upload Lighthouse JSON to inspect category scores, core metrics, and low-scoring audits.',
    invalidReport: 'Unable to read report',
    emptyInput: 'Paste or upload a Lighthouse JSON report first.',
    invalidJson: 'Invalid JSON syntax. Check that the report is complete.',
    invalidRoot: 'The report root must be a JSON object.',
    emptyReport: 'The report has no categories or audits to summarize.',
    fileReadError: 'Could not read the file. Try again or paste the content directly.',
    copySuccess: 'Copied to clipboard',
    copyError: 'Copy failed. Select and copy the text manually.',
    copyMarkdown: 'Copy Markdown',
    copyJson: 'Copy JSON',
    url: 'URL',
    fetchTime: 'Fetched',
    categoriesTitle: 'Category scores',
    categoriesHint: 'Select a category to filter audits; select it again to clear the filter.',
    unknown: 'Unknown',
    notIncluded: 'This category is not present in the report',
    categoryFilterLabel: 'Filter audits by category',
    allCategories: 'All categories',
    metricsTitle: 'Core metrics',
    metric: 'Metric',
    score: 'Score',
    displayValue: 'Display value',
    numericValue: 'Numeric value',
    missingMetric: 'This audit is missing from the report',
    scoreFilterLabel: 'Filter by score',
    critical: 'Below 0.5',
    low: 'Below 0.9',
    all: 'All scores',
    searchLabel: 'Search audits',
    searchPlaceholder: 'Search title, ID, display value, category, or node…',
    resetFilters: 'Reset filters',
    auditsTitle: 'Low-scoring / failed audits',
    auditsAllTitle: 'Audit details',
    shownCount: 'Shown {shown} / filtered {filtered} / total {total}',
    noMatchingAudits: 'No audits match the current filters.',
    noAudits: 'This report has no audits to display.',
    auditId: 'Audit ID',
    categories: 'Categories',
    noCategory: 'Not referenced by a known category',
    nodes: 'Node summaries',
    numeric: 'Numeric',
    display: 'Display',
    auditRenderLimit: 'Too many results: only the first {count} audits are rendered. Copied output also contains only these {count} visible audits.',
    nodesLimit: 'At most 3 node summaries are shown per audit; detail items and text lengths are bounded.',
    warningMissingCategories: 'The five standard categories are missing or unrecognized. Their scores are shown as unknown.',
    warningMissingAudits: 'No readable audits were provided. Core metrics and the audit list may be empty.',
    parsing: 'Parsing report…',
    workerFallback: 'The Web Worker could not finish parsing, so the main thread was used. The page may briefly become unresponsive.',
    localOnly: 'This only parses the supplied report. It does not represent the current live site or apply fixes.',
  },
} as const;

const ERROR_MESSAGE_KEYS: Record<ReportErrorCode, keyof ToolMessages> = {
  'empty-input': 'emptyInput',
  'invalid-json': 'invalidJson',
  'invalid-root': 'invalidRoot',
  'empty-report': 'emptyReport',
};

const PARSE_DEBOUNCE_MS = 180;

function scoreTone(score: number | null): string {
  if (score === null) return 'unknown';
  if (score < 0.5) return 'poor';
  if (score < 0.9) return 'average';
  return 'good';
}

function scoreColor(score: number | null): string {
  if (score === null) return 'default';
  if (score < 0.5) return 'red';
  if (score < 0.9) return 'orange';
  return 'green';
}

function translate(
  text: ToolMessages,
  key: keyof ToolMessages,
  params: Record<string, string | number> = {},
): string {
  let value = text[key];
  for (const [name, replacement] of Object.entries(params)) {
    value = value.replaceAll(`{${name}}`, String(replacement));
  }
  return value;
}

export default function LighthouseReportSummary({ defaultInput }: ToolComponentProps) {
  const { language } = useI18n();
  const text = language === LanguageEnum.EN ? messages.en : messages.zh;
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [filters, setFilters] = React.useState<AuditFilters>(DEFAULT_AUDIT_FILTERS);
  const [parsed, setParsed] = React.useState<ParseLighthouseResult | null>(null);
  const [parseException, setParseException] = React.useState<string | null>(null);
  const [isParsing, setIsParsing] = React.useState(false);
  const [workerFallback, setWorkerFallback] = React.useState(false);
  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (input.trim() === '') {
      setParsed(null);
      setParseException(null);
      setIsParsing(false);
      return;
    }

    let disposed = false;
    let worker: Worker | null = null;
    setIsParsing(true);
    setParsed(null);
    setParseException(null);

    const fallbackToMainThread = () => {
      worker?.terminate();
      worker = null;
      setWorkerFallback(true);
      try {
        const result = parseLighthouseReport(input);
        if (disposed) return;
        setParsed(result);
      } catch (error) {
        if (!disposed) {
          setParseException(error instanceof Error ? error.message : '解析失败');
        }
      } finally {
        if (!disposed) setIsParsing(false);
      }
    };

    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./parser.worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          if (disposed || event.data.id !== requestId) return;
          if (event.data.result) {
            setParsed(event.data.result);
          } else if (event.data.error) {
            setParseException(event.data.error);
          } else {
            fallbackToMainThread();
            return;
          }
          setIsParsing(false);
          worker?.terminate();
          worker = null;
        };
        worker.onerror = (event) => {
          event.preventDefault();
          if (disposed) return;
          fallbackToMainThread();
        };
        worker.postMessage({ id: requestId, input });
      } catch {
        if (disposed) {
          worker?.terminate();
          return;
        }
        fallbackToMainThread();
      }
    }, PARSE_DEBOUNCE_MS);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input]);

  const report = parsed?.ok ? parsed.report : null;
  const filteredAudits = React.useMemo(
    () => (report ? filterAudits(report.audits, filters) : []),
    [report, filters],
  );
  const visibleAudits = filteredAudits.slice(0, AUDIT_RENDER_LIMIT);

  const categoryOptions = React.useMemo(() => {
    const counts = new Map<CategoryFilter, number>();
    for (const audit of report?.audits ?? []) {
      for (const category of audit.categories) {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
    return [
      { value: 'all', label: text.allCategories },
      ...CATEGORY_IDS.map((id) => ({
        value: id,
        label: `${CATEGORY_NAMES[id][language === LanguageEnum.EN ? 'en' : 'zh']} (${counts.get(id) ?? 0})`,
      })),
    ];
  }, [language, report, text.allCategories]);

  function updateFilters(patch: Partial<AuditFilters>) {
    setFilters((current) => ({ ...current, ...patch }));
  }

  function resetFilters() {
    setFilters({ ...DEFAULT_AUDIT_FILTERS });
  }

  function resetAndSetInput(value: string) {
    setInput(value);
    resetFilters();
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    try {
      resetAndSetInput(await file.text());
    } catch {
      messageApi.error(text.fileReadError);
    }
  }

  async function copy(content: string) {
    try {
      await copyToClipboard(content);
      messageApi.success(text.copySuccess);
    } catch {
      messageApi.error(text.copyError);
    }
  }

  function copyMarkdown() {
    if (!report) return;
    void copy(reportToMarkdown(
      report,
      visibleAudits,
      language === LanguageEnum.EN ? 'en' : 'zh',
    ));
  }

  function copyJson() {
    if (!report) return;
    void copy(reportToJson(report, visibleAudits));
  }

  const metricColumns: TableColumnsType<CoreMetric> = [
    {
      title: text.metric,
      dataIndex: 'id',
      key: 'metric',
      render: (_, metric) => (
        <div className={styles.metricName}>
          <span>{METRIC_NAMES[metric.id][language === LanguageEnum.EN ? 'en' : 'zh']}</span>
          {!metric.exists ? <Typography.Text type="secondary">{text.missingMetric}</Typography.Text> : null}
        </div>
      ),
    },
    {
      title: text.score,
      dataIndex: 'score',
      key: 'score',
      width: 145,
      render: (score: number | null) => (
        <span className={`${styles.scoreText} ${styles[scoreTone(score)]}`}>
          {formatScoreWithRaw(score)}
        </span>
      ),
    },
    {
      title: text.displayValue,
      dataIndex: 'displayValue',
      key: 'displayValue',
      width: 150,
      render: (value: string) => value || '—',
    },
    {
      title: text.numericValue,
      dataIndex: 'numericValue',
      key: 'numericValue',
      width: 140,
      align: 'right',
      render: (value: number | null) => (
        <span className={styles.mono}>{formatNumericValue(value)}</span>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        {text.intro}
      </Typography.Paragraph>

      <Card
        size="small"
        title={text.inputTitle}
        extra={(
          <Space wrap>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className={styles.fileInput}
              onChange={(event) => {
                void readFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button
              size="small"
              icon={<UploadOutlined />}
              onClick={() => fileInputRef.current?.click()}
            >
              {text.upload}
            </Button>
            <Button
              size="small"
              icon={<FileSearchOutlined />}
              onClick={() => resetAndSetInput(DEFAULT_SAMPLE_INPUT)}
            >
              {text.sample}
            </Button>
            <Button
              size="small"
              icon={<ClearOutlined />}
              disabled={input.length === 0}
              onClick={() => resetAndSetInput('')}
            >
              {text.clear}
            </Button>
          </Space>
        )}
      >
        <Input.TextArea
          aria-label={text.inputLabel}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={text.inputPlaceholder}
          autoSize={{ minRows: 8, maxRows: 20 }}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {isParsing ? (
        <div className={styles.parsing} role="status">
          <Spin size="small" />
          <Typography.Text type="secondary">{text.parsing}</Typography.Text>
        </div>
      ) : null}

      {workerFallback ? (
        <Alert type="info" showIcon message={text.workerFallback} />
      ) : null}

      {parseException ? (
        <Alert type="error" showIcon message={text.invalidReport} description={parseException} />
      ) : null}

      {parsed && !parsed.ok ? (
        <Alert
          type="error"
          showIcon
          message={text.invalidReport}
          description={(
            <div>
              <div>{text[ERROR_MESSAGE_KEYS[parsed.code]]}</div>
              {parsed.code === 'invalid-json' && parsed.detail ? (
                <Typography.Text type="secondary" className={styles.errorDetail}>
                  {parsed.detail}
                </Typography.Text>
              ) : null}
            </div>
          )}
        />
      ) : null}

      {input.trim() === '' ? (
        <Alert type="info" showIcon message={text.waiting} description={text.waitingDescription} />
      ) : null}

      {report ? (
        <>
          <div className={styles.reportMeta}>
            {report.finalUrl ? (
              <span><strong>{text.url}:</strong> <span className={styles.mono}>{report.finalUrl}</span></span>
            ) : null}
            {report.fetchTime ? (
              <span><strong>{text.fetchTime}:</strong> {report.fetchTime}</span>
            ) : null}
          </div>

          {report.warnings.map((warning: ReportWarningCode) => (
            <Alert
              key={warning}
              type="warning"
              showIcon
              message={warning === 'missing-categories'
                ? text.warningMissingCategories
                : text.warningMissingAudits}
            />
          ))}

          <Card size="small" title={text.categoriesTitle} extra={<Typography.Text type="secondary">{text.categoriesHint}</Typography.Text>}>
            <div className={styles.categoryGrid}>
              {report.categories.map((category) => {
                const name = CATEGORY_NAMES[category.id][language === LanguageEnum.EN ? 'en' : 'zh'];
                const selected = filters.category === category.id;
                return (
                  <button
                    type="button"
                    key={category.id}
                    className={styles.categoryCard}
                    data-selected={selected}
                    data-tone={scoreTone(category.score)}
                    aria-pressed={selected}
                    title={category.exists ? name : text.notIncluded}
                    onClick={() => updateFilters({
                      category: selected ? 'all' : category.id,
                    })}
                  >
                    <span className={styles.categoryName}>{name}</span>
                    <span className={styles.categoryScore}>
                      {category.percent === null ? text.unknown : category.percent}
                      {category.percent === null ? null : <small>/100</small>}
                    </span>
                    <span className={styles.categoryHint}>
                      {category.exists ? category.id : text.notIncluded}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card size="small" title={text.metricsTitle}>
            <Table<CoreMetric>
              rowKey="id"
              size="small"
              columns={metricColumns}
              dataSource={report.metrics}
              pagination={false}
              scroll={{ x: 620 }}
            />
          </Card>

          <Card
            size="small"
            title={filters.score === 'all' ? text.auditsAllTitle : text.auditsTitle}
            extra={(
              <Space wrap>
                <Typography.Text type="secondary">
                  {translate(text, 'shownCount', {
                    shown: visibleAudits.length,
                    filtered: filteredAudits.length,
                    total: report.totalAudits,
                  })}
                </Typography.Text>
                <Button size="small" icon={<CopyOutlined />} onClick={copyMarkdown}>
                  {text.copyMarkdown}
                </Button>
                <Button size="small" icon={<CopyOutlined />} onClick={copyJson}>
                  {text.copyJson}
                </Button>
              </Space>
            )}
          >
            <div className={styles.filterBar}>
              <Select<ScoreFilter>
                aria-label={text.scoreFilterLabel}
                value={filters.score}
                onChange={(score) => updateFilters({ score })}
                options={SCORE_FILTERS.map((value) => ({
                  value,
                  label: value === 'critical' ? text.critical : value === 'low' ? text.low : text.all,
                }))}
                className={styles.scoreSelect}
              />
              <Select<CategoryFilter>
                aria-label={text.categoryFilterLabel}
                value={filters.category}
                onChange={(category) => updateFilters({ category })}
                showSearch
                optionFilterProp="label"
                options={categoryOptions}
                className={styles.categorySelect}
              />
              <Input.Search
                aria-label={text.searchLabel}
                value={filters.query}
                onChange={(event) => updateFilters({ query: event.target.value })}
                placeholder={text.searchPlaceholder}
                allowClear
                className={styles.searchInput}
              />
              <Button onClick={resetFilters}>{text.resetFilters}</Button>
            </div>

            {filteredAudits.length > AUDIT_RENDER_LIMIT ? (
              <Alert
                className={styles.limitAlert}
                type="info"
                showIcon
                message={translate(text, 'auditRenderLimit', { count: AUDIT_RENDER_LIMIT })}
              />
            ) : null}

            {visibleAudits.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={filteredAudits.length === 0 && report.totalAudits > 0
                  ? text.noMatchingAudits
                  : text.noAudits}
              />
            ) : (
              <div className={styles.auditList}>
                {visibleAudits.map((audit) => (
                  <AuditCard
                    key={audit.id}
                    audit={audit}
                    language={language === LanguageEnum.EN ? 'en' : 'zh'}
                    text={text}
                  />
                ))}
              </div>
            )}
            <Typography.Text type="secondary" className={styles.nodesLimit}>
              {text.nodesLimit}
            </Typography.Text>
          </Card>

          <Typography.Paragraph type="secondary" className={styles.footerHint}>
            {text.localOnly}
          </Typography.Paragraph>
        </>
      ) : null}
    </div>
  );
}

function AuditCard({
  audit,
  language,
  text,
}: {
  audit: LighthouseAudit;
  language: 'zh' | 'en';
  text: ToolMessages;
}) {
  return (
    <article className={styles.auditCard} data-tone={scoreTone(audit.score)}>
      <div className={styles.auditHeader}>
        <div className={styles.auditTitle}>{audit.title}</div>
        <Tag color={scoreColor(audit.score)} className={styles.scoreTag}>
          {formatScoreWithRaw(audit.score)}
        </Tag>
      </div>
      <div className={styles.auditMeta}>
        <code className={styles.auditId} title={`${text.auditId}: ${audit.id}`}>{audit.id}</code>
        <span>
          <strong>{text.categories}:</strong>{' '}
          {audit.categories.length > 0
            ? audit.categories.map((id) => CATEGORY_NAMES[id][language]).join(' / ')
            : text.noCategory}
        </span>
        <span><strong>{text.display}:</strong> {audit.displayValue || '—'}</span>
        <span><strong>{text.numeric}:</strong> <span className={styles.mono}>{formatNumericValue(audit.numericValue)}</span></span>
      </div>
      {audit.nodes.length > 0 ? (
        <div className={styles.nodes}>
          <div className={styles.nodesTitle}>{text.nodes}</div>
          <ul>
            {audit.nodes.map((node, index) => (
              <li key={`${audit.id}-node-${index}`}>
                {node.nodeLabel ? <div>{node.nodeLabel}</div> : null}
                {node.selector ? <code>{node.selector}</code> : null}
                {node.snippet ? <pre>{node.snippet}</pre> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
