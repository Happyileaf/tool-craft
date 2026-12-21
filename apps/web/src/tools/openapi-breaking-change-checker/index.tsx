'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
  type TableColumnsType,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_NEW_OPENAPI, DEFAULT_OLD_OPENAPI } from './constants';
import {
  CHANGE_TYPE_LABELS,
  LIMITED_SCOPE_NOTE,
  analyzeOpenApiTexts,
  filterFindings,
} from './diff';
import { reportToJson, reportToMarkdown } from './export';
import type { BreakingChange, ChangeTypeFilter } from './types';
import styles from './index.module.css';

const { Text } = Typography;

const TYPE_COLORS: Record<BreakingChange['type'], string> = {
  'endpoint-removed': 'red',
  'parameter-added-required': 'volcano',
  'parameter-became-required': 'orange',
};

const FILTER_OPTIONS: Array<{ value: ChangeTypeFilter; label: string }> = [
  { value: 'all', label: '全部变更' },
  { value: 'endpoint-removed', label: CHANGE_TYPE_LABELS['endpoint-removed'] },
  { value: 'parameter-added-required', label: CHANGE_TYPE_LABELS['parameter-added-required'] },
  {
    value: 'parameter-became-required',
    label: CHANGE_TYPE_LABELS['parameter-became-required'],
  },
];

function requiredText(value: boolean | null): string {
  if (value === null) {
    return '不存在';
  }
  return value ? '必填' : '可选';
}

function downloadReport(content: string, format: 'json' | 'markdown'): void {
  const isJson = format === 'json';
  const blob = new Blob([content], {
    type: isJson ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `openapi-breaking-changes.${isJson ? 'json' : 'md'}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * OpenAPI 有限破坏性变更检查器。
 * 仅在浏览器本地解析 JSON，不发起网络请求，也不持久化输入。
 */
const OpenApiBreakingChangeChecker: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [oldText, setOldText] = React.useState(defaultInput || DEFAULT_OLD_OPENAPI);
  const [newText, setNewText] = React.useState(DEFAULT_NEW_OPENAPI);
  const [typeFilter, setTypeFilter] = React.useState<ChangeTypeFilter>('all');
  const [query, setQuery] = React.useState('');

  const outcome = React.useMemo(() => {
    if (!oldText.trim() && !newText.trim()) {
      return null;
    }
    return analyzeOpenApiTexts({ oldText, newText });
  }, [oldText, newText]);

  const report = outcome?.ok ? outcome.report : null;
  const errors = outcome && !outcome.ok ? outcome.errors : {};
  const findings = React.useMemo(
    () => (report ? filterFindings(report.findings, typeFilter, query) : []),
    [report, typeFilter, query],
  );

  const handleLoadSample = () => {
    setOldText(DEFAULT_OLD_OPENAPI);
    setNewText(DEFAULT_NEW_OPENAPI);
  };

  const handleSwap = () => {
    setOldText(newText);
    setNewText(oldText);
  };

  const handleClear = () => {
    setOldText('');
    setNewText('');
  };

  const handleCopy = async (format: 'json' | 'markdown') => {
    if (!report) {
      return;
    }
    try {
      await copyToClipboard(format === 'json' ? reportToJson(report) : reportToMarkdown(report));
      message.success(`已复制 ${format === 'json' ? 'JSON' : 'Markdown'} 报告`);
    } catch {
      message.error('复制失败，请重试或使用下载');
    }
  };

  const handleDownload = (format: 'json' | 'markdown') => {
    if (!report) {
      return;
    }
    downloadReport(
      format === 'json' ? reportToJson(report) : reportToMarkdown(report),
      format,
    );
  };

  const columns: TableColumnsType<BreakingChange> = [
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 170,
      render: (type: BreakingChange['type']) => (
        <Tag color={TYPE_COLORS[type]}>{CHANGE_TYPE_LABELS[type]}</Tag>
      ),
    },
    {
      title: '端点（method + path）',
      key: 'endpoint',
      width: 280,
      render: (_, finding) => (
        <div className={styles.endpoint}>
          <span className={styles.method}>{finding.method}</span>
          <code className={styles.path}>{finding.path}</code>
        </div>
      ),
    },
    {
      title: '参数（in + name）',
      key: 'parameter',
      width: 230,
      render: (_, finding) =>
        finding.parameterIn && finding.parameterName ? (
          <div className={styles.parameter}>
            <Tag>{finding.parameterIn}</Tag>
            <code>{finding.parameterName}</code>
          </div>
        ) : (
          <Text type="secondary">不适用</Text>
        ),
    },
    {
      title: 'required 变化',
      key: 'required',
      width: 150,
      render: (_, finding) =>
        finding.type === 'endpoint-removed' ? (
          <Text type="secondary">—</Text>
        ) : (
          <span className={styles.requiredChange}>
            {requiredText(finding.oldRequired)} → {requiredText(finding.newRequired)}
          </span>
        ),
    },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="仅覆盖两类规则"
        description={`${LIMITED_SCOPE_NOTE} 参数身份由 query/header/path/cookie 位置与 name 共同确定；不做完整 OpenAPI Schema 校验。`}
      />

      <div className={styles.toolbar}>
        <Space wrap>
          <Button icon={<ExperimentOutlined />} onClick={handleLoadSample}>
            载入示例
          </Button>
          <Button icon={<SwapOutlined />} onClick={handleSwap}>
            交换旧新版
          </Button>
          <Button icon={<ClearOutlined />} onClick={handleClear}>
            清空
          </Button>
        </Space>
        <Text type="secondary" className={styles.privacy}>
          本地解析 · 无网络请求 · 不保存输入
        </Text>
      </div>

      <div className={styles.inputGrid}>
        <Card size="small" title="旧版 OpenAPI 3.x JSON" className={styles.inputCard}>
          <Input.TextArea
            aria-label="旧版 OpenAPI JSON"
            value={oldText}
            onChange={(event) => setOldText(event.target.value)}
            placeholder="粘贴旧版 OpenAPI 3.x JSON"
            autoSize={{ minRows: 16, maxRows: 28 }}
            className={styles.jsonInput}
            spellCheck={false}
            status={errors.old ? 'error' : undefined}
          />
          {errors.old ? (
            <Alert className={styles.sideError} type="error" showIcon message={errors.old} />
          ) : null}
        </Card>

        <Card size="small" title="新版 OpenAPI 3.x JSON" className={styles.inputCard}>
          <Input.TextArea
            aria-label="新版 OpenAPI JSON"
            value={newText}
            onChange={(event) => setNewText(event.target.value)}
            placeholder="粘贴新版 OpenAPI 3.x JSON"
            autoSize={{ minRows: 16, maxRows: 28 }}
            className={styles.jsonInput}
            spellCheck={false}
            status={errors.new ? 'error' : undefined}
          />
          {errors.new ? (
            <Alert className={styles.sideError} type="error" showIcon message={errors.new} />
          ) : null}
        </Card>
      </div>

      {!outcome ? (
        <Alert
          type="warning"
          showIcon
          message="请在两侧分别粘贴旧版和新版 OpenAPI 3.x JSON，或载入示例。"
        />
      ) : null}

      {report ? (
        <section className={styles.results} aria-label="破坏性变更结果">
          <div className={styles.statGrid}>
            <div className={`${styles.statCard} ${styles.statDanger}`}>
              <div className={styles.statValue}>{report.summary.breakingChanges}</div>
              <div className={styles.statLabel}>变更总数</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{report.summary.endpointsRemoved}</div>
              <div className={styles.statLabel}>端点删除</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{report.summary.parametersAddedRequired}</div>
              <div className={styles.statLabel}>新增必填参数</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{report.summary.parametersBecameRequired}</div>
              <div className={styles.statLabel}>可选变必填</div>
            </div>
          </div>

          <div className={styles.endpointSummary}>
            旧版 {report.summary.oldEndpoints} 个操作 · 新版 {report.summary.newEndpoints} 个操作 ·
            保留 {report.summary.retainedEndpoints} 个操作 · OpenAPI {report.openapi.oldVersion} →{' '}
            {report.openapi.newVersion}
          </div>

          <Card size="small">
            <div className={styles.resultToolbar}>
              <Space wrap className={styles.filters}>
                <Select<ChangeTypeFilter>
                  aria-label="按变更类型筛选"
                  value={typeFilter}
                  options={FILTER_OPTIONS}
                  onChange={setTypeFilter}
                  className={styles.typeSelect}
                />
                <Input.Search
                  aria-label="搜索变更"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索 path、method、参数名或位置"
                  allowClear
                  className={styles.searchInput}
                />
                <Text type="secondary">
                  显示 {findings.length} / {report.findings.length} 条
                </Text>
              </Space>
              <Space wrap className={styles.exportButtons}>
                <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy('json')}>
                  复制 JSON
                </Button>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => handleCopy('markdown')}
                >
                  复制 Markdown
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleDownload('json')}
                >
                  JSON
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleDownload('markdown')}
                >
                  Markdown
                </Button>
              </Space>
            </div>

            <Table<BreakingChange>
              rowKey="id"
              columns={columns}
              dataSource={findings}
              size="small"
              scroll={{ x: 830 }}
              pagination={{ pageSize: 10, showSizeChanger: true, hideOnSinglePage: true }}
              locale={{
                emptyText:
                  report.findings.length === 0
                    ? '限定的两类规则下未发现变更；这不代表完全兼容。'
                    : '没有符合当前筛选和搜索条件的变更。',
              }}
              expandable={{
                expandedRowRender: (finding) => (
                  <div className={styles.details}>
                    <div className={styles.sources}>
                      <span>旧版来源：{finding.beforeSource || '无'}</span>
                      <span>新版来源：{finding.afterSource || '无'}</span>
                    </div>
                    <div className={styles.snapshotGrid}>
                      <div>
                        <div className={styles.snapshotTitle}>旧版定义</div>
                        <pre>{JSON.stringify(finding.before, null, 2)}</pre>
                      </div>
                      <div>
                        <div className={styles.snapshotTitle}>新版定义</div>
                        <pre>{JSON.stringify(finding.after, null, 2)}</pre>
                      </div>
                    </div>
                  </div>
                ),
              }}
            />
          </Card>
        </section>
      ) : null}
    </div>
  );
};

export default OpenApiBreakingChangeChecker;
