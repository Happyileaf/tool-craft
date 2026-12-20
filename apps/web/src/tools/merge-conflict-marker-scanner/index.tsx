'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Select,
  Space,
  Statistic,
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
  ExperimentOutlined,
  FileSearchOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { FILE_FORMAT_PLACEHOLDER, SAMPLE_CONFLICT_INPUT } from './constants';
import {
  filterBlocks,
  filterIssues,
  getBlockHealth,
  scanConflictMarkers,
  type BlockHealth,
  type BlockStatusFilter,
  type ConflictBlock,
  type ConflictSide,
  type FileStatus,
  type ScanIssue,
  type ScannedFile,
} from './utils/conflictScanner';
import { buildCsvReport, buildJsonReport } from './utils/report';
import styles from './index.module.css';

const FILE_STATUS_META: Record<FileStatus, { label: string; color: string }> = {
  empty: { label: '空文件', color: 'default' },
  blank: { label: '仅空白', color: 'default' },
  binary: { label: '疑似二进制', color: 'red' },
  clean: { label: '无冲突', color: 'green' },
  conflict: { label: '含冲突块', color: 'volcano' },
  warning: { label: '有警告', color: 'orange' },
  error: { label: '有错误', color: 'red' },
};

const BLOCK_STATUS_META: Record<BlockHealth, { label: string; color: string }> = {
  complete: { label: '结构完整', color: 'green' },
  warning: { label: '警告', color: 'orange' },
  error: { label: '异常', color: 'red' },
};

function displayPath(file: ScannedFile): string {
  return file.path === '(untitled)' ? '未命名文件（单文件输入 / 头部之前的内容）' : file.path;
}

function lineRange(start: number | null, end: number | null): string {
  if (start === null || end === null) return '空区间';
  return start === end ? `第 ${start} 行` : `第 ${start}–${end} 行`;
}

function downloadFile(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const SidePanel: React.FC<{
  title: string;
  color: string;
  side: ConflictSide;
  label: string | null;
  boundaryLine: number | null;
}> = ({ title, color, side, label, boundaryLine }) => (
  <section className={styles.side}>
    <div className={styles.sideTitle}>
      <Tag color={color}>{title}</Tag>
      <Typography.Text strong>{label ?? '未命名标签'}</Typography.Text>
    </div>
    <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
      {lineRange(side.startLine, side.endLine)} · {side.lineCount} 行 · 边界标记行{' '}
      {boundaryLine === null ? '缺失' : boundaryLine}
    </Typography.Text>
    {side.text === '' ? (
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="无内容行" />
    ) : (
      <pre className={styles.codeBlock}>{side.text}</pre>
    )}
  </section>
);

const MergeConflictMarkerScanner: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_CONFLICT_INPUT);
  const [fileFilter, setFileFilter] = React.useState<number | 'all'>('all');
  const [blockStatus, setBlockStatus] = React.useState<BlockStatusFilter>('all');
  const [query, setQuery] = React.useState('');
  const [selectedBlockId, setSelectedBlockId] = React.useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const report = React.useMemo(() => scanConflictMarkers(input), [input]);
  const filters = React.useMemo(
    () => ({ fileIndex: fileFilter, blockStatus, query }),
    [fileFilter, blockStatus, query],
  );
  const blocks = React.useMemo(() => filterBlocks(report, filters), [report, filters]);
  const issues = React.useMemo(() => filterIssues(report, filters), [report, filters]);

  const selectedLocation = React.useMemo(() => {
    if (!selectedBlockId) return null;
    for (const file of report.files) {
      const block = file.blocks.find((item) => item.id === selectedBlockId);
      if (block) return { file, block };
    }
    return null;
  }, [report, selectedBlockId]);

  const selectedBlock = selectedLocation?.block ?? null;
  const selectedFile = selectedLocation?.file ?? null;

  const copyJson = async () => {
    try {
      await copyToClipboard(buildJsonReport(report));
      messageApi.success('已复制完整 JSON 报告');
    } catch {
      messageApi.error('复制失败，请检查浏览器剪贴板权限，或改用下载 JSON。');
    }
  };

  const viewBlock = (block: ConflictBlock) => {
    setSelectedBlockId(block.id);
    setDrawerOpen(true);
  };

  const fileColumns: ColumnsType<ScannedFile> = [
    {
      title: '文件',
      dataIndex: 'path',
      key: 'path',
      render: (_, file) => (
        <Space direction="vertical" size={2}>
          <Typography.Text className={styles.path}>{displayPath(file)}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            内容全局行 {file.firstGlobalLine}–{file.lastGlobalLine}
            {file.headerGlobalLine === null ? '' : ` · 文件头全局行 ${file.headerGlobalLine}`}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 116,
      render: (status: FileStatus) => (
        <Tag color={FILE_STATUS_META[status].color}>{FILE_STATUS_META[status].label}</Tag>
      ),
    },
    {
      title: '物理行',
      dataIndex: 'lineCount',
      width: 88,
      render: (lineCount: number, file) => `${lineCount}${file.mixedNewlines ? ' · 混合换行' : ''}`,
    },
    {
      title: '冲突块',
      key: 'blocks',
      width: 110,
      render: (_, file) => (
        <span>
          {file.blockCount}
          {file.unclosedBlockCount > 0 ? ` · ${file.unclosedBlockCount} 未闭合` : ''}
          {file.nestedBlockCount > 0 ? ` · ${file.nestedBlockCount} 嵌套` : ''}
        </span>
      ),
    },
    {
      title: '标记 < / = / >',
      key: 'markers',
      width: 126,
      render: (_, file) =>
        `${file.markers.start} / ${file.markers.separator} / ${file.markers.end}`,
    },
    {
      title: '错误 / 警告',
      key: 'issues',
      width: 104,
      render: (_, file) => (
        <Space size={4}>
          <Typography.Text type={file.errorIssueCount > 0 ? 'danger' : 'secondary'}>
            {file.errorIssueCount}
          </Typography.Text>
          <span>/</span>
          <Typography.Text type={file.warningIssueCount > 0 ? 'warning' : 'secondary'}>
            {file.warningIssueCount}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '筛选',
      key: 'action',
      width: 92,
      render: (_, file) => (
        <Button size="small" type="link" onClick={() => setFileFilter(file.index)}>
          只看此文件
        </Button>
      ),
    },
  ];

  const blockColumns: ColumnsType<ConflictBlock> = [
    {
      title: '文件 / 块',
      key: 'file',
      width: 210,
      render: (_, block) => (
        <Space direction="vertical" size={2}>
          <Typography.Text className={styles.path}>{block.filePath}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            #{block.blockIndex} · 深度 {block.depth}
            {block.nested ? ' · 嵌套' : ''}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: '行号（本地 / 全局）',
      key: 'lines',
      width: 190,
      render: (_, block) => (
        <Space direction="vertical" size={0} className={styles.mono} style={{ fontSize: 12 }}>
          <span>
            {block.startLine} / {block.startGlobalLine} 起
          </span>
          <span>
            分隔 {block.separatorLine ?? '缺失'} / {block.separatorGlobalLine ?? '—'}
          </span>
          <span>
            结束 {block.endLine ?? '未闭合'} / {block.endGlobalLine ?? '—'}
          </span>
        </Space>
      ),
    },
    {
      title: 'ours 标签 / 摘要',
      key: 'ours',
      render: (_, block) => (
        <Space direction="vertical" size={3}>
          <Tag color="blue">{block.oursLabel ?? '未命名'}</Tag>
          <code className={styles.snippet}>{block.ours.text || '（无内容行）'}</code>
        </Space>
      ),
    },
    {
      title: 'theirs 标签 / 摘要',
      key: 'theirs',
      render: (_, block) => (
        <Space direction="vertical" size={3}>
          <Tag color="purple">{block.theirsLabel ?? '未命名'}</Tag>
          <code className={styles.snippet}>{block.theirs.text || '（无内容行）'}</code>
        </Space>
      ),
    },
    {
      title: '状态',
      key: 'health',
      width: 96,
      render: (_, block) => {
        const file = report.files[block.fileIndex];
        const health = file ? getBlockHealth(block, file.issues) : 'error';
        return <Tag color={BLOCK_STATUS_META[health].color}>{BLOCK_STATUS_META[health].label}</Tag>;
      },
    },
    {
      title: '详情',
      key: 'action',
      width: 76,
      render: (_, block) => (
        <Button size="small" type="link" onClick={() => viewBlock(block)}>
          查看
        </Button>
      ),
    },
  ];

  const issueColumns: ColumnsType<ScanIssue> = [
    {
      title: '文件',
      dataIndex: 'filePath',
      key: 'filePath',
      width: 210,
      render: (path: string) => <span className={styles.path}>{path}</span>,
    },
    {
      title: '本地行 / 全局行',
      key: 'line',
      width: 130,
      render: (_, issue) => (
        <span className={styles.mono}>
          {issue.line} / {issue.globalLine}
        </span>
      ),
    },
    {
      title: '级别',
      dataIndex: 'severity',
      width: 82,
      render: (severity: ScanIssue['severity']) => (
        <Tag color={severity === 'error' ? 'red' : 'orange'}>
          {severity === 'error' ? '错误' : '警告'}
        </Tag>
      ),
    },
    {
      title: '代码',
      dataIndex: 'code',
      width: 174,
      render: (code: string) => <Typography.Text code>{code}</Typography.Text>,
    },
    { title: '诊断说明', dataIndex: 'message', key: 'message' },
    {
      title: '关联块',
      key: 'block',
      width: 88,
      render: (_, issue) => {
        if (!issue.blockId) return <Typography.Text type="secondary">—</Typography.Text>;
        const block = report.files[issue.fileIndex]?.blocks.find(
          (item) => item.id === issue.blockId,
        );
        return block ? (
          <Button size="small" type="link" onClick={() => viewBlock(block)}>
            #{block.blockIndex}
          </Button>
        ) : (
          '—'
        );
      },
    },
  ];

  const hasInput = input.length > 0;
  const summary = report.summary;

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Tag icon={<FileSearchOutlined />} color="green">
        纯本地只读扫描 · 不执行 Git · 不上传文本 · 不自动合并或改写
      </Tag>

      <Card
        size="small"
        title="多文件冲突文本"
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              onClick={() => setInput(SAMPLE_CONFLICT_INPUT)}
            >
              载入示例
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
              清空
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={FILE_FORMAT_PLACEHOLDER}
            aria-label="待扫描的多文件冲突文本"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            autoSize={{ minRows: 9, maxRows: 24 }}
            className={styles.mono}
          />
          <Alert
            type="info"
            showIcon
            message="文件分隔与识别规则"
            description={
              <Space direction="vertical" size={4}>
                <span>
                  多文件时，在每个文件块前单独写一行 <Typography.Text code>### file: src/example.ts</Typography.Text>
                  。该头部不计入文件物理行号；不写头部时整体作为一个未命名文件。第一个头部之前的非空内容会保留为额外文件。
                </span>
                <span>
                  标准标记必须从行首开始：<Typography.Text code>{'<<<<<<< 可选标签'}</Typography.Text>、
                  <Typography.Text code>{'======='}</Typography.Text>（恰好 7 个等号，后面仅允许空白）、
                  <Typography.Text code>{'>>>>>>> 可选标签'}</Typography.Text>。开始/结束标记的 7
                  个起始字符后可紧跟标签；缩进、行内字符串和长度不符的相似行只作疑似诊断。
                </span>
                <span>支持 LF、CRLF、CR 及混合换行；全局行号按整个粘贴文本计算，本地行号按单个文件计算。</span>
              </Space>
            }
          />
        </Space>
      </Card>

      <Card
        size="small"
        title="扫描结果"
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={!hasInput}
              onClick={() => void copyJson()}
            >
              复制 JSON
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={!hasInput}
              onClick={() => {
                downloadFile(buildJsonReport(report), 'merge-conflict-report.json', 'application/json;charset=utf-8');
                messageApi.success('已导出完整 JSON（不受筛选影响）');
              }}
            >
              下载 JSON
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={!hasInput}
              onClick={() => {
                downloadFile(`\uFEFF${buildCsvReport(report)}`, 'merge-conflict-report.csv', 'text/csv;charset=utf-8');
                messageApi.success('已导出全部文件、冲突块和诊断的 CSV');
              }}
            >
              下载 CSV
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 30px' }}>
            <Statistic title="文件" value={summary.fileCount} />
            <Statistic title="冲突块" value={summary.blockCount} />
            <Statistic title="结构完整块" value={summary.completeBlockCount} />
            <Statistic
              title="未闭合块"
              value={summary.unclosedBlockCount}
              valueStyle={{ color: summary.unclosedBlockCount > 0 ? '#cf1322' : undefined }}
            />
            <Statistic
              title="嵌套块"
              value={summary.nestedBlockCount}
              valueStyle={{ color: summary.nestedBlockCount > 0 ? '#cf1322' : undefined }}
            />
            <Statistic
              title="错误诊断"
              value={summary.errorIssueCount}
              valueStyle={{ color: summary.errorIssueCount > 0 ? '#cf1322' : undefined }}
            />
            <Statistic
              title="警告 / 疑似"
              value={summary.warningIssueCount}
              suffix={`/ ${summary.suspectCount}`}
              valueStyle={{ color: summary.warningIssueCount > 0 ? '#d46b08' : undefined }}
            />
          </div>

          <Space wrap>
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索路径、标签、块内容、诊断或行号"
              prefix={<SearchOutlined />}
              allowClear
              style={{ width: 330, maxWidth: '100%' }}
              aria-label="搜索冲突结果"
            />
            <Select<number | 'all'>
              value={fileFilter}
              onChange={setFileFilter}
              aria-label="按文件筛选"
              style={{ width: 260, maxWidth: '100%' }}
              options={[
                { value: 'all', label: '全部文件' },
                ...report.files.map((file) => ({
                  value: file.index,
                  label: `${file.path}（#${file.index + 1}）`,
                })),
              ]}
            />
            <Select<BlockStatusFilter>
              value={blockStatus}
              onChange={setBlockStatus}
              aria-label="按冲突块健康状态筛选"
              style={{ width: 160 }}
              options={[
                { value: 'all', label: '全部块状态' },
                { value: 'complete', label: '结构完整' },
                { value: 'warning', label: '仅警告块' },
                { value: 'error', label: '异常块' },
              ]}
            />
            <Button
              size="small"
              onClick={() => {
                setFileFilter('all');
                setBlockStatus('all');
                setQuery('');
              }}
            >
              重置筛选
            </Button>
          </Space>

          {!hasInput ? (
            <Empty description="输入为空。粘贴文本或载入示例后开始只读扫描。" />
          ) : (
            <>
              {summary.blockCount === 0 && summary.issueCount === 0 && (
                <Alert
                  type="success"
                  showIcon
                  message="未发现冲突标记或疑似异常"
                  description={
                    summary.fileCount > 0
                      ? `已扫描 ${summary.fileCount} 个文件；空文件、仅空白文件和二进制文件仍会单独列出。`
                      : undefined
                  }
                />
              )}

              <Typography.Title level={5} style={{ margin: 0 }}>
                文件汇总（{report.files.length}）
              </Typography.Title>
              <Table<ScannedFile>
                rowKey={(file) => file.index}
                size="small"
                columns={fileColumns}
                dataSource={report.files}
                pagination={report.files.length > 8 ? { pageSize: 8, hideOnSinglePage: true } : false}
                scroll={{ x: 1080 }}
                locale={{ emptyText: <Empty description="没有文件记录" /> }}
              />

              <Typography.Title level={5} style={{ margin: 0 }}>
                冲突块（筛选后 {blocks.length} / 全部 {summary.blockCount}）
              </Typography.Title>
              <Table<ConflictBlock>
                rowKey={(block) => block.id}
                size="small"
                columns={blockColumns}
                dataSource={blocks}
                pagination={blocks.length > 8 ? { pageSize: 8, hideOnSinglePage: true } : false}
                scroll={{ x: 1180 }}
                locale={{
                  emptyText: (
                    <Empty
                      description={
                        summary.blockCount === 0
                          ? '未识别到冲突块；孤立标记和疑似内容请查看下方诊断。'
                          : '没有符合当前文件、状态和搜索条件的冲突块。'
                      }
                    />
                  ),
                }}
              />

              <Typography.Title level={5} style={{ margin: 0 }}>
                问题诊断（筛选后 {issues.length} / 全部 {summary.issueCount}）
              </Typography.Title>
              <Table<ScanIssue>
                rowKey={(issue) => issue.id}
                size="small"
                columns={issueColumns}
                dataSource={issues}
                pagination={issues.length > 10 ? { pageSize: 10, hideOnSinglePage: true } : false}
                scroll={{ x: 1080 }}
                locale={{ emptyText: <Empty description="没有诊断问题" /> }}
              />
            </>
          )}
        </Space>
      </Card>

      <Drawer
        title="冲突块详情"
        width={760}
        open={drawerOpen && Boolean(selectedBlock)}
        onClose={() => setDrawerOpen(false)}
        destroyOnHidden
      >
        {selectedBlock && selectedFile ? (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="文件" span={2}>
                <span className={styles.path}>{selectedBlock.filePath}</span>
              </Descriptions.Item>
              <Descriptions.Item label="块序号">
                #{selectedBlock.blockIndex} · 深度 {selectedBlock.depth}
              </Descriptions.Item>
              <Descriptions.Item label="状态">
                <Tag color={BLOCK_STATUS_META[getBlockHealth(selectedBlock, selectedFile.issues)].color}>
                  {BLOCK_STATUS_META[getBlockHealth(selectedBlock, selectedFile.issues)].label}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="开始行">
                本地 {selectedBlock.startLine} · 全局 {selectedBlock.startGlobalLine}
              </Descriptions.Item>
              <Descriptions.Item label="分隔行">
                {selectedBlock.separatorLine === null
                  ? '缺失'
                  : `本地 ${selectedBlock.separatorLine} · 全局 ${selectedBlock.separatorGlobalLine}`}
              </Descriptions.Item>
              <Descriptions.Item label="结束行">
                {selectedBlock.endLine === null
                  ? '未闭合'
                  : `本地 ${selectedBlock.endLine} · 全局 ${selectedBlock.endGlobalLine}`}
              </Descriptions.Item>
              <Descriptions.Item label="扫描范围末尾">
                本地 {selectedBlock.rangeEndLine} · 全局 {selectedBlock.rangeEndGlobalLine}
              </Descriptions.Item>
            </Descriptions>

            <div className={styles.sideGrid}>
              <SidePanel
                title="ours / 开始到 ======="
                color="blue"
                side={selectedBlock.ours}
                label={selectedBlock.oursLabel}
                boundaryLine={selectedBlock.separatorLine ?? selectedBlock.endLine}
              />
              <SidePanel
                title="theirs / ======= 到 >>>>>>>"
                color="purple"
                side={selectedBlock.theirs}
                label={selectedBlock.theirsLabel}
                boundaryLine={selectedBlock.endLine}
              />
            </div>

            <div>
              <Typography.Title level={5}>块相关诊断</Typography.Title>
              {selectedFile.issues.filter((issue) => issue.blockId === selectedBlock.id).length === 0 ? (
                <Alert type="success" showIcon message="此块没有结构诊断；仍需人工确认内容应如何解决。" />
              ) : (
                selectedFile.issues
                  .filter((issue) => issue.blockId === selectedBlock.id)
                  .map((issue) => (
                    <div key={issue.id} className={styles.issueItem}>
                      <Tag color={issue.severity === 'error' ? 'red' : 'orange'}>
                        {issue.severity === 'error' ? '错误' : '警告'}
                      </Tag>
                      <div>
                        <Typography.Text code>{issue.code}</Typography.Text>
                        <Typography.Paragraph style={{ margin: '4px 0 0' }}>
                          本地第 {issue.line} 行 / 输入全局第 {issue.globalLine} 行：{issue.message}
                        </Typography.Paragraph>
                      </div>
                    </div>
                  ))
              )}
            </div>

            <Alert
              type="info"
              showIcon
              message="这里只展示和定位原文，不提供合并、编辑或自动解决操作。"
            />
          </Space>
        ) : (
          <Empty description="当前输入中已找不到该冲突块，请重新选择。" />
        )}
      </Drawer>
    </Space>
  );
};

export default MergeConflictMarkerScanner;
