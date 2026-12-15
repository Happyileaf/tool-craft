'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, InputNumber, Select, Space, Switch, Table, Tag, message } from 'antd';
import {
  DEFAULT_CROSSWIND_LIMIT_KT,
  HEADING_RANGE,
  WIND_PRESETS,
  WIND_SPEED_UNITS,
  type WindSpeedUnit,
} from './constants';
import {
  evaluateWind,
  formatNumber,
  type WindComponents,
  type WindResult,
} from './utils/wind';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

interface ResultRow {
  key: string;
  runway: string;
  angleDiff: string;
  crosswind: string;
  crossSide: WindComponents['crossSide'];
  headwind: string;
  isTailwind: boolean;
  limitText?: string;
  exceeded?: boolean;
}

const SIDE_META: Record<WindComponents['crossSide'], { label: string; color: string }> = {
  left: { label: '左侧风', color: 'blue' },
  right: { label: '右侧风', color: 'purple' },
  calm: { label: '无侧风', color: 'default' },
};

function unitLabel(unit: WindSpeedUnit): string {
  return WIND_SPEED_UNITS.find((item) => item.unit === unit)?.label ?? unit;
}

function toRows(result: WindResult, unit: WindSpeedUnit): ResultRow[] {
  const suffix = unitLabel(unit);
  const build = (item: WindComponents): ResultRow => ({
    key: item.runwayDesignator,
    runway: `${item.runwayDesignator}（${item.heading}°）`,
    angleDiff: `${formatNumber(item.angleDiff)}°`,
    crosswind: `${formatNumber(item.crosswind)} ${suffix}`,
    crossSide: item.crossSide,
    headwind: `${formatNumber(item.headwind)} ${suffix}`,
    isTailwind: item.isTailwind,
  });
  const primary = build(result.primary);
  const reciprocal = build(result.reciprocal);
  if (result.limitStatus) {
    primary.limitText = result.limitStatus.exceeded
      ? `超限 ${formatNumber(Math.abs(result.limitStatus.margin))} ${suffix}`
      : `余量 ${formatNumber(result.limitStatus.margin)} ${suffix}`;
    primary.exceeded = result.limitStatus.exceeded;
  }
  return [primary, reciprocal];
}

/** 跑道与风向俯视示意：跑道竖直，风向箭头按相对跑道航向的夹角旋转 */
function RunwayDiagram({
  result,
  windDirection,
}: {
  result: WindResult;
  windDirection: number;
}) {
  const size = 260;
  const center = size / 2;
  const runwayW = 44;
  const runwayH = 200;
  const top = center - runwayH / 2;
  const arrowLength = 70;
  const exceeded = result.limitStatus?.exceeded ?? false;
  const arrowColor = exceeded ? '#cf1322' : '#1677ff';
  const primary = result.primary;
  // 跑道按航向朝上绘制，因此使用相对夹角；箭头指向风的去向（来向 +180°）
  const arrowRotation = windDirection - primary.heading + 180;

  return (
    <svg
      className={styles.diagram}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="跑道与风向俯视示意图"
    >
      <defs>
        <marker
          id="wind-arrow-head"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L6,3 L0,6 Z" fill={arrowColor} />
        </marker>
      </defs>

      <rect
        x={center - runwayW / 2}
        y={top}
        width={runwayW}
        height={runwayH}
        rx={8}
        fill="rgba(0,0,0,0.05)"
        stroke="rgba(0,0,0,0.35)"
        strokeWidth={1.5}
      />
      <line
        x1={center}
        y1={top + 14}
        x2={center}
        y2={top + runwayH - 14}
        stroke="rgba(255,255,255,0.9)"
        strokeWidth={2}
        strokeDasharray="10 10"
      />
      {[top + 18, top + runwayH - 18].map((y) => (
        <line
          key={y}
          x1={center - runwayW / 2 + 6}
          y1={y}
          x2={center + runwayW / 2 - 6}
          y2={y}
          stroke="rgba(0,0,0,0.55)"
          strokeWidth={3}
        />
      ))}
      <text x={center} y={top + 14} fontSize={13} fontWeight={700} textAnchor="middle" fill="rgba(0,0,0,0.75)">
        {primary.runwayDesignator}
      </text>
      <text
        x={center}
        y={top + runwayH - 4}
        fontSize={13}
        fontWeight={700}
        textAnchor="middle"
        fill="rgba(0,0,0,0.75)"
      >
        {result.reciprocal.runwayDesignator}
      </text>

      <g transform={`rotate(${arrowRotation} ${center} ${center})`}>
        <line
          x1={center}
          y1={center + arrowLength}
          x2={center}
          y2={center - arrowLength}
          stroke={arrowColor}
          strokeWidth={2.5}
          markerEnd="url(#wind-arrow-head)"
        />
      </g>
    </svg>
  );
}

const AviationWindComponentCalculator: React.FC<ToolComponentProps> = () => {
  const [runwayHeading, setRunwayHeading] = React.useState<number | null>(90);
  const [windDirection, setWindDirection] = React.useState<number | null>(90);
  const [windSpeed, setWindSpeed] = React.useState<number | null>(20);
  const [unit, setUnit] = React.useState<WindSpeedUnit>('kt');
  const [limitEnabled, setLimitEnabled] = React.useState(false);
  const [crosswindLimit, setCrosswindLimit] = React.useState<number | null>(
    DEFAULT_CROSSWIND_LIMIT_KT,
  );

  const outcome = React.useMemo<{ result?: WindResult; error?: string }>(() => {
    try {
      if (runwayHeading === null || windDirection === null || windSpeed === null) {
        return { error: '请完整填写跑道航向、风向与风速' };
      }
      return {
        result: evaluateWind({
          runwayHeading,
          windDirection,
          windSpeed,
          unit,
          limitEnabled,
          crosswindLimit,
        }),
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [runwayHeading, windDirection, windSpeed, unit, limitEnabled, crosswindLimit]);

  const applyPreset = (index: number) => {
    const preset = WIND_PRESETS[index];
    if (!preset) return;
    setRunwayHeading(preset.runwayHeading);
    setWindDirection(preset.windDirection);
    setWindSpeed(preset.windSpeed);
    setUnit(preset.unit);
    setLimitEnabled(preset.limitEnabled);
    setCrosswindLimit(preset.crosswindLimit);
  };

  const handleCopy = () => {
    if (!outcome.result) {
      message.warning('暂无可复制的结果');
      return;
    }
    const lines = toRows(outcome.result, unit).map((row) => {
      const side = SIDE_META[row.crossSide].label;
      const axial = `顶/顺风分量 ${row.headwind}（${row.isTailwind ? '负值，顺风' : '正值，顶风'}）`;
      const limit = row.limitText ? `；侧风限制：${row.limitText}` : '';
      return `跑道 ${row.runway}｜夹角 ${row.angleDiff}｜侧风 ${row.crosswind}（${side}）｜${axial}${limit}`;
    });
    copyToClipboard(lines.join('\n'));
    message.success('结果已复制');
  };

  const columns = [
    { title: '跑道', dataIndex: 'runway', key: 'runway', width: 120 },
    { title: '风向相对夹角', dataIndex: 'angleDiff', key: 'angleDiff', width: 120 },
    {
      title: '侧风分量',
      key: 'crosswind',
      render: (_: unknown, row: ResultRow) => (
        <Space size={8}>
          <span className={styles.mono}>{row.crosswind}</span>
          <Tag color={SIDE_META[row.crossSide].color}>{SIDE_META[row.crossSide].label}</Tag>
        </Space>
      ),
    },
    {
      title: '顶风(+) / 顺风(−) 分量',
      key: 'headwind',
      render: (_: unknown, row: ResultRow) => (
        <Space size={8}>
          <span className={styles.mono}>{row.headwind}</span>
          <Tag color={row.isTailwind ? 'orange' : 'green'}>
            {row.isTailwind ? '顺风（tailwind）' : '顶风（headwind）'}
          </Tag>
        </Space>
      ),
    },
    {
      title: '侧风限制（主跑道）',
      key: 'limit',
      render: (_: unknown, row: ResultRow) =>
        row.limitText ? (
          <Tag color={row.exceeded ? 'red' : 'green'}>{row.limitText}</Tag>
        ) : (
          <span className={styles.hint}>—</span>
        ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card
        title="航空起降风分量计算器（crosswind / headwind）"
        extra={
          <Button size="small" onClick={handleCopy}>
            复制结果
          </Button>
        }
      >
        <p className={styles.hint}>
          气象风向指风的来向。设 θ 为风向与跑道航向的夹角：侧风 = 风速·sinθ，顶风 = 风速·cosθ；
          顶风为正、顺风为负，侧风为正代表右侧风、负代表左侧风。反向跑道即航向 +180°。
          全部本地计算，零网络请求。
        </p>

        <div className={styles.fieldGrid}>
          <div className={styles.fieldCard}>
            <div className={styles.fieldLabel}>跑道磁向（度，0–359）</div>
            <InputNumber
              style={{ width: '100%' }}
              min={HEADING_RANGE.min}
              max={HEADING_RANGE.max}
              step={1}
              value={runwayHeading}
              onChange={(value) => setRunwayHeading(value === null ? null : Number(value))}
            />
          </div>
          <div className={styles.fieldCard}>
            <div className={styles.fieldLabel}>风向（度，0–359）</div>
            <InputNumber
              style={{ width: '100%' }}
              min={HEADING_RANGE.min}
              max={HEADING_RANGE.max}
              step={1}
              value={windDirection}
              onChange={(value) => setWindDirection(value === null ? null : Number(value))}
            />
          </div>
          <div className={styles.fieldCard}>
            <div className={styles.fieldLabel}>风速</div>
            <Space.Compact style={{ width: '100%' }}>
              <InputNumber
                style={{ flex: 1 }}
                min={0}
                step={1}
                value={windSpeed}
                onChange={(value) => setWindSpeed(value === null ? null : Number(value))}
              />
              <Select
                style={{ width: 110 }}
                value={unit}
                onChange={(value: WindSpeedUnit) => setUnit(value)}
                options={WIND_SPEED_UNITS.map((option) => ({
                  label: option.label,
                  value: option.unit,
                }))}
              />
            </Space.Compact>
          </div>
        </div>

        <div className={styles.limitRow}>
          <span className={styles.fieldLabel} style={{ marginBottom: 0 }}>
            启用侧风限制
          </span>
          <Switch checked={limitEnabled} onChange={setLimitEnabled} />
          <InputNumber
            style={{ width: 140 }}
            min={0}
            step={1}
            disabled={!limitEnabled}
            value={crosswindLimit}
            onChange={(value) => setCrosswindLimit(value === null ? null : Number(value))}
            addonAfter={unitLabel(unit)}
          />
          <span className={styles.hint}>
            限制值仅作演示参考，实际以机型飞行手册（AFM）与跑道条件为准。
          </span>
        </div>

        <div className={styles.presetRow}>
          <span className={styles.hint}>示例：</span>
          {WIND_PRESETS.map((preset, index) => (
            <Button key={preset.name} size="small" onClick={() => applyPreset(index)}>
              {preset.name}
            </Button>
          ))}
        </div>

        {outcome.error ? (
          <Alert
            style={{ marginTop: 16 }}
            type="warning"
            showIcon
            message="无法计算"
            description={outcome.error}
          />
        ) : null}

        {outcome.result ? (
          <div style={{ marginTop: 16 }}>
            <Table
              size="small"
              pagination={false}
              columns={columns}
              dataSource={toRows(outcome.result, unit)}
            />
            {outcome.result.limitStatus?.exceeded ? (
              <Alert
                style={{ marginTop: 12 }}
                type="error"
                showIcon
                message="侧风超出限制"
                description={`主跑道 ${outcome.result.primary.runwayDesignator} 侧风绝对值 ${formatNumber(
                  outcome.result.limitStatus.crosswindAbs,
                )} ${unitLabel(unit)}，已超过限制 ${formatNumber(
                  outcome.result.limitStatus.limit,
                )} ${unitLabel(unit)}，可考虑使用反向跑道或等待天气好转。`}
              />
            ) : null}
            <Card size="small" style={{ marginTop: 12 }} title="跑道 / 风向俯视示意">
              <div className={styles.diagramCard}>
                <RunwayDiagram result={outcome.result} windDirection={windDirection ?? 0} />
                <p className={styles.caption}>
                  跑道 {outcome.result.primary.runwayDesignator}（{runwayHeading}°）朝上；
                  风向箭头指向风的去向，当前风向 {windDirection}°、风速 {windSpeed}{' '}
                  {unitLabel(unit)}
                  {outcome.result.limitStatus?.exceeded ? '；红色表示侧风超限' : ''}。
                </p>
              </div>
            </Card>
          </div>
        ) : null}
      </Card>
    </div>
  );
};

export default AviationWindComponentCalculator;
