'use client';

import React from 'react';
import { Alert, Card, Input, InputNumber, Radio, Table, Tabs, Tag, Typography } from 'antd';
import type { ToolComponentProps } from '../loaders';
import {
  dft,
  fftRadix2,
  findDominantBin,
  forwardTransform,
  inverseTransform,
  isPowerOfTwo,
  parseComplexSequence,
  roundTripError,
  toSpectrumBins,
  type SpectrumBin,
} from './utils/fft';
import {
  CHART_HEIGHT,
  CHART_PADDING,
  CHART_WIDTH,
  DEFAULT_SAMPLE_RATE,
  DEFAULT_SIGNAL,
  MAX_TABLE_ROWS,
} from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/** 数字按 6 位有效数字紧凑展示，去掉浮点尾差 */
function fmt(value: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  return Number(value.toPrecision(6)).toString();
}

/** 计算成功时的完整模型 */
interface FftModel {
  signal: ReturnType<typeof parseComplexSequence>;
  n: number;
  algorithm: 'FFT' | 'DFT';
  bins: SpectrumBin[];
  dominant: ReturnType<typeof findDominantBin>;
  restored: ReturnType<typeof parseComplexSequence>;
  inverseAlgorithm: 'IFFT' | 'IDFT';
  error: number;
  compareError: number | null;
  parseError: null;
}

/** 计算模型：成功或携带错误信息 */
type FftResult = FftModel | { parseError: string };

/**
 * 离散傅里叶变换（DFT/FFT）计算器
 *
 * 纯浏览器本地完成正变换、幅度/相位谱、主频提取与逆变换往返校验，
 * 支持 FFT 与朴素 DFT 双算法数值对照，不发起任何网络请求。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认时域序列文本
 * @returns DFT/FFT 计算与频谱可视化界面
 */
const DftFftCalculator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [raw, setRaw] = React.useState<string>(defaultInput || DEFAULT_SIGNAL);
  const [sampleRate, setSampleRate] = React.useState<number>(DEFAULT_SAMPLE_RATE);
  const [forceDft, setForceDft] = React.useState<boolean>(false);

  const model = React.useMemo<FftResult>(() => {
    try {
      const signal = parseComplexSequence(raw);
      const n = signal.length;
      const auto = forwardTransform(signal);
      const algorithm = forceDft || !isPowerOfTwo(n) ? 'DFT' : auto.algorithm;
      const spectrum = algorithm === 'FFT' ? fftRadix2(signal) : dft(signal);
      const bins = toSpectrumBins(spectrum);
      const dominant = findDominantBin(bins, sampleRate);
      const inverse = inverseTransform(spectrum);
      const error = roundTripError(signal, inverse.signal);
      // 双算法对照（仅 2 的幂时有意义）
      let compareError: number | null = null;
      if (isPowerOfTwo(n)) {
        const naive = dft(signal);
        compareError = Math.max(
          ...spectrum.map((v, k) => {
            const ref = naive[k];
            return ref === undefined ? 0 : Math.hypot(v.re - ref.re, v.im - ref.im);
          }),
        );
      }
      const success: FftModel = {
        signal,
        n,
        algorithm,
        bins,
        dominant,
        restored: inverse.signal,
        inverseAlgorithm: inverse.algorithm,
        error,
        compareError,
        parseError: null,
      };
      return success;
    } catch (caught) {
      return { parseError: caught instanceof Error ? caught.message : '计算失败' };
    }
  }, [raw, sampleRate, forceDft]);

  if (model.parseError !== null) {
    return (
      <div className={styles.container}>
        <Card title="离散傅里叶变换（DFT/FFT）计算器">
          <div className={styles.formColumn}>
            <span className={styles.label}>
              时域序列（逗号/空白分隔，支持实数与复数如 1+2i、-3i；长度 1–4096）
            </span>
            <Input.TextArea
              className={styles.inputArea}
              value={raw}
              onChange={(event) => setRaw(event.target.value)}
              autoSize={{ minRows: 2, maxRows: 6 }}
            />
          </div>
          <Alert type="error" showIcon message={model.parseError} />
        </Card>
      </div>
    );
  }

  const result: FftModel = model;

  const columns = [
    { title: 'Bin k', dataIndex: 'bin', key: 'bin' },
    {
      title: 'Re',
      dataIndex: 're',
      key: 're',
      render: (v: number) => <Text code>{fmt(v)}</Text>,
    },
    {
      title: 'Im',
      dataIndex: 'im',
      key: 'im',
      render: (v: number) => <Text code>{fmt(v)}</Text>,
    },
    {
      title: '|X[k]|',
      dataIndex: 'magnitude',
      key: 'magnitude',
      render: (v: number) => <Text strong>{fmt(v)}</Text>,
    },
    {
      title: '∠X (rad)',
      dataIndex: 'phase',
      key: 'phase',
      render: (v: number, record: SpectrumBin) =>
        record.phaseUnreliable ? <Tag color="default">不可靠</Tag> : <Text code>{fmt(v)}</Text>,
    },
    {
      title: '频率 (Hz)',
      key: 'freq',
      render: (_: unknown, record: SpectrumBin) =>
        fmt((record.bin * sampleRate) / result.n),
    },
  ];

  const renderChart = (bins: SpectrumBin[], dominantBin: number): React.ReactNode => {
    const innerW = CHART_WIDTH - CHART_PADDING * 2;
    const innerH = CHART_HEIGHT - CHART_PADDING * 2;
    const maxMag = Math.max(...bins.map((b) => b.magnitude), 1e-12);
    const slot = innerW / Math.max(bins.length, 1);
    const barWidth = Math.max(slot * 0.6, 1);
    return (
      <svg
        className={styles.chart}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label="幅度谱条形图"
      >
        <line className={styles.axis} x1={CHART_PADDING} y1={CHART_HEIGHT - CHART_PADDING} x2={CHART_WIDTH - CHART_PADDING} y2={CHART_HEIGHT - CHART_PADDING} />
        <line className={styles.axis} x1={CHART_PADDING} y1={CHART_PADDING} x2={CHART_PADDING} y2={CHART_HEIGHT - CHART_PADDING} />
        <text className={styles.axisLabel} x={CHART_PADDING} y={CHART_PADDING - 12}>幅度 |X[k]|</text>
        <text className={styles.axisLabel} x={CHART_WIDTH - CHART_PADDING - 60} y={CHART_HEIGHT - 8}>频点 k</text>
        {bins.map((bin) => {
          const h = (bin.magnitude / maxMag) * innerH;
          const x = CHART_PADDING + bin.bin * slot + (slot - barWidth) / 2;
          const y = CHART_HEIGHT - CHART_PADDING - h;
          return (
            <rect
              key={bin.bin}
              className={bin.bin === dominantBin ? styles.barDominant : styles.bar}
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(h, 0.5)}
            >
              <title>{`k=${bin.bin}, |X|=${fmt(bin.magnitude)}`}</title>
            </rect>
          );
        })}
      </svg>
    );
  };

  return (
    <div className={styles.container}>
      <Card title="离散傅里叶变换（DFT/FFT）计算器">
        <div className={styles.formColumn}>
          <span className={styles.label}>
            时域序列（逗号/空白分隔，支持实数与复数如 1+2i、-3i；长度 1–4096）
          </span>
          <Input.TextArea
            className={styles.inputArea}
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            autoSize={{ minRows: 2, maxRows: 6 }}
          />
        </div>
        <Radio.Group
          value={forceDft ? 'dft' : 'auto'}
          onChange={(event) => setForceDft(event.target.value === 'dft')}
          optionType="button"
          buttonStyle="solid"
          style={{ marginRight: 16 }}
          options={[
            { label: '自动（优先 FFT）', value: 'auto' },
            { label: '强制朴素 DFT（对照）', value: 'dft' },
          ]}
        />
        <span className={styles.label} style={{ marginRight: 8 }}>采样率 Fs (Hz)</span>
        <InputNumber
          min={1}
          value={sampleRate}
          onChange={(v) => setSampleRate(Number(v) || DEFAULT_SAMPLE_RATE)}
        />

        <>
          <div className={styles.metricRow} style={{ marginTop: 16 }}>
            <div className={styles.metric}>
              <div className={styles.metricName}>样本数 N</div>
              <div className={styles.metricValue}>{result.n}</div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>实际算法</div>
              <div className={styles.metricValue}>
                <Tag color={result.algorithm === 'FFT' ? 'green' : 'orange'}>{result.algorithm}</Tag>
                {!isPowerOfTwo(result.n) ? <Tag>非 2 的幂，回退 DFT</Tag> : null}
              </div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>主频 bin</div>
              <div className={styles.metricValue}>k = {result.dominant.bin}</div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>主频频率</div>
              <div className={styles.metricValue}>
                {result.dominant.frequency === null ? '—' : `${fmt(result.dominant.frequency)} Hz`}
              </div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>逆变换往返误差</div>
              <div className={styles.metricValue}>{fmt(result.error)}</div>
            </div>
            {result.compareError !== null ? (
              <div className={styles.metric}>
                <div className={styles.metricName}>FFT vs DFT 最大误差</div>
                <div className={styles.metricValue}>{fmt(result.compareError)}</div>
              </div>
            ) : null}
          </div>

          <Tabs
            items={[
              {
                key: 'chart',
                label: '幅度谱',
                children: (
                  <Card className={styles.chartCard} size="small">
                    {renderChart(result.bins, result.dominant.bin)}
                    <p className={styles.hint}>红色条为主频 bin；悬停可查看具体频点与幅度。</p>
                  </Card>
                ),
              },
              {
                key: 'table',
                label: `频谱表（${result.bins.length}）`,
                children: (
                  <Table
                    size="small"
                    pagination={{ pageSize: 10 }}
                    rowKey="bin"
                    columns={columns}
                    dataSource={result.bins.slice(0, MAX_TABLE_ROWS)}
                  />
                ),
              },
              {
                key: 'inverse',
                label: `逆变换（${result.inverseAlgorithm}）`,
                  children: (
                    <Table
                      size="small"
                      pagination={{ pageSize: 10 }}
                      rowKey="n"
                      columns={[
                        { title: 'n', dataIndex: 'n', key: 'n' },
                        {
                          title: '原始 x[n]',
                          key: 'orig',
                          render: (_: unknown, record: { n: number }) => {
                            const v = result.signal[record.n];
                            return v ? <Text code>{`${fmt(v.re)}${v.im >= 0 ? '+' : ''}${fmt(v.im)}i`}</Text> : '—';
                          },
                        },
                        {
                          title: '还原 x[n]',
                          key: 'restored',
                          render: (_: unknown, record: { n: number }) => {
                            const v = result.restored[record.n];
                            return v ? <Text code>{`${fmt(v.re)}${v.im >= 0 ? '+' : ''}${fmt(v.im)}i`}</Text> : '—';
                          },
                        },
                      ]}
                      dataSource={result.restored.map((_, i) => ({ n: i }))}
                    />
                  ),
                },
              ]}
            />
        </>
      </Card>
      <p className={styles.hint}>
        正变换按 X[k]=Σx[n]·e^(−j2πkn/N) 计算；长度为 2 的幂时使用基-2 Cooley–Tukey FFT（O(N log N)），
        否则自动回退朴素 DFT（O(N²)）。逆变换基于共轭法 IDFT/IFFT。全部计算在浏览器本地完成，数据不上传。
      </p>
    </div>
  );
};

export default DftFftCalculator;
