'use client';

import { useMemo, useState } from 'react';
import { Alert, Input, Select, Table, Tag, Tooltip } from 'antd';

import {
  DEFAULT_TOTAL,
  DEFAULT_UNIT,
  DEFAULT_VALUE,
  MASS_UNITS,
  RATIO_UNITS,
  VOLUME_UNITS,
} from './constants';
import styles from './index.module.css';
import {
  componentAmount,
  convertToAll,
  formatResult,
  parseNumeric,
  toRatio,
} from './utils/ratio';

/** 总量推导模式：质量或体积 */
type TotalMode = 'mass' | 'volume';

function DimensionRatioConverter() {
  const [value, setValue] = useState(DEFAULT_VALUE);
  const [unit, setUnit] = useState(DEFAULT_UNIT);
  const [total, setTotal] = useState(DEFAULT_TOTAL);
  const [totalMode, setTotalMode] = useState<TotalMode>('mass');
  const [totalUnit, setTotalUnit] = useState(MASS_UNITS[0]?.key ?? 'kg');

  const numericValue = useMemo(() => parseNumeric(value), [value]);
  const rows = useMemo(
    () => (numericValue === null ? null : convertToAll(numericValue, unit)),
    [numericValue, unit],
  );
  const ratio = useMemo(
    () => (numericValue === null ? null : toRatio(numericValue, unit)),
    [numericValue, unit],
  );
  const numericTotal = useMemo(() => parseNumeric(total), [total]);

  const totalUnits = totalMode === 'mass' ? MASS_UNITS : VOLUME_UNITS;
  const totalFactor = totalUnits.find((item) => item.key === totalUnit);

  const component = useMemo(() => {
    if (ratio === null || numericTotal === null || !totalFactor || numericTotal < 0) {
      return null;
    }
    // 先把总量换算到基准单位（质量→克、体积→升），再乘以比率
    const baseTotal = numericTotal * totalFactor.factor;
    return componentAmount(baseTotal, ratio);
  }, [ratio, numericTotal, totalFactor, totalMode]);

  const columns = [
    { title: '单位', dataIndex: 'label', key: 'label' },
    {
      title: '换算数值',
      dataIndex: 'value',
      key: 'value',
      render: (cell: number, row: { key: string }) => (
        <span className={styles.mono}>
          {formatResult(cell)}
          {row.key === unit ? <Tag color="blue" className={styles.tag}>输入单位</Tag> : null}
        </span>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="以 10 的幂次为换算枢纽：% = 10⁻²，‰ = 10⁻³，bp = 10⁻⁴，ppm = 10⁻⁶，ppb = 10⁻⁹，ppt = 10⁻¹²；全部计算在浏览器本地完成。"
      />

      <div className={styles.row}>
        <span className={styles.label}>输入数值</span>
        <Input
          className={styles.valueInput}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="例如 250"
          aria-label="输入数值"
        />
        <Select
          className={styles.unitSelect}
          value={unit}
          onChange={setUnit}
          options={RATIO_UNITS.map((item) => ({ value: item.key, label: item.label }))}
          aria-label="输入单位"
        />
      </div>

      {numericValue === null ? (
        <Alert type="error" showIcon message="请输入有限数值，暂不支持空值、文本或 Infinity。" />
      ) : (
        <Table
          rowKey="key"
          columns={columns}
          dataSource={rows ?? []}
          pagination={false}
          size="middle"
        />
      )}

      <div className={styles.sectionTitle}>
        组分推导
        <Tooltip title="给定体系总量与上述比率，求对应组分的量；质量与体积量纲一致，按 C = 总量 × 比率 计算。">
          <Tag className={styles.hintTag}>说明</Tag>
        </Tooltip>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>体系总量</span>
        <Input
          className={styles.valueInput}
          value={total}
          onChange={(event) => setTotal(event.target.value)}
          placeholder="例如 1"
          aria-label="体系总量"
        />
        <Select
          className={styles.unitSelect}
          value={totalMode}
          onChange={(mode: TotalMode) => {
            setTotalMode(mode);
            setTotalUnit(mode === 'mass' ? (MASS_UNITS[0]?.key ?? 'kg') : (VOLUME_UNITS[0]?.key ?? 'L'));
          }}
          options={[
            { value: 'mass', label: '质量模式' },
            { value: 'volume', label: '体积模式' },
          ]}
          aria-label="总量模式"
        />
        <Select
          className={styles.unitSelect}
          value={totalUnit}
          onChange={setTotalUnit}
          options={totalUnits.map((item) => ({ value: item.key, label: item.label }))}
          aria-label="总量单位"
        />
      </div>

      {component === null ? (
        <Alert
          type="error"
          showIcon
          message="请输入有效的非负总量，且上方比率输入需为有限数值。"
        />
      ) : (
        <div className={styles.result}>
          <span className={styles.resultValue}>{formatResult(component)}</span>
          <span className={styles.resultSuffix}>
            {totalMode === 'mass' ? '克 g（组分质量）' : '升 L（组分体积）'}
          </span>
        </div>
      )}
    </div>
  );
}

export default DimensionRatioConverter;
