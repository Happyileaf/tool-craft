'use client';

import React from 'react';
import { Alert, Button, Card, Checkbox, Descriptions, InputNumber, Radio, Select, Space, Table, Tag, message } from 'antd';
import type { ToolComponentProps } from '../loaders';
import {
  calculateForwardPwm,
  calculateReversePwm,
  MAX_BITS,
  MIN_BITS,
  type ForwardPwmResult,
  type PwmMode,
  type ReversePwmResult,
} from './utils/pwm';
import {
  BIT_PRESETS,
  DEFAULT_FORWARD,
  DEFAULT_REVERSE,
  FORWARD_PRESETS,
  MODE_OPTIONS,
  REVERSE_PRESETS,
} from './constants';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

/** 去掉浮点长尾：保留有效精度且去除多余的 0 */
function trimNumber(value: number, digits = 8): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e-4 && abs < 1e9) return Number(value.toFixed(digits)).toString();
  return value.toExponential(4);
}

function formatHz(hz: number): string {
  const abs = Math.abs(hz);
  if (abs !== 0 && (abs < 1 || abs >= 1e6)) return `${trimNumber(hz, 6)} Hz`;
  return `${trimNumber(hz, 4)} Hz`;
}

function formatTime(sec: number): string {
  const abs = Math.abs(sec);
  if (abs === 0) return '0 s';
  if (abs < 1e-6) return `${trimNumber(sec * 1e9, 4)} ns`;
  if (abs < 1e-3) return `${trimNumber(sec * 1e6, 4)} µs`;
  if (abs < 1) return `${trimNumber(sec * 1e3, 4)} ms`;
  return `${trimNumber(sec, 6)} s`;
}

function formatPercent(value: number): string {
  return `${trimNumber(value, 6)} %`;
}

const PwmTimerCalculator: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<PwmMode>('forward');

  // 正向模式输入
  const [clock, setClock] = React.useState<number | null>(DEFAULT_FORWARD.timerClockHz);
  const [bits, setBits] = React.useState<number | null>(DEFAULT_FORWARD.bits);
  const [targetFreq, setTargetFreq] = React.useState<number | null>(DEFAULT_FORWARD.targetFrequencyHz);
  const [duty, setDuty] = React.useState<number | null>(DEFAULT_FORWARD.dutyPercent);
  const [prescaler, setPrescaler] = React.useState<number | null>(DEFAULT_FORWARD.prescaler);

  // 反向模式输入
  const [revClock, setRevClock] = React.useState<number | null>(DEFAULT_REVERSE.timerClockHz);
  const [revPrescaler, setRevPrescaler] = React.useState<number | null>(DEFAULT_REVERSE.prescaler);
  const [revArr, setRevArr] = React.useState<number | null>(DEFAULT_REVERSE.arr);
  const [revCcr, setRevCcr] = React.useState<number | null>(DEFAULT_REVERSE.ccr);
  const [revUseBits, setRevUseBits] = React.useState<boolean>(DEFAULT_REVERSE.bits !== null);
  const [revBits, setRevBits] = React.useState<number | null>(DEFAULT_REVERSE.bits ?? 16);

  const forwardView = React.useMemo<
    { kind: 'ok'; data: ForwardPwmResult } | { kind: 'error'; message: string } | undefined
  >(() => {
    if (mode !== 'forward') return undefined;
    if (clock === null || bits === null || targetFreq === null || duty === null) return undefined;
    if (prescaler !== null && prescaler <= 0) {
      return { kind: 'error', message: '预分频系数必须为正数（留空则按目标频率自动推算）' };
    }
    try {
      return {
        kind: 'ok',
        data: calculateForwardPwm({
          timerClockHz: clock,
          bits,
          targetFrequencyHz: targetFreq,
          dutyPercent: duty,
          prescaler,
        }),
      };
    } catch (error) {
      return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
    }
  }, [mode, clock, bits, targetFreq, duty, prescaler]);

  const reverseView = React.useMemo<
    { kind: 'ok'; data: ReversePwmResult } | { kind: 'error'; message: string } | undefined
  >(() => {
    if (mode !== 'reverse') return undefined;
    if (revClock === null || revPrescaler === null || revArr === null || revCcr === null) return undefined;
    try {
      return {
        kind: 'ok',
        data: calculateReversePwm({
          timerClockHz: revClock,
          prescaler: revPrescaler,
          arr: revArr,
          ccr: revCcr,
          bits: revUseBits ? revBits : null,
        }),
      };
    } catch (error) {
      return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
    }
  }, [mode, revClock, revPrescaler, revArr, revCcr, revUseBits, revBits]);

  const applyForwardPreset = (name: string) => {
    const preset = FORWARD_PRESETS.find((item) => item.name === name);
    if (!preset) return;
    setClock(preset.timerClockHz);
    setPrescaler(preset.prescaler);
    setBits(preset.bits);
    setTargetFreq(preset.targetFrequencyHz);
    setDuty(preset.dutyPercent);
  };

  const applyReversePreset = (name: string) => {
    const preset = REVERSE_PRESETS.find((item) => item.name === name);
    if (!preset) return;
    setRevClock(preset.timerClockHz);
    setRevPrescaler(preset.prescaler);
    setRevArr(preset.arr);
    setRevCcr(preset.ccr);
    setRevUseBits(preset.bits !== null);
    setRevBits(preset.bits ?? 16);
  };

  const handleCopy = () => {
    if (mode === 'forward') {
      if (forwardView?.kind !== 'ok') {
        message.warning('参数无效，暂无可复制的结果');
        return;
      }
      const r = forwardView.data;
      copyToClipboard(
        [
          `[PWM 正向] 时钟=${trimNumber(clock ?? 0)} Hz，bits=${r.bits}，目标频率=${trimNumber(targetFreq ?? 0)} Hz，目标占空比=${trimNumber(duty ?? 0)}%`,
          `ARR=${r.arr}，预分频=${trimNumber(r.prescaler, 6)}（${r.autoPrescaler ? '自动' : '手动'}），计数时钟=${formatHz(r.tickHz)}`,
          `理想 CCR=${trimNumber(r.idealCcr, 4)}，四舍五入 CCR=${r.roundedCcr}${r.clipped ? '（100% 已夹取到 ARR）' : ''}`,
          `实际频率=${formatHz(r.actualFrequencyHz)}，周期=${formatTime(r.periodSec)}，实际占空比=${formatPercent(r.actualDutyPercent)}`,
          `最小占空比步进=${formatPercent(r.minDutyStepPercent)}，高电平=${formatTime(r.highTimeSec)}，低电平=${formatTime(r.lowTimeSec)}`,
          `占空比误差=${trimNumber(r.dutyErrorPercent, 6)} 个百分点，频率误差=${trimNumber(r.frequencyErrorHz, 6)} Hz`,
        ].join('\n'),
      );
    } else {
      if (reverseView?.kind !== 'ok') {
        message.warning('参数无效，暂无可复制的结果');
        return;
      }
      const r = reverseView.data;
      copyToClipboard(
        [
          `[PWM 反向] 时钟=${trimNumber(revClock ?? 0)} Hz，预分频=${revPrescaler}，ARR=${r.arr}，CCR=${r.ccr}`,
          `实际频率=${formatHz(r.frequencyHz)}，周期=${formatTime(r.periodSec)}，占空比=${formatPercent(r.dutyPercent)}`,
          `高电平=${formatTime(r.highTimeSec)}，低电平=${formatTime(r.lowTimeSec)}，计数时钟=${formatHz(r.tickHz)}`,
        ].join('\n'),
      );
    }
    message.success('计算结果已复制');
  };

  const registerColumns = [
    { title: '寄存器 / 参数', dataIndex: 'name', key: 'name', width: 200 },
    { title: '数值', dataIndex: 'value', key: 'value' },
    { title: '说明', dataIndex: 'note', key: 'note' },
  ];

  const activeHint = MODE_OPTIONS.find((option) => option.value === mode)?.hint;

  return (
    <div className={styles.container}>
      <Card
        title="PWM 脉宽调制定时器参数计算器（ARR / CCR / 频率 / 占空比 / 电平时间互算）"
        extra={
          <Button size="small" onClick={handleCopy}>
            复制结果
          </Button>
        }
      >
        <p className={styles.hint}>
          面向 MCU 边沿对齐 PWM（向上计数）：周期占 ARR+1 个计数，占空比 = CCR/(ARR+1)，全部计算在浏览器本地完成，零外部依赖。
          预分频系数指实际分频值（STM32 中即 PSC+1）。
        </p>

        <Radio.Group
          optionType="button"
          buttonStyle="solid"
          value={mode}
          options={MODE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
          onChange={(event) => setMode(event.target.value as PwmMode)}
        />
        <p className={styles.hint} style={{ marginTop: 8 }}>
          {activeHint}
        </p>

        {mode === 'forward' ? (
          <>
            <Card size="small" style={{ marginTop: 12 }} title="输入参数">
              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                <Space wrap>
                  <span className={styles.fieldLabel}>示例预设：</span>
                  <Select
                    style={{ width: 380 }}
                    placeholder="选择示例预设"
                    value={undefined}
                    options={FORWARD_PRESETS.map((preset) => ({ value: preset.name, label: preset.name }))}
                    onChange={applyForwardPreset}
                  />
                </Space>
                <div className={styles.fieldRow}>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>定时器时钟（Hz）：</span>
                    <InputNumber
                      min={0}
                      step={1_000_000}
                      value={clock}
                      onChange={(value) => setClock(value)}
                      style={{ width: 160 }}
                    />
                  </span>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>预分频（留空=自动）：</span>
                    <InputNumber
                      min={1}
                      precision={0}
                      placeholder="自动"
                      value={prescaler}
                      onChange={(value) => setPrescaler(value)}
                      style={{ width: 120 }}
                    />
                  </span>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>目标频率（Hz）：</span>
                    <InputNumber
                      min={0}
                      step={100}
                      value={targetFreq}
                      onChange={(value) => setTargetFreq(value)}
                      style={{ width: 140 }}
                    />
                  </span>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>占空比（%）：</span>
                    <InputNumber
                      min={0}
                      max={100}
                      step={5}
                      value={duty}
                      onChange={(value) => setDuty(value)}
                      style={{ width: 110 }}
                    />
                  </span>
                </div>
                <Space wrap align="center">
                  <span className={styles.fieldLabel}>分辨率位数（{MIN_BITS}–{MAX_BITS}）：</span>
                  <InputNumber
                    min={MIN_BITS}
                    max={MAX_BITS}
                    precision={0}
                    value={bits}
                    onChange={(value) => setBits(value)}
                    style={{ width: 90 }}
                  />
                  {BIT_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      size="small"
                      type={bits === preset ? 'primary' : 'default'}
                      onClick={() => setBits(preset)}
                    >
                      {preset} 位
                    </Button>
                  ))}
                </Space>
              </Space>
            </Card>

            {forwardView?.kind === 'error' ? (
              <Alert type="warning" showIcon style={{ marginTop: 12 }} message="参数无效" description={forwardView.message} />
            ) : null}

            {forwardView?.kind === 'ok' ? (
              <>
                {forwardView.data.clipped ? (
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginTop: 12 }}
                    message="100% 占空比在边沿对齐 PWM 下需 CCR=ARR+1，超出寄存器范围，已将 CCR 夹取到 ARR，实际最大占空比为 ARR/(ARR+1)。"
                  />
                ) : null}
                {forwardView.data.autoPrescaler ? (
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginTop: 12 }}
                    message={`自动推算的预分频为 ${trimNumber(forwardView.data.prescaler, 6)}（可为小数）；实际寄存器只支持整数，最接近的整数预分频为 ${forwardView.data.nearestIntegerPrescaler}，对应实际频率 ${formatHz(forwardView.data.nearestIntegerFrequencyHz)}。`}
                  />
                ) : Math.abs(forwardView.data.frequencyErrorHz) > 0 ? (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginTop: 12 }}
                    message={`手动预分频下实际频率 ${formatHz(forwardView.data.actualFrequencyHz)} 与目标偏差 ${trimNumber(forwardView.data.frequencyErrorHz, 6)} Hz。`}
                  />
                ) : null}

                <div className={styles.metricGrid} style={{ marginTop: 12 }}>
                  {[
                    { label: 'ARR（2^bits−1）', value: String(forwardView.data.arr) },
                    { label: '四舍五入 CCR', value: String(forwardView.data.roundedCcr) },
                    { label: '实际占空比', value: formatPercent(forwardView.data.actualDutyPercent) },
                    { label: '实际频率', value: formatHz(forwardView.data.actualFrequencyHz) },
                    { label: 'PWM 周期', value: formatTime(forwardView.data.periodSec) },
                    { label: '高电平时间', value: formatTime(forwardView.data.highTimeSec) },
                    { label: '低电平时间', value: formatTime(forwardView.data.lowTimeSec) },
                    { label: '最小占空比步进', value: formatPercent(forwardView.data.minDutyStepPercent) },
                  ].map((metric) => (
                    <div key={metric.label} className={styles.metric}>
                      <div className={styles.metricLabel}>{metric.label}</div>
                      <div className={styles.metricValue}>{metric.value}</div>
                    </div>
                  ))}
                </div>

                <Card size="small" style={{ marginTop: 16 }} title="寄存器参数表">
                  <Table
                    size="small"
                    pagination={false}
                    columns={registerColumns}
                    dataSource={[
                      {
                        key: 'arr',
                        name: 'ARR 自动重装值',
                        value: <span className={styles.mono}>{forwardView.data.arr}</span>,
                        note: `2^${forwardView.data.bits}−1，周期计数个数 = ARR+1 = ${forwardView.data.arr + 1}`,
                      },
                      {
                        key: 'idealCcr',
                        name: '理想 CCR（未取整）',
                        value: <span className={styles.mono}>{trimNumber(forwardView.data.idealCcr, 6)}</span>,
                        note: '占空比 × (ARR+1)',
                      },
                      {
                        key: 'ccr',
                        name: '四舍五入 CCR',
                        value: (
                          <span className={styles.mono}>
                            {forwardView.data.roundedCcr}
                            {forwardView.data.clipped ? <Tag color="orange" style={{ marginLeft: 8 }}>已夹取</Tag> : null}
                          </span>
                        ),
                        note: `实际占空比 = CCR/(ARR+1) = ${formatPercent(forwardView.data.actualDutyPercent)}`,
                      },
                      {
                        key: 'psc',
                        name: '预分频系数',
                        value: (
                          <span className={styles.mono}>
                            {trimNumber(forwardView.data.prescaler, 6)}
                            <Tag style={{ marginLeft: 8 }}>{forwardView.data.autoPrescaler ? '自动推算' : '手动'}</Tag>
                          </span>
                        ),
                        note: forwardView.data.autoPrescaler
                          ? `最接近整数 ${forwardView.data.nearestIntegerPrescaler}（寄存器 PSC = 该值 − 1）`
                          : '寄存器 PSC = 预分频 − 1',
                      },
                      {
                        key: 'tick',
                        name: '计数时钟 / tick 时长',
                        value: (
                          <span className={styles.mono}>
                            {formatHz(forwardView.data.tickHz)} / {formatTime(forwardView.data.tickTimeSec)}
                          </span>
                        ),
                        note: '定时器时钟 ÷ 预分频',
                      },
                    ]}
                  />
                </Card>

                <Card size="small" style={{ marginTop: 16 }} title="波形与误差明细">
                  <Descriptions bordered column={1} size="small">
                    <Descriptions.Item label="目标 / 实际频率">
                      <span className={styles.mono}>
                        {formatHz(targetFreq ?? 0)} → {formatHz(forwardView.data.actualFrequencyHz)}（误差{' '}
                        {trimNumber(forwardView.data.frequencyErrorHz, 6)} Hz）
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="周期">
                      <span className={styles.mono}>{formatTime(forwardView.data.periodSec)}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="目标 / 实际占空比">
                      <span className={styles.mono}>
                        {trimNumber(duty ?? 0, 4)} % → {formatPercent(forwardView.data.actualDutyPercent)}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="高 / 低电平时间">
                      <span className={styles.mono}>
                        {formatTime(forwardView.data.highTimeSec)} / {formatTime(forwardView.data.lowTimeSec)}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="占空比取整误差">
                      <span className={styles.mono}>
                        {trimNumber(forwardView.data.dutyErrorPercent, 6)} 个百分点（高电平时间误差{' '}
                        {formatTime(forwardView.data.highTimeErrorSec)}）
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="最小占空比步进">
                      <span className={styles.mono}>{formatPercent(forwardView.data.minDutyStepPercent)}</span>
                    </Descriptions.Item>
                  </Descriptions>
                </Card>
              </>
            ) : null}
          </>
        ) : (
          <>
            <Card size="small" style={{ marginTop: 12 }} title="输入参数">
              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                <Space wrap>
                  <span className={styles.fieldLabel}>示例预设：</span>
                  <Select
                    style={{ width: 400 }}
                    placeholder="选择示例预设"
                    value={undefined}
                    options={REVERSE_PRESETS.map((preset) => ({ value: preset.name, label: preset.name }))}
                    onChange={applyReversePreset}
                  />
                </Space>
                <div className={styles.fieldRow}>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>定时器时钟（Hz）：</span>
                    <InputNumber
                      min={0}
                      step={1_000_000}
                      value={revClock}
                      onChange={(value) => setRevClock(value)}
                      style={{ width: 160 }}
                    />
                  </span>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>预分频：</span>
                    <InputNumber
                      min={1}
                      precision={0}
                      value={revPrescaler}
                      onChange={(value) => setRevPrescaler(value)}
                      style={{ width: 120 }}
                    />
                  </span>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>ARR：</span>
                    <InputNumber
                      min={1}
                      precision={0}
                      value={revArr}
                      onChange={(value) => setRevArr(value)}
                      style={{ width: 140 }}
                    />
                  </span>
                  <span className={styles.field}>
                    <span className={styles.fieldLabel}>CCR（0..ARR）：</span>
                    <InputNumber
                      min={0}
                      precision={0}
                      value={revCcr}
                      onChange={(value) => setRevCcr(value)}
                      style={{ width: 140 }}
                    />
                  </span>
                </div>
                <Space wrap align="center">
                  <Checkbox checked={revUseBits} onChange={(event) => setRevUseBits(event.target.checked)}>
                    按分辨率位数校验 ARR 边界
                  </Checkbox>
                  <InputNumber
                    min={MIN_BITS}
                    max={MAX_BITS}
                    precision={0}
                    disabled={!revUseBits}
                    value={revBits}
                    onChange={(value) => setRevBits(value)}
                    style={{ width: 90 }}
                  />
                  <span className={styles.hint}>勾选后 ARR 不得超过 2^bits−1</span>
                </Space>
              </Space>
            </Card>

            {reverseView?.kind === 'error' ? (
              <Alert type="warning" showIcon style={{ marginTop: 12 }} message="参数无效" description={reverseView.message} />
            ) : null}

            {reverseView?.kind === 'ok' ? (
              <>
                <div className={styles.metricGrid} style={{ marginTop: 12 }}>
                  {[
                    { label: '实际频率', value: formatHz(reverseView.data.frequencyHz) },
                    { label: 'PWM 周期', value: formatTime(reverseView.data.periodSec) },
                    { label: '实际占空比', value: formatPercent(reverseView.data.dutyPercent) },
                    { label: '计数时钟', value: formatHz(reverseView.data.tickHz) },
                    { label: '高电平时间', value: formatTime(reverseView.data.highTimeSec) },
                    { label: '低电平时间', value: formatTime(reverseView.data.lowTimeSec) },
                    { label: 'tick 时长', value: formatTime(reverseView.data.tickTimeSec) },
                    { label: '周期计数个数', value: String(reverseView.data.arr + 1) },
                  ].map((metric) => (
                    <div key={metric.label} className={styles.metric}>
                      <div className={styles.metricLabel}>{metric.label}</div>
                      <div className={styles.metricValue}>{metric.value}</div>
                    </div>
                  ))}
                </div>

                <Card size="small" style={{ marginTop: 16 }} title="计算结果明细">
                  <Descriptions bordered column={1} size="small">
                    <Descriptions.Item label="ARR / CCR">
                      <span className={styles.mono}>
                        {reverseView.data.arr} / {reverseView.data.ccr}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="实际频率 / 周期">
                      <span className={styles.mono}>
                        {formatHz(reverseView.data.frequencyHz)} / {formatTime(reverseView.data.periodSec)}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="占空比">
                      <span className={styles.mono}>{formatPercent(reverseView.data.dutyPercent)}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="高 / 低电平时间">
                      <span className={styles.mono}>
                        {formatTime(reverseView.data.highTimeSec)} / {formatTime(reverseView.data.lowTimeSec)}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="计数时钟 / tick 时长">
                      <span className={styles.mono}>
                        {formatHz(reverseView.data.tickHz)} / {formatTime(reverseView.data.tickTimeSec)}
                      </span>
                    </Descriptions.Item>
                  </Descriptions>
                </Card>
              </>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
};

export default PwmTimerCalculator;
