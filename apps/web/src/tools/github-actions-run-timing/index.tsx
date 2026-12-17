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
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  CONCLUSION_FILTER_VALUES,
  DEFAULT_SAMPLE_INPUT,
  getConclusionLabel,
  TOP_STEPS_LIMIT,
  UNKNOWN_TEXT,
} from './constants';
import {
  collectSteps,
  filterJobs,
  formatConclusion,
  formatDuration,
  formatDurationSeconds,
  formatTimestamp,
  getFailureLocation,
  getOutcome,
  getSlowestSteps,
  parseActionsJobs,
  timingToCsv,
  timingToJson,
  type FilteredJob,
  type JobTiming,
  type StepTiming,
  type StepWithJob,
  type TimingRecord,
} from './utils/timing';
import styles from './index.module.css';

const conclusionColors: Record<string, string> = {
  success: 'success',
  failure: 'error',
  timed_out: 'error',
  startup_failure: 'error',
  cancelled: 'warning',
  action_required: 'warning',
  skipped: 'default',
  neutral: 'default',
  stale: 'default',
  in_progress: 'processing',
  queued: 'processing',
  waiting: 'processing',
  requested: 'processing',
};

function ConclusionTag({ record }: { record: Pick<TimingRecord, 'status' | 'conclusion'> }) {
  const outcome = getOutcome(record);
  const label = formatConclusion(record);
  return (
    <Tag
      color={outcome && Object.hasOwn(conclusionColors, outcome) ? conclusionColors[outcome] : 'default'}
      title={outcome ?? undefined}
    >
      {getConclusionLabel(label)}
    </Tag>
  );
}

function TimeCell({ value }: { value: string | null }) {
  return (
    <span className={styles.timeValue} title={value ?? undefined}>
      {formatTimestamp(value)}
    </span>
  );
}

function DurationCell({ seconds }: { seconds: number | null }) {
  const readable = seconds !== null && Number.isFinite(seconds) && seconds >= 0
    ? formatDuration(seconds)
    : undefined;
  return (
    <span
      className={seconds === null ? styles.unknown : styles.duration}
      title={readable && readable !== formatDurationSeconds(seconds) ? readable : undefined}
    >
      {formatDurationSeconds(seconds)}
    </span>
  );
}

function download(content: string, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const GithubActionsRunTiming: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const sampleInput = defaultInput ?? DEFAULT_SAMPLE_INPUT;
  const [input, setInput] = React.useState(sampleInput);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [conclusion, setConclusion] = React.useState('all');
  const [reading, setReading] = React.useState(false);
  const [expandedJobKeys, setExpandedJobKeys] = React.useState<React.Key[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const selectionIdRef = React.useRef(0);

  const parsed = React.useMemo(() => {
    if (!input.trim()) return null;
    return parseActionsJobs(input);
  }, [input]);
  const report = parsed?.ok ? parsed.report : null;

  const filters = React.useMemo(() => ({ query, conclusion }), [conclusion, query]);
  const filteredJobs = React.useMemo(
    () => report ? filterJobs(report.jobs, filters) : [],
    [filters, report],
  );
  const visibleSteps = React.useMemo(() => collectSteps(filteredJobs), [filteredJobs]);
  const slowestSteps = React.useMemo(
    () => getSlowestSteps(visibleSteps, TOP_STEPS_LIMIT),
    [visibleSteps],
  );

  const conclusionOptions = React.useMemo(() => {
    const values = new Set<string>(CONCLUSION_FILTER_VALUES);
    for (const job of report?.jobs ?? []) {
      const jobOutcome = getOutcome(job);
      if (jobOutcome) values.add(jobOutcome);
      for (const step of job.steps) {
        const stepOutcome = getOutcome(step);
        if (stepOutcome) values.add(stepOutcome);
      }
    }
    return [
      { value: 'all', label: '全部结论' },
      ...[...values].map((value) => ({
        value,
        label: getConclusionLabel(value),
      })),
    ];
  }, [report]);

  const failedLocationCount = React.useMemo(
    () => report?.jobs.filter((job) => getFailureLocation(job) !== '—').length ?? 0,
    [report],
  );

  function resetFilters(): void {
    setQuery('');
    setConclusion('all');
  }

  function resetSample(): void {
    selectionIdRef.current += 1;
    setReading(false);
    setInput(sampleInput);
    setFileName(null);
    resetFilters();
    setExpandedJobKeys([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function changeInput(value: string): void {
    selectionIdRef.current += 1;
    setReading(false);
    setInput(value);
    setFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function readFile(selected: File): Promise<void> {
    const selectionId = ++selectionIdRef.current;
    setReading(true);
    try {
      const text = await selected.text();
      if (selectionId !== selectionIdRef.current) return;
      setInput(text);
      setFileName(selected.name);
      resetFilters();
      setExpandedJobKeys([]);
    } catch {
      if (selectionId === selectionIdRef.current) {
        message.error('文件读取失败，请重新选择或直接粘贴 JSON。');
      }
    } finally {
      if (selectionId === selectionIdRef.current) setReading(false);
    }
  }

  function currentCsv(): string | null {
    return report ? timingToCsv(filteredJobs) : null;
  }

  function currentJson(): string | null {
    return report ? timingToJson(filteredJobs, filters) : null;
  }

  async function copyResult(format: 'csv' | 'json'): Promise<void> {
    const content = format === 'csv' ? currentCsv() : currentJson();
    if (content === null) {
      message.warning('请先输入有效的 jobs JSON');
      return;
    }
    try {
      await copyToClipboard(content);
      message.success(`当前筛选结果的 ${format.toUpperCase()} 已复制`);
    } catch {
      message.error('复制失败，请重试或使用下载。');
    }
  }

  function downloadResult(format: 'csv' | 'json'): void {
    const content = format === 'csv' ? currentCsv() : currentJson();
    if (content === null) {
      message.warning('请先输入有效的 jobs JSON');
      return;
    }
    download(
      content,
      `github-actions-timing.${format}`,
      format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    );
    message.success(`${format.toUpperCase()} 已开始下载`);
  }

  const stepColumns: ColumnsType<StepTiming> = [
    {
      title: 'Step',
      key: 'step',
      width: '30%',
      render: (_, step) => (
        <div className={styles.stepNameCell}>
          <span className={styles.stepNumber}>{step.number ?? step.stepIndex + 1}</span>
          <span className={styles.stepName}>{step.name}</span>
        </div>
      ),
    },
    {
      title: '结论',
      key: 'conclusion',
      width: 110,
      render: (_, step) => <ConclusionTag record={step} />,
    },
    {
      title: '开始时间',
      key: 'startedAt',
      width: 205,
      render: (_, step) => <TimeCell value={step.startedAt} />,
    },
    {
      title: '结束时间',
      key: 'completedAt',
      width: 205,
      render: (_, step) => <TimeCell value={step.completedAt} />,
    },
    {
      title: '持续秒数',
      key: 'duration',
      width: 130,
      sorter: (a, b) => (a.durationSeconds ?? -1) - (b.durationSeconds ?? -1),
      render: (_, step) => <DurationCell seconds={step.durationSeconds} />,
    },
  ];

  const jobColumns: ColumnsType<JobTiming> = [
    {
      title: 'Job',
      key: 'job',
      width: '23%',
      render: (_, job) => (
        <div className={styles.jobNameCell}>
          <span className={styles.jobName}>{job.name}</span>
          <small>
            {job.id === null ? UNKNOWN_TEXT : `ID ${job.id}`} · {job.steps.length} 个 step
          </small>
        </div>
      ),
    },
    {
      title: '结论',
      key: 'conclusion',
      width: 110,
      render: (_, job) => <ConclusionTag record={job} />,
    },
    {
      title: '开始 / 结束',
      key: 'timestamps',
      width: 225,
      render: (_, job) => (
        <div className={styles.stackedTimes}>
          <TimeCell value={job.startedAt} />
          <TimeCell value={job.completedAt} />
        </div>
      ),
    },
    {
      title: '持续时间',
      key: 'duration',
      width: 145,
      sorter: (a, b) => (a.durationSeconds ?? -1) - (b.durationSeconds ?? -1),
      render: (_, job) => <DurationCell seconds={job.durationSeconds} />,
    },
    {
      title: '失败位置',
      key: 'failure',
      render: (_, job) => {
        const location = getFailureLocation(job);
        return (
          <span className={location === '—' ? styles.noFailure : styles.failureLocation}>
            {location}
          </span>
        );
      },
    },
  ];

  const slowestColumns: ColumnsType<StepWithJob> = [
    {
      title: '#',
      key: 'rank',
      width: 48,
      render: (_, __, index) => <span className={styles.rank}>{index + 1}</span>,
    },
    {
      title: 'Step',
      key: 'step',
      render: (_, row) => (
        <div className={styles.slowestName}>
          <span>{row.step.name}</span>
          <small>{row.job.name}</small>
        </div>
      ),
    },
    {
      title: '结论',
      key: 'conclusion',
      width: 105,
      render: (_, row) => <ConclusionTag record={row.step} />,
    },
    {
      title: '耗时',
      key: 'duration',
      width: 145,
      render: (_, row) => <DurationCell seconds={row.step.durationSeconds} />,
    },
  ];

  const allVisibleExpandableKeys = filteredJobs
    .filter(({ job }) => job.steps.length > 0)
    .map(({ job }) => job.jobIndex);

  return (
    <div className={styles.container}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>GITHUB ACTIONS RUN TIMING</span>
        <Typography.Paragraph>
          粘贴单次 workflow run 的 jobs API JSON，查看 job 与 step 的起止时间、耗时、结论和失败位置。
          仅在浏览器分析已导出的数据，不调用 GitHub API，也不解析 YAML 或日志。
        </Typography.Paragraph>
      </div>

      <Card
        title="1. Jobs JSON 输入"
        extra={
          <Space wrap>
            <Button
              icon={<UploadOutlined />}
              loading={reading}
              onClick={() => fileInputRef.current?.click()}
            >
              打开 .json 文件
            </Button>
            <Button icon={<ReloadOutlined />} onClick={resetSample}>载入示例</Button>
          </Space>
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className={styles.hiddenInput}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            if (selected) void readFile(selected);
          }}
        />
        <Input.TextArea
          id="actions-jobs-input"
          aria-label="GitHub Actions jobs API JSON"
          value={input}
          onChange={(event) => changeInput(event.target.value)}
          autoSize={{ minRows: 10, maxRows: 22 }}
          className={styles.editor}
          spellCheck={false}
          placeholder={'可粘贴 {"jobs": [...]} 或 jobs 数组'}
        />
        <div className={styles.inputMeta}>
          <span>{fileName ? `已读取：${fileName}` : '直接粘贴后立即解析'}</span>
          <span>{input.length.toLocaleString()} 个字符</span>
        </div>
      </Card>

      {!input.trim() ? (
        <Alert type="info" showIcon message="等待 jobs JSON" description="粘贴内容或打开本地 .json 文件后，这里会生成耗时摘要。" />
      ) : null}
      {parsed && !parsed.ok ? (
        <Alert type="error" showIcon message="无法分析该 jobs 数据" description={parsed.error} />
      ) : null}

      {report ? (
        <>
          <div className={styles.metricGrid}>
            <Card size="small" className={styles.metricCard}>
              <span className={styles.metricLabel}>Job 总数</span>
              <div className={styles.metricValue}>
                <strong>{report.summary.jobs}</strong>
                <span>成功 {report.summary.successfulJobs} · 失败 {report.summary.failedJobs} · 跳过 {report.summary.skippedJobs}</span>
              </div>
            </Card>
            <Card size="small" className={styles.metricCard}>
              <span className={styles.metricLabel}>Step 总数</span>
              <div className={styles.metricValue}>
                <strong>{report.summary.steps}</strong>
                <span className={report.summary.failedSteps > 0 ? styles.failureText : undefined}>
                  失败 {report.summary.failedSteps} 个
                </span>
              </div>
            </Card>
            <Card size="small" className={styles.metricCard}>
              <span className={styles.metricLabel}>Job 耗时合计</span>
              <div className={styles.metricValue}>
                <strong className={styles.durationMetric}>
                  {formatDuration(report.summary.totalJobDurationSeconds)}
                </strong>
                <span>{report.summary.knownJobDurations}/{report.summary.jobs} 个 job 可计算；非关键路径</span>
              </div>
            </Card>
            <Card size="small" className={styles.metricCard}>
              <span className={styles.metricLabel}>失败位置</span>
              <div className={styles.metricValue}>
                <strong>{failedLocationCount}</strong>
                <span>个 job 含失败 step 或 Job 级失败</span>
              </div>
            </Card>
          </div>

          <Card
            title="2. 最慢 Steps 排行"
            extra={<Tag>当前筛选 · 前 {TOP_STEPS_LIMIT} 条</Tag>}
          >
            <Table<StepWithJob>
              rowKey={(row) => `${row.job.jobIndex}:${row.step.stepIndex}`}
              size="small"
              columns={slowestColumns}
              dataSource={slowestSteps}
              pagination={false}
              scroll={{ x: 620 }}
              locale={{ emptyText: <Empty description="当前结果没有完整起止时间的 step" /> }}
            />
          </Card>

          <Card
            title="3. Jobs 与 Steps 明细"
            extra={
              <Space wrap>
                <Typography.Text type="secondary">
                  当前 {filteredJobs.length} 个 job / {visibleSteps.length} 个 step
                </Typography.Text>
                <Button
                  size="small"
                  onClick={() => setExpandedJobKeys(
                    expandedJobKeys.length === allVisibleExpandableKeys.length
                      ? []
                      : allVisibleExpandableKeys,
                  )}
                >
                  {expandedJobKeys.length === allVisibleExpandableKeys.length && allVisibleExpandableKeys.length > 0
                    ? '全部收起'
                    : '全部展开'}
                </Button>
              </Space>
            }
          >
            <div className={styles.toolbar}>
              <div className={styles.searchControl}>
                <label htmlFor="timing-name-filter">搜索 Job / Step 名称</label>
                <Input
                  id="timing-name-filter"
                  allowClear
                  prefix={<SearchOutlined />}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="例如 test、build 或 step 编号"
                />
              </div>
              <div className={styles.conclusionControl}>
                <label htmlFor="timing-conclusion-filter">结论筛选</label>
                <Select
                  id="timing-conclusion-filter"
                  value={conclusion}
                  onChange={setConclusion}
                  options={conclusionOptions}
                />
              </div>
              <Button onClick={resetFilters}>重置筛选</Button>
            </div>

            <Table<JobTiming>
              rowKey={(job) => job.jobIndex}
              columns={jobColumns}
              dataSource={filteredJobs.map(({ job }) => job)}
              pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 个 job` }}
              scroll={{ x: 900 }}
              expandable={{
                expandedRowKeys: expandedJobKeys,
                onExpandedRowsChange: (keys) => setExpandedJobKeys([...keys]),
                expandedRowRender: (job) => {
                  const visible = filteredJobs.find((item) => item.job.jobIndex === job.jobIndex)?.steps ?? [];
                  if (visible.length === 0) {
                    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前筛选下没有可见 step；Job 本身仍保留" />;
                  }
                  return (
                    <div className={styles.stepDetails}>
                      <Table<StepTiming>
                        rowKey={(step) => step.stepIndex}
                        size="small"
                        columns={stepColumns}
                        dataSource={visible}
                        pagination={false}
                        scroll={{ x: 760 }}
                      />
                    </div>
                  );
                },
              }}
              locale={{ emptyText: <Empty description="没有符合当前名称和结论条件的 job / step" /> }}
              rowClassName={(job) => getFailureLocation(job) !== '—' ? styles.failedRow ?? '' : ''}
            />
          </Card>

          <Card title="4. 复制或导出当前结果" size="small">
            <div className={styles.exportBar}>
              <span>
                CSV 每个可见 step 一行，无可见 step 的 job 保留一行；JSON 含筛选条件、汇总、失败位置和原始时间。
                缺失的持续时间显示为“未知”，不会按 0 计算。
              </span>
              <Space wrap>
                <Button icon={<CopyOutlined />} onClick={() => void copyResult('csv')}>复制 CSV</Button>
                <Button icon={<DownloadOutlined />} onClick={() => downloadResult('csv')}>下载 CSV</Button>
                <Button icon={<CopyOutlined />} onClick={() => void copyResult('json')}>复制 JSON</Button>
                <Button icon={<DownloadOutlined />} onClick={() => downloadResult('json')}>下载 JSON</Button>
              </Space>
            </div>
          </Card>

          <Alert
            type="success"
            showIcon
            icon={<CheckCircleOutlined />}
            message="所有解析与计算均在当前浏览器完成"
            description="耗时由 Date.parse 计算；只有开始和结束时间都有效且结束不早于开始时才显示。Job 耗时合计是各 job 的算术和，不代表整个 run 的墙钟时长。"
          />
        </>
      ) : null}
    </div>
  );
};

export default GithubActionsRunTiming;
