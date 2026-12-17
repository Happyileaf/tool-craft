'use client';

import { Alert, Button, Card, InputNumber, Segmented, Space } from 'antd';
import { useMemo, useRef, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  CALCULATION_NOTES,
  DEFAULT_BUCKET_SIZE,
  DEFAULT_COATS,
  DEFAULT_COVERAGE_RATE,
  DEFAULT_HEIGHT,
  DEFAULT_LENGTH,
  DEFAULT_MODE,
  DEFAULT_OPENING_AREA,
  DEFAULT_OPENING_AREAS,
  DEFAULT_WIDTH,
  DEFAULT_WASTE_PERCENT,
  PAINT_MODE_OPTIONS,
} from './constants';
import { calculatePaintCoverage } from './utils/calculator';
import type { PaintMode } from './utils/calculator';
import styles from './index.module.css';

interface OpeningRow {
  key: number;
  area: number | null;
}

function toFiniteInput(value: number | null): number {
  return value ?? Number.NaN;
}

function formatNumber(value: number, maximumFractionDigits = 2): string {
  if (value > 0 && value < 10 ** -maximumFractionDigits) {
    return `<${10 ** -maximumFractionDigits}`;
  }
  return new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits,
  }).format(value);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

const INITIAL_OPENINGS: OpeningRow[] = DEFAULT_OPENING_AREAS.map((area, index) => ({
  key: index + 1,
  area,
}));

export default function PaintCoverageCalculatorTool(_props: ToolComponentProps) {
  const [length, setLength] = useState<number | null>(DEFAULT_LENGTH);
  const [width, setWidth] = useState<number | null>(DEFAULT_WIDTH);
  const [height, setHeight] = useState<number | null>(DEFAULT_HEIGHT);
  const [mode, setMode] = useState<PaintMode>(DEFAULT_MODE);
  const [openings, setOpenings] = useState<OpeningRow[]>(INITIAL_OPENINGS);
  const [coats, setCoats] = useState<number | null>(DEFAULT_COATS);
  const [coverageRate, setCoverageRate] = useState<number | null>(DEFAULT_COVERAGE_RATE);
  const [wastePercent, setWastePercent] = useState<number | null>(DEFAULT_WASTE_PERCENT);
  const [bucketSize, setBucketSize] = useState<number | null>(DEFAULT_BUCKET_SIZE);
  const [bucketPrice, setBucketPrice] = useState<number | null>(null);
  const nextOpeningKey = useRef(INITIAL_OPENINGS.length + 1);

  const result = useMemo(
    () =>
      calculatePaintCoverage({
        length: toFiniteInput(length),
        width: toFiniteInput(width),
        height: toFiniteInput(height),
        mode,
        openings: openings.map((opening) => ({ area: toFiniteInput(opening.area) })),
        coats: toFiniteInput(coats),
        coverageRate: toFiniteInput(coverageRate),
        wastePercent: toFiniteInput(wastePercent),
        bucketSize: toFiniteInput(bucketSize),
        bucketPrice,
      }),
    [
      length,
      width,
      height,
      mode,
      openings,
      coats,
      coverageRate,
      wastePercent,
      bucketSize,
      bucketPrice,
    ],
  );

  const includesWalls = mode === 'walls' || mode === 'both';

  const addOpening = () => {
    const key = nextOpeningKey.current;
    nextOpeningKey.current += 1;
    setOpenings((current) => [...current, { key, area: DEFAULT_OPENING_AREA }]);
  };

  const updateOpening = (key: number, area: number | null) => {
    setOpenings((current) =>
      current.map((opening) => (opening.key === key ? { ...opening, area } : opening)),
    );
  };

  const removeOpening = (key: number) => {
    setOpenings((current) => current.filter((opening) => opening.key !== key));
  };

  return (
    <div className={styles.container}>
      <Card title="房间与涂刷范围">
        <Segmented
          className={styles.modeRow}
          value={mode}
          onChange={(value) => setMode(value as PaintMode)}
          options={PAINT_MODE_OPTIONS}
        />

        <div className={styles.fieldGrid}>
          <label className={styles.field}>
            <span className={styles.label}>房间长度</span>
            <InputNumber
              min={0}
              step={0.1}
              value={length}
              onChange={setLength}
              addonAfter="m"
              placeholder="大于 0"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>房间宽度</span>
            <InputNumber
              min={0}
              step={0.1}
              value={width}
              onChange={setWidth}
              addonAfter="m"
              placeholder="大于 0"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>房间层高</span>
            <InputNumber
              min={0}
              step={0.1}
              value={height}
              onChange={setHeight}
              addonAfter="m"
              placeholder="大于 0"
            />
          </label>
        </div>

        <div className={styles.openingsSection}>
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.sectionTitle}>门洞 / 窗洞</span>
              <span className={styles.hint}>
                {includesWalls
                  ? '按洞口面积填写，仅从墙面涂刷面积中扣除。'
                  : '仅天花板模式不会扣除洞口，以下数值不参与计算。'}
              </span>
            </div>
            <Button onClick={addOpening}>添加洞口</Button>
          </div>

          {openings.length === 0 ? (
            <div className={styles.emptyOpenings}>尚未添加洞口，墙面将不扣除门窗面积。</div>
          ) : (
            <div className={styles.openingList}>
              {openings.map((opening, index) => (
                <div key={opening.key} className={styles.openingRow}>
                  <span className={styles.openingIndex}>洞口 {index + 1}</span>
                  <InputNumber
                    min={0}
                    step={0.1}
                    value={opening.area}
                    onChange={(value) => updateOpening(opening.key, value)}
                    addonAfter="m²"
                    aria-label={`第 ${index + 1} 个洞口面积`}
                    className={styles.openingInput}
                  />
                  <Button type="text" danger onClick={() => removeOpening(opening.key)}>
                    删除
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card title="涂刷遍数、涂布率与包装">
        <div className={styles.fieldGrid}>
          <label className={styles.field}>
            <span className={styles.label}>涂刷遍数</span>
            <InputNumber
              min={1}
              precision={0}
              value={coats}
              onChange={setCoats}
              addonAfter="遍"
              placeholder="正整数"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>单遍涂布率</span>
            <InputNumber
              min={0}
              step={0.5}
              value={coverageRate}
              onChange={setCoverageRate}
              addonAfter="m²/L"
              placeholder="大于 0"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>损耗百分比</span>
            <InputNumber
              min={0}
              max={100}
              step={1}
              value={wastePercent}
              onChange={setWastePercent}
              addonAfter="%"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>每桶容量</span>
            <InputNumber
              min={0}
              step={1}
              value={bucketSize}
              onChange={setBucketSize}
              addonAfter="L"
              placeholder="大于 0"
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>每桶价格（可选）</span>
            <InputNumber
              min={0}
              step={10}
              value={bucketPrice}
              onChange={setBucketPrice}
              addonAfter="元"
              placeholder="留空则不估算成本"
            />
          </label>
        </div>
      </Card>

      {!result.ok ? (
        <Alert type="error" showIcon message="暂时无法计算" description={result.error} />
      ) : (
        <Card title="估算结果">
          <div className={styles.summaryGrid}>
            <div className={styles.summaryCard}>
              <span className={styles.label}>建议采购量（含损耗）</span>
              <span className={styles.summaryValue}>
                {formatNumber(result.purchaseLiters)} <small>L</small>
              </span>
              <span className={styles.hint}>理论用量 {formatNumber(result.theoreticalLiters)} L</span>
            </div>
            <div className={`${styles.summaryCard} ${styles.emphasis}`}>
              <span className={styles.label}>整桶采购数</span>
              <span className={styles.summaryValue}>
                {result.bucketCount} <small>桶</small>
              </span>
              <span className={styles.hint}>
                每桶 {formatNumber(toFiniteInput(bucketSize))} L，向上取整
              </span>
            </div>
            <div className={styles.summaryCard}>
              <span className={styles.label}>预计材料成本</span>
              <span className={styles.summaryValue}>
                {result.estimatedCost === null
                  ? '—'
                  : formatCurrency(result.estimatedCost)}
              </span>
              <span className={styles.hint}>
                {result.estimatedCost === null
                  ? '填写每桶价格后显示'
                  : `${result.bucketCount} 桶 × ${formatCurrency(bucketPrice ?? 0)}`}
              </span>
            </div>
          </div>

          <div className={styles.detailGrid}>
            <div className={styles.detail}>
              <span className={styles.label}>墙面毛面积</span>
              <span className={styles.detailValue}>
                {formatNumber(result.wallGrossArea)} m²
              </span>
              <span className={styles.hint}>
                {includesWalls ? '周长 × 层高' : '当前模式不计墙面'}
              </span>
            </div>
            <div className={styles.detail}>
              <span className={styles.label}>洞口扣除面积</span>
              <span className={styles.detailValue}>
                {formatNumber(result.openingDeduction)} m²
              </span>
              <span className={styles.hint}>
                {includesWalls
                  ? `已填写洞口合计 ${formatNumber(result.openingTotalArea)} m²`
                  : `天花板不扣洞口；已填合计 ${formatNumber(result.openingTotalArea)} m²`}
              </span>
            </div>
            <div className={styles.detail}>
              <span className={styles.label}>墙面净面积</span>
              <span className={styles.detailValue}>{formatNumber(result.wallNetArea)} m²</span>
              <span className={styles.hint}>扣除洞口后的墙面面积</span>
            </div>
            <div className={styles.detail}>
              <span className={styles.label}>天花板面积</span>
              <span className={styles.detailValue}>{formatNumber(result.ceilingArea)} m²</span>
              <span className={styles.hint}>
                {mode === 'walls' ? '当前模式不计天花板' : '长 × 宽，不扣洞口'}
              </span>
            </div>
            <div className={styles.detail}>
              <span className={styles.label}>单遍有效面积</span>
              <span className={styles.detailValue}>{formatNumber(result.effectiveArea)} m²</span>
              <span className={styles.hint}>墙面净面积 + 天花板面积</span>
            </div>
            <div className={styles.detail}>
              <span className={styles.label}>总施工面积</span>
              <span className={styles.detailValue}>
                {formatNumber(result.totalConstructionArea)} m²
              </span>
              <span className={styles.hint}>
                有效面积 × {formatNumber(toFiniteInput(coats), 0)} 遍
              </span>
            </div>
          </div>

          <Space wrap className={styles.formulaLine}>
            <span>
              理论漆量 = {formatNumber(result.totalConstructionArea)} m² ÷{' '}
              {formatNumber(toFiniteInput(coverageRate))} m²/L ={' '}
              <strong>{formatNumber(result.theoreticalLiters)} L</strong>
            </span>
            <span>
              采购量 = {formatNumber(result.theoreticalLiters)} L ×（1 +{' '}
              {formatNumber(toFiniteInput(wastePercent), 0)}%）={' '}
              <strong>{formatNumber(result.purchaseLiters)} L</strong>
            </span>
          </Space>
        </Card>
      )}

      <Card size="small" title="计算假设与说明">
        <ul className={styles.notes}>
          {CALCULATION_NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
