'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Form,
  InputNumber,
  Radio,
  Space,
  Table,
  Tabs,
  Tag,
} from 'antd';
import {
  DEFAULT_PERIOD_SECONDS,
  DEFAULT_TARGET_ANSWER_SECONDS,
  agentSensitivityTable,
  calculateErlangC,
  requiredAgents,
} from './utils/erlangC';
import {
  DEFAULT_AHT,
  DEFAULT_AGENTS,
  DEFAULT_CALLS,
  DEFAULT_SHRINKAGE_PERCENT,
  DEFAULT_TARGET_SL,
  MAX_TABLE_AGENTS,
  MODE_OPTIONS,
  SL_PRESETS,
} from './constants';
import styles from './index.module.css';

type Mode = 'forward' | 'agents';

/** 概率格式化为百分比文本 */
function formatPercent(value: number | null, digits = 2): string {
  if (value === null) {
    return '—';
  }
  return `${(value * 100).toFixed(digits)}%`;
}

/**
 * Erlang C 呼叫中心坐席与服务水平计算器：基于 M/M/c 排队模型，
 * 提供服务水平正算（已知坐席求等待概率 / ASA / SL / 占用率）、
 * 坐席数反算（目标服务水平）与坐席灵敏度对照表，全部本地计算。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const ErlangCCalculator: React.FC<ToolComponentProps> = (_props) => {
  const [mode, setMode] = React.useState<Mode>('forward');
  const [calls, setCalls] = React.useState<number | null>(DEFAULT_CALLS);
  const [aht, setAht] = React.useState<number | null>(DEFAULT_AHT);
  const [agents, setAgents] = React.useState<number | null>(DEFAULT_AGENTS);
  const [targetSl, setTargetSl] = React.useState<number | null>(DEFAULT_TARGET_SL);
  const [shrinkage, setShrinkage] = React.useState<number | null>(DEFAULT_SHRINKAGE_PERCENT);
  const [maxAgents, setMaxAgents] = React.useState<number | null>(MAX_TABLE_AGENTS);

  const common = React.useMemo(
    () => ({
      calls: calls ?? 0,
      ahtSeconds: aht ?? 0,
      periodSeconds: DEFAULT_PERIOD_SECONDS,
      targetAnswerSeconds: DEFAULT_TARGET_ANSWER_SECONDS,
    }),
    [calls, aht],
  );

  const forward = React.useMemo(
    () => (agents === null ? null : calculateErlangC({ ...common, agents })),
    [common, agents],
  );

  const reverse = React.useMemo(
    () =>
      targetSl === null || shrinkage === null
        ? null
        : requiredAgents({
            ...common,
            targetServiceLevel: targetSl,
            shrinkage: shrinkage / 100,
          }),
    [common, targetSl, shrinkage],
  );

  const table = React.useMemo(
    () => (maxAgents === null ? null : agentSensitivityTable({ ...common, maxAgents })),
    [common, maxAgents],
  );

  const tableColumns = [
    { title: '坐席数 n', dataIndex: 'agents', width: 90 },
    {
      title: '等待概率 Pw',
      dataIndex: 'waitProbability',
      render: (value: number) => <span className={styles.mono}>{formatPercent(value, 2)}</span>,
    },
    {
      title: '服务水平（20s 内）',
      dataIndex: 'serviceLevel',
      render: (value: number) => (
        <Tag color={value >= 0.8 ? 'green' : value >= 0.6 ? 'orange' : 'red'}>
          {formatPercent(value, 2)}
        </Tag>
      ),
    },
    {
      title: 'ASA（秒）',
      dataIndex: 'averageSpeedOfAnswer',
      render: (value: number) => <span className={styles.mono}>{value.toFixed(1)}</span>,
    },
    {
      title: '占用率',
      dataIndex: 'occupancy',
      render: (value: number) => <span className={styles.mono}>{formatPercent(value, 1)}</span>,
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">
            纯浏览器本地计算，依据 Erlang C（M/M/c 排队）模型，话务与排班数据不会上传
          </Tag>

          <Tabs
            items={[
              {
                key: 'calc',
                label: '计算器',
                children: (
                  <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                    <Radio.Group
                      optionType="button"
                      buttonStyle="solid"
                      value={mode}
                      onChange={(event) => setMode(event.target.value)}
                      options={MODE_OPTIONS.map((option) => ({
                        label: option.label,
                        value: option.value,
                      }))}
                    />

                    <Space size="large" wrap style={{ display: 'flex' }}>
                      <Form.Item label="30 分钟内来话量（通）" style={{ minWidth: 220, marginBottom: 0 }}>
                        <InputNumber
                          value={calls}
                          onChange={(value) => setCalls(value)}
                          min={0}
                          precision={0}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item label="平均处理时长 AHT（秒）" style={{ minWidth: 220, marginBottom: 0 }}>
                        <InputNumber
                          value={aht}
                          onChange={(value) => setAht(value)}
                          min={1}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      {mode === 'forward' && (
                        <Form.Item label="在线坐席数 n（正整数）" style={{ minWidth: 220, marginBottom: 0 }}>
                          <InputNumber
                            value={agents}
                            onChange={(value) => setAgents(value)}
                            min={1}
                            precision={0}
                            style={{ width: '100%' }}
                          />
                        </Form.Item>
                      )}
                      {mode === 'agents' && (
                        <Form.Item label="目标服务水平（20s 内接通）" style={{ minWidth: 240, marginBottom: 0 }}>
                          <InputNumber
                            value={targetSl === null ? null : targetSl * 100}
                            onChange={(value) => setTargetSl(value === null ? null : value / 100)}
                            min={0.1}
                            max={99.9}
                            step={5}
                            precision={1}
                            addonAfter="%"
                            style={{ width: '100%' }}
                          />
                        </Form.Item>
                      )}
                      {mode === 'agents' && (
                        <Form.Item label="shrinkage 线务损耗（%）" style={{ minWidth: 200, marginBottom: 0 }}>
                          <InputNumber
                            value={shrinkage}
                            onChange={(value) => setShrinkage(value)}
                            min={0}
                            max={99}
                            precision={1}
                            addonAfter="%"
                            style={{ width: '100%' }}
                          />
                        </Form.Item>
                      )}
                    </Space>

                    {mode === 'agents' && (
                      <Space wrap>
                        {SL_PRESETS.map((preset) => (
                          <Button
                            key={preset.label}
                            size="small"
                            onClick={() => setTargetSl(preset.value)}
                          >
                            {preset.label}
                          </Button>
                        ))}
                      </Space>
                    )}

                    {mode === 'forward' &&
                      forward?.errors.map((error) => (
                        <Alert key={error} type="error" showIcon message={error} />
                      ))}
                    {mode === 'forward' &&
                      forward?.warnings.map((warning) => (
                        <Alert key={warning} type="warning" showIcon message={warning} />
                      ))}
                    {mode === 'agents' &&
                      reverse?.errors.map((error) => (
                        <Alert key={error} type="error" showIcon message={error} />
                      ))}

                    {mode === 'forward' && forward && forward.errors.length === 0 && (
                      <div className={styles.resultGrid}>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>业务强度 u（Erlang）</span>
                          <span className={styles.resultValue}>
                            {forward.intensity?.toFixed(2)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>等待概率 Pw（需排队比例）</span>
                          <span className={styles.resultValue}>
                            {formatPercent(forward.waitProbability)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>服务水平（20s 内接通）</span>
                          <span className={styles.resultValue}>
                            {formatPercent(forward.serviceLevel)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>平均等待速度 ASA（秒）</span>
                          <span className={styles.resultValue}>
                            {forward.averageSpeedOfAnswer?.toFixed(1)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>占用率</span>
                          <span className={styles.resultValue}>
                            {formatPercent(forward.occupancy, 1)}
                          </span>
                        </div>
                      </div>
                    )}

                    {mode === 'agents' && reverse && reverse.errors.length === 0 && (
                      <div className={styles.resultGrid}>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>最少在线坐席数</span>
                          <span className={styles.resultValue}>{reverse.agents}</span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>该坐席数实际服务水平</span>
                          <span className={styles.resultValue}>
                            {formatPercent(reverse.serviceLevel)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>等待概率 Pw</span>
                          <span className={styles.resultValue}>
                            {formatPercent(reverse.waitProbability)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>占用率</span>
                          <span className={styles.resultValue}>
                            {formatPercent(reverse.occupancy, 1)}
                          </span>
                        </div>
                        <div className={styles.resultCell}>
                          <span className={styles.resultLabel}>
                            含 shrinkage 的排班建议坐席
                          </span>
                          <span className={styles.resultValue}>{reverse.scheduledAgents}</span>
                        </div>
                      </div>
                    )}
                  </Space>
                ),
              },
              {
                key: 'table',
                label: '坐席灵敏度对照表',
                children: (
                  <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                    <Space size="large" wrap style={{ display: 'flex' }}>
                      <Form.Item label="30 分钟内来话量（通）" style={{ minWidth: 220, marginBottom: 0 }}>
                        <InputNumber
                          value={calls}
                          onChange={(value) => setCalls(value)}
                          min={0}
                          precision={0}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item label="平均处理时长 AHT（秒）" style={{ minWidth: 220, marginBottom: 0 }}>
                        <InputNumber
                          value={aht}
                          onChange={(value) => setAht(value)}
                          min={1}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                      <Form.Item label={`对照表最大坐席数（1–${MAX_TABLE_AGENTS}）`} style={{ minWidth: 220, marginBottom: 0 }}>
                        <InputNumber
                          value={maxAgents}
                          onChange={(value) => setMaxAgents(value)}
                          min={1}
                          max={MAX_TABLE_AGENTS}
                          precision={0}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Space>
                    {table?.errors.map((error) => (
                      <Alert key={error} type="error" showIcon message={error} />
                    ))}
                    {table && table.errors.length === 0 && (
                      <Table
                        size="small"
                        rowKey={(record) => String(record.agents)}
                        columns={tableColumns}
                        dataSource={table.rows}
                        pagination={false}
                        scroll={{ y: 420 }}
                      />
                    )}
                  </Space>
                ),
              },
            ]}
          />

          <p className={styles.hint}>
            Erlang C 假设：呼叫到达服从泊松过程、处理时长指数分布、坐席数 n 必须严格大于业务强度
            u（否则队列不稳定）。业务强度 u = 来话量 × AHT ÷ 周期；等待概率 Pw 由 Erlang B
            递推值经 Pw = n·B / (n − u + u·B) 得到；服务水平 SL = 1 − Pw·e
            <sup>−(n−u)·t/AHT</sup>；占用率 = u / n；排班建议坐席 = 在线坐席 ÷ (1 − shrinkage)。
          </p>
        </Space>
      </Card>
    </div>
  );
};

export default ErlangCCalculator;
