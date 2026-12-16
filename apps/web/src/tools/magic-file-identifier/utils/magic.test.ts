import { describe, expect, it } from 'vitest';
import type { MagicFormatId } from '../constants';
import {
  compareFileNameExtension,
  getFileNameExtension,
  identifyMagicBytes,
  parseHexInput,
} from './magic';

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function ascii(value: string): number[] {
  return Array.from(value, (character) => character.charCodeAt(0));
}

function identify(...values: number[]) {
  return identifyMagicBytes(bytes(...values));
}

function expectFormat(values: number[], id: MagicFormatId) {
  const matches = identifyMagicBytes(Uint8Array.from(values));
  expect(matches.map((match) => match.id)).toContain(id);
  return matches.find((match) => match.id === id);
}

describe('parseHexInput', () => {
  it('支持空格、换行、制表符和每段 0x 前缀', () => {
    expect(parseHexInput('0x89 50 4E\r\n47\t0x0d')).toEqual(
      bytes(0x89, 0x50, 0x4e, 0x47, 0x0d),
    );
  });

  it('允许连续书写且忽略首尾空白', () => {
    expect(parseHexInput('  89504e47  ')).toEqual(
      bytes(0x89, 0x50, 0x4e, 0x47),
    );
  });

  it('空字符串和纯空白均返回空字节，不报错', () => {
    expect(parseHexInput('')).toHaveLength(0);
    expect(parseHexInput('  \r\n')).toHaveLength(0);
  });

  it('奇数长度明确报错', () => {
    expect(() => parseHexInput('ABC')).toThrow(/奇数/);
  });

  it('非法字符明确报错，不会静默跳过', () => {
    expect(() => parseHexInput('89 50 ZZ 47')).toThrow(/非法十六进制字符/);
    expect(() => parseHexInput('89x0')).toThrow(/非法/);
  });
});

describe('identifyMagicBytes', () => {
  it('识别 PNG 并返回偏移、MIME 与签名字节', () => {
    const match = expectFormat(
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      'png',
    );
    expect(match?.offset).toBe(0);
    expect(match?.mimeType).toBe('image/png');
    expect(match?.signature).toBe('89 50 4E 47 0D 0A 1A 0A');
    expect(match?.description).toContain('PNG');
  });

  it('识别 PDF', () => {
    const match = expectFormat(ascii('%PDF-1.7'), 'pdf');
    expect(match?.offset).toBe(0);
    expect(match?.signature).toBe('25 50 44 46');
  });

  it('识别 ZIP，并提示 JAR/APK/Office 等派生容器', () => {
    const match = expectFormat([0x50, 0x4b, 0x03, 0x04], 'zip');
    expect(match?.name).toContain('ZIP');
    expect(match?.note).toContain('JAR');
    expect(match?.note).toContain('APK');
    expect(match?.note).toContain('Office');
  });

  it('识别空 ZIP 与跨卷 ZIP 的起始签名', () => {
    expectFormat([0x50, 0x4b, 0x05, 0x06], 'zip');
    expectFormat([0x50, 0x4b, 0x07, 0x08], 'zip');
  });

  it('MP4 使用偏移 4 的 ftyp，而不是要求文件以 ftyp 开头', () => {
    const match = expectFormat(
      [0x00, 0x00, 0x00, 0x18, ...ascii('ftypisom')],
      'mp4',
    );
    expect(match?.offset).toBe(4);
    expect(match?.signature).toBe('66 74 79 70');
  });

  it('识别未知二进制时返回空候选，不猜测类型', () => {
    expect(identify(0x00, 0x01, 0x02, 0x03, 0xfe, 0xff)).toEqual([]);
  });

  it('空字节返回空候选', () => {
    expect(identifyMagicBytes(new Uint8Array())).toEqual([]);
  });

  it('截断的 PNG 头不会误匹配', () => {
    expect(identify(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a)).toEqual([]);
  });

  it('只有 RIFF 而缺少 WEBP/WAVE 关联标识时不会误判', () => {
    const riff = [...ascii('RIFF'), 0x04, 0x00, 0x00, 0x00];
    expect(identifyMagicBytes(Uint8Array.from(riff))).toEqual([]);
    expectFormat([...riff, ...ascii('WEBP')], 'webp');
    expectFormat([...riff, ...ascii('WAVE')], 'wav');
  });

  it('缺少完整 ftyp 的短文件头不会误判为 MP4', () => {
    expect(identify(0x00, 0x00, 0x00, 0x18, 0x66, 0x74)).toEqual([]);
  });

  it('识别 JPEG、GIF、WebP、GZIP、7z、RAR、ELF 和 SQLite', () => {
    expectFormat([0xff, 0xd8, 0xff, 0xe0], 'jpeg');
    expectFormat(ascii('GIF87a'), 'gif');
    expectFormat(ascii('GIF89a'), 'gif');
    expectFormat([0x1f, 0x8b, 0x08], 'gzip');
    expectFormat([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], '7z');
    expectFormat([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00], 'rar');
    expectFormat([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00], 'rar');
    expectFormat([0x7f, 0x45, 0x4c, 0x46, 0x02], 'elf');
    expectFormat([
      ...ascii('SQLite format 3'),
      0x00,
      0x10,
      0x00,
    ], 'sqlite');
  });

  it('识别 ID3 或 MPEG 帧同步开头的 MP3', () => {
    expectFormat(ascii('ID3\x04\x00\x00'), 'mp3');
    const frame = expectFormat([0xff, 0xfb, 0x90, 0x00], 'mp3');
    expect(frame?.description).toContain('帧同步');
  });

  it('每个候选都包含偏移、签名描述和完整扩展名/MIME 信息', () => {
    const matches = identifyMagicBytes(
      Uint8Array.from([...ascii('%PDF-1.7'), 0x0a]),
    );
    for (const match of matches) {
      expect(match.extensions.length).toBeGreaterThan(0);
      expect(match.mimeType).toContain('/');
      expect(match.signature.length).toBeGreaterThan(0);
      expect(match.evidence.length).toBeGreaterThan(0);
      expect(Number.isInteger(match.offset)).toBe(true);
    }
  });
});

describe('文件名扩展名对照', () => {
  const png = identify(
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  )[0];

  it('仅在提供文件名时返回对照结果', () => {
    expect(compareFileNameExtension('', png)).toBeNull();
    expect(compareFileNameExtension('   ', png)).toBeNull();
  });

  it('大小写不敏感并兼容路径中的文件名', () => {
    expect(getFileNameExtension('/tmp/photo.PNG')).toBe('png');
    expect(compareFileNameExtension('photo.PNG', png)?.status).toBe('match');
    expect(compareFileNameExtension('C:\\tmp\\photo.jpg', png)?.status).toBe(
      'mismatch',
    );
  });

  it('未知格式不直接判定扩展名错误', () => {
    const comparison = compareFileNameExtension('file.png');
    expect(comparison?.status).toBe('unknown');
    expect(comparison?.message).toContain('无法判断');
  });

  it('无扩展名或仅有点号结尾时提示无法对照', () => {
    expect(compareFileNameExtension('README', png)?.status).toBe('missing');
    expect(compareFileNameExtension('README.', png)?.status).toBe('missing');
  });
});
