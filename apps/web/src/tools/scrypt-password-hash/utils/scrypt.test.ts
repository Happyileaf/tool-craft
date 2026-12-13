import { describe, it, expect } from 'vitest';
import {
  base64UrlNoPadDecode,
  base64UrlNoPadEncode,
  fromHex,
  hashScrypt,
  hmacSha256,
  parsePhc,
  pbkdf2HmacSha256,
  scrypt,
  sha256,
  timingSafeEqual,
  toHex,
  utf8Encode,
  validateScryptParams,
  verifyScrypt,
} from './scrypt';

/** RFC 7914 §12 官方测试向量（小参数，适合单测） */
const RFC_VECTORS: Array<{
  password: string;
  salt: string;
  N: number;
  r: number;
  p: number;
  keyLength: number;
  expected: string;
}> = [
  {
    password: '',
    salt: '',
    N: 16,
    r: 1,
    p: 1,
    keyLength: 64,
    expected:
      '77d6576238657b203b19ca42c18a0497f16b4844e3074ae8dfdffa3fede21442fcd0069ded0948f8326a753a0fc81f17e8d3e0fb2e0d3628cf35e20c38d18906',
  },
  {
    password: 'password',
    salt: 'NaCl',
    N: 1024,
    r: 8,
    p: 16,
    keyLength: 64,
    expected:
      'fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b3731622eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640',
  },
  {
    password: 'pleaseletmein',
    salt: 'SodiumChloride',
    N: 16384,
    r: 8,
    p: 1,
    keyLength: 64,
    expected:
      '7023bdcb3afd7348461c06cd81fd38ebfda8fbba904f8e3ea9b543f6545da1f2d5432955613f0fcf62d49705242a9af9e61e85dc0d651e40dfcf017b45575887',
  },
];

describe('SHA-256 / HMAC-SHA256 基础原语', () => {
  it('SHA-256("abc") 匹配 FIPS 180-4 向量', () => {
    expect(toHex(sha256(utf8Encode('abc')))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('SHA-256 空串向量', () => {
    expect(toHex(sha256(utf8Encode('')))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('HMAC-SHA256(RFC 4231 Test Case 1)', () => {
    const key = new Uint8Array(20).fill(0x0b);
    const digest = hmacSha256(key, utf8Encode('Hi There'));
    expect(toHex(digest)).toBe(
      'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
    );
  });

  it('PBKDF2-HMAC-SHA256 匹配 RFC 7914 文档引用向量', () => {
    const dk = pbkdf2HmacSha256(utf8Encode('passwd'), utf8Encode('salt'), 1, 64);
    expect(toHex(dk)).toBe(
      '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783',
    );
  });
});

describe('scrypt RFC 7914 §12 官方向量', () => {
  for (const vector of RFC_VECTORS) {
    it(`N=${vector.N} r=${vector.r} p=${vector.p} password="${vector.password}"`, () => {
      const derived = scrypt(
        utf8Encode(vector.password),
        utf8Encode(vector.salt),
        { N: vector.N, r: vector.r, p: vector.p, keyLength: vector.keyLength },
      );
      expect(toHex(derived)).toBe(vector.expected);
    }, 30000);
  }
});

describe('PHC 封装与解析', () => {
  it('hashScrypt 输出 $scrypt$ 且可往返解析', () => {
    const salt = new Uint8Array(16).fill(7);
    const result = hashScrypt('correct horse', salt, { N: 16, r: 1, p: 1, keyLength: 32 });
    expect(result.phc.startsWith('$scrypt$ln=4,r=1,p=1$')).toBe(true);
    const parsed = parsePhc(result.phc);
    expect(parsed.error).toBeNull();
    expect(parsed.value?.params).toEqual({ N: 16, r: 1, p: 1, keyLength: 32 });
    expect(parsed.value?.salt).toEqual(salt);
    expect(parsed.value?.hash).toEqual(result.derivedKey);
  });

  it('Base64 URL 无填充编解码往返', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const encoded = base64UrlNoPadEncode(bytes);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(base64UrlNoPadDecode(encoded)).toEqual(bytes);
  });

  it('非法 PHC 字符串返回明确错误', () => {
    expect(parsePhc('not-a-phc').error).not.toBeNull();
    expect(parsePhc('$scrypt$ln=x,r=1,p=1$aa$bb').error).not.toBeNull();
    expect(parsePhc('$scrypt$ln=4,r=1$aa$bb').error).not.toBeNull();
  });
});

describe('verifyScrypt 校验', () => {
  it('正确密码通过、错误密码拒绝', () => {
    const phc = hashScrypt('hunter2', new Uint8Array(16).fill(3), {
      N: 16,
      r: 1,
      p: 1,
      keyLength: 32,
    }).phc;
    expect(verifyScrypt('hunter2', phc).valid).toBe(true);
    expect(verifyScrypt('wrong', phc).valid).toBe(false);
  });

  it('损坏的 PHC 返回错误而非抛出', () => {
    const result = verifyScrypt('x', '$scrypt$bad');
    expect(result.valid).toBe(false);
    expect(result.error).not.toBeNull();
  });

  it('恒定时间比较区分长度与内容', () => {
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false);
  });
});

describe('validateScryptParams 参数校验', () => {
  it('N 非 2 的幂或小于 2 报错', () => {
    expect(
      validateScryptParams({ N: 3, r: 8, p: 1, keyLength: 32 }, 16).length,
    ).toBeGreaterThan(0);
    expect(
      validateScryptParams({ N: 1, r: 8, p: 1, keyLength: 32 }, 16).length,
    ).toBeGreaterThan(0);
  });

  it('r、p 越界与盐过长报错', () => {
    expect(
      validateScryptParams({ N: 16, r: 0, p: 1, keyLength: 32 }, 16).length,
    ).toBeGreaterThan(0);
    expect(
      validateScryptParams({ N: 16, r: 8, p: 1, keyLength: 32 }, 2048).length,
    ).toBeGreaterThan(0);
  });

  it('RFC 7914 允许空盐（§12 向量 1）', () => {
    expect(validateScryptParams({ N: 16, r: 1, p: 1, keyLength: 64 }, 0)).toEqual([]);
  });

  it('合法参数无错误', () => {
    expect(
      validateScryptParams({ N: 16384, r: 8, p: 1, keyLength: 32 }, 16),
    ).toEqual([]);
  });

  it('fromHex 拒绝非法十六进制', () => {
    expect(fromHex('zz')).toBeNull();
    expect(fromHex('abc')).toBeNull();
    expect(fromHex('abcd')).toEqual(new Uint8Array([0xab, 0xcd]));
  });
});
