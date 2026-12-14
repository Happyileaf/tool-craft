'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Empty, Input, Space, Statistic, Table, Tag, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CopyOutlined, RetweetOutlined } from '@ant-design/icons';
import type { SubnetPlan } from './utils/vlsm';
import { parseRequirements, planVlsm } from './utils/vlsm';
import {
  DEFAULT_REQUIREMENTS,
  DEFAULT_ROOT_CIDR,
  REQUIREMENTS_PLACEHOLDER,
  ROOT_PLACEHOLDER,
} from './constants';
import styles from './index.module.css';

export default function VlsmSubnetPlanner() {
  const [rootCidr, setRootCidr] = useState(DEFAULT_ROOT_CIDR);
  const [requirementText, setRequirementText] = useState(DEFAULT_REQUIREMENTS);
  const [messageApi, contextHolder] = message.useMessage();

  const result = useMemo(() => {
    let requirements;
    try {
      requirements = parseRequirements(requirementText);
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : '需求解析失败',
      };
    }
    return planVlsm(rootCidr, requirements);
  }, [rootCidr, requirementText]);

  const columns: ColumnsType<SubnetPlan> = [
    { title: '#', dataIndex: 'index', key: 'index', width: 56 },
    { title: '名称', dataIndex: 'name', key: 'name' },
    {
      title: '需求主机',
      dataIndex: 'requiredHosts',
      key: 'requiredHosts',
      align: 'right',
      sorter: (a, b) => a.requiredHosts - b.requiredHosts,
    },
    {
      title: '分配 CIDR',
      dataIndex: 'cidr',
      key: 'cidr',
      render: (value: string) => <code className={styles.cidr}>{value}</code>,
    },
    { title: '子网掩码', dataIndex: 'subnetMask', key: 'subnetMask' },
    { title: '网络地址', dataIndex: 'networkAddress', key: 'networkAddress' },
    { title: '可用主机范围', key: 'range', render: (_, record) => `${record.firstHost} – ${record.lastHost}` },
    { title: '广播地址', dataIndex: 'broadcastAddress', key: 'broadcastAddress' },
    {
      title: '可用主机数',
      dataIndex: 'usableHosts',
      key: 'usableHosts',
      align: 'right',
      render: (value: number) => <Tag color="blue">{value}</Tag>,
    },
  ];

  const handleCopy = async () => {
    if (!result.ok) {
      return;
    }
    const text = result.subnets.map((subnet) => subnet.cidr).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      messageApi.success(`已复制 ${result.subnets.length} 个子网 CIDR`);
    } catch {
      messageApi.error('复制失败，请手动选择文本');
    }
  };

  const handleReset = () => {
    setRootCidr(DEFAULT_ROOT_CIDR);
    setRequirementText(DEFAULT_REQUIREMENTS);
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <div className={styles.inputSection}>
        <Space direction="vertical" className={styles.fullWidth} size="middle">
          <div>
            <div className={styles.fieldLabel}>根网段 CIDR</div>
            <Input
              value={rootCidr}
              onChange={(event) => setRootCidr(event.target.value)}
              placeholder={ROOT_PLACEHOLDER}
              spellCheck={false}
              aria-label="根网段 CIDR"
            />
          </div>
          <div>
            <div className={styles.fieldLabel}>主机需求（每行一条）</div>
            <Input.TextArea
              value={requirementText}
              onChange={(event) => setRequirementText(event.target.value)}
              placeholder={REQUIREMENTS_PLACEHOLDER}
              autoSize={{ minRows: 8, maxRows: 16 }}
              className={styles.textarea}
              spellCheck={false}
              aria-label="主机需求列表"
            />
          </div>
          <Space wrap>
            <Button icon={<RetweetOutlined />} onClick={handleReset}>
              重置示例
            </Button>
            <Button
              icon={<CopyOutlined />}
              onClick={handleCopy}
              disabled={!result.ok}
            >
              复制全部 CIDR
            </Button>
          </Space>
        </Space>
      </div>

      <div className={styles.resultSection}>
        {!result.ok ? (
          <Alert type="error" showIcon message="无法完成规划" description={result.error} />
        ) : (
          <>
            <div className={styles.statsRow}>
              <Statistic title="根网段" value={result.rootCidr} />
              <Statistic title="子网数量" value={result.subnets.length} />
              <Statistic
                title="已分配地址"
                value={Number(result.allocatedAddresses)}
                suffix={`/ ${Number(result.totalAddresses)}`}
              />
              <Statistic
                title="剩余空闲地址"
                value={Number(result.remainingAddresses)}
                valueStyle={{ color: '#52c41a' }}
              />
            </div>
            <Table<SubnetPlan>
              rowKey="index"
              columns={columns}
              dataSource={result.subnets}
              pagination={false}
              size="small"
              scroll={{ x: 'max-content' }}
            />
            {result.subnets.length === 0 && <Empty description="暂无规划结果" />}
          </>
        )}
      </div>
    </div>
  );
}
