'use client';

import React from 'react';
import { Alert, Button, Card, Descriptions, Input, Radio, Space, Table, Tag, message } from 'antd';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_IPV4_INPUT,
  DEFAULT_IPV6_INPUT,
  DEFAULT_MAC_INPUT,
  type MappingMode,
} from './constants';
import {
  IPV4_MULTICAST_OUI,
  IPV6_MULTICAST_PREFIX,
  mapIpv4Multicast,
  mapIpv6SolicitedNode,
  reverseMulticastMac,
} from './utils/multicast';
import styles from './index.module.css';

const MODE_OPTIONS: { label: string; value: MappingMode }[] = [
  { label: 'IPv4 组播 → MAC', value: 'ipv4-forward' },
  { label: '组播 MAC → IPv4 候选', value: 'mac-reverse' },
  { label: 'IPv6 Solicited-Node → MAC', value: 'ipv6-solicited' },
];

/**
 * 组播 IP/MAC 映射器：IPv4 D 类地址到 01:00:5E 组播 MAC（含 32:1 重叠列表）、
 * MAC 反选 32 个候选 IP，以及 IPv6 solicited-node 到 33:33 组播 MAC，全部本地计算。
 */
const MulticastIpMacMapper: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<MappingMode>('ipv4-forward');
  const [ipv4Input, setIpv4Input] = React.useState(DEFAULT_IPV4_INPUT);
  const [macInput, setMacInput] = React.useState(DEFAULT_MAC_INPUT);
  const [ipv6Input, setIpv6Input] = React.useState(DEFAULT_IPV6_INPUT);

  const ipv4Result = React.useMemo(() => {
    try {
      return { data: mapIpv4Multicast(ipv4Input), error: null as string | null };
    } catch (caught) {
      return { data: null, error: caught instanceof Error ? caught.message : '映射失败' };
    }
  }, [ipv4Input]);

  const reverseResult = React.useMemo(() => {
    try {
      return { data: reverseMulticastMac(macInput), error: null as string | null };
    } catch (caught) {
      return { data: null, error: caught instanceof Error ? caught.message : '反选失败' };
    }
  }, [macInput]);

  const ipv6Result = React.useMemo(() => {
    try {
      return { data: mapIpv6SolicitedNode(ipv6Input), error: null as string | null };
    } catch (caught) {
      return { data: null, error: caught instanceof Error ? caught.message : '映射失败' };
    }
  }, [ipv6Input]);

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text);
    message.success('已复制');
  };

  const overlapColumns = [
    { title: '#', dataIndex: 'index', width: 64, render: (_: unknown, __: unknown, index: number) => index },
    {
      title: '组播 IPv4 地址',
      dataIndex: 'ip',
      render: (value: string) => (
        <Space>
          <span className={styles.mono}>{value}</span>
          <Button size="small" type="link" onClick={() => copy(value)}>
            复制
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Radio.Group
        value={mode}
        onChange={(event) => setMode(event.target.value as MappingMode)}
        optionType="button"
        buttonStyle="solid"
        options={MODE_OPTIONS}
      />

      {mode === 'ipv4-forward' && (
        <Card title="IPv4 组播地址 → 以太网组播 MAC（RFC 1112）">
          <span className={styles.label}>D 类组播地址（224.0.0.0/4）</span>
          <Input
            value={ipv4Input}
            onChange={(event) => setIpv4Input(event.target.value)}
            className={styles.mono}
            style={{ width: 280 }}
            placeholder="例如 224.0.0.1"
          />
          {ipv4Result.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法映射" description={ipv4Result.error} />
          ) : (
            ipv4Result.data && (
              <>
                <Descriptions style={{ marginTop: 16 }} size="small" column={1} bordered>
                  <Descriptions.Item label="组播 MAC">
                    <Space>
                      <span className={styles.macValue}>{ipv4Result.data.mac}</span>
                      <Button size="small" type="link" onClick={() => copy(ipv4Result.data!.mac)}>
                        复制
                      </Button>
                    </Space>
                  </Descriptions.Item>
                  <Descriptions.Item label="固定 OUI（前 3 字节）">
                    <span className={styles.mono}>{IPV4_MULTICAST_OUI.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':')}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="被丢弃的 IP 高 9 位">
                    <Tag color="orange">{ipv4Result.data.discardedHighBits}（0–31）</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="参与映射的低 23 位">
                    <span className={styles.mono}>0x{ipv4Result.data.low23Bits.toString(16).padStart(6, '0').toUpperCase()}</span>
                  </Descriptions.Item>
                </Descriptions>
                <Alert
                  style={{ marginTop: 14 }}
                  type="warning"
                  showIcon
                  message="32:1 地址重叠：以下 32 个组播 IP 映射到同一个 MAC"
                  description={
                    <Table
                      style={{ marginTop: 8 }}
                      size="small"
                      rowKey={(_, index) => String(index)}
                      pagination={{ pageSize: 8 }}
                      columns={overlapColumns}
                      dataSource={ipv4Result.data.overlappingIps.map((ip) => ({ ip }))}
                    />
                  }
                />
              </>
            )
          )}
        </Card>
      )}

      {mode === 'mac-reverse' && (
        <Card title="组播 MAC → 32 个候选 IPv4 组播地址">
          <span className={styles.label}>组播 MAC（支持冒号 / 连字符 / 裸 hex）</span>
          <Input
            value={macInput}
            onChange={(event) => setMacInput(event.target.value)}
            className={styles.mono}
            style={{ width: 320 }}
            placeholder="例如 01:00:5E:00:00:01"
          />
          {reverseResult.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法反选" description={reverseResult.error} />
          ) : (
            reverseResult.data && (
              <>
                <Descriptions style={{ marginTop: 16 }} size="small" column={1} bordered>
                  <Descriptions.Item label="归一化 MAC">
                    <Space>
                      <span className={styles.macValue}>{reverseResult.data.mac}</span>
                      <Button size="small" type="link" onClick={() => copy(reverseResult.data!.mac)}>
                        复制
                      </Button>
                    </Space>
                  </Descriptions.Item>
                  <Descriptions.Item label="候选区间">{reverseResult.data.rangeText}</Descriptions.Item>
                </Descriptions>
                <Table
                  style={{ marginTop: 14 }}
                  size="small"
                  rowKey={(_, index) => String(index)}
                  pagination={{ pageSize: 8 }}
                  columns={overlapColumns}
                  dataSource={reverseResult.data.candidateIps.map((ip) => ({ ip }))}
                />
              </>
            )
          )}
        </Card>
      )}

      {mode === 'ipv6-solicited' && (
        <Card title="IPv6 Solicited-Node 组播 → 以太网组播 MAC（RFC 2464）">
          <span className={styles.label}>Solicited-Node 地址（ff02::1:ff00:0/104）</span>
          <Input
            value={ipv6Input}
            onChange={(event) => setIpv6Input(event.target.value)}
            className={styles.mono}
            style={{ width: 360 }}
            placeholder="例如 ff02::1:ff00:1"
          />
          {ipv6Result.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法映射" description={ipv6Result.error} />
          ) : (
            ipv6Result.data && (
              <Descriptions style={{ marginTop: 16 }} size="small" column={1} bordered>
                <Descriptions.Item label="组播 MAC">
                  <Space>
                    <span className={styles.macValue}>{ipv6Result.data.mac}</span>
                    <Button size="small" type="link" onClick={() => copy(ipv6Result.data!.mac)}>
                      复制
                    </Button>
                  </Space>
                </Descriptions.Item>
                <Descriptions.Item label="固定前缀（前 2 字节）">
                  <span className={styles.mono}>
                    {IPV6_MULTICAST_PREFIX.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':')}
                  </span>
                </Descriptions.Item>
                <Descriptions.Item label="拼接规则">
                  <span className={styles.mono}>33:33 + IPv6 地址低 32 位</span>
                </Descriptions.Item>
              </Descriptions>
            )
          )}
        </Card>
      )}

      <Alert
        type="info"
        showIcon
        message="映射原理"
        description={
          <div className={styles.hint}>
            <p>
              IPv4：D 类组播地址的低 23 位拼在固定 OUI 01:00:5E 之后（第 4 字节最高位恒 0），高 9 位被丢弃，因此每个组播
              MAC 对应 2⁹=32 个 IP，部署二层组播时需留意这一重叠。
            </p>
            <p>
              IPv6：节点为每个单播地址生成 solicited-node 组播地址 ff02::1:ff00:0/104，其以太网帧目的 MAC 固定为 33:33
              拼接该组播地址低 32 位，用于邻居发现（NDP）的地址解析。所有计算均在本机浏览器完成，零网络请求。
            </p>
          </div>
        }
      />
    </div>
  );
};

export default MulticastIpMacMapper;
