'use client';

import React, { useMemo, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Card,
  Form,
  Input,
  InputNumber,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  calculateBridge,
  parseResistance,
  singleArmDeltaOutput,
} from './utils/bridge';
import { DEFAULT_BRIDGE, DEFAULT_DELTA_FRACTIONS, DEFAULT_VSOURCE } from './constants';
import styles from './index.module.css';

const { Text, Paragraph } = Typography;

/** 电桥拓扑 SVG：R1/R2 在左支路，R3/R4 在右支路，检流计跨接中点 */
function BridgeDiagram({ balanced }: { balanced: boolean }) {
  const stroke = 'currentColor';
  return (
    <svg viewBox="0 0 320 220" className={styles.diagram} role="img" aria-label="惠斯通电桥拓扑">
      <g fill="none" stroke={stroke} strokeWidth="1.6" fontSize="12">
        {/* 上母线与下母线 */}
        <line x1="60" y1="30" x2="260" y2="30" />
        <line x1="60" y1="190" x2="260" y2="190" />
        {/* 左支路 */}
        <line x1="80" y1="30" x2="80" y2="70" />
        <rect x="62" y="70" width="36" height="24" rx="3" fill="var(--color-bg-container, #fff)" />
        <text x="80" y="87" textAnchor="middle" fill={stroke} stroke="none">R1</text>
        <line x1="80" y1="94" x2="80" y2="126" />
        <line x1="80" y1="146" x2="80" y2="190" />
        <rect x="62" y="126" width="36" height="24" rx="3" fill="var(--color-bg-container, #fff)" />
        <text x="80" y="143" textAnchor="middle" fill={stroke} stroke="none">R2</text>
        {/* 右支路 */}
        <line x1="240" y1="30" x2="240" y2="70" />
        <rect x="222" y="70" width="36" height="24" rx="3" fill="var(--color-bg-container, #fff)" />
        <text x="240" y="87" textAnchor="middle" fill={stroke} stroke="none">R3</text>
        <line x1="240" y1="94" x2="240" y2="126" />
        <line x1="240" y1="146" x2="240" y2="190" />
        <rect x="222" y="126" width="36" height="24" rx="3" fill="var(--color-bg-container, #fff)" />
        <text x="240" y="143" textAnchor="middle" fill={stroke} stroke="none">R4</text>
        {/* 检流计跨接中点 A-D */}
        <line x1="80" y1="110" x2="135" y2="110" />
        <line x1="185" y1="110" x2="240" y2="110" />
        <circle cx="160" cy="110" r="22" fill="var(--color-bg-container, #fff)" />
        <text x="160" y="115" textAnchor="middle" fill={stroke} stroke="none">
          G
        </text>
        <text x="112" y="104" textAnchor="middle" fill={stroke} stroke="none">A</text>
        <text x="208" y="104" textAnchor="middle" fill={stroke} stroke="none">D</text>
        {/* 激励源 */}
        <line x1="160" y1="30" x2="160" y2="52" />
        <line x1="160" y1="168" x2="160" y2="190" />
        <circle cx="160" cy="68" r="14" fill="var(--color-bg-container, #fff)" />
        <text x="160" y="73" textAnchor="middle" fill={stroke} stroke="none">+</text>
        <circle cx="160" cy="152" r="14" fill="var(--color-bg-container, #fff)" />
        <text x="160" y="157" textAnchor="middle" fill={stroke} stroke="none">−</text>
        <text x="186" y="72" fill={stroke} stroke="none">Vsrc</text>
      </g>
      <text
        x="160"
        y="212"
        textAnchor="middle"
        fontSize="12"
        fill={balanced ? '#389e0d' : '#cf1322'}
      >
        {balanced ? '● 电桥平衡：检流计无电流' : '● 电桥失衡：检流计两端存在电势差'}
      </text>
    </svg>
  );
}

/**
 * 惠斯通电桥计算器：四臂电桥平衡判定、差分输出、未知臂求解
 * 与单臂微变分析，全部在浏览器本地完成。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const WheatstoneBridgeCalculator: React.FC<ToolComponentProps> = (_props) => {
  const [r1Text, setR1Text] = useState(String(DEFAULT_BRIDGE.r1));
  const [r2Text, setR2Text] = useState(String(DEFAULT_BRIDGE.r2));
  const [r3Text, setR3Text] = useState(String(DEFAULT_BRIDGE.r3));
  const [r4Text, setR4Text] = useState(String(DEFAULT_BRIDGE.r4));
  const [vSource, setVSource] = useState<number>(DEFAULT_VSOURCE);
  const [baseR, setBaseR] = useState<number>(1000);

  const parsed = useMemo(
    () => ({
      r1: parseResistance(r1Text),
      r2: parseResistance(r2Text),
      r3: parseResistance(r3Text),
      r4: r4Text.trim() === '' ? { ok: true as const, value: null } : parseResistance(r4Text),
    }),
    [r1Text, r2Text, r3Text, r4Text],
  );

  const parseErrors = [parsed.r1, parsed.r2, parsed.r3, parsed.r4]
    .filter((r) => !r.ok)
    .map((r) => (r.ok ? '' : r.error));

  const result = useMemo(() => {
    if (parseErrors.length > 0 || !parsed.r1.ok || !parsed.r2.ok || !parsed.r3.ok || !parsed.r4.ok) {
      return null;
    }
    return calculateBridge({
      resistors: {
        r1: parsed.r1.value,
        r2: parsed.r2.value,
        r3: parsed.r3.value,
        r4: parsed.r4.value,
      },
      vSource: Number.isFinite(vSource) ? vSource : 0,
    });
  }, [parsed, vSource, parseErrors.length]);

  const deltaRows = useMemo(
    () =>
      DEFAULT_DELTA_FRACTIONS.map((x) => {
        const out = singleArmDeltaOutput(baseR, vSource, x);
        return {
          key: x,
          fraction: `${(x * 100).toFixed(1)}%`,
          exact: out.exact,
          approx: out.linearApprox,
          error: `${(out.relativeError * 100).toFixed(3)}%`,
        };
      }),
    [baseR, vSource],
  );

  const deltaColumns = [
    { title: 'R1 变化量', dataIndex: 'fraction', key: 'fraction' },
    {
      title: '精确 Vout (V)',
      dataIndex: 'exact',
      key: 'exact',
      render: (v: number) => v.toFixed(6),
    },
    {
      title: '线性近似 Vsrc·x/4 (V)',
      dataIndex: 'approx',
      key: 'approx',
      render: (v: number) => v.toFixed(6),
    },
    { title: '近似相对误差', dataIndex: 'error', key: 'error' },
  ];

  return (
    <div className={styles.container}>
      <Tag color="blue">纯浏览器本地公式计算，电路参数不会上传，零新增依赖</Tag>

      <div className={styles.panels}>
        <Card title="桥臂参数（支持 Ω/k/M 后缀，R4 留空求未知臂）" className={styles.card}>
          <Form layout="vertical">
            <Space wrap>
              <Form.Item label="R1 (Ω)" style={{ marginBottom: 8 }}>
                <Input
                  style={{ width: 140 }}
                  value={r1Text}
                  onChange={(e) => setR1Text(e.target.value)}
                  placeholder="1000"
                />
              </Form.Item>
              <Form.Item label="R2 (Ω)" style={{ marginBottom: 8 }}>
                <Input
                  style={{ width: 140 }}
                  value={r2Text}
                  onChange={(e) => setR2Text(e.target.value)}
                  placeholder="1000"
                />
              </Form.Item>
            </Space>
            <Space wrap>
              <Form.Item label="R3 (Ω)" style={{ marginBottom: 8 }}>
                <Input
                  style={{ width: 140 }}
                  value={r3Text}
                  onChange={(e) => setR3Text(e.target.value)}
                  placeholder="1000"
                />
              </Form.Item>
              <Form.Item label="R4 (Ω，可留空)" style={{ marginBottom: 8 }}>
                <Input
                  style={{ width: 140 }}
                  value={r4Text}
                  onChange={(e) => setR4Text(e.target.value)}
                  placeholder="留空求平衡解"
                  allowClear
                />
              </Form.Item>
            </Space>
            <Form.Item label="激励电压 Vsrc (V)">
              <InputNumber
                style={{ width: 200 }}
                value={vSource}
                min={0.001}
                step={0.5}
                onChange={(v) => v !== null && setVSource(v)}
              />
            </Form.Item>
          </Form>
          {parseErrors.map((err) => (
            <Alert key={err} type="error" showIcon message={err} style={{ marginBottom: 8 }} />
          ))}
          <Paragraph className={styles.hint}>
            平衡条件：R1·R4 = R2·R3（对臂乘积相等）；Vout = VA − VD，下母线为 0V 参考。
          </Paragraph>
        </Card>

        <Card title="电桥状态" className={styles.card}>
          {result ? (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <BridgeDiagram balanced={result.balanced} />
              {result.errors.length > 0 ? (
                result.errors.map((err) => (
                  <Alert key={err} type="error" showIcon message={err} />
                ))
              ) : (
                <>
                  <Space>
                    {result.balanced ? (
                      <Tag color="success">平衡</Tag>
                    ) : (
                      <Tag color="error">失衡</Tag>
                    )}
                    <Tag>失衡度 {(result.imbalanceRatio * 100).toFixed(4)}%</Tag>
                  </Space>
                  {result.solvedR4 !== null && (
                    <Alert
                      type="info"
                      showIcon
                      message={`未知臂平衡解 R4 = R2·R3/R1 = ${result.solvedR4.toPrecision(6)} Ω`}
                    />
                  )}
                  <div className={styles.resultGrid}>
                    <div className={styles.stat}>
                      <div className={styles.statLabel}>VA（左中点）</div>
                      <div className={styles.statValue}>{result.voltageA.toFixed(4)} V</div>
                    </div>
                    <div className={styles.stat}>
                      <div className={styles.statLabel}>VD（右中点）</div>
                      <div className={styles.statValue}>{result.voltageD.toFixed(4)} V</div>
                    </div>
                    <div className={styles.stat}>
                      <div className={styles.statLabel}>Vout = VA − VD</div>
                      <div className={styles.statValue}>{result.vOut.toFixed(6)} V</div>
                    </div>
                    <div className={styles.stat}>
                      <div className={styles.statLabel}>极性</div>
                      <div className={styles.statValue}>
                        {result.vOut === 0
                          ? '无电势差'
                          : result.vOut > 0
                            ? 'A 点电位更高'
                            : 'D 点电位更高'}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </Space>
          ) : (
            <Alert type="warning" showIcon message="请先修正输入参数" />
          )}
        </Card>
      </div>

      <Card
        title="单臂微变分析（应变片场景：仅 R1 变化，初始等臂）"
        size="small"
        extra={
          <Space>
            <Text>基准电阻</Text>
            <InputNumber
              value={baseR}
              min={0.001}
              step={100}
              onChange={(v) => v !== null && setBaseR(v)}
            />
            <Text>Ω</Text>
          </Space>
        }
      >
        <Table
          size="small"
          pagination={false}
          columns={deltaColumns}
          dataSource={deltaRows}
        />
        <Paragraph className={styles.hint} style={{ marginTop: 12 }}>
          小信号线性近似 Vout ≈ −Vsrc·x/4 仅在 x≪1 时成立；随变化量增大，精确解与近似解的偏差单调上升。
        </Paragraph>
      </Card>
    </div>
  );
};

export default WheatstoneBridgeCalculator;
