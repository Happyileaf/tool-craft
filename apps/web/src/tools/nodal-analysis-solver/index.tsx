'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  InputNumber,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { EXAMPLES, MAX_CONNECTIONS, MAX_NODES, MAX_SOURCES } from './constants';
import {
  solveNodal,
  type CurrentSource,
  type NodalResult,
  type ResistorConnection,
} from './utils/nodal';
import styles from './index.module.css';

const { Text } = Typography;

/** 表单中的连接行（电阻输入为主） */
interface ConnectionRow {
  key: number;
  from: number;
  to: number;
  resistance: number;
}

/** 表单中的电流源行 */
interface SourceRow {
  key: number;
  node: number;
  current: number;
}

/** 数字展示 */
function num(value: number, digits = 6): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  return String(parseFloat(value.toPrecision(digits + 4)));
}

/**
 * 线性电阻电路节点电压法求解器：表单描述拓扑 → 自动组装 G·V=I → 高斯消元求解
 *
 * @returns 节点电压法交互界面
 */
const NodalAnalysisSolver: React.FC<ToolComponentProps> = () => {
  const [nodeCount, setNodeCount] = React.useState<number>(EXAMPLES[1]!.nodeCount);
  const [referenceNode, setReferenceNode] = React.useState<number>(EXAMPLES[1]!.referenceNode);
  const [connections, setConnections] = React.useState<ConnectionRow[]>(
    EXAMPLES[1]!.connections.map((c, index) => ({ key: index, ...c })),
  );
  const [sources, setSources] = React.useState<SourceRow[]>(
    EXAMPLES[1]!.sources.map((s, index) => ({ key: index, ...s })),
  );
  const nextKey = React.useRef(100);

  const outcome = React.useMemo<{ result: NodalResult | null; error: string | null }>(() => {
    try {
      const connInput: ResistorConnection[] = connections.map(({ from, to, resistance }) => ({
        from,
        to,
        resistance,
      }));
      const sourceInput: CurrentSource[] = sources.map(({ node, current }) => ({ node, current }));
      const result = solveNodal(nodeCount, connInput, sourceInput, referenceNode);
      return { result, error: null };
    } catch (error) {
      return { result: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [nodeCount, referenceNode, connections, sources]);

  const loadExample = (exampleIndex: number) => {
    const example = EXAMPLES[exampleIndex]!;
    setNodeCount(example.nodeCount);
    setReferenceNode(example.referenceNode);
    setConnections(example.connections.map((c, index) => ({ key: index, ...c })));
    setSources(example.sources.map((s, index) => ({ key: index, ...s })));
  };

  const updateConnection = (key: number, patch: Partial<ConnectionRow>) =>
    setConnections((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const updateSource = (key: number, patch: Partial<SourceRow>) =>
    setSources((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const connectionColumns = [
    { title: '起始节点 from', dataIndex: 'from', key: 'from',
      render: (_: unknown, row: ConnectionRow) => (
        <InputNumber min={1} max={nodeCount} value={row.from} onChange={(v) => updateConnection(row.key, { from: Number(v) })} style={{ width: 90 }} />
      ) },
    { title: '终止节点 to（0=地）', dataIndex: 'to', key: 'to',
      render: (_: unknown, row: ConnectionRow) => (
        <InputNumber min={0} max={nodeCount} value={row.to} onChange={(v) => updateConnection(row.key, { to: Number(v) })} style={{ width: 100 }} />
      ) },
    { title: '电阻 R (Ω)', dataIndex: 'resistance', key: 'resistance',
      render: (_: unknown, row: ConnectionRow) => (
        <InputNumber min={1e-9} step={1} value={row.resistance} onChange={(v) => updateConnection(row.key, { resistance: Number(v) })} style={{ width: 120 }} />
      ) },
    { title: '操作', key: 'action',
      render: (_: unknown, row: ConnectionRow) => (
        <Button danger size="small" icon={<DeleteOutlined />} onClick={() => setConnections((prev) => prev.filter((r) => r.key !== row.key))}>删除</Button>
      ) },
  ];

  const sourceColumns = [
    { title: '注入节点', dataIndex: 'node', key: 'node',
      render: (_: unknown, row: SourceRow) => (
        <InputNumber min={1} max={nodeCount} value={row.node} onChange={(v) => updateSource(row.key, { node: Number(v) })} style={{ width: 100 }} />
      ) },
    { title: '电流 I (A，正=注入)', dataIndex: 'current', key: 'current',
      render: (_: unknown, row: SourceRow) => (
        <InputNumber step={0.5} value={row.current} onChange={(v) => updateSource(row.key, { current: Number(v) })} style={{ width: 160 }} />
      ) },
    { title: '操作', key: 'action',
      render: (_: unknown, row: SourceRow) => (
        <Button danger size="small" icon={<DeleteOutlined />} disabled={sources.length <= 1} onClick={() => setSources((prev) => prev.filter((r) => r.key !== row.key))}>删除</Button>
      ) },
  ];

  const branchColumns = [
    { title: '#', dataIndex: 'index', key: 'index', width: 56 },
    { title: '支路', key: 'path', render: (_: unknown, row: { from: number; to: number }) => <span className={styles.mono}>{row.from} → {row.to === referenceNode ? '地' : row.to}</span> },
    { title: '电阻 (Ω)', dataIndex: 'resistance', key: 'resistance', render: (v: number) => <span className={styles.mono}>{num(v)}</span> },
    { title: '电导 (S)', dataIndex: 'conductance', key: 'conductance', render: (v: number) => <span className={styles.mono}>{num(v)}</span> },
    { title: '电流 (A)', dataIndex: 'current', key: 'current', render: (v: number) => <span className={styles.mono}>{num(v)}</span> },
    { title: '耗散功率 (W)', dataIndex: 'power', key: 'power', render: (v: number) => <span className={styles.mono}>{num(v)}</span> },
  ];

  return (
    <div className={styles.container}>
      <Card
        title="电路拓扑输入"
        extra={<Space wrap>{EXAMPLES.map((example, index) => (
          <Button key={example.key} size="small" onClick={() => loadExample(index)}>{example.label}</Button>
        ))}</Space>}
      >
        <p className={styles.hint}>
          节点按 1…N 编号，参考地节点电压固定为 0（referenceNode=0 表示额外虚拟地，所有编号节点均为未知量）。
          在连接表中用电阻描述支路（to=0 表示接地），在电流源表中描述向节点注入的独立电流，工具按 KCL 自动组装导纳矩阵 G 并求解 G·V=I。
        </p>
        <Space wrap size={24} style={{ marginBottom: 16 }}>
          <div>
            <Text type="secondary">节点总数 N</Text>
            <div><InputNumber min={1} max={MAX_NODES} value={nodeCount} onChange={(v) => setNodeCount(Number(v))} style={{ width: 140 }} /></div>
          </div>
          <div>
            <Text type="secondary">参考地节点（0=虚拟地）</Text>
            <div><InputNumber min={0} max={nodeCount} value={referenceNode} onChange={(v) => setReferenceNode(Number(v))} style={{ width: 180 }} /></div>
          </div>
        </Space>

        <Text strong>电阻连接（{connections.length}/{MAX_CONNECTIONS}）</Text>
        <Table rowKey="key" size="small" pagination={false} columns={connectionColumns} dataSource={connections} style={{ margin: '8px 0 16px' }} />
        <Button
          block
          icon={<PlusOutlined />}
          disabled={connections.length >= MAX_CONNECTIONS}
          onClick={() => setConnections((prev) => [...prev, { key: nextKey.current++, from: 1, to: 0, resistance: 10 }])}
        >
          添加电阻连接
        </Button>

        <Text strong style={{ display: 'block', margin: '16px 0 8px' }}>独立电流源（{sources.length}/{MAX_SOURCES}）</Text>
        <Table rowKey="key" size="small" pagination={false} columns={sourceColumns} dataSource={sources} style={{ marginBottom: 12 }} />
        <Button
          block
          icon={<PlusOutlined />}
          disabled={sources.length >= MAX_SOURCES}
          onClick={() => setSources((prev) => [...prev, { key: nextKey.current++, node: 1, current: 1 }])}
        >
          添加电流源
        </Button>
      </Card>

      {outcome.error ? (
        <Alert type="error" showIcon message="无法求解该电路" description={outcome.error} />
      ) : outcome.result ? (
        (() => {
          const result: NodalResult = outcome.result;
          return (
        <>
          <Card title="节点电压（高斯消元解 G·V=I）">
            <Space wrap size={28}>
              {result.nodeVoltages.map((item) => (
                <Statistic key={item.node} title={`节点 ${item.node} 电压`} value={num(item.voltage)} suffix="V" className={styles.monoStat} />
              ))}
            </Space>
          </Card>

          <Card title="导纳矩阵 G 与电流向量 I（教学视图）">
            <div className={styles.matrix}>
              <table className={styles.matrixTable}>
                <thead>
                  <tr>
                    <th>G</th>
                    {result.nodeVoltages.map((c) => <th key={c.node}>V{c.node}</th>)}
                    <th>I (A)</th>
                  </tr>
                </thead>
                <tbody>
                  {result.conductanceMatrix.map((row, r) => (
                    <tr key={r}>
                      <th>V{result.nodeVoltages[r]!.node}</th>
                      {row.map((cell, c) => <td key={c}>{num(cell)}</td>)}
                      <td>{num(result.currentVector[r]!)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="支路电流与功耗回代">
            <Table rowKey="index" size="small" pagination={false} columns={branchColumns} dataSource={result.branches} />
            <Descriptions column={{ xs: 1, sm: 3 }} bordered size="small" style={{ marginTop: 16 }}>
              <Descriptions.Item label="电阻总耗散功率">
                <span className={styles.mono}>{num(result.totalResistorPower)} W</span>
              </Descriptions.Item>
              <Descriptions.Item label="电流源总提供功率">
                <span className={styles.mono}>{num(result.totalSourcePower)} W</span>
              </Descriptions.Item>
              <Descriptions.Item label="功率平衡残差">
                <Tag color={result.powerBalanceError < 1e-6 ? 'green' : 'orange'}>
                  <span className={styles.mono}>{num(result.powerBalanceError)} W</span>
                </Tag>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </>
          );
        })()
      ) : null}
    </div>
  );
};

export default NodalAnalysisSolver;
