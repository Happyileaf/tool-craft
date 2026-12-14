/** UART 串行帧编解码工具的常量、选项与样例 */

import type { ParityMode, UartConfig } from './utils/uart'

/** 默认串口参数：经典 8N1 */
export const DEFAULT_CONFIG: UartConfig = {
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
}

/** 默认波特率（bit/s） */
export const DEFAULT_BAUD_RATE = 9600

/** 常见波特率预设，自定义波特率可直接输入数值 */
export const BAUD_RATE_PRESETS = [
  300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600,
]

/** 可选数据位宽度（5–9 位） */
export const DATA_BITS_OPTIONS: Array<{ label: string; value: number }> = [5, 6, 7, 8, 9].map(
  (bits) => ({ label: `${bits} 位`, value: bits }),
)

/** 校验位选项 */
export const PARITY_OPTIONS: Array<{ label: string; value: ParityMode }> = [
  { label: '无校验 None', value: 'none' },
  { label: '偶校验 Even', value: 'even' },
  { label: '奇校验 Odd', value: 'odd' },
  { label: 'Mark（校验位恒 1）', value: 'mark' },
  { label: 'Space（校验位恒 0）', value: 'space' },
]

/** 停止位选项（1.5 位按 1.5 个比特时长处理，位流中占 1 个显式位单元） */
export const STOP_BITS_OPTIONS: Array<{ label: string; value: number }> = [
  { label: '1 位', value: 1 },
  { label: '1.5 位', value: 1.5 },
  { label: '2 位', value: 2 },
]

/** 编码输入示例（8N1 下对应 "U" 与 0x0A） */
export const DEFAULT_TEXT_INPUT = 'U\n'

/** 编码模式十六进制输入示例 */
export const DEFAULT_HEX_INPUT = '55 0A'

/** 解码位流示例（8N1，"A" = 0x41 的线上位流，起始位在前、LSB-first） */
export const DEFAULT_BITSTREAM = '0 10000010 1'

/** 波形渲染的最大位单元数，超出仅绘制前若干位 */
export const WAVEFORM_MAX_BITS = 80

/** 超长输入提示阈值（字节），函数仍完整计算，仅限制波形渲染 */
export const LONG_INPUT_THRESHOLD = 256

/** 文本输入提示 */
export const TEXT_PLACEHOLDER = '输入待发送的文本内容，将按 UTF-8 取字节后逐字节成帧'

/** 十六进制输入提示 */
export const HEX_PLACEHOLDER = '输入十六进制字节（如 55 0A），可含空格、0x 前缀或换行'

/** 位流输入提示 */
export const BITSTREAM_PLACEHOLDER =
  '粘贴逻辑分析仪采集的线上位流（0/1，空格分隔）；空闲为 1，下降沿后的 0 为起始位'
