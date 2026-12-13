'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, Space, Tabs, Tag, message } from 'antd';
import { CopyOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  AMBIGUITY_FACTOR,
  mapIpToMac,
  mapMacToIp,
} from './utils/multicastMac';
import { MULTICAST_PRESETS } from './constants';
import styles from './index.module.css';

/**
 * IPv4 组播地址 ↔ 以太网组播 MAC 映射器（RFC 1112）。
 * 正向把 Class D 地址低 23 位映射到 01:00:5E OUI，反向给出共享同一 MAC 的 32 个 IP。
 * 全部本地计算，无网络请求。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const MulticastMacMapper: React.FC<ToolComponentProps> = (_props) => {
  const [ipInput, setIpInput] = React.useState('224.0.0.1');
  const [macInput, setMacInput] = React.useState('01:00:5e:00:00:01');

  const forward = React.useMemo(() => mapIpToMac(ipInput), [ipInput]);
  const reverse = React.useMemo(() => mapMacToIp(macInput), [macInput]);

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('复制成功');
  };

  const forwardTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        {MULTICAST_PRESETS.map((preset) => (
          <Button key={preset.ip} size="small" onClick={() => setIpInput(preset.ip)}>
            {preset.ip}（{preset.name}）
          </Button>
        ))}
      </Space>

      <Form layout="inline">
        <Form.Item label="IPv4 组播地址">
          <Input
            value={ipInput}
            onChange={(event) => setIpInput(event.target.value)}
            placeholder="224.0.0.1"
            spellCheck={false}
            className={styles.mono}
            style={{ width: 220 }}
          />
        </Form.Item>
      </Form>

      {forward.errors.map((error) => (
        <Alert key={error} type="error" showIcon message={error} />
      ))}

      {forward.mac && (
        <Card size="small" className={styles.resultCard}>
          <div className={styles.flowRow}>
            <div className={styles.flowBox}>
              <span className={styles.flowLabel}>IPv4 组播</span>
              <code className={styles.flowValue}>{forward.ip}</code>
              <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(forward.ip)}>
                复制
              </Button>
            </div>
            <ArrowRightOutlined className={styles.flowArrow} />
            <div className={styles.flowBox}>
              <span className={styles.flowLabel}>以太网组播 MAC</span>
              <code className={styles.flowValueStrong}>{forward.mac}</code>
              <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(forward.mac ?? '')}>
                复制
              </Button>
            </div>
          </div>

          <div className={styles.metaRow}>
            <Tag>低 23 位 = 0x{(forward.low23 ?? 0).toString(16).padStart(6, '0')}</Tag>
            <Tag>OUI 01:00:5e</Tag>
            {forward.isLocalNetworkControl && <Tag color="orange">224.0.0.0/24 本地网络控制块（TTL=1）</Tag>}
          </div>

          <Alert
            type="info"
            showIcon
            message="映射只取 IP 低 23 位，第 4 字节最高位被丢弃，因此每 32 个组播 IP 共享同一个 MAC，请在反向标签页查看完整歧义集合。"
          />
        </Card>
      )}
    </Space>
  );

  const reverseTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Form layout="inline">
        <Form.Item label="以太网组播 MAC">
          <Input
            value={macInput}
            onChange={(event) => setMacInput(event.target.value)}
            placeholder="01:00:5e:00:00:01"
            spellCheck={false}
            className={styles.mono}
            style={{ width: 260 }}
          />
        </Form.Item>
        <Form.Item>
          <span className={styles.hint}>支持冒号 / 连字符 / Cisco 点分 / 裸十六进制</span>
        </Form.Item>
      </Form>

      {reverse.errors.map((error) => (
        <Alert key={error} type="error" showIcon message={error} />
      ))}

      {reverse.valid && (
        <Card size="small" className={styles.resultCard}>
          <p className={styles.hint}>
            MAC <code className={styles.mono}>{reverse.mac}</code> 被 {AMBIGUITY_FACTOR} 个 IPv4 组播地址共享
            （块起点 <code className={styles.mono}>{reverse.blockBase}</code>）：
          </p>
          <div className={styles.ipGrid}>
            {reverse.ips.map((ip) => (
              <button
                type="button"
                key={ip}
                className={styles.ipChip}
                onClick={() => {
                  setIpInput(ip);
                }}
                title="点击带入正向映射"
              >
                {ip}
              </button>
            ))}
          </div>
        </Card>
      )}
    </Space>
  );

  return (
    <div className={styles.container}>
      <Tag color="blue">RFC 1112 §6.4：IPv4 Class D 组播（224.0.0.0/4）低 23 位 → 01:00:5E:00:00:00 组播 MAC；纯浏览器本地计算</Tag>
      <Card className={styles.card}>
        <Tabs
          items={[
            { key: 'forward', label: 'IP → MAC（正向映射）', children: forwardTab },
            { key: 'reverse', label: 'MAC → IP（反向 / 歧义集合）', children: reverseTab },
          ]}
        />
      </Card>
    </div>
  );
};

export default MulticastMacMapper;
