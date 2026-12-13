'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, List, Space, Tabs, Tag, Typography, message } from 'antd';
import { CopyOutlined, GlobalOutlined, SwapOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { multicastIpToMac, multicastMacToIps } from './utils/multicastMac';
import { DEFAULT_IP, DEFAULT_MAC, FORWARD_PRESETS, REVERSE_PRESETS } from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/**
 * IPv4 组播地址 → 以太网组播 MAC 映射计算器（RFC 1112）
 *
 * 支持正向（组播 IP → MAC）与反向（MAC → 32 个候选组播 IP）映射，
 * 内置范围识别与映射窗口边界校验。全部计算在浏览器本地完成。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const Ipv4MulticastMacMapper: React.FC<ToolComponentProps> = (_props) => {
  const [ipInput, setIpInput] = React.useState(DEFAULT_IP);
  const [macInput, setMacInput] = React.useState(DEFAULT_MAC);

  const forward = React.useMemo(() => multicastIpToMac(ipInput), [ipInput]);
  const reverse = React.useMemo(() => multicastMacToIps(macInput), [macInput]);

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('已复制');
  };

  const forwardTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="RFC 1112：组播 IP 低 23 位映射到 01:00:5E:00:00:00 的低 23 位，高 9 位被丢弃，因此 32 个组播 IP 共享同一 MAC。"
      />
      <Form layout="vertical">
        <Form.Item label="IPv4 组播地址（224.0.0.0 – 239.255.255.255）">
          <Input
            value={ipInput}
            onChange={(event) => setIpInput(event.target.value)}
            placeholder="例如 224.0.0.1"
            className={styles.mono}
            prefix={<GlobalOutlined />}
            allowClear
          />
        </Form.Item>
      </Form>
      <div className={styles.presetRow}>
        {FORWARD_PRESETS.map((preset) => (
          <Button key={preset.ip} size="small" onClick={() => setIpInput(preset.ip)}>
            {preset.name}
          </Button>
        ))}
      </div>

      {forward.error && <Alert type="error" showIcon message={forward.error} />}
      {forward.value && (
        <>
          <div className={styles.resultGrid}>
            <div className={styles.resultCell}>
              <span className={styles.resultLabel}>MAC（冒号）</span>
              <span className={styles.resultValue}>{forward.value.macColon}</span>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => handleCopy(forward.value?.macColon ?? '')}
              >
                复制
              </Button>
            </div>
            <div className={styles.resultCell}>
              <span className={styles.resultLabel}>MAC（连字符）</span>
              <span className={styles.resultValue}>{forward.value.macDash}</span>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => handleCopy(forward.value?.macDash ?? '')}
              >
                复制
              </Button>
            </div>
            <div className={styles.resultCell}>
              <span className={styles.resultLabel}>Cisco 点分</span>
              <span className={styles.resultValue}>{forward.value.macCisco}</span>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={() => handleCopy(forward.value?.macCisco ?? '')}
              >
                复制
              </Button>
            </div>
            <div className={styles.resultCell}>
              <span className={styles.resultLabel}>组播范围</span>
              <span className={styles.resultValue} style={{ fontSize: 14 }}>
                <Tag color="blue">{forward.value.scopeLabel}</Tag>
              </span>
            </div>
          </div>
          <Text className={styles.hint}>
            整数形式：{forward.value.ipInt}（0x{forward.value.ipInt.toString(16).padStart(8, '0')}）；
            该 MAC 同时被高 9 位不同的另外 31 个组播地址共享。
          </Text>
        </>
      )}
    </Space>
  );

  const reverseTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="warning"
        showIcon
        message="反向映射存在固有歧义：MAC 仅承载 23 位，无法还原被丢弃的高 9 位，因此输出全部 32 个候选组播 IP。"
      />
      <Form layout="vertical">
        <Form.Item label="以太网组播 MAC（01:00:5E:00:00:00 – 01:00:5E:7F:FF:FF）">
          <Input
            value={macInput}
            onChange={(event) => setMacInput(event.target.value)}
            placeholder="例如 01:00:5e:00:00:01"
            className={styles.mono}
            prefix={<SwapOutlined />}
            allowClear
          />
        </Form.Item>
      </Form>
      <div className={styles.presetRow}>
        {REVERSE_PRESETS.map((preset) => (
          <Button key={preset.mac} size="small" onClick={() => setMacInput(preset.mac)}>
            {preset.name}
          </Button>
        ))}
      </div>

      {reverse.error && <Alert type="error" showIcon message={reverse.error} />}
      {reverse.value && (
        <Card size="small" title={`候选组播 IP（${reverse.value.ambiguityRatio} 个，低 23 位 = 0x${reverse.value.low23.toString(16).padStart(6, '0')}）`}>
          <List
            className={styles.candidateList}
            size="small"
            bordered
            dataSource={reverse.value.candidates}
            renderItem={(ip, index) => (
              <List.Item
                actions={[
                  <Button
                    key="copy"
                    size="small"
                    type="link"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopy(ip)}
                  >
                    复制
                  </Button>,
                ]}
              >
                <Text className={styles.mono}>
                  {String(index + 1).padStart(2, '0')}. {ip}
                </Text>
              </List.Item>
            )}
          />
        </Card>
      )}
    </Space>
  );

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Tabs
          defaultActiveKey="forward"
          items={[
            { key: 'forward', label: '组播 IP → MAC', children: forwardTab },
            { key: 'reverse', label: 'MAC → 组播 IP', children: reverseTab },
          ]}
        />
      </Card>
    </div>
  );
};

export default Ipv4MulticastMacMapper;
