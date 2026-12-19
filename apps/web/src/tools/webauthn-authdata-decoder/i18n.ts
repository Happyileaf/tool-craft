import { LanguageEnum, useI18n } from '@/lib/i18n';
import type { AuthDataErrorCode, AuthDataErrorDetails, FieldKey, FlagKey } from './utils/authdata';

const messages = {
  zh: {
    readOnly: '只读解码 · 全部计算在浏览器本地完成',
    inputTitle: 'authenticatorData 输入',
    inputPlaceholder: '粘贴 Hex 或 Base64URL 编码的 authenticatorData…',
    encodingHex: 'Hex',
    encodingBase64Url: 'Base64URL',
    sampleAttested: 'AT=1 示例',
    sampleNoAttested: '无 AT 示例',
    clear: '清空',
    emptyInput: '请输入 authenticatorData，或载入示例。',
    parseError: '无法解码',
    resultTitle: '解码结果',
    copyJson: '复制 JSON',
    copied: '已复制',
    copyFailed: '复制失败，请手动复制',
    totalBytes: '总长度',
    flagsValue: 'Flags',
    signCount: '签名计数器',
    credentialIdLength: 'credentialId 长度',
    remainingBytes: '剩余字节',
    bytesUnit: '字节',
    fieldsTitle: '字段、偏移与长度',
    field: '字段',
    offset: '偏移（十进制）',
    length: '长度（字节）',
    value: '值',
    range: '{start}–{end}',
    emptyBytes: '0 字节',
    flagsTitle: 'Flags 逐位状态',
    bit: 'Bit',
    flag: '标志',
    state: '状态',
    set: '1（已设置）',
    unset: '0（未设置）',
    rawTitle: '原始字节（小写 Hex）',
    reservedWarning: '保留位 bit 1 和/或 bit 5 非零（掩码 0x22）；本工具仍按已知布局解码。',
    edNotice: 'ED=1 表示可能存在扩展，但本工具不解析扩展；credentialId 之后的全部内容仅作为剩余字节保留。',
    noAtNotice:
      'AT=0：偏移 37 之后的内容未按 attestedCredentialData 解析，仅显示为未解析尾部；它可能包含扩展，不能一概视为扩展。',
    atRemainingNotice:
      'AT=1：credentialId 之后的全部字节均为剩余字节，可能包含 COSE credentialPublicKey 和/或扩展；本工具不解析公钥或扩展。',
    scopeNotice:
      '仅解码固定字段与 attestedCredentialData 的头部。不解析 COSE credentialPublicKey、attestationObject 或扩展，也不验证 rpIdHash、签名、BE/BS 一致性或计数器。',
    fieldLabels: {
      rpIdHash: 'rpIdHash',
      flags: 'flags',
      signCount: 'signCount',
      aaguid: 'AAGUID',
      credentialIdLength: 'credentialIdLength',
      credentialId: 'credentialId',
      remainingBytes: '剩余字节（未解析）',
    } satisfies Record<FieldKey, string>,
    fieldDescriptions: {
      rpIdHash: 'RP ID 的 SHA-256 哈希；本工具不验证其内容。',
      flags: '标志字节；固定位于偏移 32。',
      signCount: '大端 uint32 签名计数器。',
      aaguid: '认证器 AAGUID，原始 16 字节 Hex；不推断其含义。',
      credentialIdLength: 'credentialId 的字节数，大端 uint16。',
      credentialId: '凭据 ID 原始字节。',
      remainingBytes: '从当前解析边界到输入末尾的全部原始字节，可能含 COSE 公钥和/或扩展；未进一步解析。',
    } satisfies Record<FieldKey, string>,
    flagLabels: {
      up: 'UP：用户存在',
      reserved1: '保留位（必须为 0）',
      uv: 'UV：用户已验证',
      be: 'BE：备份资格',
      bs: 'BS：备份状态',
      reserved5: '保留位（必须为 0）',
      at: 'AT：包含 attestedCredentialData',
      ed: 'ED：扩展数据已设置',
    } satisfies Record<FlagKey, string>,
    errors: {
      emptyInput: '输入为空。',
      invalidHex: 'Hex 只能包含 0–9、a–f、A–F 和空白字符，可带 0x 前缀。',
      oddHexLength: 'Hex 字符数必须为偶数，当前无法按字节配对。',
      invalidBase64Url: 'Base64URL 含非法字符；仅允许 A–Z、a–z、0–9、-、_，以及末尾的 = 填充。',
      invalidBase64UrlLength: 'Base64URL 长度或 = 填充无效。',
      tooShort: '数据过短：固定部分至少需要 {required} 字节，当前只有 {actual} 字节。',
      truncatedAaguid: 'AT=1，需要偏移 37 处完整的 16 字节 AAGUID；当前仅有 {available} 字节。',
      truncatedCredentialIdLength:
        'AT=1，需要偏移 53 处完整的 2 字节 credentialIdLength；当前仅有 {available} 字节。',
      truncatedCredentialId:
        'credentialIdLength 声明 {declaredLength} 字节，但偏移 55 之后仅有 {available} 字节，数据已截断。',
    } satisfies Record<AuthDataErrorCode, string>,
  },
  en: {
    readOnly: 'Read-only decoding · All processing stays in your browser',
    inputTitle: 'authenticatorData input',
    inputPlaceholder: 'Paste Hex or Base64URL-encoded authenticatorData…',
    encodingHex: 'Hex',
    encodingBase64Url: 'Base64URL',
    sampleAttested: 'AT=1 sample',
    sampleNoAttested: 'No AT sample',
    clear: 'Clear',
    emptyInput: 'Enter authenticatorData or load a sample.',
    parseError: 'Unable to decode',
    resultTitle: 'Decoded result',
    copyJson: 'Copy JSON',
    copied: 'Copied',
    copyFailed: 'Copy failed; copy manually',
    totalBytes: 'Total length',
    flagsValue: 'Flags',
    signCount: 'Sign count',
    credentialIdLength: 'credentialId length',
    remainingBytes: 'Remaining bytes',
    bytesUnit: 'bytes',
    fieldsTitle: 'Fields, offsets and lengths',
    field: 'Field',
    offset: 'Offset (decimal)',
    length: 'Length (bytes)',
    value: 'Value',
    range: '{start}–{end}',
    emptyBytes: '0 bytes',
    flagsTitle: 'Flags bit by bit',
    bit: 'Bit',
    flag: 'Flag',
    state: 'State',
    set: '1 (set)',
    unset: '0 (clear)',
    rawTitle: 'Original bytes (lowercase Hex)',
    reservedWarning: 'Reserved bit 1 and/or bit 5 is set (mask 0x22); the known layout is still decoded.',
    edNotice: 'ED=1 indicates that extensions may be present, but extensions are not decoded. Every byte after credentialId remains unparsed.',
    noAtNotice:
      'AT=0: bytes after offset 37 are not parsed as attestedCredentialData and are shown only as an unparsed tail; they may include extensions, but are not necessarily all extensions.',
    atRemainingNotice:
      'AT=1: every byte after credentialId is remaining data and may contain the COSE credentialPublicKey and/or extensions; neither public keys nor extensions are decoded.',
    scopeNotice:
      'Only fixed fields and the attestedCredentialData header are decoded. COSE credentialPublicKey, attestationObject and extensions are not parsed; rpIdHash, signature, BE/BS consistency and the counter are not verified.',
    fieldLabels: {
      rpIdHash: 'rpIdHash',
      flags: 'flags',
      signCount: 'signCount',
      aaguid: 'AAGUID',
      credentialIdLength: 'credentialIdLength',
      credentialId: 'credentialId',
      remainingBytes: 'Remaining bytes (unparsed)',
    } satisfies Record<FieldKey, string>,
    fieldDescriptions: {
      rpIdHash: 'SHA-256 hash of the RP ID; its value is not verified.',
      flags: 'Flag byte at fixed offset 32.',
      signCount: 'Big-endian uint32 signature counter.',
      aaguid: 'Authenticator AAGUID as 16 raw Hex bytes; no meaning is inferred.',
      credentialIdLength: 'Length of credentialId in bytes, as big-endian uint16.',
      credentialId: 'Raw credential ID bytes.',
      remainingBytes: 'All raw bytes from the current parse boundary to the end of input; may contain a COSE public key and/or extensions. Not decoded further.',
    } satisfies Record<FieldKey, string>,
    flagLabels: {
      up: 'UP: user present',
      reserved1: 'Reserved bit (must be zero)',
      uv: 'UV: user verified',
      be: 'BE: backup eligible',
      bs: 'BS: backup state',
      reserved5: 'Reserved bit (must be zero)',
      at: 'AT: attestedCredentialData included',
      ed: 'ED: extension data present',
    } satisfies Record<FlagKey, string>,
    errors: {
      emptyInput: 'Input is empty.',
      invalidHex: 'Hex accepts only 0–9, a–f, A–F and whitespace, with an optional 0x prefix.',
      oddHexLength: 'Hex input must contain an even number of digits so bytes can be paired.',
      invalidBase64Url: 'Base64URL contains invalid characters; use A–Z, a–z, 0–9, - and _, with optional trailing = padding.',
      invalidBase64UrlLength: 'Base64URL has an invalid length or = padding.',
      tooShort: 'Data is too short: the fixed portion requires at least {required} bytes, got {actual}.',
      truncatedAaguid: 'AT=1 requires a complete 16-byte AAGUID at offset 37; only {available} bytes are available.',
      truncatedCredentialIdLength:
        'AT=1 requires a complete 2-byte credentialIdLength at offset 53; only {available} bytes are available.',
      truncatedCredentialId:
        'credentialIdLength declares {declaredLength} bytes, but only {available} bytes remain after offset 55. The data is truncated.',
    } satisfies Record<AuthDataErrorCode, string>,
  },
};

export type ToolMessages = (typeof messages)['en'];

export function useToolI18n() {
  const { language } = useI18n();
  const text: ToolMessages = language === LanguageEnum.EN ? messages.en : messages.zh;

  const format = (template: string, params: Record<string, string | number> = {}) =>
    template.replaceAll(/\{(\w+)\}/g, (match, key: string) => String(params[key] ?? match));

  const errorText = (code: AuthDataErrorCode, details: AuthDataErrorDetails = {}) =>
    format(text.errors[code], {
      actual: details.actual ?? '',
      available: details.available ?? '',
      declaredLength: details.declaredLength ?? '',
      offset: details.offset ?? '',
      required: details.required ?? '',
    });

  return { text, format, errorText };
}
