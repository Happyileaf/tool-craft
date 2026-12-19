import { describe, expect, it } from 'vitest';
import {
  AuthDataError,
  bytesToBase64Url,
  decodeAuthData,
  decodeBase64Url,
  decodeHex,
  parseAuthData,
  type AuthDataErrorCode,
} from './authdata';

const RP_ID_HASH = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';
const MINIMAL_HEX = `${RP_ID_HASH}0100000000`;
const AT_HEX = `${RP_ID_HASH}4501020304000102030405060708090a0b0c0d0e0f0004deadbeefa5010203`;
const NO_AT_HEX = `${RP_ID_HASH}81ffffffffa5010203`;
const MINIMAL_BASE64URL = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8BAAAAAA';
const AT_BASE64URL = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh9FAQIDBAABAgMEBQYHCAkKCwwNDg8ABN6tvu-lAQID';

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function expectError(run: () => unknown, code: AuthDataErrorCode): AuthDataError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(AuthDataError);
    const authDataError = error as AuthDataError;
    expect(authDataError.code).toBe(code);
    return authDataError;
  }
  throw new Error(`Expected AuthDataError with code ${code}`);
}

describe('parseAuthData fixed layout', () => {
  it('parses the exact 37-byte minimum and an empty remaining range', () => {
    const result = parseAuthData(fromHex(MINIMAL_HEX));

    expect(result.totalBytes).toBe(37);
    expect(result.rpIdHash).toBe(RP_ID_HASH);
    expect(result.flags.value).toBe(0x01);
    expect(result.signCount).toBe(0);
    expect(result.aaguid).toBeUndefined();
    expect(result.credentialId).toBeUndefined();
    expect(result.remaining).toEqual({ offset: 37, length: 0, hex: '' });
    expect(result.fields.map((field) => [field.key, field.offset, field.length])).toEqual([
      ['rpIdHash', 0, 32],
      ['flags', 32, 1],
      ['signCount', 33, 4],
      ['remainingBytes', 37, 0],
    ]);
  });

  it('reads signCount as big-endian uint32', () => {
    const result = parseAuthData(fromHex(AT_HEX));
    expect(result.signCount).toBe(0x01020304);
    expect(result.fields.find((field) => field.key === 'signCount')?.value).toBe(16909060);
  });

  it('preserves the maximum uint32 signCount without signed overflow', () => {
    const result = parseAuthData(fromHex(NO_AT_HEX));
    expect(result.signCount).toBe(0xffffffff);
    expect(result.signCount).toBe(4294967295);
  });

  it('parses UP, UV and AT flag states', () => {
    const result = parseAuthData(fromHex(AT_HEX));
    const state = (bit: number) => result.flags.states.find((flag) => flag.bit === bit)?.set;

    expect(result.flags.hex).toBe('0x45');
    expect(result.flags.bits).toBe('01000101');
    expect(state(0)).toBe(true);
    expect(state(2)).toBe(true);
    expect(state(6)).toBe(true);
    expect(state(7)).toBe(false);
    expect(result.flags.reservedBits).toBe(0);
    expect(result.warnings).toEqual([]);
  });

  it('parses BE and BS without validating their consistency', () => {
    const bytes = fromHex(MINIMAL_HEX);
    bytes[32] = 0x19;

    const result = parseAuthData(bytes);
    expect(result.flags.states.find((flag) => flag.key === 'be')?.set).toBe(true);
    expect(result.flags.states.find((flag) => flag.key === 'bs')?.set).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it('warns when reserved bits 1 and 5 are set but still parses fixed fields', () => {
    const bytes = fromHex(MINIMAL_HEX);
    bytes[32] = 0x23;

    const result = parseAuthData(bytes);
    expect(result.flags.reservedBits).toBe(0x22);
    expect(result.warnings).toEqual([{ code: 'reservedFlagBits', bits: 0x22 }]);
    expect(result.signCount).toBe(0);
    expect(result.flags.states.find((flag) => flag.key === 'reserved1')?.set).toBe(true);
    expect(result.flags.states.find((flag) => flag.key === 'reserved5')?.set).toBe(true);
  });

  it('reports only reserved bit 1 when that bit alone is set', () => {
    const bytes = fromHex(MINIMAL_HEX);
    bytes[32] = 0x02;
    expect(parseAuthData(bytes).flags.reservedBits).toBe(0x02);
  });

  it('reports only reserved bit 5 when that bit alone is set', () => {
    const bytes = fromHex(MINIMAL_HEX);
    bytes[32] = 0x20;
    expect(parseAuthData(bytes).flags.reservedBits).toBe(0x20);
  });

  it('uses the original byte sequence as rawHex', () => {
    const result = parseAuthData(fromHex(AT_HEX));
    expect(result.rawHex).toBe(AT_HEX);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it('handles a Uint8Array view with a nonzero byteOffset', () => {
    const padded = new Uint8Array(fromHex(AT_HEX).length + 8);
    padded.set(fromHex(AT_HEX), 4);
    const result = parseAuthData(padded.subarray(4, 4 + fromHex(AT_HEX).length));
    expect(result.rpIdHash).toBe(RP_ID_HASH);
    expect(result.credentialId).toBe('deadbeef');
    expect(result.signCount).toBe(0x01020304);
  });
});

describe('attestedCredentialData and remaining bytes', () => {
  it('parses AAGUID, credentialIdLength and credentialId with exact offsets', () => {
    const result = parseAuthData(fromHex(AT_HEX));

    expect(result.aaguid).toBe('000102030405060708090a0b0c0d0e0f');
    expect(result.credentialIdLength).toBe(4);
    expect(result.credentialId).toBe('deadbeef');
    expect(result.fields.find((field) => field.key === 'aaguid')).toMatchObject({ offset: 37, length: 16 });
    expect(result.fields.find((field) => field.key === 'credentialIdLength')).toMatchObject({ offset: 53, length: 2 });
    expect(result.fields.find((field) => field.key === 'credentialId')).toMatchObject({
      offset: 55,
      length: 4,
      value: 'deadbeef',
    });
  });

  it('treats every byte after credentialId as remaining data rather than extensions', () => {
    const result = parseAuthData(fromHex(AT_HEX));

    expect(result.remaining).toEqual({ offset: 59, length: 4, hex: 'a5010203' });
    expect(result.fields.at(-1)).toEqual({
      key: 'remainingBytes',
      offset: 59,
      length: 4,
      value: 'a5010203',
    });
  });

  it('supports a zero-length credentialId and places remaining bytes at offset 55', () => {
    const bytes = fromHex(AT_HEX);
    bytes[53] = 0;
    bytes[54] = 0;

    const result = parseAuthData(bytes);
    expect(result.credentialIdLength).toBe(0);
    expect(result.credentialId).toBe('');
    expect(result.fields.find((field) => field.key === 'credentialId')).toMatchObject({ offset: 55, length: 0 });
    expect(result.remaining.offset).toBe(55);
    expect(result.remaining.hex).toBe('deadbeefa5010203');
  });

  it('allows AT data to end immediately after credentialId', () => {
    const bytes = fromHex(AT_HEX).slice(0, 59);
    const result = parseAuthData(bytes);
    expect(result.credentialId).toBe('deadbeef');
    expect(result.remaining).toEqual({ offset: 59, length: 0, hex: '' });
  });

  it('does not parse the no-AT tail even when ED is set', () => {
    const result = parseAuthData(fromHex(NO_AT_HEX));

    expect(result.flags.states.find((flag) => flag.key === 'ed')?.set).toBe(true);
    expect(result.aaguid).toBeUndefined();
    expect(result.credentialIdLength).toBeUndefined();
    expect(result.credentialId).toBeUndefined();
    expect(result.remaining).toEqual({ offset: 37, length: 4, hex: 'a5010203' });
    expect(result.fields.map((field) => field.key)).toEqual([
      'rpIdHash',
      'flags',
      'signCount',
      'remainingBytes',
    ]);
  });

  it('keeps all no-AT bytes after signCount together as an unparsed tail', () => {
    const tail = '000102030405060708090a0b0c0d0e0f0004deadbeef';
    const bytes = fromHex(`${RP_ID_HASH}0100000001${tail}`);
    const result = parseAuthData(bytes);

    expect(result.remaining.offset).toBe(37);
    expect(result.remaining.hex).toBe(tail);
    expect(result.credentialId).toBeUndefined();
  });
});

describe('truncation and length validation', () => {
  it('rejects data shorter than 37 bytes with actual and required lengths', () => {
    const error = expectError(() => parseAuthData(fromHex(MINIMAL_HEX).slice(0, 36)), 'tooShort');
    expect(error.details).toEqual({ actual: 36, required: 37 });
  });

  it('rejects AT=1 with no AAGUID bytes', () => {
    const bytes = fromHex(MINIMAL_HEX);
    bytes[32] = 0x40;
    const error = expectError(() => parseAuthData(bytes), 'truncatedAaguid');
    expect(error.details).toMatchObject({ offset: 37, required: 16, available: 0 });
  });

  it('rejects a partial AAGUID', () => {
    const error = expectError(() => parseAuthData(fromHex(AT_HEX).slice(0, 52)), 'truncatedAaguid');
    expect(error.details).toMatchObject({ available: 15, required: 16 });
  });

  it('rejects a missing second credentialIdLength byte', () => {
    const error = expectError(
      () => parseAuthData(fromHex(AT_HEX).slice(0, 54)),
      'truncatedCredentialIdLength',
    );
    expect(error.details).toMatchObject({ offset: 53, required: 2, available: 1 });
  });

  it('rejects a credentialId truncated against its declared length', () => {
    const error = expectError(
      () => parseAuthData(fromHex(AT_HEX).slice(0, 58)),
      'truncatedCredentialId',
    );
    expect(error.details).toMatchObject({ offset: 55, declaredLength: 4, available: 3 });
  });

  it('rejects a credentialIdLength that exceeds all available bytes', () => {
    const bytes = fromHex(AT_HEX).slice(0, 55);
    bytes[53] = 0xff;
    bytes[54] = 0xff;

    const error = expectError(() => parseAuthData(bytes), 'truncatedCredentialId');
    expect(error.details).toMatchObject({ declaredLength: 65535, available: 0 });
  });

  it('reports declared length and available bytes when only part of a large credential exists', () => {
    const bytes = fromHex(AT_HEX).slice(0, 58);
    bytes[53] = 0x01;
    bytes[54] = 0x00;

    const error = expectError(() => parseAuthData(bytes), 'truncatedCredentialId');
    expect(error.details?.declaredLength).toBe(256);
    expect(error.details?.available).toBe(3);
  });
});

describe('input encoding', () => {
  it('accepts uppercase Hex, whitespace and a 0x prefix', () => {
    const input = `  0x${MINIMAL_HEX.toUpperCase().match(/.{2}/g)!.join(' ')}\n`;
    expect(decodeHex(input)).toEqual(fromHex(MINIMAL_HEX));
  });

  it('rejects non-Hex characters', () => {
    expectError(() => decodeHex('zz'), 'invalidHex');
  });

  it('rejects an odd number of Hex digits', () => {
    expectError(() => decodeHex('abc'), 'oddHexLength');
  });

  it('rejects empty Hex input', () => {
    expectError(() => decodeHex('  '), 'emptyInput');
  });

  it('decodes known unpadded Base64URL vectors for AT and no-AT data', () => {
    expect(decodeBase64Url(AT_BASE64URL)).toEqual(fromHex(AT_HEX));
    expect(decodeBase64Url(MINIMAL_BASE64URL)).toEqual(fromHex(MINIMAL_HEX));
  });

  it('accepts optional Base64URL padding and whitespace', () => {
    const padded = `${MINIMAL_BASE64URL.slice(0, 12)}\n${MINIMAL_BASE64URL.slice(12)}==`;
    expect(decodeBase64Url(padded)).toEqual(fromHex(MINIMAL_HEX));
  });

  it('rejects standard Base64 characters that are not Base64URL', () => {
    expectError(() => decodeBase64Url('AA+/AAAA'), 'invalidBase64Url');
  });

  it('rejects an impossible Base64URL length', () => {
    expectError(() => decodeBase64Url('A'), 'invalidBase64UrlLength');
  });

  it('rejects incorrect padding', () => {
    expectError(() => decodeBase64Url('AAAA='), 'invalidBase64UrlLength');
  });

  it('round-trips bytes through URL-safe alphabet output', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0x00, 0x3f]);
    const encoded = bytesToBase64Url(bytes);
    expect(encoded).toContain('-');
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    expect(decodeBase64Url(encoded)).toEqual(bytes);
    expect(bytesToBase64Url(new Uint8Array([0xfb, 0xff]))).toBe('-_8');
  });

  it('returns structured failures instead of throwing from decodeAuthData', () => {
    const invalidHex = decodeAuthData('xyz', 'hex');
    expect(invalidHex.ok).toBe(false);
    if (!invalidHex.ok) expect(invalidHex.error.code).toBe('invalidHex');

    const tooShort = decodeAuthData('00', 'hex');
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) expect(tooShort.error.code).toBe('tooShort');

    const valid = decodeAuthData(AT_BASE64URL, 'base64url');
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.data.remaining.offset).toBe(59);
  });
});
