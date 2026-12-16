/**
 * WAV / RIFF 字节结构只读解析。
 *
 * 仅读取 RIFF/WAVE 容器、fmt 基础字段和 data 长度，不解码音频采样。
 * 所有多字节整数均按 RIFF 的小端序解释。
 */

export interface WavFmt {
  /** 对应 chunk 列表的序号 */
  chunkIndex: number
  formatTag: number
  formatTagName: string
  channels: number
  sampleRate: number
  byteRate: number
  blockAlign: number
  bitsPerSample: number
}

export interface WavChunk {
  index: number
  /** 原始 FourCC，保留 ID 中的空格 */
  id: string
  offset: number
  declaredSize: number
  dataOffset: number
  /** 文件中实际存在的载荷字节数，不会超过声明大小 */
  availableSize: number
  /** 按声明大小计算的载荷结束偏移（不含 pad） */
  dataEnd: number
  declaredPadding: 0 | 1
  availablePadding: 0 | 1
  /** 奇数长度 chunk 的对齐字节偏移；偶数长度为 null */
  paddingOffset: number | null
  paddingByte: number | null
  /** 载荷是否在物理文件中截断 */
  truncated: boolean
  /** 载荷完整，但奇数长度所需的 pad 字节缺失 */
  paddingTruncated: boolean
  /** 数据或 pad 是否越过 RIFF 声明的结束位置 */
  outsideRiff: boolean
  warnings: string[]
}

export interface ParseWavResult {
  fileSize: number
  riffSize: number | null
  /** RIFF 声明的结束偏移，即 8 + riffSize */
  riffEnd: number | null
  chunks: WavChunk[]
  /** 第一个可读取至少 16 字节基础字段的 fmt */
  fmt: WavFmt | null
  /** 第一个 data chunk，包含可能被截断的 data */
  data: WavChunk | null
  /** 按 data 声明大小计算的秒数；byteRate 无效或无 data 时为 null */
  duration: number | null
  errors: string[]
  warnings: string[]
}

const RIFF_HEADER_SIZE = 12
const CHUNK_HEADER_SIZE = 8

const FORMAT_TAGS: Readonly<Record<number, string>> = {
  0x0001: 'PCM',
  0x0003: 'IEEE float',
  0x0006: 'A-law',
  0x0007: 'μ-law',
  0xfffe: 'Extensible',
}

function fourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  )
}

function emptyResult(fileSize: number): ParseWavResult {
  return {
    fileSize,
    riffSize: null,
    riffEnd: null,
    chunks: [],
    fmt: null,
    data: null,
    duration: null,
    errors: [],
    warnings: [],
  }
}

function formatTagName(tag: number): string {
  return FORMAT_TAGS[tag] ?? `未知格式（0x${tag.toString(16).padStart(4, '0')}）`
}

/**
 * 解析 WAV 字节。输入不会被修改，也不依赖 ArrayBuffer 的具体偏移。
 */
export function parseWav(bytes: Uint8Array): ParseWavResult {
  const result = emptyResult(bytes.byteLength)

  if (bytes.byteLength < 8) {
    result.errors.push('文件不足 8 字节，无法读取 RIFF 头。')
    return result
  }

  const riffId = fourCC(bytes, 0)
  if (riffId === 'RIFX' || riffId === 'RF64') {
    result.errors.push(`暂不支持 ${riffId}；本工具仅支持小端 RIFF/WAVE，不支持 RIFX 或 RF64。`)
    return result
  }
  if (riffId !== 'RIFF') {
    result.errors.push(`文件标识为 ${JSON.stringify(riffId)}，不是 RIFF，无法按 WAV 解析。`)
    return result
  }
  if (bytes.byteLength < RIFF_HEADER_SIZE) {
    result.errors.push('文件不足 12 字节，无法读取完整的 RIFF/WAVE 标识。')
    return result
  }
  if (fourCC(bytes, 8) !== 'WAVE') {
    result.errors.push(`RIFF 类型为 ${JSON.stringify(fourCC(bytes, 8))}，不是 WAVE。`)
    return result
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const riffSize = view.getUint32(4, true)
  const riffEnd = 8 + riffSize
  result.riffSize = riffSize
  result.riffEnd = riffEnd

  if (riffSize < 4) {
    result.errors.push(`RIFF 声明大小为 ${riffSize} 字节，小于 WAVE 标识所需的 4 字节。`)
    return result
  }

  if (riffEnd > bytes.byteLength) {
    result.errors.push(
      `RIFF 声明结束于偏移 ${riffEnd}，但文件实际只有 ${bytes.byteLength} 字节；文件可能已截断。`,
    )
  } else if (riffEnd < bytes.byteLength) {
    result.warnings.push(
      `RIFF 声明结束于偏移 ${riffEnd}，文件末尾另有 ${bytes.byteLength - riffEnd} 字节未纳入 RIFF 大小。`,
    )
  }

  let offset = RIFF_HEADER_SIZE
  let stopped = false

  while (!stopped && offset < riffEnd && offset < bytes.byteLength) {
    if (bytes.byteLength - offset < CHUNK_HEADER_SIZE) {
      result.errors.push(
        `偏移 ${offset} 处仅剩 ${bytes.byteLength - offset} 字节，不足 8 字节 chunk 头，无法继续解析。`,
      )
      break
    }

    const index = result.chunks.length
    const id = fourCC(bytes, offset)
    const declaredSize = view.getUint32(offset + 4, true)
    const dataOffset = offset + CHUNK_HEADER_SIZE
    const dataEnd = dataOffset + declaredSize
    const declaredPadding = (declaredSize % 2) as 0 | 1
    const availableSize = Math.max(0, Math.min(declaredSize, bytes.byteLength - dataOffset))
    const truncated = availableSize < declaredSize
    const paddingOffset = declaredPadding === 1 ? dataEnd : null
    const paddingAvailable = !truncated && declaredPadding === 1 && dataEnd < bytes.byteLength
    const availablePadding = (paddingAvailable ? 1 : 0) as 0 | 1
    const paddingByte = paddingAvailable ? bytes[dataEnd]! : null
    const paddingTruncated = !truncated && declaredPadding === 1 && availablePadding === 0
    const paddedEnd = dataEnd + declaredPadding
    const outsideRiff = paddedEnd > riffEnd
    const warnings: string[] = []

    if (truncated) {
      result.errors.push(
        `chunk #${index} ${id}：声明载荷 ${declaredSize} 字节，实际仅可读取 ${availableSize} 字节，载荷已截断。`,
      )
    }
    if (paddingTruncated) {
      result.errors.push(`chunk #${index} ${id}：缺少奇数长度 chunk 后的 1 字节对齐 pad。`)
    }
    if (outsideRiff) {
      warnings.push(
        `chunk #${index} ${id} 的数据或 pad 超出 RIFF 声明范围（结束于 ${paddedEnd}，RIFF 结束于 ${riffEnd}）。`,
      )
    }
    if (paddingByte !== null && paddingByte !== 0) {
      warnings.push(
        `chunk #${index} ${id} 的对齐 pad 为 0x${paddingByte.toString(16).padStart(2, '0')}，通常应为 0。`,
      )
    }

    const chunk: WavChunk = {
      index,
      id,
      offset,
      declaredSize,
      dataOffset,
      availableSize,
      dataEnd,
      declaredPadding,
      availablePadding,
      paddingOffset,
      paddingByte,
      truncated,
      paddingTruncated,
      outsideRiff,
      warnings,
    }
    result.chunks.push(chunk)

    if (truncated || paddingTruncated) {
      stopped = true
    } else {
      offset = paddedEnd
    }
  }

  const fmtChunks = result.chunks.filter((chunk) => chunk.id === 'fmt ')
  if (fmtChunks.length === 0) {
    result.errors.push('缺少 fmt chunk，无法获得音频格式信息。')
  } else {
    for (const chunk of fmtChunks) {
      if (chunk.declaredSize < 16) {
        result.errors.push(
          `fmt chunk #${chunk.index} 仅声明 ${chunk.declaredSize} 字节；标准 fmt 基础字段至少需要 16 字节。`,
        )
      } else if (chunk.availableSize < 16) {
        result.errors.push(
          `fmt chunk #${chunk.index} 实际仅有 ${chunk.availableSize} 字节可读，无法读取完整的 16 字节基础字段。`,
        )
      }
    }

    const readableFmt = fmtChunks.find((chunk) => chunk.availableSize >= 16)
    if (readableFmt) {
      const start = readableFmt.dataOffset
      const formatTag = view.getUint16(start, true)
      result.fmt = {
        chunkIndex: readableFmt.index,
        formatTag,
        formatTagName: formatTagName(formatTag),
        channels: view.getUint16(start + 2, true),
        sampleRate: view.getUint32(start + 4, true),
        byteRate: view.getUint32(start + 8, true),
        blockAlign: view.getUint16(start + 12, true),
        bitsPerSample: view.getUint16(start + 14, true),
      }
    }

    if (fmtChunks.length > 1) {
      result.warnings.push(
        `发现 ${fmtChunks.length} 个 fmt chunk；通常只应有一个，摘要使用第一个可读取基础字段的 fmt。`,
      )
    }
  }

  const dataChunks = result.chunks.filter((chunk) => chunk.id === 'data')
  if (dataChunks.length === 0) {
    result.errors.push('缺少 data chunk。')
  } else {
    result.data = dataChunks[0] ?? null
    if (dataChunks.length > 1) {
      result.warnings.push(
        `发现 ${dataChunks.length} 个 data chunk；摘要使用第一个，本工具不合并或解码音频数据。`,
      )
    }
  }

  if (result.fmt && result.data) {
    if (result.fmt.chunkIndex > result.data.index) {
      result.warnings.push('data chunk 位于 fmt 之前，顺序异常；通常应先出现 fmt，再出现 data。')
    }
    if (result.fmt.byteRate > 0) {
      result.duration = result.data.declaredSize / result.fmt.byteRate
    } else {
      result.warnings.push('fmt 的 byteRate 为 0，无法计算时长。')
    }
  }

  return result
}

/**
 * 生成经典 44 字节 PCM WAV 头（16 bit、双声道、44.1 kHz）。
 * 该演示文件没有音频采样，因此 data 大小与时长均为 0。
 */
export function createSampleWav(): Uint8Array {
  const bytes = new Uint8Array(44)
  const view = new DataView(bytes.buffer)

  function writeAscii(offset: number, value: string): void {
    for (let i = 0; i < value.length; i += 1) {
      bytes[offset + i] = value.charCodeAt(i)
    }
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, 44100, true)
  view.setUint32(28, 176400, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  writeAscii(36, 'data')
  view.setUint32(40, 0, true)

  return bytes
}
