export type InputEncoding = 'hex' | 'base64url';

export type AuthDataErrorCode =
  | 'emptyInput'
  | 'invalidHex'
  | 'oddHexLength'
  | 'invalidBase64Url'
  | 'invalidBase64UrlLength'
  | 'tooShort'
  | 'truncatedAaguid'
  | 'truncatedCredentialIdLength'
  | 'truncatedCredentialId';

export type AuthDataErrorDetails = {
  actual?: number;
  available?: number;
  declaredLength?: number;
  offset?: number;
  required?: number;
};

export class AuthDataError extends Error {
  readonly code: AuthDataErrorCode;
  readonly details?: AuthDataErrorDetails;

  constructor(code: AuthDataErrorCode, message: string, details?: AuthDataErrorDetails) {
    super(message);
    this.name = 'AuthDataError';
    this.code = code;
    this.details = details;
  }
}

export const FLAG_DEFINITIONS = [
  { bit: 0, key: 'up' },
  { bit: 1, key: 'reserved1' },
  { bit: 2, key: 'uv' },
  { bit: 3, key: 'be' },
  { bit: 4, key: 'bs' },
  { bit: 5, key: 'reserved5' },
  { bit: 6, key: 'at' },
  { bit: 7, key: 'ed' },
] as const;

export type FlagKey = (typeof FLAG_DEFINITIONS)[number]['key'];

export type FlagState = {
  bit: number;
  key: FlagKey;
  set: boolean;
};

export type FieldKey =
  | 'rpIdHash'
  | 'flags'
  | 'signCount'
  | 'aaguid'
  | 'credentialIdLength'
  | 'credentialId'
  | 'remainingBytes';

export type AuthDataField = {
  key: FieldKey;
  offset: number;
  length: number;
  value: string | number;
};

export type AuthDataWarning = {
  code: 'reservedFlagBits';
  bits: number;
};

export type DecodedAuthData = {
  rawHex: string;
  totalBytes: number;
  rpIdHash: string;
  flags: {
    value: number;
    hex: string;
    bits: string;
    states: FlagState[];
    reservedBits: number;
  };
  signCount: number;
  aaguid?: string;
  credentialIdLength?: number;
  credentialId?: string;
  fields: AuthDataField[];
  remaining: {
    offset: number;
    length: number;
    hex: string;
  };
  warnings: AuthDataWarning[];
};

export type DecodeAuthDataResult =
  | { ok: true; data: DecodedAuthData }
  | { ok: false; error: { code: AuthDataErrorCode; message: string; details?: AuthDataErrorDetails } };

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const MIN_AUTH_DATA_BYTES = 37;
const RESERVED_FLAG_BITS = 0x22;

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let output = '';

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]!;
    const second = bytes[index + 1];
    const third = bytes[index + 2];

    output += BASE64URL_ALPHABET[first >> 2];
    output += BASE64URL_ALPHABET[((first & 0x03) << 4) | ((second ?? 0) >> 4)];

    if (second !== undefined) {
      output += BASE64URL_ALPHABET[((second & 0x0f) << 2) | ((third ?? 0) >> 6)];
    }
    if (third !== undefined) {
      output += BASE64URL_ALPHABET[third & 0x3f];
    }
  }

  return output;
}

export function decodeHex(input: string): Uint8Array {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new AuthDataError('emptyInput', 'Enter authenticatorData bytes.');
  }

  let compact = trimmed.replace(/\s+/g, '');
  if (/^0x/i.test(compact)) compact = compact.slice(2);
  if (!compact || !/^[0-9a-fA-F]+$/.test(compact)) {
    throw new AuthDataError('invalidHex', 'Hex input contains characters other than 0-9, a-f, A-F and whitespace.');
  }
  if (compact.length % 2 !== 0) {
    throw new AuthDataError('oddHexLength', 'Hex input must contain an even number of digits.');
  }

  return Uint8Array.from({ length: compact.length / 2 }, (_, index) =>
    Number.parseInt(compact.slice(index * 2, index * 2 + 2), 16),
  );
}

export function decodeBase64Url(input: string): Uint8Array {
  const compact = input.replace(/\s+/g, '');
  if (!compact) {
    throw new AuthDataError('emptyInput', 'Enter authenticatorData bytes.');
  }
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(compact)) {
    throw new AuthDataError(
      'invalidBase64Url',
      'Base64URL input contains invalid characters; use A-Z, a-z, 0-9, - and _, with optional trailing padding.',
    );
  }

  const padding = compact.endsWith('==') ? 2 : compact.endsWith('=') ? 1 : 0;
  const unpadded = padding ? compact.slice(0, -padding) : compact;
  const expectedPadding = unpadded.length % 4 === 2 ? 2 : unpadded.length % 4 === 3 ? 1 : 0;

  if (
    unpadded.length % 4 === 1 ||
    (padding > 0 && compact.length % 4 !== 0) ||
    (padding > 0 && padding !== expectedPadding)
  ) {
    throw new AuthDataError('invalidBase64UrlLength', 'Base64URL input has an invalid length or padding.');
  }

  const output: number[] = [];
  let buffer = 0;
  let bits = 0;

  for (const character of unpadded) {
    const value = BASE64URL_ALPHABET.indexOf(character);
    if (value < 0) {
      throw new AuthDataError('invalidBase64Url', 'Base64URL input contains invalid characters.');
    }

    buffer = (buffer << 6) | value;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }

  return Uint8Array.from(output);
}

export function parseAuthData(bytes: Uint8Array): DecodedAuthData {
  if (bytes.length < MIN_AUTH_DATA_BYTES) {
    throw new AuthDataError(
      'tooShort',
      `authenticatorData must be at least ${MIN_AUTH_DATA_BYTES} bytes; received ${bytes.length}.`,
      { actual: bytes.length, required: MIN_AUTH_DATA_BYTES },
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = bytes[32]!;
  const signCount = view.getUint32(33, false);
  const hasAttestedCredentialData = (flags & 0x40) !== 0;
  const reservedBits = flags & RESERVED_FLAG_BITS;
  const fields: AuthDataField[] = [
    { key: 'rpIdHash', offset: 0, length: 32, value: bytesToHex(bytes.subarray(0, 32)) },
    { key: 'flags', offset: 32, length: 1, value: `0x${flags.toString(16).padStart(2, '0')}` },
    { key: 'signCount', offset: 33, length: 4, value: signCount },
  ];

  const result: DecodedAuthData = {
    rawHex: bytesToHex(bytes),
    totalBytes: bytes.length,
    rpIdHash: bytesToHex(bytes.subarray(0, 32)),
    flags: {
      value: flags,
      hex: `0x${flags.toString(16).padStart(2, '0').toUpperCase()}`,
      bits: flags.toString(2).padStart(8, '0'),
      states: FLAG_DEFINITIONS.map(({ bit, key }) => ({ bit, key, set: (flags & (1 << bit)) !== 0 })),
      reservedBits,
    },
    signCount,
    fields,
    remaining: { offset: 37, length: bytes.length - 37, hex: bytesToHex(bytes.subarray(37)) },
    warnings: reservedBits ? [{ code: 'reservedFlagBits', bits: reservedBits }] : [],
  };

  let remainingOffset = 37;

  if (hasAttestedCredentialData) {
    if (bytes.length < 53) {
      throw new AuthDataError(
        'truncatedAaguid',
        `AT is set: the AAGUID at offset 37 requires 16 bytes, but only ${bytes.length - 37} are available.`,
        { offset: 37, required: 16, available: bytes.length - 37 },
      );
    }

    const aaguid = bytesToHex(bytes.subarray(37, 53));
    result.aaguid = aaguid;
    fields.push({ key: 'aaguid', offset: 37, length: 16, value: aaguid });

    if (bytes.length < 55) {
      throw new AuthDataError(
        'truncatedCredentialIdLength',
        `AT is set: credentialIdLength at offset 53 requires 2 bytes, but only ${bytes.length - 53} are available.`,
        { offset: 53, required: 2, available: bytes.length - 53 },
      );
    }

    const credentialIdLength = view.getUint16(53, false);
    result.credentialIdLength = credentialIdLength;
    fields.push({ key: 'credentialIdLength', offset: 53, length: 2, value: credentialIdLength });

    const credentialIdEnd = 55 + credentialIdLength;
    if (bytes.length < credentialIdEnd) {
      throw new AuthDataError(
        'truncatedCredentialId',
        `credentialIdLength declares ${credentialIdLength} bytes at offset 55, but only ${bytes.length - 55} are available.`,
        {
          offset: 55,
          declaredLength: credentialIdLength,
          available: bytes.length - 55,
        },
      );
    }

    const credentialId = bytesToHex(bytes.subarray(55, credentialIdEnd));
    result.credentialId = credentialId;
    fields.push({ key: 'credentialId', offset: 55, length: credentialIdLength, value: credentialId });
    remainingOffset = credentialIdEnd;
  }

  const remaining = bytes.subarray(remainingOffset);
  result.remaining = { offset: remainingOffset, length: remaining.length, hex: bytesToHex(remaining) };
  fields.push({ key: 'remainingBytes', offset: remainingOffset, length: remaining.length, value: result.remaining.hex });

  return result;
}

export function decodeAuthData(input: string, encoding: InputEncoding): DecodeAuthDataResult {
  try {
    const bytes = encoding === 'hex' ? decodeHex(input) : decodeBase64Url(input);
    return { ok: true, data: parseAuthData(bytes) };
  } catch (error) {
    if (error instanceof AuthDataError) {
      return {
        ok: false,
        error: { code: error.code, message: error.message, details: error.details },
      };
    }
    throw error;
  }
}
