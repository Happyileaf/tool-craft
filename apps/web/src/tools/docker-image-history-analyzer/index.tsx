'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  CSV_FILE_NAME,
  DEFAULT_SAMPLE_INPUT,
  DOCKER_HISTORY_COMMAND,
  INPUT_ROWS,
  JSON_FILE_NAME,
  SORT_OPTIONS,
  TABLE_PAGE_SIZE,
} from './constants';
import { analysisToJson, recordsToCsv } from './utils/exporters';
import {
  filterAndSortRecords,
  formatBytes,
  formatPercent,
  getSizeRankMap,
  parseDockerHistory,
  summarizeHistory,
  type CategoryStat,
  type HistoryRecord,
  type ParseIssue,
} from './utils/dockerHistory';
import styles from './index.module.css';

function downloadText(content: string, filename: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function issueLocation(issue: Pick<ParseIssue, 'line' | 'arrayIndex'>): string {
  if (issue.arrayIndex !== null) return `数组第 ${issue.arrayIndex + 1} 项`;
  if (issue.line !== null) return `第 ${issue.line} 行`;
  return '输入';
}

function displayCreatedAt(record: HistoryRecord): string {
  if (record.createdAt) return record.createdAt;
  if (record.created) {
    const seconds = Number(record.created);
    if (/^\d+(?:\.\d+)?$/.test(record.created) && Number.isFinite(seconds)) {
      const millis = record.created.length > 12 ? seconds : seconds * 1000;
      const date = new Date(millis);
      if (!Number.isNaN(date.getTime())) return date.toISOString();
    }
    return record.created;
  }
  return '—';
}

const DockerImageHistoryAnalyzer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [query, setQuery] = React.useState('');
  const [nonzeroOnly, setNonzeroOnly] = React.useState(false);
  const [sort, setSort] = React.useState<'sizeDesc' | 'sizeAsc' | 'original' | 'createdAtDesc' | 'createdAtAsc'>('sizeDesc');

  const analysis = React.useMemo(() => {
    const parse = parseDockerHistory(input);
    return { parse, summary: summarizeHistory(parse.records) };
  }, [input]);

  const visibleRecords = React.useMemo(
    () => filterAndSortRecords(analysis.parse.records, { query, nonzeroOnly, sort }),
    [analysis.parse.records, query, nonzeroOnly, sort],
  );
  const rankMap = React.useMemo(
    () => getSizeRankMap(analysis.parse.records),
    [analysis.parse.records],
  );

  const hasRecords = analysis.parse.records.length > 0;
  const hasFilters = query.trim() !== '' || nonzeroOnly || sort !== 'sizeDesc';
  const unknownTotal = analysis.summary.unknownSizeCount;

  const handleCopy = async (text: string, label: string) => {
    if (!text) return;
    try {
      await copyToClipboard(text);
      message.success(`${label}已复制`);
    } catch {
      message.error('复制失败，请手动选择文本复制');
    }
  };

  const handleCsvExport = () => {
    if (!visibleRecords.length) return;
    const csv = recordsToCsv(visibleRecords, analysis.summary.totalBytes);
    downloadText(`\uFEFF${csv}`, CSV_FILE_NAME, 'text/csv;charset=utf-8');
    message.success(`已导出当前筛选与排序后的 ${visibleRecords.length} 条记录`);
  };

  const handleJsonExport = () => {
    if (!hasRecords) return;
    downloadText(
      analysisToJson(analysis, { query, nonzeroOnly, sort }),
      JSON_FILE_NAME,
      'application/json;charset=utf-8',
    );
    message.success('已导出完整分析 JSON（含全部记录、分类、统计与诊断）');
  };

  const resetFilters = () => {
    setQuery('');
    setNonzeroOnly(false);
    setSort('sizeDesc');
  };

  const expandedRowRender = (record: HistoryRecord) => (
    <div className={styles.expandedContent}>
      <div className={styles.expandedSection}>
        <div className={styles.expandedHeading}>
          <span>完整 CreatedBy</span>
          <Button
            size="small"
            icon={<CopyOutlined />}
            disabled={!record.createdBy}
            onClick={() => void handleCopy(record.createdBy, '完整 CreatedBy')}
          >
            复制
          </Button>
        </div>
        <pre className={styles.fullCommand}>{record.createdBy || '（空字符串）'}</pre>
      </div>
      <dl className={styles.detailGrid}>
        <div>
          <dt>ID</dt>
          <dd className={styles.mono}>{record.id || '—'}</dd>
        </div>
        <div>
          <dt>CreatedAt</dt>
          <dd>{record.createdAt || '—'}</dd>
        </div>
        <div>
          <dt>Created（原始值）</dt>
          <dd>{record.created || '—'}</dd>
        </div>
        <div>
          <dt>Size 原始值 / 解析值</dt>
          <dd>{record.sizeRaw || '—'} / {formatBytes(record.sizeBytes)}</dd>
        </div>
        <div>
          <dt>Tags</dt>
          <dd>{record.tags.length ? record.tags.join(', ') : '—'}</dd>
        </div>
        <div>
          <dt>Comment</dt>
          <dd>{record.comment || '—'}</dd>
        </div>
        <div>
          <dt>输入位置</dt>
          <dd>{issueLocation(record)}</dd>
        </div>
        {record.sizeError ? (
          <div className={styles.sizeError}>
            <dt>Size 问题</dt>
            <dd>{record.sizeError}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );

  const columns: ColumnsType<HistoryRecord> = [
    {
      title: '大小排名',
      key: 'rank',
      width: 92,
      render: (_, record) => {
        const rank = rankMap.get(record.key);
        return rank ? <span className={styles.rank}>#{rank}</span> : '—';
      },
    },
    {
      title: 'CreatedBy（点击行展开完整内容）',
      dataIndex: 'createdBy',
      width: 390,
      render: (createdBy: string, record) => (
        <div className={styles.commandCell}>
          <span className={createdBy ? styles.commandText : styles.emptyValue}>
            {createdBy || '（空 CreatedBy）'}
          </span>
          {createdBy ? (
            <Tooltip title="复制完整 CreatedBy">
              <Button
                type="text"
                size="small"
                aria-label="复制完整 CreatedBy"
                icon={<CopyOutlined />}
                onClick={(event) => {
                  event.stopPropagation();
                  void handleCopy(createdBy, '完整 CreatedBy');
                }}
              />
            </Tooltip>
          ) : null}
          {record.sizeError ? <Tag color="orange">Size 未计入</Tag> : null}
        </div>
      ),
    },
    {
      title: '指令分类',
      dataIndex: 'category',
      width: 158,
      render: (category: HistoryRecord['category']) => (
        <Tag color={CATEGORY_COLORS[category]}>{CATEGORY_LABELS[category]}</Tag>
      ),
    },
    {
      title: 'Size',
      dataIndex: 'sizeBytes',
      width: 126,
      render: (sizeBytes: number | null, record) => (
        <Tooltip title={record.sizeError ?? `原始值：${record.sizeRaw || '未提供'}`}>
          <span className={styles.sizeValue}>{formatBytes(sizeBytes)}</span>
          {record.sizeRaw && record.sizeRaw !== formatBytes(sizeBytes) ? (
            <span className={styles.rawSize}>{record.sizeRaw}</span>
          ) : null}
        </Tooltip>
      ),
    },
    {
      title: '占总 Size',
      key: 'share',
      width: 106,
      render: (_, record) =>
        record.sizeBytes !== null && analysis.summary.totalBytes > 0
          ? formatPercent(record.sizeBytes / analysis.summary.totalBytes)
          : '—',
    },
    {
      title: 'ID',
      dataIndex: 'id',
      width: 160,
      render: (id: string) =>
        id ? (
          <Tooltip title={id}>
            <span className={styles.idText}>{id}</span>
          </Tooltip>
        ) : (
          <span className={styles.emptyValue}>—</span>
        ),
    },
    {
      title: 'CreatedAt',
      key: 'createdAt',
      width: 205,
      render: (_, record) => (
        <Tooltip title={record.createdAt || record.created}>
          <span className={styles.timeText}>{displayCreatedAt(record)}</span>
        </Tooltip>
      ),
    },
    {
      title: 'Tags',
      dataIndex: 'tags',
      width: 170,
      render: (tags: string[]) =>
        tags.length ? (
          <Tooltip title={tags.join(', ')}>
            <span className={styles.tagsCell}>
              {tags.slice(0, 2).map((tag) => (
                <Tag key={tag}>{tag}</Tag>
              ))}
              {tags.length > 2 ? <Tag>+{tags.length - 2}</Tag> : null}
            </span>
          </Tooltip>
        ) : (
          <span className={styles.emptyValue}>—</span>
        ),
    },
    {
      title: '位置',
      key: 'location',
      width: 94,
      render: (_, record) =>
        record.arrayIndex !== null ? `#${record.arrayIndex + 1}` : `L${record.line ?? '—'}`,
    },
  ];

  const categoryColumns: ColumnsType<CategoryStat> = [
    {
      title: '指令分类',
      dataIndex: 'category',
      render: (category: CategoryStat['category']) => (
        <Tag color={CATEGORY_COLORS[category]}>{CATEGORY_LABELS[category]}</Tag>
      ),
    },
    { title: '记录数', dataIndex: 'count', width: 90 },
    {
      title: 'Size 合计',
      dataIndex: 'sizeBytes',
      width: 125,
      render: (bytes: number) => formatBytes(bytes),
    },
    {
      title: '占总 Size',
      dataIndex: 'share',
      width: 105,
      render: (share: number) => formatPercent(share),
    },
    {
      title: 'Size 未知',
      dataIndex: 'unknownSizeCount',
      width: 95,
      render: (count: number) => (count ? <Tag color="orange">{count} 条</Tag> : '0'),
    },
  ];

  const tableEmpty = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        hasRecords
          ? '没有符合搜索和筛选条件的历史层'
          : analysis.parse.errorCount > 0
            ? '没有可展示的有效记录，请根据上方错误修正输入'
            : '暂无历史记录，请粘贴 docker history 输出'
      }
    />
  );

  return (
    <div className={styles.container}>
      <Card
        title="Docker 镜像历史层分析"
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>
              载入示例
            </Button>
            <Button
              icon={<ClearOutlined />}
              disabled={!input}
              onClick={() => {
                setInput('');
                resetFilters();
              }}
            >
              清空
            </Button>
          </Space>
        }
      >
        <div className={styles.commandBar}>
          <code className={styles.command}>{DOCKER_HISTORY_COMMAND}</code>
          <Button
            size="small"
            icon={<CopyOutlined />}
            onClick={() => void handleCopy(DOCKER_HISTORY_COMMAND, '命令')}
          >
            复制命令
          </Button>
        </div>
        <Input.TextArea
          className={styles.editor}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={INPUT_ROWS}
          placeholder={"在此粘贴逐行 JSON，例如：\n{\"CreatedBy\":\"RUN ...\",\"Size\":\"1.23MB\"}\n也支持完整的 JSON 数组。"}
          spellCheck={false}
          aria-label="docker history JSON Lines 输入"
        />
        <div className={styles.inputHint}>
          <span>
            支持 <code>docker history --no-trunc --format {'{{json .}}'}</code>{' '}
            的 JSON Lines，以及普通 JSON 数组；空行自动跳过，畸形行逐行报错且不中断其他行。
          </span>
          <span>
            单位：<strong>kB/KB/MB/GB/TB = 1000 进制</strong>；KiB/MiB/GiB/TiB =
            1024 进制。
          </span>
        </div>
      </Card>

      <Alert
        type="warning"
        showIcon
        message="不要把 Size 总和当作镜像压缩大小或可回收空间"
        description="docker history 的 Size 可能包含共享层、元数据及不同统计口径。这里的总和仅按记录字段做算术汇总，不等于压缩镜像大小、磁盘实际占用或删除某些层后可回收的空间；不能据此直接删除层或推断构建缓存收益。"
      />

      {analysis.parse.issues.length > 0 ? (
        <Alert
          type={analysis.parse.errorCount > 0 ? 'error' : 'warning'}
          showIcon
          message={`解析诊断：${analysis.parse.errorCount} 个错误，${analysis.parse.warningCount} 个 Size 警告`}
          description={
            <div className={styles.issueList}>
              {analysis.parse.issues.slice(0, 30).map((issue, index) => (
                <div
                  key={`${issue.line}-${issue.arrayIndex}-${index}`}
                  className={styles.issueItem}
                >
                  <Tag color={issue.severity === 'error' ? 'red' : 'orange'}>
                    {issue.severity === 'error' ? '错误' : '警告'}
                  </Tag>
                  <strong>{issueLocation(issue)}</strong>
                  <span>{issue.message}</span>
                  {issue.raw ? <pre className={styles.issueRaw}>{issue.raw}</pre> : null}
                </div>
              ))}
              {analysis.parse.issues.length > 30 ? (
                <div>其余 {analysis.parse.issues.length - 30} 条诊断请导出 JSON 查看。</div>
              ) : null}
            </div>
          }
        />
      ) : null}

      {!input.trim() ? (
        <Card>
          <Empty description="输入为空。粘贴 history 输出，或点击「载入示例」开始分析。">
            <Button type="primary" onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>
              载入可直接粘贴的示例
            </Button>
          </Empty>
        </Card>
      ) : (
        <>
          <Row gutter={[12, 12]}>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small" className={styles.statCard}>
                <Statistic title="历史记录数" value={analysis.summary.recordCount} suffix="条" />
                <div className={styles.statNote}>
                  {analysis.parse.format === 'array' ? 'JSON 数组' : 'JSON Lines'}
                  {analysis.parse.blankLines > 0 ? ` · 跳过 ${analysis.parse.blankLines} 个空行` : ''}
                </div>
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small" className={styles.statCard}>
                <Statistic title="非零层" value={analysis.summary.nonzeroCount} suffix="层" />
                <div className={styles.statNote}>0B 层 {analysis.summary.zeroCount} 层</div>
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small" className={styles.statCard}>
                <Statistic title="已知 Size 总和（十进制）" value={formatBytes(analysis.summary.totalBytes)} />
                <div className={styles.statNote}>
                  {unknownTotal > 0 ? `${unknownTotal} 条 Size 未知，未计入` : `原始字节 ${analysis.summary.totalBytes}`}
                </div>
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small" className={styles.statCard}>
                <Statistic
                  title="最大层及占比"
                  value={analysis.summary.maxRecord ? formatBytes(analysis.summary.maxRecord.sizeBytes) : '—'}
                />
                <div className={styles.statNote}>
                  {analysis.summary.maxRecord
                    ? `${formatPercent(analysis.summary.maxShare)} · ${analysis.summary.maxRecord.createdBy || '空 CreatedBy'}`
                    : '暂无有效记录'}
                </div>
              </Card>
            </Col>
          </Row>

          <Card title="按指令分类汇总" size="small">
            <Table<CategoryStat>
              rowKey="category"
              size="small"
              columns={categoryColumns}
              dataSource={analysis.summary.categories}
              pagination={false}
              scroll={{ x: 620 }}
            />
            <div className={styles.categoryNote}>
              FROM 基础层及 rootfs ADD 采用启发式识别；没有 RUN 前缀的普通 shell 命令归入
              RUN，无法识别的 #(nop) 指令与空 CreatedBy 归入其他 / 未知。
              {unknownTotal > 0 ? ' 占比仅以已知 Size 总和为分母，未知 Size 不按 0B 处理。' : ''}
            </div>
          </Card>

          <Card
            title="层明细与大小排行"
            extra={
              <Space wrap>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={!visibleRecords.length}
                  onClick={handleCsvExport}
                >
                  导出 CSV{visibleRecords.length !== analysis.parse.records.length ? '（当前视图）' : ''}
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={!hasRecords}
                  onClick={handleJsonExport}
                >
                  导出完整 JSON
                </Button>
              </Space>
            }
          >
            <div className={styles.filters}>
              <Input.Search
                allowClear
                className={styles.search}
                placeholder="搜索 CreatedBy、ID、Tags、时间、注释…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <Select
                className={styles.sortSelect}
                value={sort}
                options={SORT_OPTIONS}
                onChange={setSort}
                aria-label="记录排序方式"
              />
              <label className={styles.switchLabel}>
                <Switch checked={nonzeroOnly} onChange={setNonzeroOnly} />
                只看非零层
              </label>
              {hasFilters ? <Button onClick={resetFilters}>重置筛选</Button> : null}
              <span className={styles.filteredCount}>
                当前 {visibleRecords.length} / {analysis.parse.records.length} 条
              </span>
            </div>
            <Table<HistoryRecord>
              rowKey="key"
              columns={columns}
              dataSource={visibleRecords}
              size="small"
              scroll={{ x: 1500 }}
              expandable={{ expandedRowRender }}
              locale={{ emptyText: tableEmpty }}
              pagination={{
                defaultPageSize: TABLE_PAGE_SIZE,
                pageSizeOptions: [10, 20, 50],
                showSizeChanger: true,
                showTotal: (total, range) => `${range[0]}-${range[1]} / ${total} 条`,
              }}
            />
          </Card>

          {!hasRecords && analysis.parse.errorCount === 0 ? (
            <Card>
              <Empty description="没有解析到历史记录。JSON 数组是否为空，或所有非空行是否都是合法对象？">
                <Button type="primary" onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>
                  载入示例
                </Button>
              </Empty>
            </Card>
          ) : null}

          <div className={styles.localNote}>
            <FileSearchOutlined /> 所有解析、统计与导出均在当前浏览器本地完成，不会上传历史记录。
          </div>
        </>
      )}
    </div>
  );
};

export default DockerImageHistoryAnalyzer;
