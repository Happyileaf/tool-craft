'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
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
  FileTextOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import {
  formatCueSummary,
  parseCueSheet,
  serializeCueJson,
  type CueIssue,
  type CueSheetResult,
} from './utils/cue';
import styles from './index.module.css';

type RowKind = 'file' | 'track' | 'index';

interface CueRow {
  key: string;
  kind: RowKind;
  name: string;
  number: string;
  type: string;
  title: string;
  performer: string;
  time: string;
  lineNumber: number;
  children?: CueRow[];
}

function trackRows(track: CueSheetResult['files'][number]['tracks'][number]): CueRow {
  return {
    key: track.id,
    kind: 'track',
    name: '',
    number: track.number === null ? (track.numberText || '无效') : String(track.number).padStart(2, '0'),
    type: track.type || '—',
    title: track.title || '—',
    performer: track.performer || '—',
    time: '',
    lineNumber: track.lineNumber,
    children: track.indexes.map((index) => ({
      key: index.id,
      kind: 'index' as const,
      name: '',
      number: index.number === null ? (index.numberText || '无效') : String(index.number).padStart(2, '0'),
      type: '',
      title: '—',
      performer: '—',
      time: index.time || '—',
      lineNumber: index.lineNumber,
    })),
  };
}

function buildRows(result: CueSheetResult): CueRow[] {
  return [
    ...result.files.map((file) => ({
      key: file.id,
      kind: 'file' as const,
      name: file.name || '（缺少文件名）',
      number: '—',
      type: file.type || '—',
      title: file.title || '—',
      performer: file.performer || '—',
      time: '',
      lineNumber: file.lineNumber,
      children: file.tracks.map(trackRows),
    })),
    ...result.orphanTracks.map((track) => ({
      ...trackRows(track),
      key: `orphan-${track.id}`,
      title: `缺少 FILE · ${track.title || '—'}`,
    })),
  ];
}

function collectParentKeys(rows: CueRow[]): React.Key[] {
  return rows.flatMap((row) => [
    ...(row.children && row.children.length > 0 ? [row.key] : []),
    ...collectParentKeys(row.children ?? []),
  ]);
}

const KIND_LABEL: Record<RowKind, string> = {
  file: 'FILE',
  track: 'TRACK',
  index: 'INDEX',
};

const CueSheetParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const sample = defaultInput || DEFAULT_SAMPLE_INPUT;
  const [input, setInput] = React.useState(sample);
  const [expandedRowKeys, setExpandedRowKeys] = React.useState<React.Key[]>([]);
  const [messageApi, contextHolder] = message.useMessage();

  const result = React.useMemo(() => parseCueSheet(input), [input]);
  const rows = React.useMemo(() => buildRows(result), [result]);
  const parentKeys = React.useMemo(() => collectParentKeys(rows), [rows]);

  React.useEffect(() => {
    setExpandedRowKeys(parentKeys);
  }, [parentKeys]);

  const copy = async (content: string, label: string) => {
    try {
      await copyToClipboard(content);
      messageApi.success(`${label}已复制`);
    } catch {
      messageApi.error('复制失败，请手动选择文本复制');
    }
  };

  const columns: ColumnsType<CueRow> = [
    {
      title: '层级 / 文件名',
      key: 'name',
      width: 280,
      render: (_, row) => (
        <div className={styles.nameCell}>
          <Tag color={row.kind === 'file' ? 'blue' : row.kind === 'track' ? 'geekblue' : 'default'}>
            {KIND_LABEL[row.kind]}
          </Tag>
          {row.kind === 'file' ? (
            <code className={styles.fileName}>{row.name}</code>
          ) : (
            <Typography.Text type="secondary">
              {row.kind === 'track' ? '音轨条目' : '索引时间点'}
            </Typography.Text>
          )}
        </div>
      ),
    },
    {
      title: '编号',
      dataIndex: 'number',
      key: 'number',
      width: 90,
      render: (value: string, row) => row.kind === 'file' ? '—' : <code className={styles.mono}>{value}</code>,
    },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 130,
      render: (value: string, row) => row.kind === 'index' ? '—' : value,
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      width: 180,
      render: (value: string, row) => row.kind === 'index' ? '—' : value,
    },
    {
      title: '表演者',
      dataIndex: 'performer',
      key: 'performer',
      width: 170,
      render: (value: string, row) => row.kind === 'index' ? '—' : value,
    },
    {
      title: '时间（MM:SS:FF）',
      dataIndex: 'time',
      key: 'time',
      width: 170,
      render: (value: string, row) => row.kind === 'index'
        ? <code className={styles.mono}>{value}</code>
        : '—',
    },
    {
      title: '行号',
      dataIndex: 'lineNumber',
      key: 'lineNumber',
      width: 76,
      render: (value: number) => <Tag bordered={false}>{value}</Tag>,
    },
  ];

  const errorIssues = result.issues.filter((issue) => issue.severity === 'error');
  const warningIssues = result.issues.filter((issue) => issue.severity === 'warning');
  const hasInput = input.trim().length > 0;

  const stats = [
    { label: 'FILE 文件', value: result.stats.files },
    { label: 'TRACK 音轨', value: result.stats.tracks },
    { label: 'INDEX 索引', value: result.stats.indexes },
    { label: '错误', value: result.stats.errors, tone: 'danger' as const },
    { label: '警告', value: result.stats.warnings, tone: 'warning' as const },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Card
        title="CUE Sheet 文本"
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => setInput(sample)}>载入样例</Button>
            <Button icon={<ClearOutlined />} onClick={() => setInput('')}>清空</Button>
          </Space>
        }
      >
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={'粘贴 CUE Sheet，例如：\nFILE "album.wav" WAVE\n  TRACK 01 AUDIO\n    TITLE "第一首"\n    INDEX 01 00:00:00'}
          aria-label="CUE Sheet 文本"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoSize={{ minRows: 10, maxRows: 24 }}
          className={styles.editor}
        />
        <div className={styles.inputFooter}>
          <span>支持 FILE、TRACK、INDEX、TITLE、PERFORMER 与 REM；仅做文本解析，不读取音频文件。</span>
          <span>{input.split(/\r?\n/).length} 行</span>
        </div>
      </Card>

      <section className={styles.statsGrid} aria-label="解析统计">
        {stats.map((item) => (
          <Card key={item.label} size="small">
            <div className={styles.statLabel}>{item.label}</div>
            {item.tone ? (
              <Typography.Text strong type={item.tone} className={styles.statValue}>
                {item.value}
              </Typography.Text>
            ) : (
              <div className={styles.statValue}>{item.value}</div>
            )}
          </Card>
        ))}
      </section>

      <Card
        title="解析结果"
        extra={
          <Space wrap>
            <Button
              icon={<FileTextOutlined />}
              disabled={!hasInput}
              onClick={() => copy(formatCueSummary(result), '解析摘要')}
            >
              复制摘要
            </Button>
            <Button
              icon={<CopyOutlined />}
              disabled={!hasInput}
              onClick={() => copy(serializeCueJson(result), 'JSON')}
            >
              复制 JSON
            </Button>
          </Space>
        }
      >
        {!hasInput ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="输入或载入样例后查看音轨层级" />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {result.stats.errors > 0 ? (
              <Alert
                type="error"
                showIcon
                message={`解析完成，发现 ${result.stats.errors} 个错误`}
                description="仍可在下方查看已识别的文件、音轨和索引；请结合行号修正错误。"
              />
            ) : result.stats.warnings > 0 ? (
              <Alert
                type="warning"
                showIcon
                message={`结构可解析，但有 ${result.stats.warnings} 个警告`}
                description="警告表示编号或时间顺序异常，不一定影响所有播放器；请结合原始 CUE 核对。"
              />
            ) : (
              <Alert
                type="success"
                showIcon
                message="已通过当前规则校验"
                description="INDEX 00 可省略；每条音轨至少保留一个 INDEX，且索引时间采用 75 fps 规则。"
              />
            )}

            <Descriptions
              size="small"
              column={{ xs: 1, sm: 2 }}
              items={[
                { key: 'album-title', label: '专辑标题', children: result.title || '—' },
                { key: 'album-performer', label: '专辑表演者', children: result.performer || '—' },
              ]}
            />

            <Table<CueRow>
              rowKey="key"
              size="small"
              columns={columns}
              dataSource={rows}
              pagination={false}
              expandedRowKeys={expandedRowKeys}
              onExpandedRowsChange={(keys) => setExpandedRowKeys([...keys])}
              scroll={{ x: 1096 }}
              locale={{ emptyText: '未识别到 FILE 或 TRACK 层级' }}
              className={styles.cueTable}
            />
          </Space>
        )}
      </Card>

      {hasInput && (errorIssues.length > 0 || warningIssues.length > 0) && (
        <div className={styles.issueGrid}>
          <IssueCard title="错误" issues={errorIssues} severity="error" />
          <IssueCard title="警告" issues={warningIssues} severity="warning" />
        </div>
      )}

      <Typography.Paragraph type="secondary" className={styles.scopeNote}>
        不验证音频文件是否真实存在，不做音频切分、转码或刻录；FILE 类型与 MODE 仅按文本展示。
      </Typography.Paragraph>
    </div>
  );
};

function IssueCard({
  title,
  issues,
  severity,
}: {
  title: string;
  issues: CueIssue[];
  severity: 'error' | 'warning';
}) {
  return (
    <Card size="small" title={`${title}（${issues.length}）`}>
      {issues.length === 0 ? (
        <Typography.Text type="secondary">无{title}</Typography.Text>
      ) : (
        <div className={styles.issueList}>
          {issues.map((issue) => (
            <Alert
              key={`${issue.code}-${issue.lineNumber}-${issue.message}`}
              type={severity}
              showIcon
              message={`第 ${issue.lineNumber} 行`}
              description={issue.message}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

export default CueSheetParser;
