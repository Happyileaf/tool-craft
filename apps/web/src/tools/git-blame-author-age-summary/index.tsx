'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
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
  FileSearchOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_ANALYSIS_DATE,
  INPUT_LIMITS,
  SAMPLE_BLAME,
} from './constants';
import { getToolMessages } from './i18n';
import { aggregateBlame } from './utils/aggregate';
import { authorsToCsv, commitsToCsv } from './utils/csv';
import { parseBlame } from './utils/parser';
import type { AuthorSummary, CommitSummary } from './utils/types';
import styles from './index.module.css';

function formatEpoch(value: number | null, locale: string): string {
  if (value === null) return '—';
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)} UTC`;
}

function localDateValue(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export default function GitBlameAuthorAgeSummary({
  defaultInput,
}: ToolComponentProps) {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const locale = language === 'zh' ? 'zh-CN' : 'en-US';
  const [input, setInput] = useState(defaultInput ?? SAMPLE_BLAME);
  const [analysisDate, setAnalysisDate] = useState(DEFAULT_ANALYSIS_DATE);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const parseResult = useMemo(() => parseBlame(input), [input]);
  const analysis = useMemo(
    () =>
      aggregateBlame(parseResult, {
        referenceDate: analysisDate,
        nowMs: nowMs ?? 0,
      }),
    [parseResult, analysisDate, nowMs],
  );

  const copyCsv = async (kind: 'authors' | 'commits') => {
    if (analysis.totalLines === 0) return;
    const csv = kind === 'authors'
      ? authorsToCsv(analysis.authors)
      : commitsToCsv(analysis.commits);
    try {
      await copyToClipboard(csv);
      messageApi.success(text.copySuccess);
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const commitColumns: ColumnsType<CommitSummary> = [
    {
      title: text.commit,
      dataIndex: 'sha',
      width: 150,
      render: (sha: string, commit) => (
        <Space size={4} wrap>
          <code className={styles.mono} title={sha}>{commit.shortSha}</code>
          {commit.boundary ? <Tag>{text.boundary}</Tag> : null}
        </Space>
      ),
    },
    {
      title: text.summaryColumn,
      dataIndex: 'summary',
      ellipsis: true,
      render: (summary: string | null) => summary ?? '—',
    },
    {
      title: text.authorTime,
      dataIndex: 'authorTime',
      width: 215,
      render: (time: number | null, commit) => (
        <span className={styles.mono}>
          {formatEpoch(time, locale)}
          {commit.authorTz ? ` (${commit.authorTz})` : ''}
        </span>
      ),
    },
    {
      title: text.lines,
      dataIndex: 'lineCount',
      width: 80,
      align: 'right',
    },
    {
      title: text.ageDays,
      dataIndex: 'ageDays',
      width: 100,
      align: 'right',
      render: (days: number | null) => days ?? '—',
    },
    {
      title: text.bucket,
      dataIndex: 'bucketId',
      width: 120,
      render: (bucketId: CommitSummary['bucketId']) =>
        text.ageBuckets[bucketId].label,
    },
  ];

  const authorColumns: ColumnsType<AuthorSummary> = [
    {
      title: text.author,
      key: 'author',
      width: 190,
      render: (_, author) => author.name ?? text.unknownAuthor,
    },
    {
      title: text.email,
      dataIndex: 'email',
      width: 230,
      ellipsis: true,
      render: (email: string | null) => (
        <code className={styles.mono}>{email ?? '—'}</code>
      ),
    },
    {
      title: text.lines,
      dataIndex: 'lineCount',
      width: 90,
      align: 'right',
      sorter: (a, b) => a.lineCount - b.lineCount,
      defaultSortOrder: 'descend',
    },
    {
      title: text.share,
      dataIndex: 'percent',
      width: 100,
      align: 'right',
      render: (percent: number) => `${percent.toFixed(2)}%`,
    },
    {
      title: text.commitCountColumn,
      dataIndex: 'commitCount',
      width: 90,
      align: 'right',
    },
    {
      title: text.firstAuthorTime,
      dataIndex: 'firstAuthorTime',
      width: 205,
      render: (time: number | null) => (
        <span className={styles.mono}>{formatEpoch(time, locale)}</span>
      ),
    },
    {
      title: text.lastAuthorTime,
      dataIndex: 'lastAuthorTime',
      width: 205,
      render: (time: number | null) => (
        <span className={styles.mono}>{formatEpoch(time, locale)}</span>
      ),
    },
  ];

  const filenamePreview = analysis.filenames.slice(0, 3);
  const filenameRemaining = analysis.filenames.length - filenamePreview.length;
  const inputTooLarge = parseResult.status === 'too-large';

  return (
    <div className={styles.container}>
      {contextHolder}
      <Tag color="green" className={styles.localTag}>{text.pureLocal}</Tag>
      <Typography.Paragraph type="secondary" className={styles.intro}>
        {text.intro}
      </Typography.Paragraph>

      <Card
        size="small"
        title={text.inputTitle}
        extra={
          <span className={styles.hint}>
            {text.inputExtra(
              input.length,
              INPUT_LIMITS.maxCharacters,
              INPUT_LIMITS.maxLines,
            )}
          </span>
        }
      >
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <div className={styles.inputActions}>
            <Button icon={<FileSearchOutlined />} onClick={() => setInput(SAMPLE_BLAME)}>
              {text.loadSample}
            </Button>
            <Button
              icon={<ClearOutlined />}
              disabled={input === ''}
              onClick={() => setInput('')}
            >
              {text.clear}
            </Button>
          </div>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={text.placeholder}
            aria-label={text.inputTitle}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 8, maxRows: 20 }}
            className={styles.editor}
          />
          <Typography.Text type="secondary" className={styles.hint}>
            {text.inputHint}
          </Typography.Text>
          <div className={styles.dateBar}>
            <label htmlFor="blame-analysis-date" className={styles.dateLabel}>
              {text.analysisDate}
            </label>
            <Input
              id="blame-analysis-date"
              type="date"
              value={analysisDate}
              onChange={(event) => setAnalysisDate(event.target.value)}
              placeholder={text.analysisDatePlaceholder}
              className={styles.dateInput}
            />
            <Button size="small" onClick={() => setAnalysisDate(localDateValue())}>
              {text.today}
            </Button>
            <Button
              size="small"
              onClick={() => {
                setAnalysisDate('');
                setNowMs(Date.now());
              }}
            >
              {text.useNow}
            </Button>
            <Typography.Text type="secondary" className={styles.hint}>
              {text.dateHint(nowMs === null ? '—' : analysis.referenceDate)}
            </Typography.Text>
          </div>
        </Space>
      </Card>

      {analysis.invalidReferenceDate ? (
        <Alert type="warning" showIcon message={text.invalidDate} />
      ) : null}
      {inputTooLarge ? (
        <Alert
          type="error"
          showIcon
          message={text.tooLargeTitle}
          description={
            parseResult.error === 'too-many-lines'
              ? text.tooLargeLines(INPUT_LIMITS.maxLines)
              : text.tooLargeCharacters(INPUT_LIMITS.maxCharacters)
          }
        />
      ) : null}
      {parseResult.status === 'invalid' ? (
        <Alert
          type="error"
          showIcon
          message={text.invalidTitle}
          description={text.invalidDescription}
        />
      ) : null}
      {parseResult.status === 'empty' ? (
        <Alert
          type="info"
          showIcon
          message={text.emptyTitle}
          description={text.emptyDescription}
        />
      ) : null}
      {parseResult.status === 'ok' && analysis.totalLines === 0 ? (
        <Alert
          type="warning"
          showIcon
          message={text.noLinesTitle}
          description={text.noLinesDescription}
        />
      ) : null}

      {analysis.totalLines > 0 && nowMs !== null ? (
        <>
          <Card size="small" title={text.summaryTitle}>
            <div className={styles.metricGrid}>
              <div className={styles.metricCard}>
                <span>{text.totalLines}</span>
                <strong>{analysis.totalLines.toLocaleString(locale)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>{text.authorCount}</span>
                <strong>{analysis.authorCount.toLocaleString(locale)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>{text.commitCount}</span>
                <strong>{analysis.commitCount.toLocaleString(locale)}</strong>
              </div>
              <div className={styles.metricCard}>
                <span>{text.unknownAgeLines}</span>
                <strong>{analysis.unknownAgeLines.toLocaleString(locale)}</strong>
              </div>
            </div>
            <div className={styles.summaryMeta}>
              <Typography.Text type="secondary">
                {analysis.firstAuthorTime !== null && analysis.lastAuthorTime !== null
                  ? text.knownTimeRange(
                      formatEpoch(analysis.firstAuthorTime, locale),
                      formatEpoch(analysis.lastAuthorTime, locale),
                    )
                  : text.noKnownTime}
              </Typography.Text>
              {filenamePreview.length > 0 ? (
                <Typography.Text type="secondary" className={styles.mono}>
                  {text.fileNames(
                    `${filenamePreview.join(', ')}${filenameRemaining > 0 ? `, +${filenameRemaining}` : ''}`,
                  )}
                </Typography.Text>
              ) : null}
            </div>
          </Card>

          <Card size="small" title={text.ageTitle}>
            <Typography.Paragraph type="secondary" className={styles.ageIntro}>
              {text.ageDescription}
            </Typography.Paragraph>
            <Table
              rowKey="id"
              size="small"
              dataSource={analysis.ageBuckets}
              pagination={false}
              scroll={{ x: 620 }}
              columns={[
                {
                  title: text.ageBucket,
                  dataIndex: 'id',
                  width: 150,
                  render: (id: CommitSummary['bucketId']) =>
                    text.ageBuckets[id].label,
                },
                {
                  title: text.ageRange,
                  dataIndex: 'id',
                  width: 220,
                  render: (id: CommitSummary['bucketId']) => text.ageBuckets[id].range,
                },
                { title: text.lines, dataIndex: 'lineCount', width: 100, align: 'right' },
                { title: text.share, dataIndex: 'percent', width: 110, align: 'right',
                  render: (percent: number) => `${percent.toFixed(2)}%` },
                { title: text.commits, dataIndex: 'commitCount', width: 100, align: 'right' },
              ]}
            />
          </Card>

          <Card
            size="small"
            title={text.authorsTitle}
            extra={
              <Space wrap>
                <Button size="small" icon={<CopyOutlined />} onClick={() => void copyCsv('authors')}>
                  {text.copyAuthorCsv}
                </Button>
                <Button size="small" icon={<CopyOutlined />} onClick={() => void copyCsv('commits')}>
                  {text.copyCommitCsv}
                </Button>
              </Space>
            }
          >
            <Table<AuthorSummary>
              rowKey="key"
              size="small"
              columns={authorColumns}
              dataSource={analysis.authors}
              scroll={{ x: 1120 }}
              pagination={{
                pageSize: INPUT_LIMITS.authorPageSize,
                showSizeChanger: false,
                showTotal: (count) => text.pageTotal(count),
              }}
              expandable={{
                rowExpandable: (author) => author.commits.length > 0,
                expandedRowRender: (author) => (
                  <div className={styles.commitDetails}>
                    <Typography.Text strong>
                      {text.authorDetails(author.commitCount)}
                    </Typography.Text>
                    <Table<CommitSummary>
                      rowKey="sha"
                      size="small"
                      columns={commitColumns}
                      dataSource={author.commits}
                      scroll={{ x: 850 }}
                      pagination={{
                        pageSize: INPUT_LIMITS.commitPageSize,
                        showSizeChanger: false,
                        showTotal: (count) => text.pageTotal(count),
                      }}
                      locale={{ emptyText: <Empty description={text.noCommits} /> }}
                    />
                  </div>
                ),
              }}
            />
          </Card>
        </>
      ) : null}

      {parseResult.warnings.length > 0 ? (
        <Card
          size="small"
          title={text.warningsTitle}
          extra={<Tag color="orange">{text.warningCount(parseResult.totalWarnings)}</Tag>}
        >
          <div className={styles.warningList}>
            {parseResult.warnings.map((warning, index) => {
              const fields = warning.fields.map(
                (field) => text.fieldNames[field] ?? field,
              );
              return (
                <div
                  className={styles.warningRow}
                  key={`${warning.line}-${warning.code}-${index}`}
                >
                  <Tag color="orange">{text.warningLine(warning.line)}</Tag>
                  {warning.commit ? (
                    <code className={styles.mono}>{text.warningCommit(warning.commit)}</code>
                  ) : null}
                  <span>{text.warningMessages[warning.code](fields)}</span>
                </div>
              );
            })}
          </div>
          {parseResult.warningsTruncated ? (
            <Typography.Text type="secondary" className={styles.moreWarnings}>
              {text.moreWarnings(parseResult.warnings.length, parseResult.totalWarnings)}
            </Typography.Text>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
