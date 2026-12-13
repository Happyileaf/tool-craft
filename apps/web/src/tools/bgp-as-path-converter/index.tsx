'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, Space, Table, Tag, Typography, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { convertAsPath, type AsnEncodingInfo } from './utils/asPath';
import { DEFAULT_AS_PATH, PATH_PRESETS } from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/**
 * BGP AS 路径表示法转换器（RFC 5396 / RFC 6793）
 *
 * 解析 AS_SEQUENCE / AS_SET 文本，输出 ASPLAIN 与 ASDOT 两种规范写法，
 * 并逐 ASN 给出 2/4 字节编码信息与路径统计。全部计算在浏览器本地完成。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const BgpAsPathConverter: React.FC<ToolComponentProps> = (_props) => {
  const [raw, setRaw] = React.useState(DEFAULT_AS_PATH);
  const result = React.useMemo(() => convertAsPath(raw), [raw]);

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('已复制');
  };

  const detailColumns = [
    { title: '#', key: 'index', width: 56, render: (_: unknown, __: unknown, index: number) => index + 1 },
    { title: 'ASPLAIN', dataIndex: 'asplain', key: 'asplain', render: (v: string) => <Text className={styles.mono}>{v}</Text> },
    {
      title: 'ASDOT',
      dataIndex: 'asdot',
      key: 'asdot',
      render: (v: string) => <Text className={styles.mono}>{v}</Text>,
    },
    {
      title: '编码能力',
      key: 'encoding',
      render: (_: unknown, record: AsnEncodingInfo) => (
        <Space size={4} wrap>
          <Tag color={record.fits16Bit ? 'green' : 'orange'}>
            {record.fits16Bit ? '2 字节可编码' : '需 4 字节'}
          </Tag>
          {record.reservedAsTrans && <Tag color="red">AS_TRANS 23456 保留</Tag>}
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card} title="AS_PATH 输入">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message="RFC 5396：ASPLAIN 为纯十进制（65546），ASDOT 用 high.low 表示 4 字节 ASN（1.10）；花括号 { } 表示无序 AS_SET，其余为有序 AS_SEQUENCE。"
          />
          <Form layout="vertical">
            <Form.Item label="AS_PATH 文本（空格分隔，支持 { } 集合）">
              <Input.TextArea
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                placeholder="例如 65001 65002 { 1.0 65003 }"
                className={styles.mono}
                rows={3}
              />
            </Form.Item>
          </Form>
          <div className={styles.presetRow}>
            {PATH_PRESETS.map((preset) => (
              <Button key={preset.name} size="small" onClick={() => setRaw(preset.value)}>
                {preset.name}
              </Button>
            ))}
          </div>
          {result.error && <Alert type="error" showIcon message={result.error} />}
        </Space>
      </Card>

      {result.value && (
        <>
          <Card className={styles.card} title="规范化输出">
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <div className={styles.resultBox}>
                <span className={styles.resultLabel}>ASPLAIN（RFC 5396 十进制）</span>
                <span className={styles.resultValue}>{result.value.asplain}</span>
                <div>
                  <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(result.value?.asplain ?? '')}>
                    复制
                  </Button>
                </div>
              </div>
              <div className={styles.resultBox}>
                <span className={styles.resultLabel}>ASDOT（点分，2 字节 ASN 不加点）</span>
                <span className={styles.resultValue}>{result.value.asdot}</span>
                <div>
                  <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(result.value?.asdot ?? '')}>
                    复制
                  </Button>
                </div>
              </div>
            </Space>
          </Card>

          <Card className={styles.card} title="路径统计">
            <div className={styles.statGrid}>
              <div className={styles.statCell}>
                <span className={styles.resultLabel}>ASN 总数</span>
                <span className={styles.statValue}>{result.value.stats.totalAsns}</span>
              </div>
              <div className={styles.statCell}>
                <span className={styles.resultLabel}>去重数量</span>
                <span className={styles.statValue}>{result.value.stats.uniqueCount}</span>
              </div>
              <div className={styles.statCell}>
                <span className={styles.resultLabel}>AS_SEQUENCE 段</span>
                <span className={styles.statValue}>{result.value.stats.sequenceCount}</span>
              </div>
              <div className={styles.statCell}>
                <span className={styles.resultLabel}>AS_SET 段</span>
                <span className={styles.statValue}>{result.value.stats.setCount}</span>
              </div>
              <div className={styles.statCell}>
                <span className={styles.resultLabel}>需 4 字节 ASN</span>
                <span className={styles.statValue}>{result.value.stats.require32BitCount}</span>
              </div>
              <div className={styles.statCell}>
                <span className={styles.resultLabel}>AS_TRANS 命中</span>
                <span className={styles.statValue}>{result.value.stats.asTransCount}</span>
              </div>
            </div>
            <Text className={styles.hint} style={{ display: 'block', marginTop: 12 }}>
              2 字节 ASN 范围 0–65535；65535（AS23456）保留为 AS_TRANS，用于 4 字节 ASN 过渡。
              超过 65535 的 ASN 要求网络具备 RFC 6793 四字节 AS 能力。
            </Text>
          </Card>

          <Card className={styles.card} title="逐 ASN 编码详情">
            <Table
              size="small"
              rowKey={(_, index) => String(index)}
              columns={detailColumns}
              dataSource={result.value.details}
              pagination={false}
            />
          </Card>
        </>
      )}
    </div>
  );
};

export default BgpAsPathConverter;
