'use client';

import React from 'react';
import {
  Alert,
  Card,
  Input,
  InputNumber,
  Radio,
  Select,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ToolComponentProps } from '../loaders';
import {
  encodeByte,
  frameTiming,
  parseBitStream,
  parseFrame,
  parseFrames,
  parseHexBytes,
  toHex,
  type AnnotatedBit,
  type LogicBit,
  type ParityMode,
  type StopBits,
  type UartConfig,
} from './utils/uart';
import {
  BAUD_RATE_PRESETS,
  DATA_BITS_OPTIONS,
  DEFAULT_CONFIG,
  DEFAULT_HEX,
  DEFAULT_TEXT,
  PARITY_OPTIONS,
  STOP_BITS_OPTIONS,
  WAVEFORM,
  type InputMode,
} from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/** 数字紧凑展示 */
function fmt(value: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  return Number(value.toPrecision(6)).toString();
}

/** 单个位的语义配色 */
function roleColor(role: AnnotatedBit['role']): string {
  switch (role) {
    case 'start':
      return 'red';
    case 'parity':
      return 'purple';
    case 'stop':
      return 'green';
    default:
      return 'blue';
  }
}

/** 位时序波形（阶梯线 + 中点采样点 + 位标注） */
function Waveform({ bits }: { bits: AnnotatedBit[] }): React.ReactNode {
  const { bitWidth, height, highY, lowY, paddingLeft, sampleRadius } = WAVEFORM;
  const width = paddingLeft * 2 + bits.length * bitWidth;
  const yFor = (level: LogicBit): number => (level === 1 ? highY : lowY);

  const pathParts: string[] = [];
  bits.forEach((bit, i) => {
    const x0 = paddingLeft + i * bitWidth;
    const x1 = x0 + bitWidth;
    const y = yFor(bit.level);
    if (i === 0) {
      pathParts.push(`M ${x0} ${y}`);
    } else {
      const prevY = yFor(bits[i - 1]?.level ?? bit.level);
      pathParts.push(`L ${x0} ${prevY} L ${x0} ${y}`);
    }
    pathParts.push(`L ${x1} ${y}`);
  });

  return (
    <div className={styles.waveformScroll}>
      <svg className={styles.waveform} width={width} height={height} role="img" aria-label="UART 位时序波形">
        <path className={styles.waveLine} d={pathParts.join(' ')} />
        {bits.map((bit, i) => {
          const cx = paddingLeft + i * bitWidth + bitWidth / 2;
          const cy = yFor(bit.level);
          const label =
            bit.role === 'data' ? `D${bit.index}` : bit.role === 'start' ? 'START' : bit.role.toUpperCase();
          return (
            <g key={i}>
              <circle className={styles.samplePoint} cx={cx} cy={cy} r={sampleRadius} />
              <text className={styles.bitLabel} x={cx} y={height - 22}>
                {bit.level}
              </text>
              <text className={styles.roleLabel} x={cx} y={height - 8}>
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** 位流 token（带语义配色） */
function BitTokens({ bits }: { bits: AnnotatedBit[] }): React.ReactNode {
  return (
    <span>
      {bits.map((bit, i) => (
        <span
          key={i}
          className={`${styles.bitToken} ${bit.level === 1 ? styles.bitOne : styles.bitZero}`}
          title={bit.role === 'data' ? `数据位 D${bit.index}` : bit.role}
        >
          {bit.level}
        </span>
      ))}
    </span>
  );
}

/**
 * UART 串行帧编解码与波特率时序计算器
 *
 * 纯浏览器本地完成 UART 字符帧构造、位时序/吞吐量计算与线上位流解析，
 * 含 parity/framing 错误检测与可横向滚动的位时序波形，不发起网络请求。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认输入文本
 * @returns UART 编解码交互界面
 */
const UartFrameCodec: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [mode, setMode] = React.useState<'encode' | 'parse'>('encode');
  const [dataBits, setDataBits] = React.useState<number>(DEFAULT_CONFIG.dataBits);
  const [parity, setParity] = React.useState<ParityMode>(DEFAULT_CONFIG.parity);
  const [stopBits, setStopBits] = React.useState<StopBits>(DEFAULT_CONFIG.stopBits);
  const [baudRate, setBaudRate] = React.useState<number>(DEFAULT_CONFIG.baudRate);
  const [inputMode, setInputMode] = React.useState<InputMode>('text');
  const [textInput, setTextInput] = React.useState<string>(defaultInput || DEFAULT_TEXT);
  const [hexInput, setHexInput] = React.useState<string>(DEFAULT_HEX);
  const [bitStreamInput, setBitStreamInput] = React.useState<string>(
    '0 1 0 1 0 1 0 1 0 1',
  );

  const config: UartConfig = { dataBits, parity, stopBits, baudRate };

  const timing = React.useMemo(() => {
    try {
      return { value: frameTiming(config), error: null as string | null };
    } catch (caught) {
      return { value: null, error: caught instanceof Error ? caught.message : '参数错误' };
    }
  }, [dataBits, parity, stopBits, baudRate]);

  /** 构造方向：把输入归一为字节数组 */
  const encodeModel = React.useMemo(() => {
    try {
      let bytes: number[];
      if (inputMode === 'hex') {
        bytes = parseHexBytes(hexInput);
      } else {
        // UTF-8 编码文本
        bytes = Array.from(new TextEncoder().encode(textInput));
      }
      if (bytes.length === 0) {
        throw new Error('输入为空，无字节可编码');
      }
      const frames = bytes.map((value) => ({ value, bits: encodeByte(value, config) }));
      return { frames, error: null as string | null };
    } catch (caught) {
      return { frames: [], error: caught instanceof Error ? caught.message : '编码失败' };
    }
  }, [inputMode, hexInput, textInput, config]);

  /** 解析方向：位流 → 多帧 */
  const parseModel = React.useMemo(() => {
    try {
      const levels = parseBitStream(bitStreamInput);
      const { frames, trailingBits } = parseFrames(levels, config);
      if (frames.length === 0) {
        throw new Error('位流不足一帧，无法解析');
      }
      return { frames, trailingBits, error: null as string | null };
    } catch (caught) {
      return {
        frames: [],
        trailingBits: 0,
        error: caught instanceof Error ? caught.message : '解析失败',
      };
    }
  }, [bitStreamInput, config]);

  const stopBitsUnusual = stopBits === 1.5 && dataBits !== 5;

  return (
    <div className={styles.container}>
      <Card title="UART 串行帧编解码与波特率时序计算器">
        <Radio.Group
          value={mode}
          onChange={(event) => setMode(event.target.value)}
          optionType="button"
          buttonStyle="solid"
          style={{ marginBottom: 16 }}
          options={[
            { label: '构造帧（字节 → 位流）', value: 'encode' },
            { label: '解析帧（位流 → 字节）', value: 'parse' },
          ]}
        />

        <div className={styles.inlineField}>
          <span className={styles.label}>数据位</span>
          <Select
            style={{ width: 80 }}
            value={dataBits}
            onChange={setDataBits}
            options={DATA_BITS_OPTIONS.map((n) => ({ value: n, label: `${n}` }))}
          />
        </div>
        <div className={styles.inlineField}>
          <span className={styles.label}>校验位</span>
          <Select
            style={{ width: 150 }}
            value={parity}
            onChange={setParity}
            options={PARITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        </div>
        <div className={styles.inlineField}>
          <span className={styles.label}>停止位</span>
          <Select
            style={{ width: 90 }}
            value={stopBits}
            onChange={(v) => setStopBits(v as StopBits)}
            options={STOP_BITS_OPTIONS.map((n) => ({ value: n, label: `${n}` }))}
          />
        </div>
        <div className={styles.inlineField}>
          <span className={styles.label}>波特率 (bit/s)</span>
          <Select
            style={{ width: 130 }}
            value={BAUD_RATE_PRESETS.includes(baudRate) ? baudRate : 'custom'}
            onChange={(v) => {
              if (v !== 'custom') setBaudRate(v as number);
            }}
            options={[
              ...BAUD_RATE_PRESETS.map((n) => ({ value: n, label: `${n}` })),
              { value: 'custom', label: '自定义' },
            ]}
          />
          <InputNumber
            min={1}
            value={baudRate}
            onChange={(v) => setBaudRate(Number(v) || 1)}
          />
        </div>

        {stopBitsUnusual ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="1.5 停止位标准上仅配合 5 数据位使用，当前组合仍按位计算但非常规配置"
          />
        ) : null}

        {timing.error ? (
          <Alert type="error" showIcon message={timing.error} />
        ) : timing.value ? (
          <div className={styles.metricRow}>
            <div className={styles.metric}>
              <div className={styles.metricName}>每比特时长</div>
              <div className={styles.metricValue}>{fmt(timing.value.bitTimeUs)} µs</div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>帧位数</div>
              <div className={styles.metricValue}>{fmt(timing.value.frameBits)} bit</div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>整帧时长</div>
              <div className={styles.metricValue}>{fmt(timing.value.frameTimeUs)} µs</div>
            </div>
            <div className={styles.metric}>
              <div className={styles.metricName}>最大吞吐量</div>
              <div className={styles.metricValue}>{fmt(timing.value.throughputBytesPerSec)} B/s</div>
            </div>
          </div>
        ) : null}
      </Card>

      {mode === 'encode' ? (
        <Card title="构造帧">
          <Radio.Group
            value={inputMode}
            onChange={(event) => setInputMode(event.target.value)}
            optionType="button"
            buttonStyle="solid"
            style={{ marginBottom: 12 }}
            options={[
              { label: '文本（UTF-8）', value: 'text' },
              { label: '十六进制', value: 'hex' },
            ]}
          />
          <div className={styles.formColumn}>
            <span className={styles.label}>
              {inputMode === 'text' ? '输入文本（按 UTF-8 逐字节编码）' : '输入字节（如 55 A5）'}
            </span>
            {inputMode === 'text' ? (
              <Input.TextArea
                className={styles.inputArea}
                value={textInput}
                onChange={(event) => setTextInput(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            ) : (
              <Input.TextArea
                className={styles.inputArea}
                value={hexInput}
                onChange={(event) => setHexInput(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            )}
          </div>

          {encodeModel.error ? (
            <Alert type="error" showIcon message={encodeModel.error} />
          ) : (
            encodeModel.frames.map((frame, idx) => (
              <div key={idx} className={styles.frameBlock}>
                <div style={{ marginBottom: 8 }}>
                  <Tag color="blue">字节 {idx + 1}</Tag>
                  <Text code>0x{frame.value.toString(16).toUpperCase().padStart(2, '0')}</Text>
                  <span className={styles.label}>（十进制 {frame.value}）</span>
                </div>
                <div style={{ marginBottom: 8 }}>
                  <BitTokens bits={frame.bits} />
                </div>
                <div style={{ marginBottom: 8 }}>
                  {Array.from(new Set(frame.bits.map((b) => b.role))).map((role) => (
                    <Tag key={role} color={roleColor(role)}>
                      {role === 'data' ? `数据 ×${dataBits}（LSB-first）` : role}
                    </Tag>
                  ))}
                </div>
                <Waveform bits={frame.bits} />
              </div>
            ))
          )}
        </Card>
      ) : (
        <Card title="解析帧">
          <div className={styles.formColumn}>
            <span className={styles.label}>线上位流（仅 0/1，可含空白；须以起始位 0 开头）</span>
            <Input.TextArea
              className={styles.inputArea}
              value={bitStreamInput}
              onChange={(event) => setBitStreamInput(event.target.value)}
              autoSize={{ minRows: 2, maxRows: 5 }}
            />
          </div>
          {parseModel.error ? (
            <Alert type="error" showIcon message={parseModel.error} />
          ) : (
            <>
              <Table
                size="small"
                pagination={false}
                rowKey={(record) => `${record.value}-${record.frameBitCount}`}
                dataSource={parseModel.frames}
                columns={[
                  { title: '帧', render: (_v, _r, i) => i + 1 },
                  {
                    title: '还原字节',
                    dataIndex: 'value',
                    render: (v: number) => <Text code>0x{toHex([v])}</Text>,
                  },
                  {
                    title: '校验',
                    dataIndex: 'parityOk',
                    render: (ok: boolean) =>
                      parity === 'none' ? <Tag>无校验</Tag> : (
                        <Tag color={ok ? 'green' : 'red'}>{ok ? 'parity 正确' : 'parity 错误'}</Tag>
                      ),
                  },
                  {
                    title: '帧定界',
                    dataIndex: 'framingOk',
                    render: (ok: boolean) => (
                      <Tag color={ok ? 'green' : 'red'}>{ok ? '停止位正常' : 'framing 错误'}</Tag>
                    ),
                  },
                ]}
              />
              {parseModel.trailingBits > 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginTop: 12 }}
                  message={`末尾剩余 ${parseModel.trailingBits} 位不足一帧，已忽略`}
                />
              ) : null}
              {parseModel.frames.some((f) => !f.parityOk || !f.framingOk) ? (
                <Alert
                  type="error"
                  showIcon
                  style={{ marginTop: 12 }}
                  message="检测到 parity 或 framing 错误帧，请核对线上采样与帧参数"
                />
              ) : null}
            </>
          )}
        </Card>
      )}

      <p className={styles.hint}>
        <Tag color="blue">本地计算</Tag>
        空闲为高电平 1，起始位拉低 0，数据位 LSB-first 先发；全部位运算与时序计算均在浏览器本地完成，数据不离开本机。
      </p>
    </div>
  );
};

export default UartFrameCodec;
