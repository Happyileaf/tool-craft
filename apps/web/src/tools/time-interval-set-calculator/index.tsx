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
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_GROUP_A, DEFAULT_GROUP_B } from './constants';
import { getToolMessages } from './i18n';
import {
  calculateIntervalSets,
  durationMs,
  formatDuration,
  type OperationKey,
} from './utils/intervals';
import {
  formatUtcIso,
  parseIntervalInputs,
  type GroupId,
  type TimeInterval,
} from './utils/parser';
import { ALL_OPERATION_KEYS, intervalsToCsv, intervalsToJson } from './utils/exporters';
import styles from './index.module.css';

type OperationView = OperationKey | 'all';

/**
 * 两组时间区间的集合运算工具。所有输入在浏览器本地解析，区间统一为半开
 * [start,end)，结果按 UTC ISO 输出，并支持复制 JSON 与下载 CSV。
 */
const TimeIntervalSetCalculator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const sampleA = defaultInput ?? DEFAULT_GROUP_A;
  const [textA, setTextA] = React.useState(sampleA);
  const [textB, setTextB] = React.useState(DEFAULT_GROUP_B);
  const [operationView, setOperationView] = React.useState<OperationView>('all');
  const [messageApi, contextHolder] = message.useMessage();

  const parsed = React.useMemo(() => parseIntervalInputs(textA, textB), [textA, textB]);
  const result = React.useMemo(
    () => calculateIntervalSets(parsed.A.intervals, parsed.B.intervals),
    [parsed],
  );

  const operations =
    operationView === 'all' ? ALL_OPERATION_KEYS : [operationView];
  const errors = [...parsed.A.errors, ...parsed.B.errors];
  const hasValidInput = result.overallStart !== null && result.overallEnd !== null;

  const columns: ColumnsType<TimeInterval> = [
    {
      title: text.columns.start,
      key: 'start',
      render: (_, interval) => <span className={styles.timeCell}>{formatUtcIso(interval.start)}</span>,
    },
    {
      title: text.columns.end,
      key: 'end',
      render: (_, interval) => <span className={styles.timeCell}>{formatUtcIso(interval.end)}</span>,
    },
    {
      title: text.columns.duration,
      key: 'duration',
      width: 180,
      render: (_, interval) => (
        <span className={styles.durationCell}>{formatDuration(interval.end - interval.start)}</span>
      ),
    },
  ];

  const updateGroup = (group: GroupId, value: string) => {
    if (group === 'A') {
      setTextA(value);
    } else {
      setTextB(value);
    }
  };

  const loadSample = (group: GroupId) => {
    updateGroup(group, group === 'A' ? sampleA : DEFAULT_GROUP_B);
  };

  const copyJson = async () => {
    try {
      await copyToClipboard(intervalsToJson(result, operations));
      messageApi.success(text.copySuccess);
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const downloadCsv = () => {
    const blob = new Blob([intervalsToCsv(result, operations)], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `time-interval-${operationView}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    messageApi.success(text.exportSuccess);
  };

  const stats = [
    {
      label: text.stats.validA,
      value: parsed.A.intervals.length,
      meta:
        parsed.A.errors.length > 0
          ? text.stats.invalid(parsed.A.errors.length)
          : text.stats.intervals(parsed.A.nonEmptyLines),
    },
    {
      label: text.stats.validB,
      value: parsed.B.intervals.length,
      meta:
        parsed.B.errors.length > 0
          ? text.stats.invalid(parsed.B.errors.length)
          : text.stats.intervals(parsed.B.nonEmptyLines),
    },
    {
      label: text.stats.normalizedA,
      value: result.aUnion.length,
      meta: text.stats.duration(formatDuration(durationMs(result.aUnion))),
    },
    {
      label: text.stats.normalizedB,
      value: result.bUnion.length,
      meta: text.stats.duration(formatDuration(durationMs(result.bUnion))),
    },
    {
      label: text.stats.coverage,
      value: result.allUnion.length,
      meta: text.stats.duration(formatDuration(durationMs(result.allUnion))),
    },
    {
      label: text.stats.gaps,
      value: result.gaps.length,
      meta: text.stats.duration(formatDuration(durationMs(result.gaps))),
    },
  ];

  const renderGroup = (group: GroupId, value: string) => {
    const groupResult = parsed[group];
    return (
      <Card
        key={group}
        type="inner"
        size="small"
        className={styles.groupCard}
        title={text.groupTitle(group)}
        extra={
          <Space size={4}>
            <Button
              type="text"
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => loadSample(group)}
            >
              {text.loadSample}
            </Button>
            <Button
              type="text"
              size="small"
              icon={<ClearOutlined />}
              onClick={() => updateGroup(group, '')}
            >
              {text.clear}
            </Button>
          </Space>
        }
      >
        <div className={styles.inputStack}>
          <Input.TextArea
            value={value}
            onChange={(event) => updateGroup(group, event.target.value)}
            placeholder={text.inputPlaceholder}
            autoSize={{ minRows: 7, maxRows: 16 }}
            status={groupResult.errors.length > 0 ? 'warning' : undefined}
            aria-label={text.groupTitle(group)}
          />
          <div className={styles.inputHint}>{text.lineHint}</div>
          {groupResult.errors.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={text.errorsTitle(groupResult.errors.length)}
              description={
                <ul className={styles.errorList}>
                  {groupResult.errors.map((error) => (
                    <li key={`${error.line}-${error.code}`}>
                      {text.errorItem(error.group, error.line, text.errors[error.code])}
                    </li>
                  ))}
                </ul>
              }
            />
          ) : null}
        </div>
      </Card>
    );
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <Alert type="info" showIcon message={text.intro} description={text.privacy} />

      <Card>
        <div className={styles.inputGrid}>
          {renderGroup('A', textA)}
          {renderGroup('B', textB)}
        </div>
      </Card>

      {!hasValidInput ? (
        <Alert type="warning" showIcon message={text.noValidInput} />
      ) : null}

      <Card>
        <div className={styles.statsGrid}>
          {stats.map((stat) => (
            <div key={stat.label} className={styles.statCard}>
              <div className={styles.statLabel}>{stat.label}</div>
              <div className={styles.statValue}>{stat.value}</div>
              <div className={styles.statMeta}>{stat.meta}</div>
            </div>
          ))}
        </div>
        {result.overallStart !== null && result.overallEnd !== null ? (
          <div className={styles.overallRange}>
            {text.overallRange(
              formatUtcIso(result.overallStart),
              formatUtcIso(result.overallEnd),
            )}
          </div>
        ) : null}
      </Card>

      <Card
        title={text.resultsTitle}
        extra={
          <Space wrap>
            <Select<OperationView>
              value={operationView}
              onChange={setOperationView}
              style={{ minWidth: 230 }}
              aria-label={text.operationLabel}
              options={[
                { value: 'all', label: text.allOperations },
                ...ALL_OPERATION_KEYS.map((key) => ({
                  value: key,
                  label: text.operations[key],
                })),
              ]}
            />
            <Button icon={<CopyOutlined />} onClick={copyJson} disabled={!hasValidInput}>
              {text.copyJson}
            </Button>
            <Button icon={<DownloadOutlined />} onClick={downloadCsv} disabled={!hasValidInput}>
              {text.downloadCsv}
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          {operations.map((operation) => {
            const intervals = result[operation];
            const isGapWithoutGaps =
              operation === 'gaps' && intervals.length === 0 && hasValidInput;
            return (
              <Card
                key={operation}
                type="inner"
                size="small"
                title={text.operations[operation]}
                extra={
                  <div className={styles.resultHeader}>
                    <span className={styles.resultSummary}>
                      <Tag>{text.resultCount(intervals.length)}</Tag>
                      {text.resultDuration(formatDuration(durationMs(intervals)))}
                    </span>
                  </div>
                }
              >
                {intervals.length === 0 ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={isGapWithoutGaps ? text.noGaps : text.noResult}
                  />
                ) : (
                  <Table<TimeInterval>
                    rowKey={(interval) => `${interval.start}-${interval.end}`}
                    columns={columns}
                    dataSource={intervals}
                    pagination={{ pageSize: 8, hideOnSinglePage: true, size: 'small' }}
                    size="small"
                    scroll={{ x: 620 }}
                  />
                )}
              </Card>
            );
          })}
        </Space>
      </Card>
    </div>
  );
};

export default TimeIntervalSetCalculator;
