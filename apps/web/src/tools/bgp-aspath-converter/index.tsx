'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, Radio, Space, Table, Tag, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  AS4_SEQUENCE_TYPE,
  AS4_SET_TYPE,
  AS_SEQUENCE_TYPE,
  AS_SET_TYPE,
  AS_TRANS,
  describe16Bit,
  encode16Bit,
  formatAsPath,
  parseAsPath,
  toNotation,
} from './utils/aspath';
import { NOTATION_OPTIONS, PATH_PRESETS } from './constants';
import styles from './index.module.css';

type Notation = 'asplain' | 'asdot';

/**
 * BGP AS 路径表示法转换器：解析 AS_PATH 文本，在 ASPLAIN / ASDOT 间互转，
 * 并展示 RFC 6793 的 2 字节过渡编码。全部本地计算，无网络请求。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const BgpAsPathConverter: React.FC<ToolComponentProps> = (_props) => {
  const [raw, setRaw] = React.useState('65001 65002 {65003 65004} 1.10');
  const [notation, setNotation] = React.useState<Notation>('asplain');

  const parsed = React.useMemo(() => parseAsPath(raw), [raw]);
  const encoded = React.useMemo(() => encode16Bit(parsed.segments), [parsed.segments]);
  const asplainText = React.useMemo(() => formatAsPath(parsed.segments, 'asplain'), [parsed.segments]);
  const asdotText = React.useMemo(() => formatAsPath(parsed.segments, 'asdot'), [parsed.segments]);
  const displayText = notation === 'asplain' ? asplainText : asdotText;

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('复制成功');
  };

  // 扁平化所有 ASN，用于逐 ASN 表示法对照表
  const asnRows = React.useMemo(() => {
    const rows: Array<{
      key: string;
      index: number;
      value: number;
      asplain: string;
      asdot: string;
      high16: number;
      low16: number;
      width: string;
    }> = [];
    let counter = 0;
    parsed.segments.forEach((segment) => {
      segment.asns.forEach((asn) => {
        counter += 1;
        const info = toNotation(asn);
        if (info) {
          rows.push({
            key: `${counter}-${asn}`,
            index: counter,
            value: asn,
            asplain: info.asplain,
            asdot: info.asdot,
            high16: info.high16,
            low16: info.low16,
            width: info.is32Bit ? '4 字节' : '2 字节',
          });
        }
      });
    });
    return rows;
  }, [parsed.segments]);

  const segmentColumns = [
    { title: '#', dataIndex: 'index', key: 'index', width: 56 },
    {
      title: 'ASN (ASPLAIN)',
      dataIndex: 'asplain',
      key: 'asplain',
      render: (value: string) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: 'ASN (ASDOT)',
      dataIndex: 'asdot',
      key: 'asdot',
      render: (value: string) => <span className={styles.mono}>{value}</span>,
    },
    { title: 'high16', dataIndex: 'high16', key: 'high16', render: (v: number) => <span className={styles.mono}>{v}</span> },
    { title: 'low16', dataIndex: 'low16', key: 'low16', render: (v: number) => <span className={styles.mono}>{v}</span> },
    {
      title: '位宽',
      dataIndex: 'width',
      key: 'width',
      render: (value: string) => <Tag color={value === '4 字节' ? 'orange' : 'default'}>{value}</Tag>,
    },
  ];

  const encodedColumns = [
    {
      title: '段类型',
      dataIndex: 'kind',
      key: 'kind',
      render: (kind: 'sequence' | 'set') => (
        <Tag color={kind === 'set' ? 'purple' : 'blue'}>{kind === 'set' ? 'AS_SET' : 'AS_SEQUENCE'}</Tag>
      ),
    },
    {
      title: '2 字节类型码',
      key: 'type16',
      render: (_: unknown, record: { kind: 'sequence' | 'set' }) =>
        record.kind === 'sequence' ? AS_SEQUENCE_TYPE : AS_SET_TYPE,
    },
    {
      title: '4 字节类型码',
      key: 'type32',
      render: (_: unknown, record: { kind: 'sequence' | 'set' }) =>
        record.kind === 'sequence' ? AS4_SEQUENCE_TYPE : AS4_SET_TYPE,
    },
    {
      title: '编码后 16 位值',
      dataIndex: 'values',
      key: 'values',
      render: (values: number[]) => (
        <span className={styles.mono}>
          {values.map((value) => (
            <Tag key={value} color={value === AS_TRANS ? 'red' : 'default'}>
              {value} (0x{value.toString(16).toUpperCase().padStart(4, '0')})
            </Tag>
          ))}
        </span>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">
            RFC 5396 文本表示 + RFC 6793 四字节 ASN；纯浏览器本地解析，路径数据不上传
          </Tag>

          <Space wrap>
            {PATH_PRESETS.map((preset) => (
              <Button key={preset.name} size="small" onClick={() => setRaw(preset.value)}>
                {preset.name}
              </Button>
            ))}
          </Space>

          <Form layout="vertical">
            <Form.Item label="AS_PATH 输入（空格分隔，花括号 {} 表示 AS_SET，支持 ASPLAIN 与 high16.low16 ASDOT 混写）">
              <Input.TextArea
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 4 }}
                spellCheck={false}
                className={styles.mono}
              />
            </Form.Item>
          </Form>

          {parsed.errors.map((error) => (
            <Alert key={error} type="error" showIcon message={error} />
          ))}

          {parsed.segments.length > 0 && (
            <>
              <Form layout="inline">
                <Form.Item label="输出表示法">
                  <Radio.Group
                    value={notation}
                    onChange={(event) => setNotation(event.target.value as Notation)}
                    options={NOTATION_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
                    optionType="button"
                    buttonStyle="solid"
                  />
                </Form.Item>
              </Form>

              <div className={styles.outputBox}>
                <div className={styles.outputHeader}>
                  <span className={styles.outputLabel}>规范化 {notation === 'asplain' ? 'ASPLAIN' : 'ASDOT'} 路径</span>
                  <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(displayText)}>
                    复制
                  </Button>
                </div>
                <code className={styles.outputCode}>{displayText}</code>
              </div>

              <div className={styles.outputBox}>
                <div className={styles.outputHeader}>
                  <span className={styles.outputLabel}>另一种表示法对照（{notation === 'asplain' ? 'ASDOT' : 'ASPLAIN'}）</span>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopy(notation === 'asplain' ? asdotText : asplainText)}
                  >
                    复制
                  </Button>
                </div>
                <code className={styles.outputCode}>
                  {notation === 'asplain' ? asdotText : asplainText}
                </code>
              </div>
            </>
          )}
        </Space>
      </Card>

      {asnRows.length > 0 && (
        <Card className={styles.card} title="逐 ASN 表示法与高低字对照" size="small">
          <Table size="small" columns={segmentColumns} dataSource={asnRows} pagination={false} />
        </Card>
      )}

      {encoded.length > 0 && (
        <Card
          className={styles.card}
          size="small"
          title={`2 字节 AS_PATH 过渡编码（4 字节 ASN 展开为 AS_TRANS=${AS_TRANS} + low16）`}
        >
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Table
              size="small"
              columns={encodedColumns}
              dataSource={encoded.map((segment, i) => ({ ...segment, key: i }))}
              pagination={false}
            />
            <pre className={styles.hexDump}>{describe16Bit(encoded)}</pre>
            <p className={styles.hint}>
              红色标签 AS_TRANS（23456 / 0x5BA0）是 RFC 6793 保留值；新speaker 同时通过 AS4_PATH（类型 {AS4_SEQUENCE_TYPE}/{AS4_SET_TYPE}）携带原始 32 位 ASN。
            </p>
          </Space>
        </Card>
      )}
    </div>
  );
};

export default BgpAsPathConverter;
