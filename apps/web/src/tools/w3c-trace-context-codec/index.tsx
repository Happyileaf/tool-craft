'use client';

import React, { useMemo, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CopyOutlined,
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  buildTracestate,
  generateTraceparent,
  isSampled,
  parseTraceparent,
  parseTracestate,
  type TracestateMember,
} from './utils/traceContext';
import { FIELD_LENGTHS, SAMPLE_TRACEPARENT, SAMPLE_TRACESTATE } from './constants';
import styles from './index.module.css';

const { Text, Paragraph, Title } = Typography;

type Mode = 'generate' | 'parse' | 'tracestate';

/**
 * W3C Trace Context 编解码器：本地生成、解析与校验
 * traceparent / tracestate 请求头（W3C Trace Context Level 2）。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const W3cTraceContextCodec: React.FC<ToolComponentProps> = (_props) => {
  const [mode, setMode] = useState<Mode>('generate');

  // ---- 生成 tab 状态 ----
  const [sampled, setSampled] = useState(true);
  const [generated, setGenerated] = useState<string>(() => generateTraceparent(true));

  // ---- 解析 tab 状态 ----
  const [parseInput, setParseInput] = useState(SAMPLE_TRACEPARENT);

  // ---- tracestate tab 状态 ----
  const [stateInput, setStateInput] = useState(SAMPLE_TRACESTATE);
  const [members, setMembers] = useState<TracestateMember[]>([
    { key: 'congo', value: 't61rcWkgMzE' },
    { key: 'rojo', value: '00f067aa0ba902b7' },
  ]);

  const parseResult = useMemo(() => parseTraceparent(parseInput), [parseInput]);
  const stateResult = useMemo(() => parseTracestate(stateInput), [stateInput]);
  const builtState = useMemo(() => buildTracestate(members), [members]);

  const handleCopy = async (text: string) => {
    await copyToClipboard(text);
    message.success('已复制到剪贴板');
  };

  const regenerate = () => {
    setGenerated(generateTraceparent(sampled));
  };

  const updateMember = (index: number, patch: Partial<TracestateMember>) => {
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  };

  const addMember = () => {
    setMembers((prev) => [...prev, { key: '', value: '' }]);
  };

  const removeMember = (index: number) => {
    setMembers((prev) => prev.filter((_, i) => i !== index));
  };

  const parseColumns = [
    { title: '字段', dataIndex: 'field', key: 'field', width: 130 },
    {
      title: '值',
      dataIndex: 'value',
      key: 'value',
      render: (value: string) => <Text className={styles.mono}>{value}</Text>,
    },
    { title: '说明', dataIndex: 'desc', key: 'desc' },
  ];

  const parseRows = parseResult.parts
    ? [
        {
          key: 'version',
          field: 'version',
          value: parseResult.parts.version,
          desc: `版本号，当前固定为 00（${FIELD_LENGTHS.version} hex）`,
        },
        {
          key: 'traceId',
          field: 'trace-id',
          value: parseResult.parts.traceId,
          desc: `整条追踪的唯一 ID（${FIELD_LENGTHS.traceId} hex / 16 字节）`,
        },
        {
          key: 'parentId',
          field: 'parent-id',
          value: parseResult.parts.parentId,
          desc: `当前 Span 的 ID（${FIELD_LENGTHS.parentId} hex / 8 字节）`,
        },
        {
          key: 'flags',
          field: 'trace-flags',
          value: parseResult.parts.traceFlags,
          desc: isSampled(parseResult.parts.traceFlags)
            ? '标志位：bit0 = 1，已采样（sampled）'
            : '标志位：bit0 = 0，未采样',
        },
      ]
    : [];

  return (
    <div className={styles.container}>
      <Tag color="blue">纯浏览器本地计算，追踪 ID 不会上传，符合 W3C Trace Context Level 2</Tag>

      <Segmented<Mode>
        value={mode}
        onChange={(value) => setMode(value)}
        options={[
          { label: '生成 traceparent', value: 'generate' },
          { label: '解析校验', value: 'parse' },
          { label: 'tracestate 编辑', value: 'tracestate' },
        ]}
      />

      {mode === 'generate' && (
        <Card title="生成 traceparent 请求头" className={styles.card}>
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Checkbox
              checked={sampled}
              onChange={(e) => {
                setSampled(e.target.checked);
                setGenerated(generateTraceparent(e.target.checked));
              }}
            >
              置位 sampled 标志（trace-flags = 01）
            </Checkbox>
            <Alert
              type="info"
              showIcon
              message="trace-id 与 parent-id 由 Web Crypto 安全随机数生成，保证非全零"
            />
            <Paragraph className={styles.headerOutput} copyable={false}>
              {generated}
            </Paragraph>
            <Space>
              <Button type="primary" icon={<ReloadOutlined />} onClick={regenerate}>
                重新生成
              </Button>
              <Button icon={<CopyOutlined />} onClick={() => handleCopy(generated)}>
                复制头字段
              </Button>
            </Space>
            <Text className={styles.hint}>
              结构：version-trace-id-parent-id-trace-flags，四段以连字符分隔
            </Text>
          </Space>
        </Card>
      )}

      {mode === 'parse' && (
        <div className={styles.panels}>
          <Card title="输入 traceparent" className={styles.card}>
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <Input.TextArea
                className={styles.mono}
                rows={4}
                value={parseInput}
                onChange={(e) => setParseInput(e.target.value)}
                placeholder="00-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx-xxxxxxxxxxxxxxxx-01"
              />
              <Space wrap>
                <Button onClick={() => setParseInput(SAMPLE_TRACEPARENT)}>载入示例</Button>
                <Button onClick={() => setParseInput('')}>清空</Button>
              </Space>
            </Space>
          </Card>

          <Card title="解析结果" className={styles.card}>
            {parseResult.valid ? (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Alert type="success" showIcon message="traceparent 合法" />
                <Table
                  size="small"
                  pagination={false}
                  columns={parseColumns}
                  dataSource={parseRows}
                />
                <Button
                  icon={<CopyOutlined />}
                  onClick={() => handleCopy(parseInput.trim())}
                >
                  复制原始头字段
                </Button>
              </Space>
            ) : (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Alert
                  type="error"
                  showIcon
                  message="traceparent 非法"
                  description={
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {parseResult.errors.map((err) => (
                        <li key={err}>{err}</li>
                      ))}
                    </ul>
                  }
                />
              </Space>
            )}
          </Card>
        </div>
      )}

      {mode === 'tracestate' && (
        <div className={styles.panels}>
          <Card title="解析 tracestate" className={styles.card}>
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <Input.TextArea
                className={styles.mono}
                rows={4}
                value={stateInput}
                onChange={(e) => setStateInput(e.target.value)}
                placeholder="vendor1=value1,vendor2=value2"
              />
              <Space wrap>
                <Button onClick={() => setStateInput(SAMPLE_TRACESTATE)}>载入示例</Button>
                <Button onClick={() => setStateInput('')}>清空</Button>
              </Space>
              {stateResult.valid ? (
                <Alert
                  type="success"
                  showIcon
                  message={`合法，共 ${stateResult.members.length} 个成员，顺序保持`}
                />
              ) : (
                <Alert
                  type="error"
                  showIcon
                  message="tracestate 非法"
                  description={
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {stateResult.errors.map((err) => (
                        <li key={err}>{err}</li>
                      ))}
                    </ul>
                  }
                />
              )}
              {stateResult.warnings.map((w) => (
                <Alert key={w} type="warning" showIcon message={w} />
              ))}
            </Space>
          </Card>

          <Card
            title="成员编辑与拼装"
            className={styles.card}
            extra={<Tag color="blue">{members.length}/32</Tag>}
          >
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <div className={styles.memberList}>
                {members.length === 0 && <Empty description="暂无成员" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
                {members.map((member, index) => (
                  <div className={styles.memberRow} key={index}>
                    <Input
                      placeholder="key"
                      value={member.key}
                      onChange={(e) => updateMember(index, { key: e.target.value })}
                    />
                    <Text>=</Text>
                    <Input
                      placeholder="value"
                      value={member.value}
                      onChange={(e) => updateMember(index, { value: e.target.value })}
                    />
                    <Button
                      danger
                      type="text"
                      icon={<DeleteOutlined />}
                      onClick={() => removeMember(index)}
                      aria-label={`删除成员 ${index + 1}`}
                    />
                  </div>
                ))}
              </div>
              <Button
                block
                icon={<PlusOutlined />}
                onClick={addMember}
                disabled={members.length >= 32}
              >
                添加成员
              </Button>
              <Title level={5} style={{ margin: 0 }}>
                拼装输出
              </Title>
              <Paragraph className={styles.headerOutput}>{builtState || '（空）'}</Paragraph>
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                disabled={builtState === ''}
                onClick={() => handleCopy(builtState)}
              >
                复制 tracestate
              </Button>
            </Space>
          </Card>
        </div>
      )}
    </div>
  );
};

export default W3cTraceContextCodec;
