'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  InputNumber,
  Radio,
  Space,
  Statistic,
  Table,
  Tag,
  message,
} from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_REPS,
  DEFAULT_WEIGHT,
  FORMULA_METAS,
  ONE_RM_PRESETS,
  REPS_STEP,
  WEIGHT_STEP,
  type WeightUnit,
} from './constants';
import {
  buildResultText,
  buildTrainingTable,
  convertWeight,
  estimateOneRm,
  roundWeight,
  type FormulaResult,
  type OneRmResult,
} from './utils/oneRm';
import styles from './index.module.css';

/** 训练表百分比对应的语义色 */
function percentColor(percent: number): string {
  if (percent >= 90) {
    return 'red';
  }
  if (percent >= 80) {
    return 'orange';
  }
  if (percent >= 70) {
    return 'gold';
  }
  return 'green';
}

/** 训练目标语义色（与百分比档位对齐） */
function goalColor(percent: number): string {
  if (percent >= 90) {
    return 'volcano';
  }
  if (percent >= 75) {
    return 'blue';
  }
  return 'cyan';
}

/**
 * 力量训练 1RM（一次重复最大重量）估算器
 *
 * 输入某次训练的重量与完成次数，即时给出 Epley、Brzycki、Lombardi、
 * Wathan 四个经验公式及均值的 1RM 估算，并生成 50%–100% 每 5% 一档的
 * 训练表。支持 kg / lb 切换，全部本地计算，不收集任何数据。
 *
 * @returns 1RM 估算交互界面
 */
const OneRepMaxCalculator: React.FC<ToolComponentProps> = () => {
  const [unit, setUnit] = React.useState<WeightUnit>('kg');
  const [weight, setWeight] = React.useState<number | null>(DEFAULT_WEIGHT);
  const [reps, setReps] = React.useState<number | null>(DEFAULT_REPS);

  const otherUnit: WeightUnit = unit === 'kg' ? 'lb' : 'kg';

  const outcome = React.useMemo<{
    result?: OneRmResult;
    error?: string;
  }>(() => {
    if (weight === null || !Number.isFinite(weight)) {
      return { error: '请输入训练重量' };
    }
    if (reps === null || !Number.isFinite(reps)) {
      return { error: '请输入完成次数' };
    }
    try {
      return { result: estimateOneRm(weight, reps) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [weight, reps]);

  const trainingRows = React.useMemo(() => {
    if (!outcome.result) {
      return [];
    }
    return buildTrainingTable(outcome.result.average.oneRm).map((row) => ({
      ...row,
      key: row.percent,
    }));
  }, [outcome.result]);

  /** 切换单位时把当前重量换算到新单位 */
  const handleUnitChange = (nextUnit: WeightUnit) => {
    if (nextUnit === unit) {
      return;
    }
    setUnit(nextUnit);
    if (weight !== null && Number.isFinite(weight) && weight > 0) {
      setWeight(roundWeight(convertWeight(weight, unit, nextUnit)));
    }
  };

  const handleCopy = async () => {
    if (!outcome.result) {
      return;
    }
    try {
      await copyToClipboard(buildResultText(outcome.result, unit));
      message.success('已复制 1RM 估算结果');
    } catch {
      message.error('复制失败，请手动选择复制');
    }
  };

  /** 主单位重量旁的副单位换算文本 */
  const secondaryWeight = (value: number): string => {
    const converted = convertWeight(value, unit, otherUnit);
    return `≈ ${roundWeight(converted)} ${otherUnit}`;
  };

  const formulaColumns = [
    { title: '公式', dataIndex: 'label', key: 'label', width: 130 },
    {
      title: `估算 1RM（${unit}）`,
      key: 'oneRm',
      render: (_: unknown, record: FormulaResult) => (
        <Space direction="vertical" size={0}>
          <span className={styles.mono}>{roundWeight(record.oneRm)} {unit}</span>
          <span className={styles.secondaryWeight}>{secondaryWeight(record.oneRm)}</span>
        </Space>
      ),
    },
    {
      title: '相对输入重量',
      key: 'ratio',
      width: 120,
      render: (_: unknown, record: FormulaResult) => (
        <Tag color={record.key === 'average' ? 'blue' : 'default'}>
          +{record.ratioPercent.toFixed(1)}%
        </Tag>
      ),
    },
  ];

  const trainingColumns = [
    {
      title: '占 1RM',
      dataIndex: 'percent',
      key: 'percent',
      width: 100,
      render: (value: number) => <Tag color={percentColor(value)}>{value}%</Tag>,
    },
    {
      title: `训练重量（${unit}）`,
      key: 'weight',
      render: (_: unknown, record: (typeof trainingRows)[number]) => (
        <Space direction="vertical" size={0}>
          <span className={styles.mono}>
            {roundWeight(record.weight)} {unit}
          </span>
          <span className={styles.secondaryWeight}>{secondaryWeight(record.weight)}</span>
        </Space>
      ),
    },
    { title: '建议次数', dataIndex: 'suggestedReps', key: 'suggestedReps', width: 110 },
    {
      title: '训练目标',
      dataIndex: 'goal',
      key: 'goal',
      render: (value: string, record: (typeof trainingRows)[number]) => (
        <Tag color={goalColor(record.percent)}>{value}</Tag>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card title="力量训练 1RM 估算器（一次重复最大重量）">
        <p className={styles.hint}>
          输入某组训练的实际重量与完成次数，即时用 Epley、Brzycki、Lombardi、Wathan
          四个经验公式估算 1RM 并给出均值；次数为 1 时所有公式直接回到输入重量，次数超过
          12 时仍会计算但可信度下降。下方训练表按均值 1RM 的 50%–100%（每 5% 一档）给出重量、
          建议次数与训练目标。支持 kg / lb 换算（1 lb = 0.45359237 kg），全部本地计算，不收集任何数据。
        </p>

        <Radio.Group
          value={unit}
          onChange={(event) => handleUnitChange(event.target.value as WeightUnit)}
          optionType="button"
          buttonStyle="solid"
          options={[
            { label: '千克 kg', value: 'kg' },
            { label: '磅 lb', value: 'lb' },
          ]}
        />

        <Space align="center" wrap size="middle" style={{ marginTop: 16 }}>
          <span className={styles.label}>训练重量</span>
          <InputNumber
            min={0.1}
            max={2000}
            step={WEIGHT_STEP}
            precision={unit === 'kg' ? 1 : 2}
            addonAfter={unit}
            value={weight}
            onChange={setWeight}
            style={{ width: 150 }}
          />
          <span className={styles.label}>完成次数</span>
          <InputNumber
            min={1}
            max={100}
            step={REPS_STEP}
            precision={0}
            addonAfter="reps"
            value={reps}
            onChange={setReps}
            style={{ width: 140 }}
          />
        </Space>

        <div className={styles.presetRow}>
          {ONE_RM_PRESETS.map((preset) => (
            <Button
              key={preset.name}
              size="small"
              onClick={() => {
                setUnit(preset.unit);
                setWeight(preset.weight);
                setReps(preset.reps);
              }}
            >
              {preset.name}
            </Button>
          ))}
        </div>

        {outcome.error ? (
          <Alert style={{ marginTop: 12 }} type="warning" showIcon message={outcome.error} />
        ) : null}
        {outcome.result?.lowConfidence ? (
          <Alert
            style={{ marginTop: 12 }}
            type="warning"
            showIcon
            message={`完成次数为 ${outcome.result.reps}（>12），各公式基于低次数样本拟合，外推到高次数区间误差增大，结果仅供参考，建议用 ≤12 次的组复测`}
          />
        ) : null}
      </Card>

      {outcome.result ? (
        <Card
          title={
            <div className={styles.tableCardTitle}>
              <span>1RM 估算结果</span>
              <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopy()}>
                复制结果
              </Button>
            </div>
          }
        >
          <Space size="large" wrap align="start">
            <Statistic
              title={`均值 1RM（${unit}）`}
              value={roundWeight(outcome.result.average.oneRm)}
              suffix={unit}
              valueStyle={{ color: '#1677ff' }}
            />
            <Statistic
              title={`副单位换算（${otherUnit}）`}
              value={roundWeight(convertWeight(outcome.result.average.oneRm, unit, otherUnit))}
              suffix={otherUnit}
            />
            <Statistic title="输入重量" value={roundWeight(outcome.result.weight)} suffix={unit} />
            <Statistic title="完成次数" value={outcome.result.reps} suffix="reps" />
          </Space>

          <div className={styles.formulaGrid}>
            {outcome.result.formulas.map((item) => {
              const meta = FORMULA_METAS.find((entry) => entry.key === item.key);
              const isAverage = item.key === 'average';
              return (
                <div
                  key={item.key}
                  className={`${styles.formulaCard} ${
                    isAverage ? styles.formulaCardAverage : ''
                  }`}
                >
                  <div className={styles.formulaTitle}>
                    <span>{item.label}</span>
                    <Tag color={isAverage ? 'blue' : 'default'}>+{item.ratioPercent.toFixed(1)}%</Tag>
                  </div>
                  <span className={styles.mono}>
                    {roundWeight(item.oneRm)} {unit}
                  </span>
                  <span className={styles.secondaryWeight}>{secondaryWeight(item.oneRm)}</span>
                  <span className={styles.formulaExpression}>
                    {isAverage ? '四个独立公式的算术平均' : meta?.expression ?? ''}
                  </span>
                  {!isAverage && meta ? (
                    <span className={styles.secondaryWeight}>{meta.note}</span>
                  ) : null}
                </div>
              );
            })}
          </div>

          <Table<FormulaResult>
            rowKey="key"
            size="small"
            pagination={false}
            style={{ marginTop: 16 }}
            dataSource={outcome.result.formulas}
            columns={formulaColumns}
          />
        </Card>
      ) : null}

      {outcome.result ? (
        <Card title={`百分比训练表（基于均值 1RM ${roundWeight(outcome.result.average.oneRm)} ${unit}）`}>
          <Table
            rowKey="key"
            size="small"
            pagination={false}
            dataSource={trainingRows}
            columns={trainingColumns}
          />
          <p className={styles.hint} style={{ margin: '12px 0 0' }}>
            训练重量为理论参考值，实际安排请结合动作特点、疲劳管理与恢复情况；高百分比（≥90%）
            组需充分热身并配备保护，本工具不替代专业教练指导。
          </p>
        </Card>
      ) : null}
    </div>
  );
};

export default OneRepMaxCalculator;
