'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, Select, Space, Table, Tag, message } from 'antd';
import { CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  ALL_UNITS,
  cascade,
  convertAll,
  DEFAULT_INPUT,
  DEFAULT_STAGES,
  DEFAULT_UNIT,
  parsePowerInput,
  UNIT_LABELS,
  validatePower,
  type CascadeStage,
  type PowerUnit,
} from './utils/rfPower';
import { POWER_PRESETS, UNIT_OPTIONS } from './constants';
import styles from './index.module.css';

/**
 * 射频功率单位换算器：dBm / dBW / W / mW 四单位实时互转，
 * 并支持多级增益/衰减级联（dB 代数和）计算输出功率。全部计算在浏览器本地完成。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const RfPowerUnitConverter: React.FC<ToolComponentProps> = (_props) => {
  const [raw, setRaw] = React.useState(DEFAULT_INPUT);
  const [unit, setUnit] = React.useState<PowerUnit>(DEFAULT_UNIT);
  const [stages, setStages] = React.useState<CascadeStage[]>([...DEFAULT_STAGES]);

  const parsed = React.useMemo(() => parsePowerInput(raw), [raw]);
  const unitError = React.useMemo(
    () => (parsed.value !== null ? validatePower(parsed.value, unit) : null),
    [parsed.value, unit],
  );

  const converted = React.useMemo(() => {
    if (parsed.value === null || unitError) {
      return null;
    }
    return convertAll(parsed.value, unit);
  }, [parsed.value, unit, unitError]);

  const cascadeResult = React.useMemo(() => {
    if (parsed.value === null || unitError) {
      return null;
    }
    return cascade(parsed.value, unit, stages);
  }, [parsed.value, unit, unitError, stages]);

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('已复制');
  };

  const updateStage = (index: number, patch: Partial<CascadeStage>) => {
    setStages((prev) => prev.map((stage, i) => (i === index ? { ...stage, ...patch } : stage)));
  };

  const formatNumber = (value: number): string => {
    if (value === 0) {
      return '0';
    }
    const abs = Math.abs(value);
    if (abs >= 1e9 || abs < 1e-6) {
      return value.toExponential(6);
    }
    return Number(value.toPrecision(8)).toString();
  };

  const stageColumns = [
    { title: '级名', dataIndex: 'name', key: 'name' },
    {
      title: '增益 dB（衰减为负）',
      dataIndex: 'gainDb',
      key: 'gainDb',
      render: (_: number, record: CascadeStage, index: number) => (
        <Input
          size="small"
          value={String(record.gainDb)}
          onChange={(event) => {
            const num = Number(event.target.value);
            if (Number.isFinite(num)) {
              updateStage(index, { gainDb: num });
            }
          }}
        />
      ),
    },
    {
      title: '累计增益 dB',
      key: 'cumulative',
      render: (_: unknown, __: CascadeStage, index: number) =>
        cascadeResult ? cascadeResult.stages[index]?.cumulativeDb.toFixed(2) : '-',
    },
    {
      title: '级后输出 dBm',
      key: 'output',
      render: (_: unknown, __: CascadeStage, index: number) =>
        cascadeResult ? cascadeResult.stages[index]?.outputDbm.toFixed(3) : '-',
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, __: CascadeStage, index: number) => (
        <Button
          size="small"
          danger
          icon={<DeleteOutlined />}
          onClick={() => setStages((prev) => prev.filter((_, i) => i !== index))}
        >
          删除
        </Button>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card} title="功率输入">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Form layout="inline">
            <Form.Item label="功率数值">
              <Input
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                placeholder="例如 23、1、-10"
                style={{ width: 180 }}
              />
            </Form.Item>
            <Form.Item label="单位">
              <Select
                value={unit}
                onChange={(value: PowerUnit) => setUnit(value)}
                options={[...UNIT_OPTIONS]}
                style={{ width: 200 }}
              />
            </Form.Item>
          </Form>

          <div className={styles.presetRow}>
            {POWER_PRESETS.map((preset) => (
              <Button
                key={preset.name}
                size="small"
                onClick={() => {
                  setRaw(preset.value);
                  setUnit(preset.unit);
                }}
              >
                {preset.name}
              </Button>
            ))}
          </div>

          {parsed.error && <Alert type="error" showIcon message={parsed.error} />}
          {unitError && <Alert type="error" showIcon message={unitError} />}
        </Space>
      </Card>

      {converted && (
        <Card className={styles.card} title="四单位换算结果（实时联动）">
          <div className={styles.resultGrid}>
            {ALL_UNITS.map((targetUnit) => (
              <div className={styles.resultCell} key={targetUnit}>
                <span className={styles.resultLabel}>{UNIT_LABELS[targetUnit]}</span>
                <span className={styles.resultValue}>{formatNumber(converted[targetUnit])}</span>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => handleCopy(formatNumber(converted[targetUnit]))}
                >
                  复制
                </Button>
              </div>
            ))}
          </div>
          <p className={styles.hint} style={{ marginTop: 12 }}>
            换算关系：dBm = 10·log₁₀(P / 1mW)，dBW = dBm − 30；线性功率 P(mW) = 10^(dBm/10)。
            对数单位（dBm/dBW）允许负值，线性单位（W/mW）必须为正数。
          </p>
        </Card>
      )}

      {cascadeResult && (
        <Card
          className={styles.card}
          title="增益 / 衰减级联预算"
          extra={
            <Button
              size="small"
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() =>
                setStages((prev) => [...prev, { name: `第 ${prev.length + 1} 级`, gainDb: 0 }])
              }
            >
              新增一级
            </Button>
          }
        >
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Table
              size="small"
              rowKey={(_, index) => String(index)}
              columns={stageColumns}
              dataSource={stages}
              pagination={false}
            />
            <div className={styles.resultGrid}>
              <div className={styles.resultCell}>
                <span className={styles.resultLabel}>总增益</span>
                <span className={styles.resultValue}>
                  {cascadeResult.totalGainDb >= 0 ? '+' : ''}
                  {cascadeResult.totalGainDb.toFixed(2)} dB
                </span>
              </div>
              <div className={styles.resultCell}>
                <span className={styles.resultLabel}>输出 dBm</span>
                <span className={styles.resultValue}>
                  {formatNumber(cascadeResult.output.dBm)}
                </span>
              </div>
              <div className={styles.resultCell}>
                <span className={styles.resultLabel}>输出 W</span>
                <span className={styles.resultValue}>
                  {formatNumber(cascadeResult.output.W)}
                </span>
              </div>
              <div className={styles.resultCell}>
                <span className={styles.resultLabel}>输出 mW</span>
                <span className={styles.resultValue}>
                  {formatNumber(cascadeResult.output.mW)}
                </span>
              </div>
            </div>
            <p className={styles.hint}>
              级联规则：输出 dBm = 输入 dBm + Σ 各级增益 dB。例如 +10 dB 使功率 ×10，−3 dB
              约使功率减半。单级换算可使用快捷标签：
              <Tag style={{ marginInlineStart: 8 }}>
                +3 dB → ×{Number((Math.pow(10, 3 / 10)).toPrecision(4))}
              </Tag>
              <Tag>−3 dB → ×{Number((Math.pow(10, -3 / 10)).toPrecision(4))}</Tag>
              <Tag>+10 dB → ×10</Tag>
            </p>
          </Space>
        </Card>
      )}
    </div>
  );
};

export default RfPowerUnitConverter;
