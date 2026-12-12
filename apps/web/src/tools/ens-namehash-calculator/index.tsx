'use client';

import React, { useMemo, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Empty, Input, Space, Table, Tag, Typography, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { namehash } from './utils/namehash';
import { SAMPLE_NAME } from './constants';
import styles from './index.module.css';

const { Text, Title, Paragraph } = Typography;

/**
 * ENS Namehash 计算器：按 EIP-137 在浏览器本地计算 ENS 域名 namehash，
 * 展示逐级 label hash 与累计 node。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const EnsNamehashCalculator: React.FC<ToolComponentProps> = (_props) => {
  const [input, setInput] = useState(SAMPLE_NAME);

  const result = useMemo(() => namehash(input), [input]);

  const handleCopy = async (text: string) => {
    await copyToClipboard(text);
    message.success('已复制到剪贴板');
  };

  const stepColumns = [
    { title: '顺序', key: 'index', width: 70, render: (_: unknown, __: unknown, i: number) => i + 1 },
    { title: '标签 label', dataIndex: 'label', key: 'label', width: 140 },
    { title: 'label hash = keccak256(label)', dataIndex: 'labelHash', key: 'labelHash' },
    { title: '累计 node', dataIndex: 'node', key: 'node' },
  ];

  return (
    <div className={styles.container}>
      <Tag color="blue">纯浏览器本地计算，域名不会上传，依据 EIP-137 与零依赖 Keccak-256</Tag>

      <Card title="域名输入">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input
            size="large"
            className={styles.mono}
            placeholder="例如 foo.eth（留空表示根域）"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            allowClear
          />
          <Space wrap>
            <Button onClick={() => setInput(SAMPLE_NAME)}>载入示例 foo.eth</Button>
            <Button onClick={() => setInput('')}>根域（空串）</Button>
          </Space>
          {result.warnings.map((w) => (
            <Alert key={w} type="warning" showIcon message={w} />
          ))}
          {!result.ok &&
            result.errors.map((err) => (
              <Alert key={err} type="error" showIcon message={err} />
            ))}
        </Space>
      </Card>

      {result.ok && (
        <>
          <Card title="Namehash 结果（EIP-137 node）">
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <div className={styles.nodeBox}>{result.node}</div>
              <Space wrap>
                <Button
                  type="primary"
                  icon={<CopyOutlined />}
                  onClick={() => handleCopy(result.node ?? '')}
                >
                  复制 node
                </Button>
                <Tag color="blue">{result.labels.length} 级标签</Tag>
                <Tag>{result.steps.length} 次 keccak256 迭代</Tag>
              </Space>
              <Paragraph className={styles.hint}>
                迭代规则（自右向左）：node = keccak256(node ‖ keccak256(label))，node 初始为 32
                字节全零。
              </Paragraph>
            </Space>
          </Card>

          <Card title="逐级展开（从顶级域到最左标签）">
            {result.steps.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="根域无标签，node 为 32 字节全零"
              />
            ) : (
              <Table
                className={styles.stepTable}
                size="small"
                pagination={false}
                columns={stepColumns}
                dataSource={result.steps.map((step, index) => ({ ...step, key: index }))}
                scroll={{ x: 'max-content' }}
              />
            )}
          </Card>

          <Card title="规范化标签数组">
            {result.labels.length === 0 ? (
              <Text className={styles.mono}>[]（根域）</Text>
            ) : (
              <Space wrap>
                {result.labels.map((label, i) => (
                  <Tag icon={<Text type="secondary">{i}</Text>} key={`${label}-${i}`}>
                    {label}
                  </Tag>
                ))}
              </Space>
            )}
          </Card>

          <Title level={5} className={styles.hint}>
            说明：输入按 NFKC 归一化并转小写后参与计算；完整 UTS-46 国际化域名处理由 ENS
            注册器在链上完成。
          </Title>
        </>
      )}
    </div>
  );
};

export default EnsNamehashCalculator;
