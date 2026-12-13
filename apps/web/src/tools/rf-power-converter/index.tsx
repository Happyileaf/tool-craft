'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, Select, Space, Table, Tag, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  POWER_UNITS,
  applyGainLoss,
  buildCascadeStages,
  convertPower,
  parseNumber,
  type PowerUnit,
} from './utils/rfPower';
import { CASCADE_PRESETS, POWER_PRESETS, UNIT_OPTIONS } from './constants';
import styles from './index.module.css';

/**
 * 射频功率单位换算器：dBm / dBW / mW / W 四量纲互转，并支持增益 / 衰减级联。
 * 全部计算在浏览器本地完成，不发起任何网络请求。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const RfPowerConverter: React.FC<ToolComponentProps> = (_props) => {
  const [raw, setRaw] = React.useState('20');
  const [unit, setUnit] = React.useState<PowerUnit>('dBm');
  const [initialRaw, setInitialRaw] = React.useState('20');
  const [stepsRaw, setStepsRaw] = React.useState('10, -3');

  const parsed = parseNumber(raw);
  const conversion = React.useMemo(
    () => (parsed === null ? null : convertPower(parsed, unit)),
    [parsed, unit],
  );

  const cascadeSteps = React.useMemo(
    () =>
      stepsRaw
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part !== '')
        .map((part) => Number(part))
        .filter((value) => Number.isFinite(value)),
    [stepsRaw],
  );
  const initialDbm = parseNumber(initialRaw);
  const stages = React.useMemo(
    () => (initialDbm === null ? null : buildCascadeStages(initialDbm, cascadeSteps)),
    [initialDbm, cascadeSteps],
  );
  const finalDbm = stages && stages.length > 0 ? stages[stages.length - 1]!.cumulativeDbm : initialDbm;

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('复制成功');
  };

  const formatValue = (value: number) => {
    if (!Number.isFinite(value)) {
      return '—';
    }
    // 极大 / 极小值用最多 6 位有效数字，避免一长串尾零
    const abs = Math.abs(value);
    if (abs !== 0 && (abs < 1e-4 || abs >= 1e9)) {
      return value.toExponential(6).replace(/\.?0+e/, 'e');
    }
    return Number(value.toFixed(6)).toString();
  };

  const resultColumns = [
    { title: '单位', dataIndex: 'label', key: 'label' },
    {
      title: '数值',
      dataIndex: 'value',
      key: 'value',
      render: (value: number) => <span className={styles.mono}>{formatValue(value)}</span>,
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: { value: number }) => (
        <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(formatValue(record.value))}>
          复制
        </Button>
      ),
    },
  ];

  const resultDataSource =
    conversion === null
      ? []
      : POWER_UNITS.map((meta) => ({ key: meta.unit, label: meta.label, value: conversion.values[meta.unit] }));

  const stageColumns = [
    { title: '级序', dataIndex: 'index', key: 'index' },
    {
      title: '本级增益/衰减 (dB)',
      dataIndex: 'db',
      key: 'db',
      render: (value: number) => (
        <span className={styles.mono}>
          {value > 0 ? '+' : ''}
          {value}
        </span>
      ),
    },
    {
      title: '累计输出 (dBm)',
      dataIndex: 'cumulativeDbm',
      key: 'cumulativeDbm',
      render: (value: number) => <span className={styles.mono}>{formatValue(value)}</span>,
    },
    {
      title: '线性功率 (mW)',
      dataIndex: 'milliwatts',
      key: 'milliwatts',
      render: (value: number) => <span className={styles.mono}>{formatValue(value)}</span>,
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">纯浏览器本地计算，功率读数不会上传；锚点：0 dBm = 1 mW，30 dBm = 1 W = 0 dBW</Tag>

          <Space wrap>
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
          </Space>

          <Form layout="inline">
            <Form.Item label="输入功率">
              <Input
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                placeholder="例如 20"
                spellCheck={false}
                className={styles.mono}
                style={{ width: 180 }}
              />
            </Form.Item>
            <Form.Item label="单位">
              <Select
                value={unit}
                onChange={(value: PowerUnit) => setUnit(value)}
                options={UNIT_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
                style={{ width: 150 }}
              />
            </Form.Item>
          </Form>

          {raw.trim() !== '' && parsed === null && (
            <Alert type="error" showIcon message="无法识别的数值，请输入有限数字（支持小数与科学计数法）" />
          )}
          {conversion?.errors.map((error) => (
            <Alert key={error} type="error" showIcon message={error} />
          ))}

          {conversion && conversion.errors.length === 0 && (
            <Table
              size="small"
              columns={resultColumns}
              dataSource={resultDataSource}
              pagination={false}
            />
          )}

          <p className={styles.hint}>
            换算关系：dBm = 10·log₁₀(P / 1 mW)；dBW = dBm − 30；mW = 10^(dBm/10)；1 W = 1000 mW。
            对数单位（dBm / dBW）可正可负，线性单位（mW / W）必须为正。
          </p>
        </Space>
      </Card>

      <Card className={styles.card} title="增益 / 衰减级联（dB 直接代数加减）" size="small">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap>
            {CASCADE_PRESETS.map((preset) => (
              <Button
                key={preset.name}
                size="small"
                onClick={() => {
                  setInitialRaw(preset.initial);
                  setStepsRaw(preset.steps);
                }}
              >
                {preset.name}
              </Button>
            ))}
          </Space>

          <Form layout="inline">
            <Form.Item label="起始功率 (dBm)">
              <Input
                value={initialRaw}
                onChange={(event) => setInitialRaw(event.target.value)}
                className={styles.mono}
                style={{ width: 140 }}
              />
            </Form.Item>
            <Form.Item label="各级 dB（逗号分隔，增益+ / 衰减−）">
              <Input
                value={stepsRaw}
                onChange={(event) => setStepsRaw(event.target.value)}
                placeholder="10, -3"
                className={styles.mono}
                style={{ width: 260 }}
              />
            </Form.Item>
          </Form>

          {initialDbm === null ? (
            <Alert type="error" showIcon message="起始功率必须是有限数值" />
          ) : (
            <>
              {stages && stages.length > 0 && (
                <Table size="small" columns={stageColumns} dataSource={stages} rowKey="index" pagination={false} />
              )}
              <div className={styles.resultGrid}>
                <div className={styles.resultCell}>
                  <span className={styles.resultLabel}>起始功率</span>
                  <span className={styles.resultValue}>{formatValue(initialDbm)} dBm</span>
                </div>
                <div className={styles.resultCell}>
                  <span className={styles.resultLabel}>末级输出</span>
                  <span className={styles.resultValue}>
                    {finalDbm === null ? '—' : formatValue(finalDbm)} dBm
                  </span>
                  {finalDbm !== null && (
                    <span className={styles.hint}>
                      净增益 {formatValue(applyGainLoss(finalDbm, -initialDbm))} dB
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </Space>
      </Card>
    </div>
  );
};

export default RfPowerConverter;
