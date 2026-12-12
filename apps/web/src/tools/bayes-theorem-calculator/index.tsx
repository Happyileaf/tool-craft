'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Divider,
  Form,
  Input,
  InputNumber,
  Progress,
  Radio,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  DEFAULT_MULTI_HYPOTHESES,
  MAX_HYPOTHESES,
  PERCENT_DIGITS,
  SINGLE_EXAMPLES,
  type BayesMode,
} from './constants';
import {
  bayesMulti,
  bayesSingle,
  type BayesHypothesis,
  type MultiHypothesisResult,
  type SingleHypothesisResult,
} from './utils/bayes';
import styles from './index.module.css';

const { Text } = Typography;

/** 概率 → 百分比字符串 */
function pct(value: number): string {
  if (Number.isNaN(value)) {
    return '未定义';
  }
  return `${(value * 100).toFixed(PERCENT_DIGITS)}%`;
}

/** 通用数字展示 */
function num(value: number): string {
  if (Number.isNaN(value)) {
    return '未定义';
  }
  if (!Number.isFinite(value)) {
    return '∞';
  }
  return String(parseFloat(value.toPrecision(10)));
}

/**
 * 贝叶斯定理概率更新计算器：单假设诊断更新 + 多假设归一化对比
 *
 * @returns 贝叶斯更新交互界面
 */
const BayesTheoremCalculator: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<BayesMode>('single');

  // 单假设模式状态
  const [prior, setPrior] = React.useState<number>(SINGLE_EXAMPLES[0]!.prior);
  const [truePositive, setTruePositive] = React.useState<number>(SINGLE_EXAMPLES[0]!.truePositive);
  const [falsePositive, setFalsePositive] = React.useState<number>(SINGLE_EXAMPLES[0]!.falsePositive);

  // 多假设模式状态
  const [hypotheses, setHypotheses] = React.useState<BayesHypothesis[]>(DEFAULT_MULTI_HYPOTHESES);

  const singleOutcome = React.useMemo<{ result: SingleHypothesisResult | null; error: string | null }>(() => {
    try {
      return { result: bayesSingle({ prior, truePositive, falsePositive }), error: null };
    } catch (error) {
      return { result: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [prior, truePositive, falsePositive]);

  const multiOutcome = React.useMemo<{ result: MultiHypothesisResult | null; error: string | null }>(() => {
    try {
      return { result: bayesMulti(hypotheses), error: null };
    } catch (error) {
      return { result: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [hypotheses]);

  const updateHypothesis = (index: number, patch: Partial<BayesHypothesis>) => {
    setHypotheses((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const multiColumns = [
    { title: '假设', dataIndex: 'label', key: 'label', render: (v: string) => <Text strong>{v}</Text> },
    {
      title: '先验 P(Hᵢ)',
      dataIndex: 'prior',
      key: 'prior',
      render: (v: number) => <span className={styles.mono}>{pct(v)}</span>,
    },
    {
      title: '似然 P(E|Hᵢ)',
      dataIndex: 'likelihood',
      key: 'likelihood',
      render: (v: number) => <span className={styles.mono}>{pct(v)}</span>,
    },
    {
      title: '联合 P(E|Hᵢ)P(Hᵢ)',
      dataIndex: 'joint',
      key: 'joint',
      render: (v: number) => <span className={styles.mono}>{num(v)}</span>,
    },
    {
      title: '后验 P(Hᵢ|E)',
      dataIndex: 'posterior',
      key: 'posterior',
      render: (v: number, row: { label: string }) => (
        <Space>
          <span className={styles.mono}>{pct(v)}</span>
          {multiOutcome.result?.topLabel === row.label ? <Tag color="green">最大</Tag> : null}
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card
        title="贝叶斯概率更新"
        extra={
          <Radio.Group
            value={mode}
            onChange={(event) => setMode(event.target.value as BayesMode)}
            optionType="button"
            buttonStyle="solid"
            options={[
              { label: '单假设（诊断更新）', value: 'single' },
              { label: '多假设（归一化对比）', value: 'multi' },
            ]}
          />
        }
      >
        <p className={styles.hint}>
          贝叶斯定理 P(H|E) = P(E|H)·P(H) / P(E)，其中证据概率由全概率公式
          P(E)=Σ P(E|Hᵢ)P(Hᵢ) 展开。所有概率输入限定在 [0,1]，多假设先验之和须为 1。
        </p>

        {mode === 'single' ? (
          <>
            <Space wrap style={{ marginBottom: 16 }}>
              {SINGLE_EXAMPLES.map((example) => (
                <Button
                  key={example.key}
                  size="small"
                  onClick={() => {
                    setPrior(example.prior);
                    setTruePositive(example.truePositive);
                    setFalsePositive(example.falsePositive);
                  }}
                >
                  {example.label}
                </Button>
              ))}
            </Space>
            <Form layout="vertical">
              <Space wrap size={24}>
                <Form.Item label="先验 P(H)：假设成立的基础概率" style={{ marginBottom: 8 }}>
                  <InputNumber value={prior} min={0} max={1} step={0.01} onChange={(v) => setPrior(Number(v))} style={{ width: 200 }} />
                </Form.Item>
                <Form.Item label="真阳率 P(E|H)：假设成立时观察到证据" style={{ marginBottom: 8 }}>
                  <InputNumber value={truePositive} min={0} max={1} step={0.01} onChange={(v) => setTruePositive(Number(v))} style={{ width: 200 }} />
                </Form.Item>
                <Form.Item label="假阳率 P(E|¬H)：假设不成立却观察到证据" style={{ marginBottom: 8 }}>
                  <InputNumber value={falsePositive} min={0} max={1} step={0.01} onChange={(v) => setFalsePositive(Number(v))} style={{ width: 200 }} />
                </Form.Item>
              </Space>
            </Form>

            {singleOutcome.error ? (
              <Alert type="error" showIcon message="无法更新" description={singleOutcome.error} />
            ) : singleOutcome.result ? (
              <>
                <Divider titlePlacement="left">全概率展开与后验</Divider>
                <div className={styles.statsRow}>
                  <Statistic title="证据 P(E)" value={pct(singleOutcome.result.evidence)} className={styles.monoStat} />
                  <Statistic title="后验 P(H|E)" value={pct(singleOutcome.result.posteriorGivenEvidence)} className={styles.monoStat} />
                  <Statistic title="后验 P(H|¬E)" value={pct(singleOutcome.result.posteriorGivenNoEvidence)} className={styles.monoStat} />
                  <Statistic title="似然比 LR" value={num(singleOutcome.result.likelihoodRatio)} className={styles.monoStat} />
                </div>
                <Alert
                  style={{ marginTop: 16 }}
                  type="info"
                  showIcon
                  message={
                    singleOutcome.result.updateShift >= 0
                      ? `证据使假设概率从 ${pct(singleOutcome.result.prior)} 更新为 ${pct(singleOutcome.result.posteriorGivenEvidence)}，提升 ${pct(singleOutcome.result.updateShift)}`
                      : `证据使假设概率从 ${pct(singleOutcome.result.prior)} 更新为 ${pct(singleOutcome.result.posteriorGivenEvidence)}，下降 ${pct(-singleOutcome.result.updateShift)}`
                  }
                />
                <div className={styles.barRow} style={{ marginTop: 16 }}>
                  <span className={styles.barLabel}>先验</span>
                  <Progress className={styles.barTrack} percent={singleOutcome.result.prior * 100} showInfo={false} strokeColor="#94a3b8" />
                  <span className={`${styles.barValue} ${styles.mono}`}>{pct(singleOutcome.result.prior)}</span>
                </div>
                <div className={styles.barRow}>
                  <span className={styles.barLabel}>后验</span>
                  <Progress className={styles.barTrack} percent={singleOutcome.result.posteriorGivenEvidence * 100} showInfo={false} strokeColor="#1677ff" />
                  <span className={`${styles.barValue} ${styles.mono}`}>{pct(singleOutcome.result.posteriorGivenEvidence)}</span>
                </div>
              </>
            ) : null}
          </>
        ) : (
          <>
            <Space style={{ marginBottom: 12 }}>
              <Button
                size="small"
                icon={<PlusOutlined />}
                disabled={hypotheses.length >= MAX_HYPOTHESES}
                onClick={() =>
                  setHypotheses((prev) => [
                    ...prev,
                    { label: `H${prev.length + 1}`, prior: 0, likelihood: 0.5 },
                  ])
                }
              >
                添加假设（最多 {MAX_HYPOTHESES} 条）
              </Button>
              <Button size="small" onClick={() => setHypotheses(DEFAULT_MULTI_HYPOTHESES)}>
                重置示例
              </Button>
            </Space>
            <Table
              rowKey="label"
              size="small"
              pagination={false}
              dataSource={hypotheses.map((item, index) => ({ ...item, key: index }))}
              columns={[
                {
                  title: '标签',
                  dataIndex: 'label',
                  key: 'label',
                  render: (_: unknown, record: BayesHypothesis & { key: number }) => (
                    <Input value={record.label} onChange={(e) => updateHypothesis(record.key, { label: e.target.value })} style={{ width: 110 }} />
                  ),
                },
                {
                  title: '先验 P(Hᵢ)',
                  dataIndex: 'prior',
                  key: 'prior',
                  render: (_: unknown, record: BayesHypothesis & { key: number }) => (
                    <InputNumber value={record.prior} min={0} max={1} step={0.05} onChange={(v) => updateHypothesis(record.key, { prior: Number(v) })} style={{ width: 140 }} />
                  ),
                },
                {
                  title: '似然 P(E|Hᵢ)',
                  dataIndex: 'likelihood',
                  key: 'likelihood',
                  render: (_: unknown, record: BayesHypothesis & { key: number }) => (
                    <InputNumber value={record.likelihood} min={0} max={1} step={0.05} onChange={(v) => updateHypothesis(record.key, { likelihood: Number(v) })} style={{ width: 140 }} />
                  ),
                },
                {
                  title: '操作',
                  key: 'action',
                  render: (_: unknown, record: BayesHypothesis & { key: number }) => (
                    <Button
                      danger
                      size="small"
                      icon={<DeleteOutlined />}
                      disabled={hypotheses.length <= 2}
                      onClick={() => setHypotheses((prev) => prev.filter((_, i) => i !== record.key))}
                    >
                      删除
                    </Button>
                  ),
                },
              ]}
            />
            <Text type="secondary" className={styles.mono} style={{ display: 'block', margin: '8px 0' }}>
              当前先验之和：{pct(hypotheses.reduce((s, item) => s + item.prior, 0))}（须等于 100%）
            </Text>

            {multiOutcome.error ? (
              <Alert type="error" showIcon message="无法更新" description={multiOutcome.error} />
            ) : multiOutcome.result ? (
              <>
                <Divider titlePlacement="left">归一化后验（按概率降序）</Divider>
                <Statistic title="证据 P(E)=Σ 联合概率" value={pct(multiOutcome.result.evidence)} className={styles.monoStat} />
                {multiOutcome.result.rows.map((row) => (
                  <div className={styles.barRow} key={row.label}>
                    <span className={styles.barLabel}>{row.label}</span>
                    <Progress className={styles.barTrack} percent={row.posterior * 100} showInfo={false} strokeColor="#1677ff" />
                    <span className={`${styles.barValue} ${styles.mono}`}>{pct(row.posterior)}</span>
                  </div>
                ))}
                <Table rowKey="label" size="small" pagination={false} columns={multiColumns} dataSource={multiOutcome.result.rows} style={{ marginTop: 12 }} />
              </>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
};

export default BayesTheoremCalculator;
