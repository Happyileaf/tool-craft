'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Input, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ClearOutlined, ReloadOutlined } from '@ant-design/icons';
import { DEFAULT_DESTINATION, DEFAULT_ROUTE_TABLE } from './constants';
import { lookupRoutes, parseRouteTable, type RouteMatch } from './utils/routes';
import styles from './index.module.css';

const Ipv4LongestPrefixRouter: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [tableInput, setTableInput] = React.useState(defaultInput || DEFAULT_ROUTE_TABLE);
  const [destination, setDestination] = React.useState(DEFAULT_DESTINATION);
  const parsed = React.useMemo(() => parseRouteTable(tableInput), [tableInput]);
  const lookup = React.useMemo(() => {
    try {
      return { matches: lookupRoutes(parsed.routes, destination), error: null };
    } catch (error) {
      return { matches: [], error: error instanceof Error ? error.message : '目的 IP 无效。' };
    }
  }, [destination, parsed.routes]);

  const selected = lookup.matches[0]?.route;
  const columns: ColumnsType<RouteMatch> = [
    { title: '顺序', dataIndex: 'rank', width: 64 },
    { title: '匹配前缀', render: (_, item) => <span className={styles.mono}>{item.route.prefix}</span> },
    { title: '前缀长度', dataIndex: ['route', 'prefixLength'], width: 96 },
    { title: '下一跳', dataIndex: ['route', 'nextHop'], className: styles.mono },
    { title: '接口', dataIndex: ['route', 'interfaceName'] },
    { title: '管理距离', dataIndex: ['route', 'administrativeDistance'], width: 96 },
    { title: '来源行', dataIndex: ['route', 'line'], width: 80 },
    {
      title: '结果',
      width: 90,
      render: (_, item) => item.rank === 1 ? <Tag color="green">最终命中</Tag> : <Tag>候选</Tag>,
    },
  ];

  return (
    <div className={styles.container}>
      <Card title="静态 IPv4 路由表">
        <Alert
          style={{ marginBottom: 12 }}
          type="info"
          showIcon
          message="每行格式：CIDR 下一跳 [接口] [管理距离]；接口缺省为 -，管理距离缺省为 1。# 开头为注释。"
        />
        <Input.TextArea
          value={tableInput}
          onChange={(event) => setTableInput(event.target.value)}
          autoSize={{ minRows: 7, maxRows: 18 }}
          className={styles.mono}
          aria-label="路由表"
        />
        <div style={{ marginTop: 12 }}>
          <Button icon={<ReloadOutlined />} onClick={() => setTableInput(DEFAULT_ROUTE_TABLE)}>载入示例</Button>
          <Button style={{ marginLeft: 8 }} icon={<ClearOutlined />} onClick={() => setTableInput('')}>清空</Button>
        </div>
        {parsed.errors.map((error) => <Alert key={error} style={{ marginTop: 8 }} type="error" showIcon message={error} />)}
        {parsed.warnings.map((warning) => <Alert key={warning} style={{ marginTop: 8 }} type="warning" showIcon message={warning} />)}
      </Card>
      <Card title="目的地址与查找结果">
        <Input
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          placeholder="目的 IPv4，例如 10.20.30.40"
          className={styles.mono}
          style={{ maxWidth: 360, marginBottom: 16 }}
          aria-label="目的 IPv4 地址"
        />
        {lookup.error ? <Alert type="error" showIcon message={lookup.error} /> : selected ? (
          <Alert
            style={{ marginBottom: 16 }}
            type="success"
            showIcon
            message={<div className={styles.summary}>最长前缀：<strong>{selected.prefix}</strong>（/{selected.prefixLength}）<br />下一跳：<strong>{selected.nextHop}</strong> · 接口：{selected.interfaceName} · 管理距离：{selected.administrativeDistance}</div>}
          />
        ) : <Alert style={{ marginBottom: 16 }} type="warning" showIcon message="没有匹配路由" description="当前静态表中没有任何前缀包含该目的地址。" />}
        <Table
          rowKey={(item) => item.route.line}
          columns={columns}
          dataSource={lookup.matches}
          pagination={false}
          size="small"
          scroll={{ x: 760 }}
          locale={{ emptyText: '暂无匹配前缀' }}
        />
      </Card>
    </div>
  );
};

export default Ipv4LongestPrefixRouter;
