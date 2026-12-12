'use client';

import React, { useMemo, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Form,
  InputNumber,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import {
  buildResistanceTable,
  resistanceFromDivider,
  resistanceFromTemperatureB,
  resistanceFromTemperatureSH,
  temperatureFromResistanceB,
  temperatureFromResistanceSH,
  validateBModel,
  validateSHModel,
  type BModelParams,
  type SteinhartHartParams,
} from './utils/thermistor';
import {
  DEFAULT_B_PARAMS,
  DEFAULT_DIVIDER,
  DEFAULT_SH_PARAMS,
  DEFAULT_TABLE,
  formatResistance,
} from './constants';
import styles from './index.module.css';

const { Text, Paragraph } = Typography;

type Mode = 'tempToR' | 'rToTemp' | 'divider';
type ModelKind = 'B' | 'SH';

function safeCompute<T>(fn: () => T): { value: T | null; error: string | null } {
  try {
    return { value: fn(), error: null };
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * NTC 热敏电阻阻值-温度计算器：B 参数与 Steinhart-Hart 双模型双向换算，
 * 支持分压采样反推温度与 R-T 对照表，全部在浏览器本地完成。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const NtcThermistorCalculator: React.FC<ToolComponentProps> = (_props) => {
  const [mode, setMode] = useState<Mode>('tempToR');
  const [modelKind, setModelKind] = useState<ModelKind>('B');

  const [bParams, setBParams] = useState<BModelParams>({ ...DEFAULT_B_PARAMS });
  const [shParams, setShParams] = useState<SteinhartHartParams>({ ...DEFAULT_SH_PARAMS });
  const [temperature, setTemperature] = useState<number>(25);
  const [resistance, setResistance] = useState<number>(10000);
  const [divider, setDivider] = useState<{
    pullUp: number;
    vSource: number;
    vMeasured: number;
  }>({ ...DEFAULT_DIVIDER });

  const [tableRange, setTableRange] = useState<{
    start: number;
    end: number;
    step: number;
  }>({ ...DEFAULT_TABLE });

  const bValidation = useMemo(() => validateBModel(bParams), [bParams]);
  const shValidation = useMemo(() => validateSHModel(shParams), [shParams]);
  const modelValid = modelKind === 'B' ? bValidation.ok : shValidation.ok;
  const modelErrors = modelKind === 'B' ? bValidation.errors : shValidation.errors;

  const forwardResult = useMemo(() => {
    if (!modelValid || !Number.isFinite(temperature)) return null;
    return safeCompute(() =>
      modelKind === 'B'
        ? resistanceFromTemperatureB(temperature, bParams)
        : resistanceFromTemperatureSH(temperature, shParams),
    );
  }, [modelKind, modelValid, temperature, bParams, shParams]);

  const inverseResult = useMemo(() => {
    if (!modelValid || !Number.isFinite(resistance) || resistance <= 0) return null;
    return safeCompute(() =>
      modelKind === 'B'
        ? temperatureFromResistanceB(resistance, bParams)
        : temperatureFromResistanceSH(resistance, shParams),
    );
  }, [modelKind, modelValid, resistance, bParams, shParams]);

  const dividerResult = useMemo(
    () =>
      safeCompute(() => {
        const rNtc = resistanceFromDivider(divider);
        const temp = bValidation.ok
          ? temperatureFromResistanceB(rNtc, bParams)
          : null;
        return { rNtc, temp };
      }),
    [divider, bValidation.ok, bParams],
  );

  const tableRows = useMemo(() => {
    if (!modelValid) return [];
    const computed = safeCompute(() =>
      buildResistanceTable(
        modelKind === 'B'
          ? { kind: 'B', params: bParams }
          : { kind: 'SH', params: shParams },
        tableRange.start,
        tableRange.end,
        tableRange.step,
      ),
    );
    return computed.value ?? [];
  }, [modelValid, modelKind, bParams, shParams, tableRange]);

  const tableColumns = [
    { title: '温度 (℃)', dataIndex: 'tempCelsius', key: 'temp', width: 120 },
    {
      title: '阻值 (Ω)',
      dataIndex: 'resistance',
      key: 'resistance',
      render: (r: number) => <Text>{r.toFixed(2)}</Text>,
    },
    {
      title: '易读形式',
      key: 'formatted',
      render: (_: unknown, row: { resistance: number }) => formatResistance(row.resistance),
    },
  ];

  return (
    <div className={styles.container}>
      <Tag color="blue">纯浏览器本地数值计算，参数不会上传，零新增依赖</Tag>

      <Segmented<ModelKind>
        block
        value={modelKind}
        onChange={(value) => setModelKind(value)}
        options={[
          { label: 'B（β）参数模型', value: 'B' },
          { label: 'Steinhart-Hart 三系数', value: 'SH' },
        ]}
      />

      {!modelValid && (
        <Alert
          type="error"
          showIcon
          message="模型参数非法"
          description={
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {modelErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          }
        />
      )}

      <Card title="模型参数" size="small">
        {modelKind === 'B' ? (
          <Form layout="inline">
            <Form.Item label="R25 / R0 (Ω)">
              <InputNumber
                value={bParams.r0}
                min={0.001}
                step={1000}
                onChange={(v) => v !== null && setBParams((p) => ({ ...p, r0: v }))}
              />
            </Form.Item>
            <Form.Item label="B 值 (K)">
              <InputNumber
                value={bParams.b}
                min={1}
                step={10}
                onChange={(v) => v !== null && setBParams((p) => ({ ...p, b: v }))}
              />
            </Form.Item>
            <Form.Item label="参考温度 (℃)">
              <InputNumber
                value={bParams.t0Celsius ?? 25}
                onChange={(v) =>
                  v !== null && setBParams((p) => ({ ...p, t0Celsius: v }))
                }
              />
            </Form.Item>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => setBParams({ ...DEFAULT_B_PARAMS })}
            >
              重置默认
            </Button>
          </Form>
        ) : (
          <Form layout="inline">
            <Form.Item label="A (K⁻¹)">
              <InputNumber
                value={shParams.a}
                step={1e-5}
                onChange={(v) => v !== null && setShParams((p) => ({ ...p, a: v }))}
              />
            </Form.Item>
            <Form.Item label="B (K⁻¹)">
              <InputNumber
                value={shParams.b}
                step={1e-5}
                onChange={(v) => v !== null && setShParams((p) => ({ ...p, b: v }))}
              />
            </Form.Item>
            <Form.Item label="C (K⁻¹)">
              <InputNumber
                value={shParams.c}
                step={1e-9}
                onChange={(v) => v !== null && setShParams((p) => ({ ...p, c: v }))}
              />
            </Form.Item>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => setShParams({ ...DEFAULT_SH_PARAMS })}
            >
              重置默认
            </Button>
          </Form>
        )}
      </Card>

      <Segmented<Mode>
        block
        value={mode}
        onChange={(value) => setMode(value)}
        options={[
          { label: '温度 → 阻值', value: 'tempToR' },
          { label: '阻值 → 温度', value: 'rToTemp' },
          { label: '分压采样反推', value: 'divider' },
        ]}
      />

      {mode === 'tempToR' && (
        <div className={styles.panels}>
          <Card title="输入温度" className={styles.card}>
            <Form layout="vertical">
              <Form.Item label="温度 (℃)">
                <InputNumber
                  style={{ width: '100%' }}
                  value={temperature}
                  step={1}
                  onChange={(v) => v !== null && setTemperature(v)}
                />
              </Form.Item>
            </Form>
            <Paragraph className={styles.hint}>
              B 模型：R = R0 · exp(B · (1/T − 1/T0))，T 为开尔文。
            </Paragraph>
          </Card>
          <Card title="计算结果" className={styles.card}>
            {forwardResult?.error ? (
              <Alert type="error" showIcon message={forwardResult.error} />
            ) : (
              forwardResult?.value !== null &&
              forwardResult?.value !== undefined && (
                <div className={styles.resultGrid}>
                  <div className={styles.stat}>
                    <div className={styles.statLabel}>阻值 (Ω)</div>
                    <div className={styles.statValue}>
                      {forwardResult.value.toFixed(2)}
                    </div>
                  </div>
                  <div className={styles.stat}>
                    <div className={styles.statLabel}>易读形式</div>
                    <div className={styles.statValue}>
                      {formatResistance(forwardResult.value)}
                    </div>
                  </div>
                </div>
              )
            )}
          </Card>
        </div>
      )}

      {mode === 'rToTemp' && (
        <div className={styles.panels}>
          <Card title="输入阻值" className={styles.card}>
            <Form layout="vertical">
              <Form.Item label="当前阻值 (Ω)">
                <InputNumber
                  style={{ width: '100%' }}
                  value={resistance}
                  min={0.001}
                  step={100}
                  onChange={(v) => v !== null && setResistance(v)}
                />
              </Form.Item>
            </Form>
          </Card>
          <Card title="计算结果" className={styles.card}>
            {inverseResult?.error ? (
              <Alert type="error" showIcon message={inverseResult.error} />
            ) : (
              inverseResult?.value !== null &&
              inverseResult?.value !== undefined && (
                <div className={styles.resultGrid}>
                  <div className={styles.stat}>
                    <div className={styles.statLabel}>温度 (℃)</div>
                    <div className={styles.statValue}>
                      {inverseResult.value.toFixed(2)}
                    </div>
                  </div>
                  <div className={styles.stat}>
                    <div className={styles.statLabel}>温度 (K)</div>
                    <div className={styles.statValue}>
                      {(inverseResult.value + 273.15).toFixed(2)}
                    </div>
                  </div>
                </div>
              )
            )}
          </Card>
        </div>
      )}

      {mode === 'divider' && (
        <div className={styles.panels}>
          <Card title="分压电路参数（Vsrc—Rpull—采样—NTC—GND）" className={styles.card}>
            <Form layout="vertical">
              <Form.Item label="上拉电阻 Rpull (Ω)">
                <InputNumber
                  style={{ width: '100%' }}
                  value={divider.pullUp}
                  min={0.001}
                  step={1000}
                  onChange={(v) =>
                    v !== null && setDivider((d) => ({ ...d, pullUp: v }))
                  }
                />
              </Form.Item>
              <Form.Item label="激励电压 Vsrc (V)">
                <InputNumber
                  style={{ width: '100%' }}
                  value={divider.vSource}
                  min={0.001}
                  step={0.1}
                  onChange={(v) =>
                    v !== null && setDivider((d) => ({ ...d, vSource: v }))
                  }
                />
              </Form.Item>
              <Form.Item label="ADC 采样电压 Vmeas (V)">
                <InputNumber
                  style={{ width: '100%' }}
                  value={divider.vMeasured}
                  min={0}
                  step={0.05}
                  onChange={(v) =>
                    v !== null && setDivider((d) => ({ ...d, vMeasured: v }))
                  }
                />
              </Form.Item>
            </Form>
          </Card>
          <Card title="反推结果" className={styles.card}>
            {dividerResult.error ? (
              <Alert type="error" showIcon message={dividerResult.error} />
            ) : (
              dividerResult.value && (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <div className={styles.resultGrid}>
                    <div className={styles.stat}>
                      <div className={styles.statLabel}>NTC 阻值</div>
                      <div className={styles.statValue}>
                        {formatResistance(dividerResult.value.rNtc)}
                      </div>
                    </div>
                    <div className={styles.stat}>
                      <div className={styles.statLabel}>温度（B 模型）</div>
                      <div className={styles.statValue}>
                        {dividerResult.value.temp === null
                          ? '—'
                          : `${dividerResult.value.temp.toFixed(2)} ℃`}
                      </div>
                    </div>
                  </div>
                  {!bValidation.ok && (
                    <Alert
                      type="warning"
                      showIcon
                      message="B 模型参数非法，仅输出阻值，无法换算温度"
                    />
                  )}
                </Space>
              )
            )}
          </Card>
        </div>
      )}

      <Card
        title="R-T 对照表"
        size="small"
        extra={
          <Space wrap>
            <Tag>
              区间 {tableRange.start}~{tableRange.end}℃ / 步长 {tableRange.step}℃
            </Tag>
          </Space>
        }
      >
        <Space style={{ marginBottom: 12 }} wrap>
          <InputNumber
            addonBefore="起始℃"
            value={tableRange.start}
            onChange={(v) => v !== null && setTableRange((r) => ({ ...r, start: v }))}
          />
          <InputNumber
            addonBefore="结束℃"
            value={tableRange.end}
            onChange={(v) => v !== null && setTableRange((r) => ({ ...r, end: v }))}
          />
          <InputNumber
            addonBefore="步长℃"
            value={tableRange.step}
            min={0.1}
            onChange={(v) => v !== null && setTableRange((r) => ({ ...r, step: v }))}
          />
        </Space>
        <Table
          size="small"
          pagination={{ pageSize: 8 }}
          columns={tableColumns}
          dataSource={tableRows.map((row, i) => ({ ...row, key: i }))}
        />
      </Card>
    </div>
  );
};

export default NtcThermistorCalculator;
