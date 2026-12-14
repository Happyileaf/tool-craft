'use client'

import React from 'react'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  InputNumber,
  Radio,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd'
import { ClearOutlined, CopyOutlined, ReloadOutlined } from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import type { ToolComponentProps } from '../loaders'
import {
  bytesToHex,
  computeTiming,
  decodeBitstream,
  encodeBytes,
  parseBitstream,
  parseHexInput,
  textToBytes,
  type FrameBit,
  type ParityMode,
  type UartConfig,
} from './utils/uart'
import {
  BAUD_RATE_PRESETS,
  BITSTREAM_PLACEHOLDER,
  DATA_BITS_OPTIONS,
  DEFAULT_BAUD_RATE,
  DEFAULT_BITSTREAM,
  DEFAULT_CONFIG,
  DEFAULT_HEX_INPUT,
  DEFAULT_TEXT_INPUT,
  HEX_PLACEHOLDER,
  LONG_INPUT_THRESHOLD,
  PARITY_OPTIONS,
  STOP_BITS_OPTIONS,
  TEXT_PLACEHOLDER,
  WAVEFORM_MAX_BITS,
} from './constants'
import styles from './index.module.css'

type CodecMode = 'encode' | 'decode'
type EncodeSource = 'text' | 'hex'

const ROW_HEIGHT = 64
const LABEL_WIDTH = 72
const CELL_WIDTH = 34
const WAVE_TOP = 12
const WAVE_BOTTOM = 44

const KIND_COLORS: Record<string, string> = {
  idle: '#9ca3af',
  start: '#dc2626',
  data: '#2563eb',
  parity: '#7c3aed',
  stop: '#059669',
}

function stepPath(bits: FrameBit[]): string {
  if (bits.length === 0) {
    return ''
  }
  const yOf = (level: 0 | 1): number => (level === 1 ? WAVE_TOP : WAVE_BOTTOM)
  let path = `M 0 ${yOf(bits[0]!.level)}`
  for (let index = 0; index < bits.length; index += 1) {
    const x = (index + 1) * CELL_WIDTH
    path += ` H ${x}`
    if (index + 1 < bits.length && bits[index + 1]!.level !== bits[index]!.level) {
      path += ` V ${yOf(bits[index + 1]!.level)}`
    }
  }
  return path
}

interface WaveformProps {
  bits: FrameBit[]
}

/** 纯手写内联 SVG：按位单元绘制 UART 线上电平，颜色区分起始/数据/校验/停止/空闲 */
const UartWaveform: React.FC<WaveformProps> = ({ bits }) => {
  const renderBits = bits.slice(0, WAVEFORM_MAX_BITS)
  const width = LABEL_WIDTH + renderBits.length * CELL_WIDTH
  return (
    <div className={styles.waveformScroll}>
      <svg
        width={width}
        height={ROW_HEIGHT}
        className={styles.waveformSvg}
        role="img"
        aria-label="UART 位时序波形"
      >
        <g transform={`translate(${LABEL_WIDTH}, 0)`}>
          <text x={-LABEL_WIDTH + 8} y={26} className={styles.waveLabel}>
            TX/RX
          </text>
          <line
            x1={0}
            y1={WAVE_TOP - 6}
            x2={renderBits.length * CELL_WIDTH}
            y2={WAVE_TOP - 6}
            className={styles.waveAxis}
          />
          <line
            x1={0}
            y1={WAVE_BOTTOM + 6}
            x2={renderBits.length * CELL_WIDTH}
            y2={WAVE_BOTTOM + 6}
            className={styles.waveAxis}
          />
          <path d={stepPath(renderBits)} fill="none" stroke="#2563eb" strokeWidth={2} />
          {renderBits.map((bit, index) => (
            <g key={index}>
              <line
                x1={index * CELL_WIDTH}
                y1={0}
                x2={index * CELL_WIDTH}
                y2={ROW_HEIGHT - 16}
                className={styles.waveBoundary}
              />
              <text
                x={index * CELL_WIDTH + CELL_WIDTH / 2}
                y={bit.level === 1 ? WAVE_TOP - 8 : WAVE_BOTTOM + 16}
                textAnchor="middle"
                className={styles.waveIndex}
              >
                {bit.level}
              </text>
              <text
                x={index * CELL_WIDTH + CELL_WIDTH / 2}
                y={ROW_HEIGHT - 2}
                textAnchor="middle"
                className={styles.kindTag}
                fill={KIND_COLORS[bit.kind]}
              >
                {bit.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}

/**
 * UART 串行帧编解码与波特率时序计算器，所有运算在浏览器本地完成
 */
const UartFrameCodec: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<CodecMode>('encode')
  const [source, setSource] = React.useState<EncodeSource>('text')
  const [dataBits, setDataBits] = React.useState<number>(DEFAULT_CONFIG.dataBits)
  const [parity, setParity] = React.useState<ParityMode>(DEFAULT_CONFIG.parity)
  const [stopBits, setStopBits] = React.useState<number>(DEFAULT_CONFIG.stopBits)
  const [baudRate, setBaudRate] = React.useState<number>(DEFAULT_BAUD_RATE)
  const [textInput, setTextInput] = React.useState<string>(DEFAULT_TEXT_INPUT)
  const [hexInput, setHexInput] = React.useState<string>(DEFAULT_HEX_INPUT)
  const [bitstreamInput, setBitstreamInput] = React.useState<string>(DEFAULT_BITSTREAM)

  const config: UartConfig = React.useMemo(
    () => ({ dataBits, parity, stopBits }),
    [dataBits, parity, stopBits],
  )

  const encodeResult = React.useMemo(() => {
    const byteResult =
      source === 'text'
        ? { ok: true as const, data: textToBytes(textInput) }
        : parseHexInput(hexInput)
    if (!byteResult.ok) {
      return { ok: false as const, error: byteResult.error }
    }
    if (byteResult.data.length === 0) {
      return { ok: false as const, error: '输入为空，无字节可成帧' }
    }
    const encoded = encodeBytes(byteResult.data, config)
    if (!encoded.ok) {
      return { ok: false as const, error: encoded.error }
    }
    return { ok: true as const, data: encoded.data }
  }, [source, textInput, hexInput, config])

  const decodeResult = React.useMemo(() => {
    const parsed = parseBitstream(bitstreamInput)
    if (!parsed.ok) {
      return { ok: false as const, error: parsed.error }
    }
    const decoded = decodeBitstream(parsed.data, config)
    if (!decoded.ok) {
      return { ok: false as const, error: decoded.error }
    }
    return { ok: true as const, data: decoded.data }
  }, [bitstreamInput, config])

  const timing = React.useMemo(() => computeTiming(baudRate, config), [baudRate, config])

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text)
    message.success('已复制')
  }

  const frameColumns = [
    {
      title: '帧序号',
      dataIndex: 'frameIndex',
      width: 80,
      render: (_: unknown, __: unknown, index: number) => index + 1,
    },
    {
      title: '字节',
      dataIndex: 'byte',
      width: 100,
      render: (value: number) => (
        <Space direction="vertical" size={0}>
          <Tag color="blue">0x{value.toString(16).padStart(2, '0').toUpperCase()}</Tag>
          <span className={styles.monoText}>{value}</span>
        </Space>
      ),
    },
    { title: '校验位', dataIndex: 'parityText', width: 90 },
    {
      title: '线上位流（起始→数据→校验→停止）',
      dataIndex: 'bitstream',
      render: (value: string) => <span className={styles.monoText}>{value}</span>,
    },
  ]

  const decodeColumns = [
    {
      title: '帧',
      dataIndex: 'frameIndex',
      width: 60,
      render: (_: unknown, __: unknown, index: number) => index + 1,
    },
    {
      title: '字节',
      dataIndex: 'byteText',
      width: 120,
      render: (_: unknown, record: { byte: number }) => (
        <span className={styles.monoText}>
          0x{record.byte.toString(16).padStart(2, '0').toUpperCase()} / {record.byte}
        </span>
      ),
    },
    {
      title: '校验',
      dataIndex: 'parityStatus',
      width: 110,
      render: (
        _: unknown,
        record: { parityError: boolean; parityBit: number | null; expectedParity: number | null },
      ) =>
        record.parityBit === null ? (
          <Tag>无</Tag>
        ) : record.parityError ? (
          <Tag color="red">
            错误（线上 {record.parityBit} / 期望 {record.expectedParity}）
          </Tag>
        ) : (
          <Tag color="green">正确（{record.parityBit}）</Tag>
        ),
    },
    {
      title: '停止位',
      dataIndex: 'framingError',
      width: 110,
      render: (value: boolean) =>
        value ? <Tag color="red">帧错误</Tag> : <Tag color="green">正常</Tag>,
    },
    {
      title: '数据位 D0→Dn',
      dataIndex: 'dataBitsText',
      render: (value: string) => <span className={styles.monoText}>{value}</span>,
    },
  ]

  const encodeTableData = encodeResult.ok
    ? encodeResult.data.frames.map((frame) => ({
        key: frame.byte,
        byte: frame.byte,
        parityText: frame.parityBit === null ? '无' : String(frame.parityBit),
        bitstream: frame.bitstream,
      }))
    : []

  const decodeTableData = decodeResult.ok
    ? decodeResult.data.frames.map((frame, index) => ({
        key: index,
        byte: frame.byte,
        parityError: frame.parityError,
        parityBit: frame.parityBit,
        expectedParity: frame.expectedParity,
        framingError: frame.framingError,
        dataBitsText: frame.dataBits.join(''),
      }))
    : []

  const waveformBits: FrameBit[] = encodeResult.ok
    ? encodeResult.data.allBits
    : decodeResult.ok
      ? decodeResult.data.frames.flatMap((frame) => frame.bits)
      : []
  const totalBitCount = waveformBits.length
  const truncated = totalBitCount > WAVEFORM_MAX_BITS

  return (
    <div className={styles.container}>
      <Card title="UART 串行帧编解码与波特率时序计算器">
        <div className={styles.fieldRow}>
          <div>
            <span className={styles.label}>工作模式</span>
            <Segmented
              options={[
                { label: '成帧（发送）', value: 'encode' },
                { label: '解析（接收）', value: 'decode' },
              ]}
              value={mode}
              onChange={(value) => setMode(value as CodecMode)}
            />
          </div>
          <div>
            <span className={styles.label}>数据位</span>
            <Select
              style={{ width: 100 }}
              options={DATA_BITS_OPTIONS}
              value={dataBits}
              onChange={(value) => setDataBits(value)}
            />
          </div>
          <div>
            <span className={styles.label}>校验位</span>
            <Select
              style={{ width: 180 }}
              options={PARITY_OPTIONS}
              value={parity}
              onChange={(value) => setParity(value as ParityMode)}
            />
          </div>
          <div>
            <span className={styles.label}>停止位</span>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              options={STOP_BITS_OPTIONS}
              value={stopBits}
              onChange={(event) => setStopBits(event.target.value as number)}
            />
          </div>
          <div>
            <span className={styles.label}>波特率（bit/s）</span>
            <InputNumber
              min={1}
              precision={0}
              value={baudRate}
              onChange={(value) => setBaudRate(value ?? DEFAULT_BAUD_RATE)}
              style={{ width: 140 }}
            />
            <Select
              style={{ width: 130, marginLeft: 8 }}
              placeholder="常见波特率"
              value={null}
              options={BAUD_RATE_PRESETS.map((rate) => ({ label: String(rate), value: rate }))}
              onChange={(value) => setBaudRate(value ?? DEFAULT_BAUD_RATE)}
              allowClear
            />
          </div>
        </div>
      </Card>

      {mode === 'encode' ? (
        <Card title="成帧：文本 / 十六进制 → UART 位流">
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            value={source}
            onChange={(event) => setSource(event.target.value as EncodeSource)}
            options={[
              { label: '文本输入（UTF-8 取字节）', value: 'text' },
              { label: '十六进制输入', value: 'hex' },
            ]}
          />
          <div style={{ marginTop: 12 }}>
            <Input.TextArea
              value={source === 'text' ? textInput : hexInput}
              onChange={(event) =>
                source === 'text'
                  ? setTextInput(event.target.value)
                  : setHexInput(event.target.value)
              }
              rows={4}
              className={styles.inputArea}
              placeholder={source === 'text' ? TEXT_PLACEHOLDER : HEX_PLACEHOLDER}
            />
          </div>
          <Space wrap style={{ margin: '10px 0' }}>
            <Button
              icon={<ReloadOutlined />}
              onClick={() =>
                source === 'text'
                  ? setTextInput(DEFAULT_TEXT_INPUT)
                  : setHexInput(DEFAULT_HEX_INPUT)
              }
            >
              载入示例
            </Button>
            <Button
              icon={<ClearOutlined />}
              onClick={() => (source === 'text' ? setTextInput('') : setHexInput(''))}
            >
              清空
            </Button>
          </Space>

          {!encodeResult.ok ? (
            <Alert type="error" showIcon message="无法成帧" description={encodeResult.error} />
          ) : (
            <div className={styles.resultCard}>
              <div className={styles.hexBlock}>
                <div className={styles.hexHeader}>
                  <span>
                    完整位流（{encodeResult.data.bytes.length} 字节，帧间以空格分隔，空闲为
                    1、起始为 0、LSB-first）
                  </span>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => copy(encodeResult.data.bitstream)}
                  >
                    复制
                  </Button>
                </div>
                <code className={styles.hexText}>{encodeResult.data.bitstream}</code>
              </div>
              <div className={styles.hexBlock}>
                <div className={styles.hexHeader}>
                  <span>字节十六进制</span>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => copy(bytesToHex(encodeResult.data.bytes))}
                  >
                    复制
                  </Button>
                </div>
                <code className={styles.hexText}>{bytesToHex(encodeResult.data.bytes)}</code>
              </div>
              <Table
                size="small"
                rowKey="key"
                pagination={false}
                columns={frameColumns}
                dataSource={encodeTableData}
                scroll={{ y: 320 }}
              />
            </div>
          )}
        </Card>
      ) : (
        <Card title="解析：线上位流 → 字节与错误诊断">
          <Input.TextArea
            value={bitstreamInput}
            onChange={(event) => setBitstreamInput(event.target.value)}
            rows={4}
            className={styles.inputArea}
            placeholder={BITSTREAM_PLACEHOLDER}
          />
          <Space wrap style={{ margin: '10px 0' }}>
            <Button icon={<ReloadOutlined />} onClick={() => setBitstreamInput(DEFAULT_BITSTREAM)}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={() => setBitstreamInput('')}>
              清空
            </Button>
          </Space>

          {!decodeResult.ok ? (
            <Alert type="error" showIcon message="无法解析" description={decodeResult.error} />
          ) : (
            <div className={styles.resultCard}>
              {decodeResult.data.hasError && (
                <Alert
                  type="warning"
                  showIcon
                  message="检测到校验或帧错误"
                  description="请核对波特率、校验模式与采样点；停止位采样到 0 通常意味着波特率不匹配或线路 break。"
                />
              )}
              <div className={styles.hexBlock}>
                <div className={styles.hexHeader}>
                  <span>还原十六进制（{decodeResult.data.bytes.length} 字节）</span>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => copy(decodeResult.data.hex)}
                  >
                    复制
                  </Button>
                </div>
                <code className={styles.hexText}>{decodeResult.data.hex || '（空）'}</code>
              </div>
              <Descriptions size="small" column={2} bordered>
                <Descriptions.Item label="还原文本（UTF-8）">
                  <span className={styles.monoText}>{decodeResult.data.text || '（空）'}</span>
                </Descriptions.Item>
                <Descriptions.Item label="末尾截断位">
                  {decodeResult.data.trailingBits}
                </Descriptions.Item>
              </Descriptions>
              <Table
                size="small"
                rowKey="key"
                pagination={false}
                columns={decodeColumns}
                dataSource={decodeTableData}
                scroll={{ y: 320 }}
              />
            </div>
          )}
        </Card>
      )}

      <Card title="波特率时序与吞吐量">
        {!timing.ok ? (
          <Alert type="error" showIcon message="时序计算失败" description={timing.error} />
        ) : (
          <Descriptions size="small" column={2} bordered>
            <Descriptions.Item label="单比特时长">
              {timing.data.bitTimeUs.toFixed(4)} µs（{timing.data.bitTimeSeconds.toExponential(3)}{' '}
              s）
            </Descriptions.Item>
            <Descriptions.Item label="单帧比特数">{timing.data.frameBits} 位</Descriptions.Item>
            <Descriptions.Item label="整帧传输时长">
              {timing.data.frameTimeUs.toFixed(4)} µs
            </Descriptions.Item>
            <Descriptions.Item label="最大帧率">
              {timing.data.framesPerSecond.toFixed(2)} 帧/秒
            </Descriptions.Item>
            <Descriptions.Item label="有效数据吞吐">
              {timing.data.payloadBytesPerSecond.toFixed(2)} B/s（
              {timing.data.payloadBitsPerSecond.toFixed(0)} bit/s）
            </Descriptions.Item>
            <Descriptions.Item label="当前参数">
              {dataBits}
              {parity === 'none'
                ? 'N'
                : parity === 'even'
                  ? 'E'
                  : parity === 'odd'
                    ? 'O'
                    : parity === 'mark'
                      ? 'M'
                      : 'S'}
              {stopBits} @ {baudRate}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>

      <Card title="位时序波形（每位含义与采样点标注）">
        {waveformBits.length === 0 ? (
          <Alert type="info" showIcon message="暂无数据" description="请检查输入与帧参数" />
        ) : (
          <>
            {truncated && (
              <Alert
                style={{ marginBottom: 12 }}
                type="info"
                showIcon
                message={`共 ${totalBitCount} 个位单元，波形仅渲染前 ${WAVEFORM_MAX_BITS} 位（超过 ${LONG_INPUT_THRESHOLD} 字节的输入仍完整参与编解码）`}
              />
            )}
            <UartWaveform bits={waveformBits} />
          </>
        )}
      </Card>

      <Alert
        type="info"
        showIcon
        message="UART 帧约定"
        description={
          <div className={styles.hint}>
            <p>
              线路空闲保持高电平 1；一帧以一个低电平起始位 0 开始，随后按
              LSB-first（最低位在先）发送数据位， 可选校验位，最后以高电平停止位 1 结束并回到空闲。
            </p>
            <p>
              偶校验使数据位与校验位中 1 的总数为偶数，奇校验为奇数；Mark 校验位恒为 1、Space 恒为
              0。 1.5 停止位占 1.5 个比特时钟（波形中以一个标注单元呈现，时长在时序表中计算）。
            </p>
            <p>本工具全部成帧、解析与时序计算均在本机浏览器主线程完成，不上传任何数据。</p>
          </div>
        }
      />
    </div>
  )
}

export default UartFrameCodec
