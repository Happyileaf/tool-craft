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
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import {
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  ACTION_META,
  ACTION_OPTIONS,
  CHANGE_STATUS_META,
  DEFAULT_SAMPLE_INPUT,
  SENSITIVE_HINT,
} from './constants';
import {
  exportSummaryJson,
  filterResources,
  parsePlanJson,
  type ActionCategory,
  type ResourceChange,
} from './utils/plan';
import styles from './index.module.css';

type ActionFilter = ActionCategory | 'all';

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color?: string;
}) {
  return (
    <div className={styles.statCard}>
      <div className={styles.statValue} style={color ? { color } : undefined}>
        {value}
      </div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  );
}

function ReplaceOrder({ actions }: { actions: string[] }) {
  if (actions.length !== 2 || !actions.includes('delete') || !actions.includes('create')) {
    return null;
  }
  return (
    <span className={styles.orderHint}>
      {actions[0] === 'delete' ? '先销毁后创建' : '先创建后销毁'}
    </span>
  );
}

const TerraformPlanReviewer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [raw, setRaw] = React.useState(defaultInput || DEFAULT_SAMPLE_INPUT);
  const [action, setAction] = React.useState<ActionFilter>('all');
  const [address, setAddress] = React.useState('');
  const [module, setModule] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const parsed = React.useMemo(() => parsePlanJson(raw), [raw]);
  const resources = parsed.ok ? parsed.resources : [];
  const filters = React.useMemo(() => ({ action, address, module }), [action, address, module]);
  const visibleResources = React.useMemo(
    () => filterResources(resources, filters),
    [resources, filters],
  );
  const selectedResource =
    visibleResources.find((resource) => resource.id === selectedId) ?? null;
  const exportJson = React.useMemo(
    () => exportSummaryJson(resources, filters),
    [resources, filters],
  );

  const resetFilters = () => {
    setAction('all');
    setAddress('');
    setModule('');
  };

  const copyExport = async () => {
    try {
      await copyToClipboard(exportJson);
      message.success('已复制当前筛选结果的摘要 JSON');
    } catch {
      message.error('复制失败，请手动选择并复制导出内容');
    }
  };

  const downloadExport = () => {
    const blob = new Blob([exportJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'terraform-plan-summary.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const columns = [
    {
      title: 'address',
      dataIndex: 'address',
      key: 'address',
      width: 280,
      render: (value: string, record: ResourceChange) => (
        <Space size={4} direction="vertical" className={styles.cellStack}>
          <span className={`${styles.mono} ${styles.address}`}>{value || '—'}</span>
          <ReplaceOrder actions={record.actions} />
        </Space>
      ),
    },
    {
      title: 'module',
      dataIndex: 'module',
      key: 'module',
      width: 170,
      render: (value: string) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: 'type',
      dataIndex: 'type',
      key: 'type',
      width: 170,
      render: (value: string) => <span className={styles.mono}>{value || '—'}</span>,
    },
    {
      title: 'name',
      dataIndex: 'name',
      key: 'name',
      width: 130,
      render: (value: string) => <span className={styles.mono}>{value || '—'}</span>,
    },
    {
      title: 'provider_name',
      dataIndex: 'provider_name',
      key: 'provider_name',
      width: 230,
      ellipsis: true,
      render: (value: string) => (
        <Tooltip title={value}>
          <span className={styles.mono}>{value || '—'}</span>
        </Tooltip>
      ),
    },
    {
      title: '动作',
      key: 'actions',
      width: 190,
      render: (_: unknown, record: ResourceChange) => {
        const meta = ACTION_META[record.category];
        return (
          <Space size={6} wrap>
            <Tag color={meta.color}>{meta.label}</Tag>
            <span className={styles.mono}>{record.actions.join(', ')}</span>
          </Space>
        );
      },
    },
    {
      title: '变更顶层键',
      dataIndex: 'changedKeys',
      key: 'changedKeys',
      width: 220,
      render: (keys: string[], record: ResourceChange) => {
        if (keys.length === 0) return <span className={styles.muted}>—</span>;
        const shown = keys.slice(0, 3);
        return (
          <Space size={4} wrap>
            {shown.map((key) => {
              const change = record.keyChanges.find((item) => item.key === key);
              return (
                <Tag key={key} color={change ? CHANGE_STATUS_META[change.status].color : undefined}>
                  <span className={styles.mono}>{key}</span>
                </Tag>
              );
            })}
            {keys.length > shown.length ? <Tag>+{keys.length - shown.length}</Tag> : null}
          </Space>
        );
      },
    },
  ];

  return (
    <div className={styles.container}>
      <Alert type="warning" showIcon message="敏感信息提示" description={SENSITIVE_HINT} />

      <Card
        title="Terraform Plan JSON"
        extra={
          <Space wrap>
            <Button size="small" onClick={() => setRaw(DEFAULT_SAMPLE_INPUT)}>
              载入示例
            </Button>
            <Button size="small" onClick={() => setRaw('')}>
              清空
            </Button>
            <Upload
              accept=".json,application/json"
              showUploadList={false}
              beforeUpload={(file) => {
                void file
                  .text()
                  .then((text) => {
                    setRaw(text);
                    setSelectedId(null);
                  })
                  .catch(() => message.error('读取本地文件失败，请重试或直接粘贴 JSON'));
                return false;
              }}
            >
              <Button size="small" icon={<UploadOutlined />}>
                上传 JSON
              </Button>
            </Upload>
          </Space>
        }
      >
        <p className={styles.hint}>
          粘贴或上传 <code>terraform show -json</code> 的单个计划文件。工具只读取
          <code> resource_changes</code>，忽略其他顶层字段；不解析 HCL、不执行 Terraform、不访问云平台。
        </p>
        <Input.TextArea
          className={styles.inputArea}
          value={raw}
          onChange={(event) => {
            setRaw(event.target.value);
            setSelectedId(null);
          }}
          autoSize={{ minRows: 8, maxRows: 20 }}
          spellCheck={false}
          placeholder='{"format_version":"1.2","resource_changes":[...]}'
        />
      </Card>

      {!parsed.ok ? (
        <Alert type="error" showIcon message="无法解析计划" description={parsed.error} />
      ) : (
        <>
          <Card title="变更统计（全部资源）">
            <div className={styles.statGrid}>
              <StatCard label="资源总数" value={parsed.summary.total} />
              <StatCard
                label="创建"
                value={parsed.summary.counts.create}
                color={parsed.summary.counts.create > 0 ? '#389e0d' : undefined}
              />
              <StatCard
                label="更新"
                value={parsed.summary.counts.update}
                color={parsed.summary.counts.update > 0 ? '#1677ff' : undefined}
              />
              <StatCard
                label="删除"
                value={parsed.summary.counts.delete}
                color={parsed.summary.counts.delete > 0 ? '#cf1322' : undefined}
              />
              <StatCard
                label="替换"
                value={parsed.summary.counts.replace}
                color={parsed.summary.counts.replace > 0 ? '#d4380d' : undefined}
              />
              <StatCard label="无操作" value={parsed.summary.counts['no-op']} />
              <StatCard label="读取" value={parsed.summary.counts.read} />
              <StatCard label="其他" value={parsed.summary.counts.other} />
            </div>
          </Card>

          <Card
            title="资源变更清单"
            extra={
              <Space wrap>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  disabled={!parsed.ok}
                  onClick={() => void copyExport()}
                >
                  复制摘要 JSON
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={downloadExport}
                >
                  导出筛选结果
                </Button>
              </Space>
            }
          >
            <div className={styles.filterBar}>
              <Select<ActionFilter>
                className={styles.actionSelect}
                value={action}
                options={ACTION_OPTIONS}
                onChange={setAction}
                aria-label="按动作分类筛选"
              />
              <Input
                allowClear
                className={styles.searchInput}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="地址子串，如 aws_instance.web"
                aria-label="按地址筛选"
              />
              <Input
                allowClear
                className={styles.searchInput}
                value={module}
                onChange={(event) => setModule(event.target.value)}
                placeholder="模块子串，如 module.app；根模块为 root"
                aria-label="按模块筛选"
              />
              <Button icon={<ReloadOutlined />} onClick={resetFilters}>
                重置筛选
              </Button>
              <span className={styles.resultCount}>
                当前显示 {visibleResources.length} / {resources.length} 条；删除与替换优先，随后按地址排序。
              </span>
            </div>

            <Table<ResourceChange>
              className={styles.table}
              size="small"
              rowKey="id"
              columns={columns}
              dataSource={visibleResources}
              scroll={{ x: 1390 }}
              pagination={{
                pageSize: 10,
                showSizeChanger: true,
                showTotal: (total) => `共 ${total} 条`,
              }}
              rowSelection={{
                type: 'radio',
                selectedRowKeys: selectedId ? [selectedId] : [],
                onChange: (keys) => {
                  const key = keys[0];
                  if (typeof key === 'string') setSelectedId(key);
                },
              }}
              onRow={(record) => ({
                onClick: () => setSelectedId(record.id),
                className: record.id === selectedId ? styles.selectedRow : undefined,
              })}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      resources.length === 0
                        ? '这是一个合法的空计划：resource_changes 为空。'
                        : '没有符合当前筛选条件的资源。'
                    }
                  />
                ),
              }}
            />
          </Card>

          <Card title="变更字段详情（仅键名，不展示属性值）">
            {selectedResource ? (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Descriptions size="small" bordered column={{ xs: 1, md: 2 }}>
                  <Descriptions.Item label="address" span={2}>
                    <span className={styles.mono}>{selectedResource.address || '—'}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="module">
                    <span className={styles.mono}>{selectedResource.module}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="name">
                    <span className={styles.mono}>{selectedResource.name || '—'}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="type">
                    <span className={styles.mono}>{selectedResource.type || '—'}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="provider_name">
                    <span className={styles.mono}>{selectedResource.provider_name || '—'}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="actions" span={2}>
                    <Space wrap>
                      <Tag color={ACTION_META[selectedResource.category].color}>
                        {ACTION_META[selectedResource.category].label}
                      </Tag>
                      <span className={styles.mono}>{selectedResource.actions.join(', ')}</span>
                      <ReplaceOrder actions={selectedResource.actions} />
                    </Space>
                  </Descriptions.Item>
                </Descriptions>

                {selectedResource.keyChanges.length === 0 ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="未检测到 before / after 顶层键差异"
                  />
                ) : (
                  <div className={styles.keyList}>
                    {selectedResource.keyChanges.map((change) => {
                      const meta = CHANGE_STATUS_META[change.status];
                      return (
                        <div key={change.key} className={styles.keyRow}>
                          <Tag color={meta.color}>{meta.label}</Tag>
                          <span className={`${styles.mono} ${styles.keyName}`}>{change.key}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className={styles.hint}>
                  字段差异按顶层键列出；嵌套对象内部变化只报告其所属顶层键。这里不展示完整 before /
                  after 值，也不推断云端实际状态。
                </p>
              </Space>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="选择上方一行，查看 added / changed / removed 字段键名"
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export { DEFAULT_SAMPLE_INPUT };

export default TerraformPlanReviewer;
