'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Card, Input, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DEFAULT_GITMODULES, DEFAULT_STATUS } from './constants';
import { checkGitmodules, type Submodule } from './utils/gitmodules';
import styles from './index.module.css';

const GitmodulesStatusChecker: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [configInput, setConfigInput] = React.useState(defaultInput || DEFAULT_GITMODULES);
  const [statusInput, setStatusInput] = React.useState(DEFAULT_STATUS);
  const result = React.useMemo(() => checkGitmodules(configInput, statusInput), [configInput, statusInput]);
  const errors = result.issues.filter((issue) => issue.severity === 'error').length;
  const warnings = result.issues.length - errors;

  const columns: ColumnsType<Submodule> = [
    { title: '名称', dataIndex: 'name', render: (value: string, row) => <span>{value}<div className={styles.mono} style={{ fontSize: 12 }}>配置第 {row.nameLine} 行</div></span> },
    { title: '路径', dataIndex: 'path', render: (value?: string) => <span className={styles.mono}>{value || '—'}</span> },
    { title: 'URL', dataIndex: 'url', render: (value?: string) => <span className={styles.mono} style={{ wordBreak: 'break-all' }}>{value || '—'}</span> },
    { title: '分支', dataIndex: 'branch', render: (value?: string) => value || '—' },
    {
      title: 'Status',
      render: (_, row) => row.status ? (
        <Space direction="vertical" size={2}>
          <Tag color={row.status.flag === ' ' ? 'green' : row.status.flag === '-' ? 'default' : 'red'}>
            {JSON.stringify(row.status.flag)} {row.status.label}
          </Tag>
          <span className={styles.mono} style={{ fontSize: 12 }}>{row.status.commit.slice(0, 12)}{row.status.describe ? ` · ${row.status.describe}` : ''}</span>
        </Space>
      ) : result.statusProvided ? <Tag color="orange">缺少状态</Tag> : '未提供 status',
    },
  ];

  return (
    <div className={styles.container}>
      <Card title=".gitmodules 配置">
        <Input.TextArea
          value={configInput}
          onChange={(event) => setConfigInput(event.target.value)}
          autoSize={{ minRows: 7, maxRows: 18 }}
          className={styles.mono}
          aria-label="gitmodules 配置"
        />
      </Card>
      <Card title="git submodule status（可选）">
        <Alert style={{ marginBottom: 12 }} type="info" showIcon message="直接粘贴命令的原始输出。行首空格、-、+、U 具有不同含义；本工具不会执行 Git。" />
        <Input.TextArea
          value={statusInput}
          onChange={(event) => setStatusInput(event.target.value)}
          autoSize={{ minRows: 5, maxRows: 14 }}
          className={styles.mono}
          aria-label="submodule status 输出"
        />
      </Card>
      <Card title={`检查结果 · ${errors} 个错误 / ${warnings} 个警告`}>
        {result.issues.length > 0 ? (
          <div className={styles.issueList} style={{ marginBottom: 16 }}>
            {result.issues.map((issue, index) => (
              <Alert
                key={`${issue.line}-${index}`}
                type={issue.severity === 'error' ? 'error' : 'warning'}
                showIcon
                message={`${issue.line ? `第 ${issue.line} 行 · ` : ''}${issue.message}`}
              />
            ))}
          </div>
        ) : <Alert style={{ marginBottom: 16 }} type="success" showIcon message={result.statusProvided ? '配置与已提供的 status 关联检查未发现问题。' : '配置检查未发现问题；未提供 status，因此未检查初始化或提交状态。'} />}
        <Table rowKey={(row) => `${row.name}-${row.nameLine}`} columns={columns} dataSource={result.modules} pagination={false} size="small" scroll={{ x: 860 }} />
      </Card>
    </div>
  );
};

export default GitmodulesStatusChecker;
