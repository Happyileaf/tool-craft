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
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CopyOutlined,
  DownloadOutlined,
  UploadOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SAMPLE_INPUT,
  MAX_UPLOAD_BYTES,
  SEVERITY_LABELS,
} from './constants';
import {
  analyzeKnownHosts,
  buildSummaryText,
  diagnosticsToCsv,
  filterRecords,
  getRecordSeverity,
} from './utils/knownHosts';
import type {
  KnownHostsRecord,
  RecordSeverity,
  SeverityFilter,
} from './utils/knownHosts';
import styles from './index.module.css';

const SEVERITY_COLORS: Record<RecordSeverity, string> = {
  error: 'red',
  warning: 'orange',
  info: 'blue',
  ok: 'green',
};

const SEVERITY_OPTIONS: Array<{ value: SeverityFilter; label: string }> = [
  { value: 'all', label: '全部级别' },
  { value: 'error', label: '错误' },
  { value: 'warning', label: '警告' },
  { value: 'info', label: '提示' },
  { value: 'ok', label: '正常（无问题）' },
];

function downloadText(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function issueSummary(record: KnownHostsRecord): string {
  if (record.issues.length === 0) {
    return '未发现格式或重复问题';
  }
  return record.issues.map((issue) => issue.message).join(' ');
}

const KnownHostsDiagnostics: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [severity, setSeverity] = React.useState<SeverityFilter>('all');
  const [query, setQuery] = React.useState('');
  const [fileName, setFileName] = React.useState('');
  const [fileError, setFileError] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const fileReadIdRef = React.useRef(0);

  React.useEffect(
    () => () => {
      fileReadIdRef.current += 1;
    },
    [],
  );

  const analysis = React.useMemo(() => analyzeKnownHosts(input), [input]);
  const filteredRecords = React.useMemo(
    () => filterRecords(analysis.records, { severity, query }),
    [analysis.records, query, severity],
  );

  const handleOpenFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const readId = ++fileReadIdRef.current;
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError(`文件超过 ${MAX_UPLOAD_BYTES / 1024 / 1024} MiB 上限，请拆分后重试。`);
      return;
    }
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      setInput(text);
      setFileName(file.name);
      setFileError('');
      message.success(`已打开 ${file.name}`);
    } catch {
      if (readId !== fileReadIdRef.current) return;
      setFileError('文件读取失败，请重新选择。');
    }
  };

  const handleLoadSample = () => {
    fileReadIdRef.current += 1;
    setInput(DEFAULT_SAMPLE_INPUT);
    setFileName('');
    setFileError('');
    setSeverity('all');
    setQuery('');
  };

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      message.warning('当前筛选结果为空，没有可导出的记录');
      return;
    }
    downloadText(
      `\uFEFF${diagnosticsToCsv(filteredRecords)}`,
      'known-hosts-diagnostics.csv',
      'text/csv;charset=utf-8',
    );
    message.success(`已导出 ${filteredRecords.length} 条诊断记录`);
  };

  const handleCopySummary = async () => {
    try {
      await copyToClipboard(buildSummaryText(analysis));
      message.success('诊断摘要已复制');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const columns: ColumnsType<KnownHostsRecord> = [
    {
      title: '行号',
      dataIndex: 'lineNumber',
      key: 'lineNumber',
      width: 76,
      fixed: 'left',
      render: (lineNumber: number) => <span className={styles.lineNumber}>{lineNumber}</span>,
    },
    {
      title: '级别',
      key: 'severity',
      width: 88,
      render: (_, record) => {
        const recordSeverity = getRecordSeverity(record);
        return (
          <Tag color={SEVERITY_COLORS[recordSeverity]} className={styles.severityTag}>
            {SEVERITY_LABELS[recordSeverity]}
          </Tag>
        );
      },
    },
    {
      title: 'Host',
      dataIndex: 'host',
      key: 'host',
      width: 250,
      render: (host: string, record) => (
        <div className={styles.hostCell}>
          {record.marker ? (
            <Tag bordered={false} className={styles.markerTag}>
              {record.marker}
            </Tag>
          ) : null}
          <Tooltip title={host || undefined}>
            <span className={styles.monoText}>{host || '—'}</span>
          </Tooltip>
        </div>
      ),
    },
    {
      title: 'Key type',
      dataIndex: 'keyType',
      key: 'keyType',
      width: 178,
      ellipsis: true,
      render: (keyType: string) => <span className={styles.monoText}>{keyType || '—'}</span>,
    },
    {
      title: 'Comment',
      dataIndex: 'comment',
      key: 'comment',
      width: 210,
      ellipsis: true,
      render: (comment: string) => comment || <span className={styles.muted}>—</span>,
    },
    {
      title: '问题',
      key: 'issues',
      render: (_, record) => (
        <div className={styles.issuesCell}>
          {record.issues.length === 0 ? (
            <span className={styles.okText}>未发现格式或重复问题</span>
          ) : (
            record.issues.map((issue, index) => (
              <div key={`${issue.code}-${index}`} className={styles.issueItem}>
                <Tag color={SEVERITY_COLORS[issue.severity]} bordered={false}>
                  {SEVERITY_LABELS[issue.severity]}
                </Tag>
                <span>{issue.message}</span>
              </div>
            ))
          )}
        </div>
      ),
    },
  ];

  const { stats } = analysis;

  return (
    <div className={styles.container}>
      <Card className={styles.inputCard}>
        <div className={styles.sectionHeading}>
          <div>
            <Typography.Title level={4} className={styles.title}>
              known_hosts 内容
            </Typography.Title>
            <Typography.Text type="secondary">
              逐行检查明文凭据格式与重复公钥，全部在浏览器本地完成。
            </Typography.Text>
          </div>
          <Space wrap>
            <Button icon={<UploadOutlined />} onClick={handleOpenFile}>
              打开 known_hosts
            </Button>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".ssh,.txt,.known_hosts,known_hosts,*/*"
              className={styles.hiddenInput}
              onChange={(event) => void handleFileChange(event)}
            />
          </Space>
        </div>

        <Input.TextArea
          value={input}
          onChange={(event) => {
            fileReadIdRef.current += 1;
            setInput(event.target.value);
            setFileName('');
            setFileError('');
          }}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          className={styles.editor}
          aria-label="known_hosts 输入内容"
          placeholder="每行一条记录：host key-type base64-public-key [comment]"
        />
        <div className={styles.inputFooter}>
          <span className={styles.fileName}>
            {fileName ? `已打开：${fileName}` : '也可以直接粘贴 ~/.ssh/known_hosts 内容'}
          </span>
          <span>{input.length.toLocaleString()} 字符</span>
        </div>
        {fileError ? (
          <Alert
            className={styles.fileAlert}
            type="error"
            showIcon
            closable
            message={fileError}
            onClose={() => setFileError('')}
          />
        ) : null}
        <Alert
          className={styles.scopeAlert}
          type="info"
          showIcon
          message="分析边界"
          description="重复判断与主机分组仅按普通明文 host 列表原文进行。|1| hashed host、@cert-authority 与 @revoked 仅识别并检查字段、key type 和 Base64，跳过主机范围解析、明文分组及重复判断；不连接服务器、不验证主机身份、不计算指纹，也不读取 ssh_config。"
        />
      </Card>

      <section className={styles.statsGrid} aria-label="诊断统计">
        {[
          { label: '总行数', value: stats.totalLines, tone: 'neutral' },
          { label: '非空记录', value: stats.totalRecords, tone: 'neutral' },
          { label: '有效记录', value: stats.validRecords, tone: 'success' },
          { label: '错误', value: stats.errors, tone: 'error' },
          { label: '警告', value: stats.warnings, tone: 'warning' },
          { label: '重复行', value: stats.duplicates, tone: 'warning' },
        ].map((item) => (
          <div key={item.label} className={`${styles.statCard} ${styles[item.tone]}`}>
            <span className={styles.statLabel}>{item.label}</span>
            <strong className={styles.statValue}>{item.value}</strong>
          </div>
        ))}
      </section>

      <Card className={styles.resultCard}>
        <div className={styles.resultHeading}>
          <div>
            <Typography.Title level={4} className={styles.title}>
              诊断明细
            </Typography.Title>
            <Typography.Text type="secondary">
              共 {analysis.records.length} 条记录，当前显示 {filteredRecords.length} 条；另有{' '}
              {stats.infos} 条信息性提示。
            </Typography.Text>
          </div>
          <Space wrap>
            <Button icon={<CopyOutlined />} onClick={() => void handleCopySummary()}>
              复制摘要
            </Button>
            <Button type="primary" icon={<DownloadOutlined />} onClick={handleExportCsv}>
              导出诊断 CSV
            </Button>
          </Space>
        </div>

        <div className={styles.filters}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索 host、key type、公钥、comment 或问题"
            className={styles.searchInput}
            aria-label="搜索诊断记录"
          />
          <Select<SeverityFilter>
            value={severity}
            options={SEVERITY_OPTIONS}
            onChange={setSeverity}
            className={styles.severitySelect}
            aria-label="按严重级别筛选"
          />
        </div>

        <Table<KnownHostsRecord>
          rowKey="lineNumber"
          columns={columns}
          dataSource={filteredRecords}
          size="small"
          scroll={{ x: 1080 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  analysis.records.length === 0
                    ? '没有可诊断的记录，请粘贴内容或载入示例'
                    : '当前筛选条件下没有记录'
                }
              />
            ),
          }}
          pagination={{
            defaultPageSize: DEFAULT_PAGE_SIZE,
            showSizeChanger: true,
            pageSizeOptions: [10, 25, 50, 100],
            showTotal: (total, range) => `${range[0]}-${range[1]} / ${total}`,
          }}
          expandable={{
            expandedRowRender: (record) => (
              <div className={styles.rawWrap}>
                <span className={styles.rawLabel}>原始行</span>
                <code className={styles.rawLine}>{record.raw}</code>
                <div className={styles.fullIssues}>
                  {record.issues.length > 0 ? issueSummary(record) : '无诊断问题'}
                </div>
              </div>
            ),
            rowExpandable: () => true,
          }}
          rowClassName={(record) =>
            getRecordSeverity(record) === 'error' ? styles.errorRow ?? '' : ''
          }
        />
      </Card>
    </div>
  );
};

export default KnownHostsDiagnostics;
