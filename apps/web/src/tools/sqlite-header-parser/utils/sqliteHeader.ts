/**
 * SQLite database header（前 100 字节）解析纯函数。
 *
 * 所有多字节整数均为大端序。本模块不读取也不解释 B-tree、表、索引或记录，
 * 不根据 databasePages 核对实际文件长度，因此不能用于验证整库完整性。
 */

export const SQLITE_HEADER_SIZE = 100
export const SQLITE_MAGIC = 'SQLite format 3'

const MAGIC_BYTES = [
  0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
]

export type SqliteHeaderFieldGroup = 'basic' | 'schema' | 'version'

export interface SqliteHeaderField {
  /** 稳定的字段键名 */
  key: string
  /** 中文字段名 */
  label: string
  group: SqliteHeaderFieldGroup
  /** 字段起始字节偏移（从 0 开始） */
  offset: number
  /** 字段占用字节数 */
  length: number
  /** 解析后的值；pageSize 已将原始值 1 解释为 65536 */
  value: number | string
  /** 与展示值不同的原始值，例如 pageSize=1 或带结尾 NUL 的 magic */
  rawValue?: number | string
  /** 原值的中文含义或补充说明 */
  meaning: string
}

export interface SqliteHeaderResult {
  magic: string
  /** 实际页大小；原始字段值为 1 时为 65536 */
  pageSize: number
  /** offset 16 处的原始页大小字段 */
  pageSizeRaw: number
  writeVersion: number
  readVersion: number
  reservedSpace: number
  maxPayloadFraction: number
  minPayloadFraction: number
  leafPayloadFraction: number
  fileChangeCounter: number
  databasePages: number
  firstFreelistTrunk: number
  freelistPages: number
  schemaCookie: number
  schemaFormat: number
  defaultPageCacheSize: number
  largestRootBtree: number
  textEncoding: number
  userVersion: number
  incrementalVacuum: number
  applicationId: number
  versionValidFor: number
  sqliteVersionNumber: number
  fields: SqliteHeaderField[]
  warnings: string[]
}

const readU16 = (bytes: Uint8Array, offset: number): number =>
  bytes[offset]! * 0x100 + bytes[offset + 1]!

const readU32 = (bytes: Uint8Array, offset: number): number =>
  (bytes[offset]! * 0x1000000 +
    bytes[offset + 1]! * 0x10000 +
    bytes[offset + 2]! * 0x100 +
    bytes[offset + 3]!) >>>
  0

const readI32 = (bytes: Uint8Array, offset: number): number => {
  const unsigned = readU32(bytes, offset)
  return unsigned >= 0x80000000 ? unsigned - 0x100000000 : unsigned
}

const isPowerOfTwo = (value: number): boolean => (value & (value - 1)) === 0

const versionMeaning = (value: number, kind: 'write' | 'read'): string => {
  const role = kind === 'write' ? '写入' : '读取'
  if (value === 1) return `1：使用传统回滚日志（legacy）进行${role}`
  if (value === 2) return `2：使用预写式日志（WAL）进行${role}`
  return `${value}：未知的${role}版本值，标准值应为 1 或 2`
}

const encodingMeaning = (value: number): string => {
  if (value === 1) return '1：UTF-8'
  if (value === 2) return '2：UTF-16le（小端）'
  if (value === 3) return '3：UTF-16be（大端）'
  return `${value}：未知文本编码，标准有效值为 1、2、3`
}

const sqliteVersionMeaning = (value: number): string => {
  if (value === 0) return '0：尚未写入 SQLite 版本号'
  const major = Math.floor(value / 1_000_000)
  const minor = Math.floor((value % 1_000_000) / 1_000)
  const patch = value % 1_000
  return `${value}，对应 SQLite ${major}.${minor}.${patch}`
}

/**
 * 解析 SQLite 数据库前 100 字节。
 *
 * @param bytes - 至少 100 字节的文件头；直接传入 file.slice(0, 100) 的结果即可
 * @returns 全部头部字段、分组字段表与非致命告警
 * @throws 少于 100 字节或 magic 不是 “SQLite format 3\0” 时抛出错误
 */
export function parseSqliteHeader(bytes: Uint8Array): SqliteHeaderResult {
  if (bytes.length < SQLITE_HEADER_SIZE) {
    throw new Error(
      `SQLite 头部至少需要 ${SQLITE_HEADER_SIZE} 字节，当前仅读取到 ${bytes.length} 字节；文件可能过小或已被截断。`,
    )
  }

  for (let i = 0; i < MAGIC_BYTES.length; i += 1) {
    if (bytes[i] !== MAGIC_BYTES[i]) {
      throw new Error(
        'magic 不匹配：前 16 字节不是 “SQLite format 3\\0”，这不是可识别的 SQLite 数据库头。',
      )
    }
  }

  const pageSizeRaw = readU16(bytes, 16)
  const pageSize = pageSizeRaw === 1 ? 65536 : pageSizeRaw
  const writeVersion = bytes[18]!
  const readVersion = bytes[19]!
  const reservedSpace = bytes[20]!
  const maxPayloadFraction = bytes[21]!
  const minPayloadFraction = bytes[22]!
  const leafPayloadFraction = bytes[23]!
  const fileChangeCounter = readU32(bytes, 24)
  const databasePages = readU32(bytes, 28)
  const firstFreelistTrunk = readU32(bytes, 32)
  const freelistPages = readU32(bytes, 36)
  const schemaCookie = readU32(bytes, 40)
  const schemaFormat = readU32(bytes, 44)
  const defaultPageCacheSize = readI32(bytes, 48)
  const largestRootBtree = readU32(bytes, 52)
  const textEncoding = readU32(bytes, 56)
  const userVersion = readU32(bytes, 60)
  const incrementalVacuum = readU32(bytes, 64)
  const applicationId = readU32(bytes, 68)
  const versionValidFor = readU32(bytes, 92)
  const sqliteVersionNumber = readU32(bytes, 96)

  const warnings: string[] = []
  const validPageSize =
    pageSizeRaw === 1 || (pageSizeRaw >= 512 && pageSizeRaw <= 32768 && isPowerOfTwo(pageSizeRaw))
  if (!validPageSize) {
    warnings.push(
      `pageSize 原始值 ${pageSizeRaw} 非法：必须为 1（表示 65536），或 512–32768 之间的 2 次幂。`,
    )
  }
  if (textEncoding < 1 || textEncoding > 3) {
    warnings.push('textEncoding 异常：仅支持 1（UTF-8）、2（UTF-16le）、3（UTF-16be）。')
  }
  if (schemaFormat > 4) {
    warnings.push(
      `schemaFormat=${schemaFormat} 异常：已知范围为 0–4，其中 0 表示空或尚未初始化的 schema。`,
    )
  }

  const fields: SqliteHeaderField[] = []
  const add = (
    key: string,
    label: string,
    group: SqliteHeaderFieldGroup,
    offset: number,
    length: number,
    value: number | string,
    meaning: string,
    rawValue?: number | string,
  ): void => {
    fields.push({
      key,
      label,
      group,
      offset,
      length,
      value,
      meaning,
      ...(rawValue === undefined ? {} : { rawValue }),
    })
  }

  add(
    'magic',
    '文件标识 magic',
    'basic',
    0,
    16,
    SQLITE_MAGIC,
    'SQLite 数据库签名；结尾还包含 1 个 NUL（0x00）字节',
    'SQLite format 3\\0',
  )
  add(
    'pageSize',
    '数据库页大小',
    'basic',
    16,
    2,
    pageSize,
    pageSizeRaw === 1
      ? '原始值 1 是特殊编码，实际页大小为 65536 字节'
      : `每页 ${pageSize} 字节；合法值为 512–32768 的 2 次幂，或用 1 表示 65536`,
    pageSizeRaw === 1 ? 1 : undefined,
  )
  add(
    'writeVersion',
    '写入版本',
    'basic',
    18,
    1,
    writeVersion,
    versionMeaning(writeVersion, 'write'),
  )
  add('readVersion', '读取版本', 'basic', 19, 1, readVersion, versionMeaning(readVersion, 'read'))
  add(
    'reservedSpace',
    '每页保留空间',
    'basic',
    20,
    1,
    reservedSpace,
    `每个数据库页末尾保留 ${reservedSpace} 字节，通常为 0`,
  )
  add(
    'maxPayloadFraction',
    '最大载荷比例',
    'basic',
    21,
    1,
    maxPayloadFraction,
    'B-tree 单元最大载荷占页大小的比例，通常为 64',
  )
  add(
    'minPayloadFraction',
    '最小载荷比例',
    'basic',
    22,
    1,
    minPayloadFraction,
    'B-tree 单元最小载荷比例，通常为 32',
  )
  add(
    'leafPayloadFraction',
    '叶节点载荷比例',
    'basic',
    23,
    1,
    leafPayloadFraction,
    '叶节点页的载荷比例，标准值通常为 32',
  )
  add(
    'fileChangeCounter',
    '文件变更计数',
    'version',
    24,
    4,
    fileChangeCounter,
    '数据库变更计数器，事务提交时通常会递增',
  )
  add(
    'databasePages',
    '数据库页数',
    'schema',
    28,
    4,
    databasePages,
    databasePages === 0
      ? '0：尚未确定数据库页数（常见于空库或未初始化数据库）'
      : `头部声明数据库共有 ${databasePages} 页；未与实际文件大小核对`,
  )
  add(
    'firstFreelistTrunk',
    '首个空闲列表 trunk 页',
    'schema',
    32,
    4,
    firstFreelistTrunk,
    firstFreelistTrunk === 0
      ? '0：没有空闲列表 trunk 页'
      : `首个空闲列表 trunk 的页号为 ${firstFreelistTrunk}`,
  )
  add(
    'freelistPages',
    '空闲列表页数',
    'schema',
    36,
    4,
    freelistPages,
    `空闲列表中的页总数为 ${freelistPages}`,
  )
  add(
    'schemaCookie',
    'schema cookie',
    'schema',
    40,
    4,
    schemaCookie,
    '数据库 schema 版本计数器，schema 变更时通常递增',
  )
  add(
    'schemaFormat',
    'schema 格式编号',
    'schema',
    44,
    4,
    schemaFormat,
    schemaFormat === 0
      ? '0：空或尚未初始化的 schema；已知格式编号为 1–4，当前常见为 4'
      : `schema 格式编号 ${schemaFormat}；已知范围为 1–4，当前常见为 4`,
  )
  add(
    'defaultPageCacheSize',
    '默认页缓存大小',
    'schema',
    48,
    4,
    defaultPageCacheSize,
    defaultPageCacheSize < 0
      ? `负数表示缓存目标约为 ${Math.abs(defaultPageCacheSize)} KiB`
      : `正数表示建议缓存的数据库页数（${defaultPageCacheSize} 页）`,
  )
  add(
    'largestRootBtree',
    '最大根 B-tree 页号',
    'schema',
    52,
    4,
    largestRootBtree,
    largestRootBtree === 0
      ? '0：未提供，通常表示不适用（如未启用 auto-vacuum）'
      : `auto-vacuum 使用的最大根 B-tree 页号：${largestRootBtree}`,
  )
  add('textEncoding', '文本编码', 'schema', 56, 4, textEncoding, encodingMeaning(textEncoding))
  add(
    'userVersion',
    '用户版本',
    'version',
    60,
    4,
    userVersion,
    '由应用通过 PRAGMA user_version 设置，SQLite 不解释其业务含义',
  )
  add(
    'incrementalVacuum',
    '增量 vacuum 模式',
    'schema',
    64,
    4,
    incrementalVacuum,
    incrementalVacuum === 0
      ? '0：未启用 incremental vacuum'
      : incrementalVacuum === 1
        ? '1：已启用 incremental vacuum'
        : `${incrementalVacuum}：非标准值，通常应为 0 或 1`,
  )
  add(
    'applicationId',
    '应用 ID',
    'version',
    68,
    4,
    applicationId,
    applicationId === 0
      ? '0：未设置应用 ID（PRAGMA application_id）'
      : `应用自定义文件类型标识，十六进制 0x${applicationId.toString(16).toUpperCase().padStart(8, '0')}`,
  )
  add(
    'versionValidFor',
    '版本有效变更计数',
    'version',
    92,
    4,
    versionValidFor,
    '指示 sqliteVersionNumber 对应的文件变更计数；与文件变更计数一致时，版本信息通常较新',
  )
  add(
    'sqliteVersionNumber',
    'SQLite 版本号',
    'version',
    96,
    4,
    sqliteVersionNumber,
    sqliteVersionMeaning(sqliteVersionNumber),
  )

  return {
    magic: SQLITE_MAGIC,
    pageSize,
    pageSizeRaw,
    writeVersion,
    readVersion,
    reservedSpace,
    maxPayloadFraction,
    minPayloadFraction,
    leafPayloadFraction,
    fileChangeCounter,
    databasePages,
    firstFreelistTrunk,
    freelistPages,
    schemaCookie,
    schemaFormat,
    defaultPageCacheSize,
    largestRootBtree,
    textEncoding,
    userVersion,
    incrementalVacuum,
    applicationId,
    versionValidFor,
    sqliteVersionNumber,
    fields,
    warnings,
  }
}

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

/**
 * 构造仅用于界面演示与测试的 100 字节 SQLite 风格头部。
 * 返回独立副本；它不是完整数据库，不能被 SQLite 打开或用于查询。
 */
export function buildSampleSqliteHeader(): Uint8Array {
  const bytes = new Uint8Array(SQLITE_HEADER_SIZE)
  bytes.set(MAGIC_BYTES, 0)
  writeU16(bytes, 16, 4096)
  bytes[18] = 1
  bytes[19] = 1
  bytes[20] = 0
  bytes[21] = 64
  bytes[22] = 32
  bytes[23] = 32
  writeU32(bytes, 24, 17)
  writeU32(bytes, 28, 128)
  writeU32(bytes, 32, 2)
  writeU32(bytes, 36, 31)
  writeU32(bytes, 40, 9)
  writeU32(bytes, 44, 4)
  writeU32(bytes, 48, 2000)
  writeU32(bytes, 52, 127)
  writeU32(bytes, 56, 1)
  writeU32(bytes, 60, 42)
  writeU32(bytes, 64, 1)
  writeU32(bytes, 68, 0x53514c33)
  // 72–91 为保留扩展区，保持为 0。
  writeU32(bytes, 92, 17)
  writeU32(bytes, 96, 3046001)
  return bytes
}
