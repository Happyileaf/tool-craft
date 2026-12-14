'use client';

import { useMemo, useState } from 'react';
import { Alert, Input, Radio, Select, Table } from 'antd';

import {
  CalcModeEnum,
  DEFAULT_DIMENSIONS,
  DEFAULT_TARGET_VOLUME,
  REVERSE_TARGET,
  SOLID_FIELDS,
  SOLID_LABELS,
  SOLID_OPTIONS,
  type DimensionKey,
  SolidTypeEnum,
} from './constants';
import styles from './index.module.css';
import {
  calculateSolid,
  formatNumber,
  reverseSolve,
  type SolidResult,
} from './utils/solid-geometry';

interface ResultRow {
  key: string;
  label: string;
  display: string;
}

/** 把计算结果整理为表格行 */
function toResultRows(result: SolidResult): ResultRow[] {
  return [
    { key: 'volume', label: '体积 V', display: `${formatNumber(result.volume)} cm³` },
    {
      key: 'lateral',
      label: '侧面积',
      display: result.lateralArea === null ? '—（球面不拆分）' : `${formatNumber(result.lateralArea)} cm²`,
    },
    {
      key: 'base',
      label: '底面积（两底之和）',
      display: result.baseArea === null ? '—' : `${formatNumber(result.baseArea)} cm²`,
    },
    {
      key: 'surface',
      label: '总表面积 S',
      display: `${formatNumber(result.surfaceArea)} cm²`,
    },
    { key: 'liter', label: '容量（升）', display: `${formatNumber(result.liters)} L` },
    {
      key: 'gallon',
      label: '容量（美制加仑）',
      display: `${formatNumber(result.gallons)} gal`,
    },
  ];
}

function SolidGeometryCalculator() {
  const [solidType, setSolidType] = useState<SolidTypeEnum>(SolidTypeEnum.CUBOID);
  const [mode, setMode] = useState<CalcModeEnum>(CalcModeEnum.FORWARD);
  const [dimensions, setDimensions] = useState<Record<DimensionKey, string>>({
    ...DEFAULT_DIMENSIONS[SolidTypeEnum.CUBOID],
  });
  const [targetVolume, setTargetVolume] = useState(DEFAULT_TARGET_VOLUME);

  const reverseTarget = REVERSE_TARGET[solidType];
  const visibleFields = SOLID_FIELDS[solidType].filter(
    (field) => mode !== CalcModeEnum.REVERSE || field.key !== reverseTarget,
  );
  const targetField = SOLID_FIELDS[solidType].find((field) => field.key === reverseTarget);

  const outcome = useMemo(() => {
    if (mode === CalcModeEnum.FORWARD) {
      const forward = calculateSolid(solidType, dimensions);
      return forward.ok
        ? { ok: true as const, result: forward.result, solved: null as null | { label: string; value: number; unit: string } }
        : { ok: false as const, error: forward.error };
    }
    const reverse = reverseSolve(solidType, dimensions, targetVolume);
    if (!reverse.ok) {
      return { ok: false as const, error: reverse.error };
    }
    const solvedRaw: Record<DimensionKey, string> = {
      ...dimensions,
      [reverse.target]: String(reverse.value),
    };
    const forward = calculateSolid(solidType, solvedRaw);
    if (!forward.ok) {
      return { ok: false as const, error: forward.error };
    }
    return {
      ok: true as const,
      result: forward.result,
      solved: {
        label: targetField?.label ?? reverse.target,
        value: reverse.value,
        unit: targetField?.unit ?? 'cm',
      },
    };
  }, [mode, solidType, dimensions, targetVolume, targetField]);

  const columns = [
    { title: '指标', dataIndex: 'label', key: 'label' },
    {
      title: '数值',
      dataIndex: 'display',
      key: 'display',
      render: (text: string) => <span className={styles.mono}>{text}</span>,
    },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="尺寸单位均为厘米（cm）；1000 cm³ = 1 L，1 L = 0.264172 美制加仑。全部公式在浏览器本地实时计算。"
      />

      <div className={styles.row}>
        <span className={styles.label}>计算模式</span>
        <Radio.Group
          value={mode}
          onChange={(event) => setMode(event.target.value as CalcModeEnum)}
          optionType="button"
          buttonStyle="solid"
          options={[
            { label: '正向计算', value: CalcModeEnum.FORWARD },
            { label: '已知体积反求尺寸', value: CalcModeEnum.REVERSE },
          ]}
        />
      </div>

      <div className={styles.row}>
        <span className={styles.label}>几何体</span>
        <Select
          className={styles.solidSelect}
          value={solidType}
          options={SOLID_OPTIONS}
          onChange={(value: SolidTypeEnum) => {
            setSolidType(value);
            setDimensions({ ...DEFAULT_DIMENSIONS[value] });
          }}
          aria-label="选择几何体"
        />
      </div>

      {mode === CalcModeEnum.REVERSE ? (
        <div className={styles.row}>
          <span className={styles.label}>目标体积 V</span>
          <Input
            className={styles.dimensionInput}
            value={targetVolume}
            onChange={(event) => setTargetVolume(event.target.value)}
            addonAfter="cm³"
            aria-label="目标体积"
          />
        </div>
      ) : null}

      <div className={styles.row}>
        {visibleFields.map((field) => (
          <div key={field.key} className={styles.row}>
            <span className={styles.label}>{field.label}</span>
            <Input
              className={styles.dimensionInput}
              value={dimensions[field.key]}
              onChange={(event) =>
                setDimensions((prev) => ({ ...prev, [field.key]: event.target.value }))
              }
              addonAfter={field.unit}
              aria-label={field.label}
            />
          </div>
        ))}
      </div>

      {mode === CalcModeEnum.REVERSE ? (
        <Alert
          type="info"
          showIcon
          message={`反向模式固定反解「${SOLID_LABELS[solidType]}」的${targetField?.label ?? reverseTarget}，其余尺寸请在上方输入。`}
        />
      ) : null}

      {!outcome.ok ? (
        <Alert type="error" showIcon message={outcome.error} />
      ) : (
        <>
          {outcome.solved ? (
            <Alert
              type="success"
              showIcon
              message={
                <span>
                  反求结果：{outcome.solved.label} =
                  <span className={styles.mono}> {formatNumber(outcome.solved.value)} </span>
                  {outcome.solved.unit}
                </span>
              }
            />
          ) : null}
          {solidType === SolidTypeEnum.SPHERE ? (
            <Alert type="info" showIcon message="球体为完整球面，表面积不区分侧面与底面。" />
          ) : null}
          <Table<ResultRow>
            rowKey="key"
            columns={columns}
            dataSource={toResultRows(outcome.result)}
            pagination={false}
            size="middle"
          />
        </>
      )}
    </div>
  );
}

export default SolidGeometryCalculator;
