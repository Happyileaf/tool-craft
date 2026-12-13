import { describe, it, expect } from 'vitest';
import { decodeInput } from './input';

describe('decodeInput 输入解码', () => {
  it('text 按 UTF-8 编码，支持中文多字节', () => {
    const bytes = decodeInput('ab你好', 'text');
    // a=0x61 b=0x62，"你"=e4bda0，"好"=e5a5bd
    expect(Array.from(bytes)).toEqual([
      0x61, 0x62, 0xe4, 0xbd, 0xa0, 0xe5, 0xa5, 0xbd,
    ]);
  });

  it('hex 去除空白与 0x 前缀后正确解析', () => {
    expect(Array.from(decodeInput('0xdead BEAF', 'hex'))).toEqual([
      0xde, 0xad, 0xbe, 0xaf,
    ]);
  });

  it('空 hex 返回零长度字节', () => {
    expect(decodeInput('   ', 'hex').length).toBe(0);
  });

  it('奇数长度 hex 抛错', () => {
    expect(() => decodeInput('abc', 'hex')).toThrow('偶数个十六进制');
  });

  it('含非 hex 字符抛错', () => {
    expect(() => decodeInput('zz', 'hex')).toThrow('十六进制');
  });

  it('base64 正确解码（含填充）', () => {
    // "abc" 的 base64 为 YWJj
    expect(Array.from(decodeInput('YWJj', 'base64'))).toEqual([0x61, 0x62, 0x63]);
  });

  it('base64 容忍空白换行', () => {
    expect(Array.from(decodeInput('YW Jj\n', 'base64'))).toEqual([0x61, 0x62, 0x63]);
  });

  it('非法 base64 抛错', () => {
    expect(() => decodeInput('!!!', 'base64')).toThrow('Base64');
  });

  it('空 base64 返回零长度字节', () => {
    expect(decodeInput('', 'base64').length).toBe(0);
  });
});
