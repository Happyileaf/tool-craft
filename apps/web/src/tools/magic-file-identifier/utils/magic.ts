import {
  HEADER_READ_BYTES,
  MAGIC_FORMATS,
  type MagicFormatId,
  type SignatureCondition,
} from '../constants';

export interface SignatureEvidence {
  offset: number;
  signature: string;
  description: string;
}

export interface MagicMatch {
  id: MagicFormatId;
  name: string;
  extensions: string[];
  mimeType: string;
  offset: number;
  signature: string;
  description: string;
  evidence: SignatureEvidence[];
  note?: string;
}

export type ExtensionComparisonStatus =
  | 'match'
  | 'mismatch'
  | 'missing'
  | 'unknown';

export interface ExtensionComparison {
  extension: string | null;
  status: ExtensionComparisonStatus;
  expectedExtensions: string[];
  message: string;
}

export function formatHexBytes(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (byte) =>
    byte.toString(16).toUpperCase().padStart(2, '0'),
  ).join(' ');
}

/** 忽略 ASCII 空白与 0x 标记；奇偶校验针对移除这些字符后的全部十六进制数字。 */
export function parseHexInput(text: string): Uint8Array {
  if (!text.trim()) {
    return new Uint8Array(0);
  }

  const normalized = text
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/^0x/i, ''))
    .join('');
  if (!normalized) {
    return new Uint8Array(0);
  }

  const invalidCharacter = normalized.match(/[^0-9a-f]/i)?.[0];
  if (invalidCharacter) {
    throw new Error(
      `包含非法十六进制字符“${invalidCharacter}”；仅支持 0-9、A-F、空格、换行和 0x 标记。`,
    );
  }

  if (normalized.length % 2 !== 0) {
    throw new Error(
      `十六进制数字共有 ${normalized.length} 个，数量为奇数；请补全最后一个字节（每两位表示一个字节）。`,
    );
  }

  const bytes = new Uint8Array(normalized.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    const pair = normalized.slice(index * 2, index * 2 + 2);
    bytes[index] = Number.parseInt(pair, 16);
  }
  return bytes;
}

function matchesCondition(
  bytes: Uint8Array,
  condition: SignatureCondition,
): boolean {
  const { offset, bytes: expected } = condition;
  if (offset < 0 || offset + expected.length > bytes.length) {
    return false;
  }

  return expected.every((expectedByte, index) => {
    const actualByte = bytes[offset + index];
    const mask = condition.mask?.[index] ?? 0xff;
    return actualByte !== undefined && (actualByte & mask) === (expectedByte & mask);
  });
}

function readEvidence(
  bytes: Uint8Array,
  condition: SignatureCondition,
): SignatureEvidence {
  const actualBytes = bytes.subarray(
    condition.offset,
    condition.offset + condition.bytes.length,
  );
  return {
    offset: condition.offset,
    signature: formatHexBytes(actualBytes),
    description: condition.description,
  };
}

/** 仅检查文件开头固定偏移的签名及必要关联标记，不扫描完整文件。 */
export function identifyMagicBytes(input: Uint8Array): MagicMatch[] {
  const bytes = input.subarray(0, HEADER_READ_BYTES);
  const matches: MagicMatch[] = [];

  for (const format of MAGIC_FORMATS) {
    for (const rule of format.signatures) {
      if (!matchesCondition(bytes, rule)) {
        continue;
      }

      const additionalConditions = rule.also ?? [];
      if (!additionalConditions.every((condition) => matchesCondition(bytes, condition))) {
        continue;
      }

      const evidence = [rule, ...additionalConditions].map((condition) =>
        readEvidence(bytes, condition),
      );
      const primary = evidence[0];
      if (!primary) {
        continue;
      }

      matches.push({
        id: format.id,
        name: format.name,
        extensions: format.extensions,
        mimeType: format.mimeType,
        offset: primary.offset,
        signature: primary.signature,
        description: rule.description,
        evidence,
        ...(format.note ? { note: format.note } : {}),
      });
      break;
    }
  }

  return matches;
}

export function getFileNameExtension(fileName: string): string | null {
  const baseName = fileName.trim().split(/[\\/]/).pop() ?? '';
  const dotIndex = baseName.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === baseName.length - 1) {
    return null;
  }
  return baseName.slice(dotIndex + 1).toLowerCase();
}

/** 文件名为空时不进行对照；未知格式只提示无法核对，不把未知当成扩展名错误。 */
export function compareFileNameExtension(
  fileName: string,
  candidate?: Pick<MagicMatch, 'name' | 'extensions'>,
): ExtensionComparison | null {
  if (!fileName.trim()) {
    return null;
  }

  const extension = getFileNameExtension(fileName);
  if (!extension) {
    return {
      extension: null,
      status: 'missing',
      expectedExtensions: candidate?.extensions ?? [],
      message: '文件名中没有可识别的扩展名，无法进行扩展名对照。',
    };
  }

  if (!candidate) {
    return {
      extension,
      status: 'unknown',
      expectedExtensions: [],
      message: `未命中已知签名，无法判断 .${extension} 是否与文件内容一致。`,
    };
  }

  const matched = candidate.extensions.includes(extension);
  const expectedText = candidate.extensions
    .map((item) => `.${item}`)
    .join('、');

  return {
    extension,
    status: matched ? 'match' : 'mismatch',
    expectedExtensions: candidate.extensions,
    message: matched
      ? `扩展名 .${extension} 与“${candidate.name}”候选一致；扩展名本身不能证明文件内容。`
      : `扩展名 .${extension} 与“${candidate.name}”候选不一致；该候选常见扩展名为 ${expectedText}。`,
  };
}
