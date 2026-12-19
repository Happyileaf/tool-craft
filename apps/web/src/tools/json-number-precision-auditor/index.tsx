'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Input, Statistic, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ClearOutlined, ReloadOutlined } from '@ant-design/icons';
import { DEFAULT_JSON } from './constants';
import { auditJsonNumbers, type NumberPrecisionIssue } from './utils/audit';
import styles from './index.module.css';

const columns: ColumnsType<NumberPrecisionIssue> = [
  {
    title: 'JSON Pointer',
    dataIndex: 'pointer',
    render: (pointer: string) => (
      <span className={`${styles.mono} ${styles.pointer}`}>{pointer || '（根值）'}</span>
    ),
  },
  {
    title: '原始数字',
    dataIndex: 'raw',
    width: 240,
    render: (raw: string) => <span className={`${styles.mono} ${styles.raw}`}>{raw}</span>,
  },
  {
    title: '位置',
    width: 110,
    render: (_, issue) => `${issue.line}:${issue.column}`,
  },
  {
    title: '风险',
    dataIndex: 'reason',
    render: (reason: string) => <span>{reason}</span>,
  },
];

const JsonNumberPrecisionAuditor: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput || DEFAULT_JSON);
  const result = React.useMemo(() => auditJsonNumbers(input), [input]);

  return (
    <div className={styles.container}>
      <Card title="JSON 输入">
        <Alert
          style={{ marginBottom: 12 }}
          type="info"
          showIcon
          message="只审计 JSON number 原始字面量；字符串中的数字不参与检查。工具不转换数字、不改写 JSON，也不执行 BigInt 运算。"
        />
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          autoSize={{ minRows: 10, maxRows: 26 }}
          className={styles.mono}
          aria-label="待审计 JSON"
          spellCheck={false}
        />
        <div style={{ marginTop: 12 }}>
          <Button icon={<ReloadOutlined />} onClick={() => setInput(DEFAULT_JSON)}>载入示例</Button>
          <Button style={{ marginLeft: 8 }} icon={<ClearOutlined />} onClick={() => setInput('')}>清空</Button>
        </div>
      </Card>

      <Card title="审计结果">
        {!result.valid && result.error ? (
          <Alert
            type="error"
            showIcon
            message={`JSON 语法错误（第 ${result.error.line} 行，第 ${result.error.column} 列）`}
            description={result.error.message}
          />
        ) : result.empty ? (
          <Alert type="info" showIcon message="等待输入" description="粘贴完整 JSON 后自动开始审计。" />
        ) : (
          <>
            <div className={styles.summary} style={{ marginBottom: 16 }}>
              <Statistic title="数字总数" value={result.totalNumbers} />
              <Statistic title="整数字面量" value={result.integerCount} />
              <Statistic
                title="超出安全整数范围"
                value={result.unsafeCount}
                valueStyle={{ color: result.unsafeCount > 0 ? '#cf1322' : '#3f8600' }}
              />
            </div>
            {result.unsafeCount === 0 ? (
              <Alert
                style={{ marginBottom: 16 }}
                type="success"
                showIcon
                message="未发现超出 JS 安全整数范围的整数字面量"
                description="普通小数和字符串数字不在本项风险检查范围内；这并不代表其他浮点数都能被精确表示。"
              />
            ) : (
              <Alert
                style={{ marginBottom: 16 }}
                type="warning"
                showIcon
                message={`发现 ${result.unsafeCount} 个需要关注的数字`}
                description="若调用方使用 JSON.parse 或其他 IEEE-754 number 解析器，这些整数可能被舍入。请将长 ID 作为字符串传输，或使用支持任意精度十进制解析的库。"
              />
            )}
            <Table
              rowKey={(issue) => `${issue.line}:${issue.column}:${issue.pointer}`}
              columns={columns}
              dataSource={result.issues}
              pagination={{ pageSize: 20, showSizeChanger: false }}
              size="small"
              scroll={{ x: 860 }}
              locale={{ emptyText: <Tag color="green">无风险项</Tag> }}
            />
          </>
        )}
      </Card>
    </div>
  );
};

export default JsonNumberPrecisionAuditor;
