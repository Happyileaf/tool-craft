'use client';

import React from 'react';
import { Alert, Button, Card, Descriptions, Input, InputNumber, Radio, Space, Table, Tag, message } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_CASCADE_GAINS, DEFAULT_POWER_VALUE, DEFAULT_RETURN_LOSS } from './constants';
import {
  POWER_UNITS,
  computeCascade,
  computeReflection,
  convertPower,
  type PowerUnit,
} from './utils/power';
import styles from './index.module.css';

/**
 * 射频功率单位换算器：dBm / dBW / W / mW / μW 互转、级联增益链与反射换算，全部本地计算
 */
const RfPowerUnitConverter: React.FC<ToolComponentProps> = () => {
  const [rawValue, setRawValue] = React.useState(DEFAULT_POWER_VALUE);
  const [unit, setUnit] = React.useState<PowerUnit>('dBm');
  const [gainInputs, setGainInputs] = React.useState<string[]>(DEFAULT_CASCADE_GAINS);
  const [startDbm, setStartDbm] = React.useState(DEFAULT_POWER_VALUE);
  const [returnLoss, setReturnLoss] = React.useState(DEFAULT_RETURN_LOSS);

  const conversion = React.useMemo(() => {
    const numeric = Number(rawValue);
    if (rawValue.trim() === '' || Number.isNaN(numeric)) {
      return { results: [], error: '请输入有效的功率数值' };
    }
    try {
      return { results: convertPower(numeric, unit), error: null as string | null };
    } catch (caught) {
      return { results: [], error: caught instanceof Error ? caught.message : '换算失败' };
    }
  }, [rawValue, unit]);

  const cascade = React.useMemo(() => {
    const start = Number(startDbm);
    if (startDbm.trim() === '' || Number.isNaN(start)) {
      return { stages: [], error: '请输入有效的起始功率（dBm）' };
    }
    const gains: number[] = [];
    for (const text of gainInputs) {
      const gain = Number(text);
      if (text.trim() === '' || Number.isNaN(gain)) {
        return { stages: [], error: '存在空白或非法的级联增益，请检查每一级' };
      }
      gains.push(gain);
    }
    try {
      return { stages: computeCascade(start, gains), error: null as string | null };
    } catch (caught) {
      return { stages: [], error: caught instanceof Error ? caught.message : '级联计算失败' };
    }
  }, [startDbm, gainInputs]);

  const reflection = React.useMemo(() => {
    const rl = Number(returnLoss);
    if (returnLoss.trim() === '' || Number.isNaN(rl)) {
      return { result: null, error: '请输入有效的回波损耗数值' };
    }
    try {
      return { result: computeReflection(rl), error: null as string | null };
    } catch (caught) {
      return { result: null, error: caught instanceof Error ? caught.message : '反射换算失败' };
    }
  }, [returnLoss]);

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text);
    message.success('已复制');
  };

  const cascadeColumns = [
    { title: '级别', dataIndex: 'index', width: 64, render: (_: unknown, __: unknown, index: number) => `#${index + 1}` },
    {
      title: '增益 / 损耗 (dB)',
      dataIndex: 'gainDb',
      render: (value: number) => <Tag color={value >= 0 ? 'green' : 'orange'}>{value > 0 ? `+${value}` : value}</Tag>,
    },
    { title: '输入 (dBm)', dataIndex: 'inputDbm', render: (value: number) => value.toFixed(3) },
    { title: '输出 (dBm)', dataIndex: 'outputDbm', render: (value: number) => <strong>{value.toFixed(3)}</strong> },
    { title: '输出 (mW)', dataIndex: 'outputMw', render: (value: number) => value.toPrecision(5) },
    { title: '累计增益 (dB)', dataIndex: 'cumulativeDb', render: (value: number) => (value > 0 ? `+${value}` : value) },
  ];

  return (
    <div className={styles.container}>
      <Card title="绝对功率单位互转">
        <Space wrap align="end">
          <div>
            <span className={styles.label}>输入功率</span>
            <Input
              value={rawValue}
              onChange={(event) => setRawValue(event.target.value)}
              className={styles.mono}
              style={{ width: 180 }}
              placeholder="例如 0、30、-10"
            />
          </div>
          <div>
            <span className={styles.label}>输入单位</span>
            <Radio.Group
              value={unit}
              onChange={(event) => setUnit(event.target.value as PowerUnit)}
              optionType="button"
              buttonStyle="solid"
              options={POWER_UNITS.map((meta) => ({ label: meta.label, value: meta.unit }))}
            />
          </div>
        </Space>

        {conversion.error ? (
          <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法换算" description={conversion.error} />
        ) : (
          <div className={styles.resultGrid} style={{ marginTop: 16 }}>
            {conversion.results.map((item) => (
              <div key={item.unit} className={styles.resultCard}>
                <div className={styles.resultUnit}>{item.label}</div>
                <Space>
                  <span className={styles.resultValue}>{item.display}</span>
                  <Button size="small" type="link" onClick={() => copy(item.display)}>
                    复制
                  </Button>
                </Space>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="级联增益 / 损耗链（dB 直接加减）">
        <Space wrap align="end" style={{ marginBottom: 12 }}>
          <div>
            <span className={styles.label}>起始输入功率 (dBm)</span>
            <Input
              value={startDbm}
              onChange={(event) => setStartDbm(event.target.value)}
              className={styles.mono}
              style={{ width: 180 }}
            />
          </div>
          <Button
            icon={<PlusOutlined />}
            onClick={() => setGainInputs((previous) => [...previous, '0'])}
          >
            添加一级
          </Button>
        </Space>

        <Space wrap style={{ marginBottom: 12 }}>
          {gainInputs.map((gain, index) => (
            <Space key={index}>
              <span className={styles.label} style={{ marginBottom: 0 }}>
                #{index + 1}
              </span>
              <InputNumber
                value={gain === '' ? null : Number(gain)}
                onChange={(value) =>
                  setGainInputs((previous) =>
                    previous.map((item, itemIndex) => (itemIndex === index ? (value === null ? '' : String(value)) : item)),
                  )
                }
                addonAfter="dB"
                style={{ width: 130 }}
              />
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={() => setGainInputs((previous) => previous.filter((_, itemIndex) => itemIndex !== index))}
              />
            </Space>
          ))}
        </Space>

        {cascade.error ? (
          <Alert type="error" showIcon message="级联计算失败" description={cascade.error} />
        ) : (
          <Table
            size="small"
            rowKey={(_, index) => String(index)}
            pagination={false}
            columns={cascadeColumns}
            dataSource={cascade.stages}
          />
        )}
      </Card>

      <Card title="回波损耗 → 反射系数 / VSWR">
        <span className={styles.label}>回波损耗 RL (dB)</span>
        <Input
          value={returnLoss}
          onChange={(event) => setReturnLoss(event.target.value)}
          className={styles.mono}
          style={{ width: 200 }}
        />
        {reflection.error ? (
          <Alert style={{ marginTop: 12 }} type="error" showIcon message="反射换算失败" description={reflection.error} />
        ) : (
          reflection.result && (
            <Descriptions style={{ marginTop: 12 }} size="small" column={1} bordered>
              <Descriptions.Item label="电压反射系数 Γ">
                {reflection.result.reflectionCoefficient.toPrecision(5)}
              </Descriptions.Item>
              <Descriptions.Item label="电压驻波比 VSWR">
                {Number.isFinite(reflection.result.vswr)
                  ? reflection.result.vswr.toPrecision(5)
                  : '∞（全反射）'}
              </Descriptions.Item>
              <Descriptions.Item label="反射功率比例 Γ²">
                {reflection.result.reflectedPercent}
              </Descriptions.Item>
            </Descriptions>
          )
        )}
      </Card>

      <Alert
        type="info"
        showIcon
        message="公式与说明"
        description={
          <div className={styles.hint}>
            <p>
              dBm = 10·log₁₀(P / 1mW)，dBW = dBm − 30；线性单位内部先归一到毫瓦再派生，因此五单位互转严格闭环。
              级联链路中分贝直接相加等价于倍数相乘：每级输出 = 输入 + 该级 dB（损耗填负数）。
            </p>
            <p>
              反射换算：Γ = 10^(−RL/20)，VSWR = (1+Γ)/(1−Γ)，反射功率比例 = Γ²。所有计算均在本机浏览器完成，零网络请求。
            </p>
          </div>
        }
      />
    </div>
  );
};

export default RfPowerUnitConverter;
