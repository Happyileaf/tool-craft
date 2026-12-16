import { describe, expect, it } from 'vitest'
import {
  buildSampleSqliteHeader,
  parseSqliteHeader,
  SQLITE_HEADER_SIZE,
  type SqliteHeaderField,
} from './sqliteHeader'

const writeU16 = (bytes: Uint8Array, offset: number, value: number): void => {
  bytes[offset] = (value >>> 8) & 0xff
  bytes[offset + 1] = value & 0xff
}

const writeU32 = (bytes: Uint8Array, offset: number, value: number): void => {
  bytes[offset] = (value >>> 24) & 0xff
  bytes[offset + 1] = (value >>> 16) & 0xff
  bytes[offset + 2] = (value >>> 8) & 0xff
  bytes[offset + 3] = value & 0xff
}

const parseSample = (): ReturnType<typeof parseSqliteHeader> =>
  parseSqliteHeader(buildSampleSqliteHeader())

const getField = (result: ReturnType<typeof parseSqliteHeader>, key: string): SqliteHeaderField => {
  const field = result.fields.find((item) => item.key === key)
  if (!field) throw new Error(`缺少字段 ${key}`)
  return field
}

describe('parseSqliteHeader 演示头精确解析', () => {
  it('只凭 100 字节样本解析全部头部字段及正确偏移', () => {
    const bytes = buildSampleSqliteHeader()
    expect(bytes).toHaveLength(SQLITE_HEADER_SIZE)

    const result = parseSqliteHeader(bytes)
    expect(result.warnings).toEqual([])
    expect(result.magic).toBe('SQLite format 3')
    expect(result.pageSize).toBe(4096)
    expect(result.pageSizeRaw).toBe(4096)
    expect(result.writeVersion).toBe(1)
    expect(result.readVersion).toBe(1)
    expect(result.reservedSpace).toBe(0)
    expect(result.maxPayloadFraction).toBe(64)
    expect(result.minPayloadFraction).toBe(32)
    expect(result.leafPayloadFraction).toBe(32)
    expect(result.fileChangeCounter).toBe(17)
    expect(result.databasePages).toBe(128)
    expect(result.firstFreelistTrunk).toBe(2)
    expect(result.freelistPages).toBe(31)
    expect(result.schemaCookie).toBe(9)
    expect(result.schemaFormat).toBe(4)
    expect(result.defaultPageCacheSize).toBe(2000)
    expect(result.largestRootBtree).toBe(127)
    expect(result.textEncoding).toBe(1)
    expect(result.userVersion).toBe(42)
    expect(result.incrementalVacuum).toBe(1)
    expect(result.applicationId).toBe(0x53514c33)
    expect(result.applicationId).toBe(1397836851)
    expect(result.versionValidFor).toBe(17)
    expect(result.sqliteVersionNumber).toBe(3046001)

    const layout: Array<[string, number, number, number | string]> = [
      ['magic', 0, 16, 'SQLite format 3'],
      ['pageSize', 16, 2, 4096],
      ['writeVersion', 18, 1, 1],
      ['readVersion', 19, 1, 1],
      ['reservedSpace', 20, 1, 0],
      ['maxPayloadFraction', 21, 1, 64],
      ['minPayloadFraction', 22, 1, 32],
      ['leafPayloadFraction', 23, 1, 32],
      ['fileChangeCounter', 24, 4, 17],
      ['databasePages', 28, 4, 128],
      ['firstFreelistTrunk', 32, 4, 2],
      ['freelistPages', 36, 4, 31],
      ['schemaCookie', 40, 4, 9],
      ['schemaFormat', 44, 4, 4],
      ['defaultPageCacheSize', 48, 4, 2000],
      ['largestRootBtree', 52, 4, 127],
      ['textEncoding', 56, 4, 1],
      ['userVersion', 60, 4, 42],
      ['incrementalVacuum', 64, 4, 1],
      ['applicationId', 68, 4, 0x53514c33],
      ['versionValidFor', 92, 4, 17],
      ['sqliteVersionNumber', 96, 4, 3046001],
    ]
    expect(result.fields).toHaveLength(layout.length)
    for (const [key, offset, length, value] of layout) {
      expect(getField(result, key)).toMatchObject({ offset, length, value })
    }
  })

  it('解释 UTF-8 与 SQLite 版本号，并给出字段含义', () => {
    const result = parseSample()
    expect(getField(result, 'textEncoding').meaning).toContain('UTF-8')
    expect(getField(result, 'sqliteVersionNumber').meaning).toContain('3.46.1')
    expect(getField(result, 'applicationId').meaning).toContain('53514C33')
  })

  it('每次返回独立的样本副本', () => {
    const first = buildSampleSqliteHeader()
    first[16] = 0
    expect(buildSampleSqliteHeader()[16]).toBe(0x10)
  })
})

describe('parseSqliteHeader 页大小与编码边界', () => {
  it('将 pageSize 原始值 1 解释为 65536，且不告警', () => {
    const bytes = buildSampleSqliteHeader()
    writeU16(bytes, 16, 1)
    const result = parseSqliteHeader(bytes)

    expect(result.pageSizeRaw).toBe(1)
    expect(result.pageSize).toBe(65536)
    expect(getField(result, 'pageSize').value).toBe(65536)
    expect(getField(result, 'pageSize').rawValue).toBe(1)
    expect(getField(result, 'pageSize').meaning).toContain('65536')
    expect(result.warnings).toEqual([])
  })

  it.each([512, 1024, 2048, 4096, 8192, 16384, 32768])('接受合法 2 次幂页大小 %i', (pageSize) => {
    const bytes = buildSampleSqliteHeader()
    writeU16(bytes, 16, pageSize)
    const result = parseSqliteHeader(bytes)
    expect(result.pageSize).toBe(pageSize)
    expect(result.warnings).toEqual([])
  })

  it.each([2, 256, 1000, 4095, 32767, 65535])(
    '对非法 pageSize=%i 返回告警但保留解析结果',
    (pageSize) => {
      const bytes = buildSampleSqliteHeader()
      writeU16(bytes, 16, pageSize)
      const result = parseSqliteHeader(bytes)

      expect(result.pageSizeRaw).toBe(pageSize)
      expect(result.pageSize).toBe(pageSize)
      expect(result.userVersion).toBe(42)
      expect(result.warnings).toHaveLength(1)
      expect(result.warnings[0]).toContain('pageSize')
      expect(result.warnings[0]).toContain(String(pageSize))
    },
  )

  it.each([
    [2, 'UTF-16le'],
    [3, 'UTF-16be'],
  ])('识别 textEncoding=%i 为 %s', (encoding, label) => {
    const bytes = buildSampleSqliteHeader()
    writeU32(bytes, 56, encoding)
    const result = parseSqliteHeader(bytes)
    expect(result.textEncoding).toBe(encoding)
    expect(getField(result, 'textEncoding').meaning).toContain(label)
    expect(result.warnings).toEqual([])
  })

  it.each([0, 4, 0xffffffff])('对异常 textEncoding=%i 返回告警', (encoding) => {
    const bytes = buildSampleSqliteHeader()
    writeU32(bytes, 56, encoding)
    const result = parseSqliteHeader(bytes)
    expect(result.textEncoding).toBe(encoding)
    expect(result.warnings.some((warning) => warning.includes('textEncoding'))).toBe(true)
  })
})

describe('parseSqliteHeader schemaFormat 与整数处理', () => {
  it.each([0, 1, 2, 3, 4])('不将已知 schemaFormat=%i 视为异常', (format) => {
    const bytes = buildSampleSqliteHeader()
    writeU32(bytes, 44, format)
    expect(parseSqliteHeader(bytes).warnings).toEqual([])
  })

  it.each([5, 0xffffffff])('对异常 schemaFormat=%i 返回告警', (format) => {
    const bytes = buildSampleSqliteHeader()
    writeU32(bytes, 44, format)
    const result = parseSqliteHeader(bytes)
    expect(result.schemaFormat).toBe(format)
    expect(result.warnings.some((warning) => warning.includes('schemaFormat'))).toBe(true)
  })

  it('按无符号 32 位读取计数，并按有符号 32 位读取默认缓存大小', () => {
    const bytes = buildSampleSqliteHeader()
    writeU32(bytes, 24, 0xffffffff)
    writeU32(bytes, 28, 0xfffffffe)
    writeU32(bytes, 60, 0xffffffff)
    writeU32(bytes, 68, 0xffffffff)
    writeU32(bytes, 48, 0xfffffc00) // -1024
    const result = parseSqliteHeader(bytes)

    expect(result.fileChangeCounter).toBe(4294967295)
    expect(result.databasePages).toBe(4294967294)
    expect(result.userVersion).toBe(4294967295)
    expect(result.applicationId).toBe(4294967295)
    expect(result.defaultPageCacheSize).toBe(-1024)
    expect(getField(result, 'defaultPageCacheSize').meaning).toContain('1024 KiB')
  })

  it('忽略 100 字节之后的内容，不要求输入是完整数据库', () => {
    const bytes = new Uint8Array(106)
    bytes.set(buildSampleSqliteHeader(), 0)
    bytes.set([1, 2, 3, 4, 5, 6], 100)
    expect(parseSqliteHeader(bytes).sqliteVersionNumber).toBe(3046001)
  })
})

describe('parseSqliteHeader 致命错误', () => {
  it.each([0, 1, 15, 16, 99])('拒绝不足 100 字节的输入（长度 %i）', (length) => {
    const bytes = buildSampleSqliteHeader().slice(0, length)
    expect(() => parseSqliteHeader(bytes)).toThrow('至少需要 100 字节')
    expect(() => parseSqliteHeader(bytes)).toThrow(`当前仅读取到 ${length} 字节`)
  })

  it('拒绝错误 magic，即使长度达到 100 字节', () => {
    const bytes = buildSampleSqliteHeader()
    bytes[0] = 0x00
    expect(() => parseSqliteHeader(bytes)).toThrow('magic 不匹配')
    expect(() => parseSqliteHeader(bytes)).toThrow('SQLite format 3')
  })

  it('要求 magic 的结尾 NUL 也必须正确', () => {
    const bytes = buildSampleSqliteHeader()
    bytes[15] = 0x20
    expect(() => parseSqliteHeader(bytes)).toThrow('magic 不匹配')
  })
})
