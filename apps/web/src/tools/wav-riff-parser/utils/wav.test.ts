import { describe, expect, it } from 'vitest'
import { createSampleWav, parseWav } from './wav'

interface ChunkOptions {
  declaredSize?: number
  includePadding?: boolean
  padByte?: number
}

function u16(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff]
}

function u32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]
}

function ascii(value: string): number[] {
  return [...value].map((character) => character.charCodeAt(0))
}

function fmtPayload(
  overrides: Partial<
    Record<'tag' | 'channels' | 'sampleRate' | 'byteRate' | 'blockAlign' | 'bits', number>
  > = {},
): number[] {
  const values = {
    tag: 1,
    channels: 1,
    sampleRate: 8000,
    byteRate: 16000,
    blockAlign: 2,
    bits: 16,
    ...overrides,
  }
  return [
    ...u16(values.tag),
    ...u16(values.channels),
    ...u32(values.sampleRate),
    ...u32(values.byteRate),
    ...u16(values.blockAlign),
    ...u16(values.bits),
  ]
}

function rawChunk(id: string, payload: number[], options: ChunkOptions = {}): number[] {
  const declaredSize = options.declaredSize ?? payload.length
  const needsPadding = declaredSize % 2 === 1 && options.includePadding !== false
  return [
    ...ascii(id),
    ...u32(declaredSize),
    ...payload,
    ...(needsPadding ? [options.padByte ?? 0] : []),
  ]
}

function wavWith(chunks: number[], riffSizeOverride?: number): Uint8Array {
  const riffSize = riffSizeOverride ?? 4 + chunks.length
  return Uint8Array.from([...ascii('RIFF'), ...u32(riffSize), ...ascii('WAVE'), ...chunks])
}

function validPcmChunks(data = [1, 2, 3, 4]): number[] {
  return [...rawChunk('fmt ', fmtPayload()), ...rawChunk('data', data)]
}

describe('parseWav 合法结构', () => {
  it('解析 PCM 字段、时长以及 fmt/data 的准确偏移', () => {
    const result = parseWav(wavWith(validPcmChunks()))

    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.fileSize).toBe(48)
    expect(result.riffSize).toBe(40)
    expect(result.riffEnd).toBe(48)
    expect(result.chunks).toHaveLength(2)
    expect(result.fmt).toMatchObject({
      chunkIndex: 0,
      formatTag: 1,
      formatTagName: 'PCM',
      channels: 1,
      sampleRate: 8000,
      byteRate: 16000,
      blockAlign: 2,
      bitsPerSample: 16,
    })
    expect(result.chunks[0]).toMatchObject({
      id: 'fmt ',
      offset: 12,
      declaredSize: 16,
      dataOffset: 20,
      availableSize: 16,
      dataEnd: 36,
    })
    expect(result.chunks[1]).toMatchObject({
      id: 'data',
      offset: 36,
      declaredSize: 4,
      dataOffset: 44,
      availableSize: 4,
      dataEnd: 48,
      truncated: false,
    })
    expect(result.data?.dataOffset).toBe(44)
    expect(result.duration).toBe(4 / 16000)
  })

  it('为奇数大小的 JUNK 记录 pad，并让后续 chunk 从对齐后的偏移开始', () => {
    const chunks = [
      ...rawChunk(
        'fmt ',
        fmtPayload({ sampleRate: 44100, byteRate: 176400, channels: 2, blockAlign: 4 }),
      ),
      ...rawChunk('JUNK', [0xaa, 0xbb, 0xcc]),
      ...rawChunk('data', [1, 2, 3, 4, 5]),
    ]
    const result = parseWav(wavWith(chunks))
    const junk = result.chunks[1]!
    const data = result.chunks[2]!

    expect(result.errors).toEqual([])
    expect(junk).toMatchObject({
      offset: 36,
      declaredSize: 3,
      dataOffset: 44,
      dataEnd: 47,
      declaredPadding: 1,
      availablePadding: 1,
      paddingOffset: 47,
      paddingByte: 0,
    })
    expect(data.offset).toBe(48)
    expect(data.dataOffset).toBe(56)
    expect(data.declaredSize).toBe(5)
    expect(data.paddingOffset).toBe(61)
    expect(result.fileSize).toBe(62)
    expect(result.duration).toBe(5 / 176400)
  })

  it('保留并跳过 LIST 等其他 chunk，不深入解码其内容', () => {
    const listPayload = [...ascii('INFO'), ...ascii('INAM'), ...u32(3), ...ascii('abc')]
    const result = parseWav(
      wavWith([
        ...rawChunk('LIST', listPayload),
        ...rawChunk('fmt ', fmtPayload()),
        ...rawChunk('data', [9, 8]),
      ]),
    )

    expect(result.errors).toEqual([])
    expect(result.chunks.map((chunk) => chunk.id)).toEqual(['LIST', 'fmt ', 'data'])
    expect(result.chunks[0]).toMatchObject({
      offset: 12,
      declaredSize: listPayload.length,
      availableSize: listPayload.length,
    })
    expect(result.fmt?.chunkIndex).toBe(1)
    expect(result.data?.index).toBe(2)
  })

  it.each([
    [3, 'IEEE float'],
    [6, 'A-law'],
    [7, 'μ-law'],
    [0xfffe, 'Extensible'],
  ])('识别 formatTag %s 为 %s', (tag, label) => {
    const result = parseWav(
      wavWith([...rawChunk('fmt ', fmtPayload({ tag })), ...rawChunk('data', [])]),
    )
    expect(result.fmt?.formatTag).toBe(tag)
    expect(result.fmt?.formatTagName).toBe(label)
  })
})

describe('parseWav 损坏结构与诊断', () => {
  it('拒绝非 RIFF、非 WAVE 以及 RIFX/RF64', () => {
    const notRiff = createSampleWav()
    notRiff[0] = 'O'.charCodeAt(0)
    expect(parseWav(notRiff).errors[0]).toContain('不是 RIFF')

    const notWave = createSampleWav()
    notWave[8] = 'A'.charCodeAt(0)
    expect(parseWav(notWave).errors[0]).toContain('不是 WAVE')

    for (const id of ['RIFX', 'RF64']) {
      const unsupported = createSampleWav()
      ascii(id).forEach((byte, index) => {
        unsupported[index] = byte
      })
      const result = parseWav(unsupported)
      expect(result.errors[0]).toContain(`暂不支持 ${id}`)
      expect(result.chunks).toEqual([])
    }
  })

  it('报告声明 data 大小与实际可读大小不一致，并停止顺序扫描', () => {
    const actualData = [1, 2, 3, 4]
    const result = parseWav(
      wavWith([
        ...rawChunk('fmt ', fmtPayload()),
        ...rawChunk('data', actualData, { declaredSize: 100 }),
        ...rawChunk('JUNK', [1]),
      ]),
    )
    const data = result.chunks[1]!

    expect(data).toMatchObject({
      declaredSize: 100,
      // 文件中 dataOffset 之后的 4 字节 data 与完整 JUNK 都仍可物理读取。
      availableSize: 14,
      truncated: true,
    })
    expect(result.chunks).toHaveLength(2)
    expect(result.errors.some((error) => error.includes('data') && error.includes('已截断'))).toBe(
      true,
    )
  })

  it('报告奇数 chunk 缺失的 pad 字节', () => {
    const result = parseWav(
      wavWith([
        ...rawChunk('fmt ', fmtPayload()),
        ...rawChunk('JUNK', [1, 2, 3], { includePadding: false }),
      ]),
    )
    const junk = result.chunks[1]!

    expect(junk.truncated).toBe(false)
    expect(junk.paddingTruncated).toBe(true)
    expect(junk.availablePadding).toBe(0)
    expect(result.errors.some((error) => error.includes('对齐 pad'))).toBe(true)
  })

  it('fmt 少于 16 字节时明确报错，且不伪造格式字段', () => {
    const result = parseWav(
      wavWith([
        ...rawChunk('fmt ', fmtPayload().slice(0, 8), { declaredSize: 8 }),
        ...rawChunk('data', [1, 2]),
      ]),
    )

    expect(result.fmt).toBeNull()
    expect(
      result.errors.some((error) => error.includes('fmt') && error.includes('至少需要 16 字节')),
    ).toBe(true)
    expect(result.data?.declaredSize).toBe(2)
  })

  it('缺少 data 时报告错误，但保留已解析的 fmt', () => {
    const result = parseWav(wavWith([...rawChunk('fmt ', fmtPayload())]))

    expect(result.fmt?.formatTag).toBe(1)
    expect(result.data).toBeNull()
    expect(result.duration).toBeNull()
    expect(result.errors).toContain('缺少 data chunk。')
  })

  it('RIFF 声明长度超过实际文件时给出截断错误', () => {
    const complete = wavWith(validPcmChunks())
    const result = parseWav(complete.slice(0, complete.length - 2))

    expect(result.riffEnd).toBe(48)
    expect(result.fileSize).toBe(46)
    expect(result.chunks[1]?.availableSize).toBe(2)
    expect(result.chunks[1]?.truncated).toBe(true)
    expect(result.errors.some((error) => error.includes('RIFF') && error.includes('截断'))).toBe(
      true,
    )
  })

  it('chunk 头不足 8 字节时报告残余字节数', () => {
    const complete = wavWith([...rawChunk('fmt ', fmtPayload())])
    const withPartialHeader = new Uint8Array(complete.length + 4)
    withPartialHeader.set(complete)
    withPartialHeader.set(ascii('JUNK'), complete.length)
    new DataView(withPartialHeader.buffer).setUint32(4, withPartialHeader.length - 8, true)

    const result = parseWav(withPartialHeader)
    expect(result.chunks).toHaveLength(1)
    expect(
      result.errors.some(
        (error) => error.includes('仅剩 4 字节') && error.includes('不足 8 字节 chunk 头'),
      ),
    ).toBe(true)
  })

  it('重复 fmt/data 和 data 位于 fmt 之前时给出明确警告', () => {
    const result = parseWav(
      wavWith([
        ...rawChunk('data', [1, 2]),
        ...rawChunk('fmt ', fmtPayload()),
        ...rawChunk('fmt ', fmtPayload({ sampleRate: 16000, byteRate: 32000 })),
        ...rawChunk('data', [3, 4]),
      ]),
    )

    expect(result.fmt?.sampleRate).toBe(8000)
    expect(result.warnings.some((warning) => warning.includes('2 个 fmt'))).toBe(true)
    expect(result.warnings.some((warning) => warning.includes('2 个 data'))).toBe(true)
    expect(result.warnings.some((warning) => warning.includes('data chunk 位于 fmt 之前'))).toBe(
      true,
    )
  })

  it('非零 pad 和超出 RIFF 声明范围的 chunk 可被诊断', () => {
    const result = parseWav(
      wavWith([...rawChunk('fmt ', fmtPayload()), ...rawChunk('JUNK', [1], { padByte: 0xff })]),
    )
    expect(result.chunks[1]?.paddingByte).toBe(0xff)
    expect(result.chunks[1]?.warnings.some((warning) => warning.includes('pad'))).toBe(true)

    const complete = wavWith(validPcmChunks())
    const riffTooSmallBytes = complete.slice()
    new DataView(riffTooSmallBytes.buffer).setUint32(4, 36, true)
    const riffTooSmall = parseWav(riffTooSmallBytes)
    expect(riffTooSmall.chunks[1]?.outsideRiff).toBe(true)
    expect(riffTooSmall.chunks[1]?.warnings.some((warning) => warning.includes('超出 RIFF'))).toBe(
      true,
    )
  })
})

describe('createSampleWav', () => {
  it('生成可完整解析的 44 字节 PCM 头，data 与时长为 0', () => {
    const sample = createSampleWav()
    const result = parseWav(sample)

    expect(sample).toHaveLength(44)
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.fmt).toMatchObject({
      formatTag: 1,
      channels: 2,
      sampleRate: 44100,
      byteRate: 176400,
      blockAlign: 4,
      bitsPerSample: 16,
    })
    expect(result.chunks.map((chunk) => chunk.id)).toEqual(['fmt ', 'data'])
    expect(result.data).toMatchObject({ offset: 36, dataOffset: 44, declaredSize: 0 })
    expect(result.duration).toBe(0)
  })
})
