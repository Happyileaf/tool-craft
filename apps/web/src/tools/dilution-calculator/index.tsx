'use client';

import { useMemo, useState } from 'react';
import { Alert, Card, Input, Radio, Select, Table, Tag } from 'antd';

import {
  CONCENTRATION_UNITS,
  ConcentrationUnitEnum,
  DEFAULT_C0,
  DEFAULT_C1,
  DEFAULT_C2,
  DEFAULT_CONCENTRATION_VALUE,
  DEFAULT_DENSITY,
  DEFAULT_FACTOR,
  DEFAULT_MOLAR_MASS,
  DEFAULT_STEPS,
  DEFAULT_V1,
  DEFAULT_V2,
  DILUTION_UNKNOWN_LABELS,
  DilutionUnknownEnum,
  MAX_SERIAL_STEPS,
} from './constants';
import styles from './index.module.css';
import {
  convertConcentration,
  formatResult,
  parseNumeric,
  serialDilution,
  solveDilution,
} from './utils/dilution';

/** 模块 A 单个量的输入配置 */
interface DilutionField {
  key: DilutionUnknownEnum;
  label: string;
  value: string;
  setter: (next: string) => void;
}

/** 模块 A 四个量的静态元信息，顺序即输入框排列顺序 */
const DILUTION_FIELD_META: { key: DilutionUnknownEnum; label: string }[] = [
  { key: DilutionUnknownEnum.C1, label: '初始浓度 C₁' },
  { key: DilutionUnknownEnum.V1, label: '初始体积 V₁' },
  { key: DilutionUnknownEnum.C2, label: '终浓度 C₂' },
  { key: DilutionUnknownEnum.V2, label: '终体积 V₂' },
];

function DilutionCalculator() {
  // 模块 A 状态
  const [unknown, setUnknown] = useState<DilutionUnknownEnum>(DilutionUnknownEnum.V2);
  const [c1, setC1] = useState(DEFAULT_C1);
  const [v1, setV1] = useState(DEFAULT_V1);
  const [c2, setC2] = useState(DEFAULT_C2);
  const [v2, setV2] = useState(DEFAULT_V2);

  // 模块 B 状态
  const [concentrationValue, setConcentrationValue] = useState(DEFAULT_CONCENTRATION_VALUE);
  const [concentrationUnit, setConcentrationUnit] = useState<ConcentrationUnitEnum>(
    ConcentrationUnitEnum.MOL_PER_LITER,
  );
  const [molarMass, setMolarMass] = useState(DEFAULT_MOLAR_MASS);
  const [density, setDensity] = useState(DEFAULT_DENSITY);

  // 模块 C 状态
  const [c0, setC0] = useState(DEFAULT_C0);
  const [factor, setFactor] = useState(DEFAULT_FACTOR);
  const [steps, setSteps] = useState(DEFAULT_STEPS);

  // 四个量的当前文本，按 DILUTION_FIELD_META 的顺序排列
  const rawValues: Record<DilutionUnknownEnum, string> = {
    [DilutionUnknownEnum.C1]: c1,
    [DilutionUnknownEnum.V1]: v1,
    [DilutionUnknownEnum.C2]: c2,
    [DilutionUnknownEnum.V2]: v2,
  };
  const setters: Record<DilutionUnknownEnum, (next: string) => void> = {
    [DilutionUnknownEnum.C1]: setC1,
    [DilutionUnknownEnum.V1]: setV1,
    [DilutionUnknownEnum.C2]: setC2,
    [DilutionUnknownEnum.V2]: setV2,
  };
  const fields: DilutionField[] = DILUTION_FIELD_META.map((meta) => ({
    ...meta,
    value: rawValues[meta.key],
    setter: setters[meta.key],
  }));

  const dilutionResult = useMemo(() => {
    const inputs: Partial<Record<DilutionUnknownEnum, number>> = {};
    // 待求量不参与校验
    for (const meta of DILUTION_FIELD_META) {
      if (meta.key === unknown) {
        continue;
      }
      const value = parseNumeric(rawValues[meta.key]);
      if (value === null || value <= 0) {
        return {
          ok: false as const,
          reason: '请为三个已知量填写大于 0 的有限数值（空值、文本、0 或负数均不接受）',
        };
      }
      inputs[meta.key] = value;
    }
    return solveDilution(unknown, inputs);
  }, [unknown, c1, v1, c2, v2]);

  const molarMassValue = useMemo(() => parseNumeric(molarMass), [molarMass]);
  const densityValue = useMemo(() => parseNumeric(density), [density]);

  const concentrationRows = useMemo(() => {
    const numeric = parseNumeric(concentrationValue);
    if (numeric === null || numeric <= 0) {
      return null;
    }
    return convertConcentration(
      numeric,
      concentrationUnit,
      molarMassValue !== null && molarMassValue > 0 ? molarMassValue : null,
      densityValue !== null && densityValue > 0 ? densityValue : null,
    );
  }, [concentrationValue, concentrationUnit, molarMassValue, densityValue]);

  const serialResult = useMemo(() => {
    const c0Value = parseNumeric(c0);
    const factorValue = parseNumeric(factor);
    const stepsValue = parseNumeric(steps);
    if (c0Value === null || factorValue === null || stepsValue === null) {
      return { ok: false as const, reason: '请填写全部输入，空值、文本或 Infinity 不接受' };
    }
    return serialDilution(c0Value, factorValue, stepsValue);
  }, [c0, factor, steps]);

  const concentrationColumns = [
    { title: '浓度单位', dataIndex: 'label', key: 'label' },
    {
      title: '换算数值',
      dataIndex: 'value',
      key: 'value',
      render: (value: number | null, row: { key: string; unavailableReason: string | null }) =>
        value === null ? (
          <Tag color="default">{row.unavailableReason}</Tag>
        ) : (
          <span className={styles.mono}>{formatResult(value)}</span>
        ),
    },
  ];

  const serialColumns = [
    { title: '级次 k', dataIndex: 'level', key: 'level', width: 100 },
    {
      title: '浓度 Ck',
      dataIndex: 'concentration',
      key: 'concentration',
      render: (value: number) => <span className={styles.mono}>{formatResult(value)}</span>,
    },
    {
      title: '相对初始百分比',
      dataIndex: 'percent',
      key: 'percent',
      render: (value: number) => <span className={styles.mono}>{formatResult(value)}%</span>,
    },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="全部计算在浏览器本地完成，无网络请求；浓度与体积只需各自量纲一致即可套用 C₁V₁=C₂V₂。"
      />

      <Card title="模块 A：C₁V₁ = C₂V₂ 稀释四量求一">
        <Radio.Group
          value={unknown}
          onChange={(event) => setUnknown(event.target.value as DilutionUnknownEnum)}
          optionType="button"
          buttonStyle="solid"
          options={(Object.values(DilutionUnknownEnum) as DilutionUnknownEnum[]).map((key) => ({
            label: DILUTION_UNKNOWN_LABELS[key],
            value: key,
          }))}
        />
        <div className={styles.grid} style={{ marginTop: 16 }}>
          {fields.map((field) => {
            const isUnknown = field.key === unknown;
            return (
              <div className={styles.field} key={field.key}>
                <span className={styles.label}>
                  {field.label}
                  {isUnknown ? <Tag color="blue" style={{ marginInlineStart: 6 }}>待求</Tag> : null}
                </span>
                <Input
                  value={field.value}
                  onChange={(event) => field.setter(event.target.value)}
                  disabled={isUnknown}
                  placeholder={isUnknown ? '由其余三量求出' : '大于 0 的数值'}
                  aria-label={field.label}
                />
              </div>
            );
          })}
        </div>

        {!dilutionResult.ok ? (
          <Alert style={{ marginTop: 16 }} type="error" showIcon message={dilutionResult.reason} />
        ) : (
          <div className={styles.result}>
            <span className={styles.resultValue}>{formatResult(dilutionResult.value)}</span>
            <span className={styles.resultSuffix}>{DILUTION_UNKNOWN_LABELS[unknown]}</span>
            {dilutionResult.solventToAdd !== null ? (
              <Tag color="green">需补加溶剂体积 V₂−V₁ = {formatResult(dilutionResult.solventToAdd)}</Tag>
            ) : null}
          </div>
        )}
      </Card>

      <Card title="模块 B：浓度单位互转（以 mol/L 为枢纽）">
        <div className={styles.row}>
          <span className={styles.label}>输入浓度</span>
          <Input
            style={{ width: 180 }}
            value={concentrationValue}
            onChange={(event) => setConcentrationValue(event.target.value)}
            placeholder="大于 0 的数值"
            aria-label="输入浓度数值"
          />
          <Select
            className={styles.unitSelect}
            value={concentrationUnit}
            onChange={(value: ConcentrationUnitEnum) => setConcentrationUnit(value)}
            options={CONCENTRATION_UNITS.map((unit) => ({ value: unit.key, label: unit.label }))}
            aria-label="输入浓度单位"
          />
        </div>
        <div className={styles.row} style={{ marginTop: 12 }}>
          <span className={styles.label}>摩尔质量 M (g/mol)</span>
          <Input
            style={{ width: 160 }}
            value={molarMass}
            onChange={(event) => setMolarMass(event.target.value)}
            placeholder="如 NaOH 填 40"
            aria-label="摩尔质量"
          />
          <span className={styles.label}>溶液密度 ρ (g/mL，仅 %(w/w) 需要)</span>
          <Input
            style={{ width: 160 }}
            value={density}
            onChange={(event) => setDensity(event.target.value)}
            placeholder="稀水溶液可填 1.0"
            aria-label="溶液密度"
          />
        </div>

        {concentrationRows === null ? (
          <Alert
            style={{ marginTop: 16 }}
            type="error"
            showIcon
            message="请输入大于 0 的有限浓度数值"
          />
        ) : (
          <Table
            style={{ marginTop: 16 }}
            rowKey="key"
            columns={concentrationColumns}
            dataSource={concentrationRows}
            pagination={false}
            size="middle"
          />
        )}
        <Alert
          style={{ marginTop: 12 }}
          type="info"
          showIcon
          message="假设说明：1 g/L = 1 mg/mL = 1 μg/μL 三者数值相等；ppm 按稀水溶液近似 1 mg/L ≈ 1 ppm；%(w/w) 需密度 ρ。"
        />
      </Card>

      <Card title={`模块 C：系列稀释分级表（等体积模型，级数 1–${MAX_SERIAL_STEPS}）`}>
        <div className={styles.row}>
          <span className={styles.label}>初始浓度 C0</span>
          <Input
            style={{ width: 160 }}
            value={c0}
            onChange={(event) => setC0(event.target.value)}
            aria-label="初始浓度"
          />
          <span className={styles.label}>稀释倍数 factor（&gt;1）</span>
          <Input
            style={{ width: 160 }}
            value={factor}
            onChange={(event) => setFactor(event.target.value)}
            aria-label="稀释倍数"
          />
          <span className={styles.label}>级数 n</span>
          <Input
            style={{ width: 120 }}
            value={steps}
            onChange={(event) => setSteps(event.target.value)}
            aria-label="稀释级数"
          />
        </div>

        {!serialResult.ok ? (
          <Alert style={{ marginTop: 16 }} type="error" showIcon message={serialResult.reason} />
        ) : (
          <Table
            style={{ marginTop: 16 }}
            rowKey="level"
            columns={serialColumns}
            dataSource={serialResult.rows}
            pagination={false}
            size="middle"
          />
        )}
        <Alert
          style={{ marginTop: 12 }}
          type="info"
          showIcon
          message="模型假设：每级取用上一级溶液并补溶剂至相同体积，Ck = C0 / factor^k。"
        />
      </Card>
    </div>
  );
}

export default DilutionCalculator;
