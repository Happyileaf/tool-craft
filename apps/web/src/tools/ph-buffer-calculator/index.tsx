'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Card,
  Descriptions,
  InputNumber,
  Radio,
  Space,
  Statistic,
  Tag,
  Typography,
} from 'antd';
import { COMMON_PKA, MODE_OPTIONS, classifyPh, type PhMode } from './constants';
import {
  bufferPh,
  bufferRatioForPh,
  equivalencePoint,
  kaToPKa,
  pKaToKa,
  strongAcidPh,
  strongBasePh,
  weakAcidPh,
  weakBasePh,
  type PhResult,
  type TitrationResult,
} from './utils/acid-base';
import styles from './index.module.css';

const { Text } = Typography;

/** 数字展示 */
function num(value: number, digits = 4): string {
  if (Number.isNaN(value) || !Number.isFinite(value)) {
    return String(value);
  }
  if (Math.abs(value) < 1e-3 || Math.abs(value) >= 1e5) {
    return value.toExponential(digits);
  }
  return String(parseFloat(value.toPrecision(digits + 2)));
}

/** 通用 pH 结果卡片 */
function PhOutcome({ result }: { result: PhResult }) {
  const kind = classifyPh(result.ph);
  const left = `${Math.min(14, Math.max(0, result.ph)) / 14 * 100}%`;
  return (
    <>
      <div className={styles.statsRow}>
        <Statistic title="pH" value={result.ph.toFixed(3)} className={styles.monoStat} />
        <Statistic title="pOH" value={result.poh.toFixed(3)} className={styles.monoStat} />
        <Statistic title="[H⁺] (mol/L)" value={num(result.hPlus)} className={styles.monoStat} />
        <Statistic title="[OH⁻] (mol/L)" value={num(result.ohMinus)} className={styles.monoStat} />
      </div>
      <div style={{ marginTop: 16 }}>
        <Tag color={kind.color === '#52c41a' ? 'green' : kind.color === '#1677ff' ? 'blue' : 'red'}>
          {kind.label}
        </Tag>
        {result.usedApproximation ? <Tag color="gold">近似式成立（c/K ≥ 500）</Tag> : null}
      </div>
      <div className={styles.phScale}>
        <div className={styles.phMarker} style={{ left }} />
      </div>
      <div className={styles.scaleLabels}>
        <span>0 强酸</span>
        <span>7 中性</span>
        <span>14 强碱</span>
      </div>
      <Alert style={{ marginTop: 16 }} type="info" showIcon message="电离平衡展开" description={result.explanation} />
    </>
  );
}

/**
 * 水溶液 pH 与缓冲溶液计算器（25 ℃、理想稀溶液、忽略活度系数）
 *
 * @returns 酸碱平衡交互界面
 */
const PhBufferCalculator: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<PhMode>('weak-acid');
  const [concentration, setConcentration] = React.useState<number>(0.1);
  const [pKa, setPKa] = React.useState<number>(4.76);
  const [acidConc, setAcidConc] = React.useState<number>(0.1);
  const [baseConc, setBaseConc] = React.useState<number>(0.1);
  const [targetPh, setTargetPh] = React.useState<number>(4.76);
  const [analyteVolume, setAnalyteVolume] = React.useState<number>(25);
  const [titrationWeak, setTitrationWeak] = React.useState<boolean>(true);

  const ka = React.useMemo(() => pKaToKa(pKa), [pKa]);

  const outcome = React.useMemo<{
    ph: PhResult | null;
    titration: TitrationResult | null;
    ratio: number | null;
    error: string | null;
  }>(() => {
    try {
      switch (mode) {
        case 'strong-acid':
          return { ph: strongAcidPh(concentration), titration: null, ratio: null, error: null };
        case 'strong-base':
          return { ph: strongBasePh(concentration), titration: null, ratio: null, error: null };
        case 'weak-acid':
          return { ph: weakAcidPh(ka, concentration), titration: null, ratio: null, error: null };
        case 'weak-base':
          // 弱碱输入 pKa 时换算共轭酸 Kb=Kw/Ka
          return { ph: weakBasePh(1e-14 / ka, concentration), titration: null, ratio: null, error: null };
        case 'buffer':
          return {
            ph: bufferPh({ pKa, acidConcentration: acidConc, baseConcentration: baseConc }),
            titration: null,
            ratio: bufferRatioForPh(targetPh, pKa),
            error: null,
          };
        case 'titration': {
          const result = equivalencePoint({
            kind: titrationWeak ? 'weak-acid-strong-base' : 'strong-acid-strong-base',
            analyteVolume,
            concentration,
            ka: titrationWeak ? ka : undefined,
          });
          return { ph: null, titration: result, ratio: null, error: null };
        }
        default:
          return { ph: null, titration: null, ratio: null, error: '未知模式' };
      }
    } catch (error) {
      return { ph: null, titration: null, ratio: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [mode, concentration, ka, pKa, acidConc, baseConc, targetPh, analyteVolume, titrationWeak]);

  const needsConcentration = mode !== 'buffer';
  const needsPKa = mode === 'weak-acid' || mode === 'weak-base' || mode === 'buffer' || (mode === 'titration' && titrationWeak);

  return (
    <div className={styles.container}>
      <Card
        title="25 ℃ 水溶液酸碱平衡"
        extra={
          <Radio.Group
            value={mode}
            onChange={(event) => setMode(event.target.value as PhMode)}
            optionType="button"
            buttonStyle="solid"
            options={MODE_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
          />
        }
      >
        <p className={styles.hint}>
          基于理想稀溶液、25 ℃（Kw=1.0×10⁻¹⁴）、忽略活度系数假设。强酸强碱含水的自电离修正，弱酸弱碱解一元二次平衡方程，
          缓冲溶液用 Henderson–Hasselbalch 方程，滴定给出等浓度情形的当量点。
        </p>

        <div className={styles.fieldRow}>
          {needsConcentration ? (
            <div className={styles.field}>
              <Text type="secondary">分析浓度 c (mol/L)</Text>
              <div><InputNumber value={concentration} min={1e-10} max={20} step={0.01} style={{ width: 200 }} onChange={(v) => setConcentration(Number(v))} /></div>
            </div>
          ) : null}

          {needsPKa ? (
            <div className={styles.field}>
              <Text type="secondary">pKa（对应 Ka={num(ka, 3)}）</Text>
              <div><InputNumber value={pKa} min={-2} max={16} step={0.1} style={{ width: 200 }} onChange={(v) => setPKa(Number(v))} /></div>
            </div>
          ) : null}

          {mode === 'buffer' ? (
            <>
              <div className={styles.field}>
                <Text type="secondary">弱酸 [HA] (mol/L)</Text>
                <div><InputNumber value={acidConc} min={1e-10} step={0.02} style={{ width: 180 }} onChange={(v) => setAcidConc(Number(v))} /></div>
              </div>
              <div className={styles.field}>
                <Text type="secondary">共轭碱 [A⁻] (mol/L)</Text>
                <div><InputNumber value={baseConc} min={1e-10} step={0.02} style={{ width: 180 }} onChange={(v) => setBaseConc(Number(v))} /></div>
              </div>
              <div className={styles.field}>
                <Text type="secondary">目标 pH（求投料比）</Text>
                <div><InputNumber value={targetPh} min={0} max={14} step={0.1} style={{ width: 180 }} onChange={(v) => setTargetPh(Number(v))} /></div>
              </div>
            </>
          ) : null}

          {mode === 'titration' ? (
            <>
              <div className={styles.field}>
                <Text type="secondary">分析物体积 (mL)</Text>
                <div><InputNumber value={analyteVolume} min={0.1} step={1} style={{ width: 160 }} onChange={(v) => setAnalyteVolume(Number(v))} /></div>
              </div>
              <div className={styles.field}>
                <Text type="secondary">滴定类型</Text>
                <div>
                  <Radio.Group value={titrationWeak} onChange={(e) => setTitrationWeak(e.target.value)} optionType="button" buttonStyle="solid"
                    options={[{ label: '弱酸-强碱', value: true }, { label: '强酸-强碱', value: false }]} />
                </div>
              </div>
            </>
          ) : null}
        </div>

        {mode === 'weak-acid' || (mode === 'titration' && titrationWeak) || mode === 'buffer' ? (
          <Space wrap style={{ marginTop: 12 }}>
            {COMMON_PKA.map((item) => (
              <Tag key={item.name} style={{ cursor: 'pointer' }} onClick={() => setPKa(item.pKa)}>
                {item.name} pKa={item.pKa}
              </Tag>
            ))}
          </Space>
        ) : null}
      </Card>

      {outcome.error ? (
        <Alert type="error" showIcon message="无法计算" description={outcome.error} />
      ) : null}

      {outcome.ph ? (
        <Card title="计算结果">
          <PhOutcome result={outcome.ph} />
          {mode === 'buffer' && outcome.ratio !== null ? (
            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small" style={{ marginTop: 20 }}>
              <Descriptions.Item label={`目标 pH=${targetPh} 投料比 [A⁻]/[HA]`}>
                <span className={styles.mono}>{num(outcome.ratio, 4)}（=10^(pH−pKa)）</span>
              </Descriptions.Item>
              <Descriptions.Item label="当前 Ka">
                <span className={styles.mono}>{num(ka, 3)}，pKa={kaToPKa(ka).toFixed(2)}</span>
              </Descriptions.Item>
            </Descriptions>
          ) : null}
        </Card>
      ) : null}

      {outcome.titration ? (
        <Card title="滴定当量点">
          <div className={styles.statsRow}>
            <Statistic title="当量点滴定剂体积" value={outcome.titration.equivalenceVolume} suffix="mL" className={styles.monoStat} />
            <Statistic title="当量点 pH" value={outcome.titration.equivalencePh.toFixed(3)} className={styles.monoStat} />
          </div>
          <Alert style={{ marginTop: 16 }} type="info" showIcon message="当量点推导" description={outcome.titration.explanation} />
        </Card>
      ) : null}
    </div>
  );
};

export default PhBufferCalculator;
