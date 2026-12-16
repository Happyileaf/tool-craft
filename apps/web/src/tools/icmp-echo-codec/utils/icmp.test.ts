import { describe, expect, it } from 'vitest';
import {
  buildIcmpEcho,
  buildLayout,
  bytesToCompactHex,
  bytesToHex,
  internetChecksum,
  parseHex,
  parseIcmpEcho,
} from './icmp';

// 独立按 RFC 1071 计算的已知向量：8 字节头 + 3 字节 "abc" 载荷，报文总长 11（奇数）。
const REQUEST = '08 00 21 68 12 34 00 01 61 62 63';
const REPLY = '00 00 29 68 12 34 00 01 61 62 63';

describe('parseIcmpEcho', () => {
  it('精确解析已知 Echo Request 的字段、载荷与校验和', () => {
    const result = parseIcmpEcho(REQUEST);
    expect(result.ok).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.warnings).toEqual([]);

    const packet = result.packet!;
    expect(packet.type).toBe(8);
    expect(packet.code).toBe(0);
    expect(packet.checksum).toBe(0x2168);
    expect(packet.expectedChecksum).toBe(0x2168);
    expect(packet.checksumValid).toBe(true);
    expect(packet.identifier).toBe(0x1234);
    expect(packet.sequence).toBe(1);
    expect(packet.payload).toEqual([0x61, 0x62, 0x63]);
    expect(packet.totalLength).toBe(11);
    expect(packet.raw).toHaveLength(11);
    expect(bytesToHex(packet.raw)).toBe(REQUEST);
    expect(bytesToCompactHex(packet.raw)).toBe('0800216812340001616263');
  });

  it('识别 Echo Reply 并验证其独立已知校验和', () => {
    const result = parseIcmpEcho(REPLY);
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.packet!.type).toBe(0);
    expect(result.packet!.checksum).toBe(0x2968);
    expect(result.packet!.expectedChecksum).toBe(0x2968);
    expect(result.packet!.checksumValid).toBe(true);
    expect(result.packet!.identifier).toBe(0x1234);
    expect(result.packet!.sequence).toBe(1);
  });

  it('接受空载荷的 8 字节报文', () => {
    const result = parseIcmpEcho('08 00 F7 FF 00 00 00 00');
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.packet!.checksum).toBe(0xf7ff);
    expect(result.packet!.checksumValid).toBe(true);
    expect(result.packet!.payload).toEqual([]);
    expect(result.packet!.totalLength).toBe(8);
  });

  it('支持连续十六进制、换行、大小写与 0x 前缀', () => {
    const result = parseIcmpEcho('0x08002168\n0x12340001\r\n61 62 63');
    expect(result.ok).toBe(true);
    expect(result.packet!.checksumValid).toBe(true);

    const prefixedBytes = parseIcmpEcho('0x08 0x00 0x21 0x68 0x12 0x34 0x00 0x01 0x61 0x62 0x63');
    expect(prefixedBytes.ok).toBe(true);
    expect(prefixedBytes.packet!.raw).toEqual(result.packet!.raw);
  });

  it('拒绝奇数个十六进制数字且不自动补零', () => {
    const result = parseIcmpEcho('08 00 21 6');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('奇数个');
    expect(result.packet).toBeUndefined();
  });

  it('拒绝非法十六进制字符', () => {
    const result = parseIcmpEcho('08 00 GG 00');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('非法字符 "G"');
  });

  it('短于 8 字节固定头时明确报错', () => {
    const result = parseIcmpEcho('08 00 21 68 12 34 00');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('至少需要 8 字节');
    expect(result.error).toContain('当前只有 7 字节');
  });

  it('非 Echo 类型仍可解析通用头部，但给出明确警告且不猜测 identifier/sequence', () => {
    // Type=3（Destination Unreachable）、Code=0，校验和由独立计算得到 FCFF。
    const result = parseIcmpEcho('03 00 FC FF 00 00 00 00');
    expect(result.ok).toBe(true);
    expect(result.packet!.type).toBe(3);
    expect(result.packet!.checksumValid).toBe(true);
    expect(result.packet!.identifier).toBeNull();
    expect(result.packet!.sequence).toBeNull();
    expect(result.warnings.join('\n')).toContain('不是 ICMPv4 Echo Request（8）或 Echo Reply（0）');
    expect(result.warnings.join('\n')).toContain('不能解释为 Identifier / Sequence');
  });

  it('Echo 的 code 非零时给出警告', () => {
    const result = parseIcmpEcho('08 01 21 67 12 34 00 01 61 62 63');
    expect(result.ok).toBe(true);
    expect(result.packet!.code).toBe(1);
    expect(result.packet!.checksumValid).toBe(true);
    expect(result.warnings.join('\n')).toContain('Code 应固定为 0，当前为 1');
  });

  it('错误 checksum 明确失败，并给出精确的报文值与重算值', () => {
    const result = parseIcmpEcho('08 00 21 69 12 34 00 01 61 62 63');
    expect(result.ok).toBe(true);
    expect(result.packet!.checksum).toBe(0x2169);
    expect(result.packet!.expectedChecksum).toBe(0x2168);
    expect(result.packet!.checksumValid).toBe(false);
    expect(result.warnings.join('\n')).toContain('校验和错误');
    expect(result.warnings.join('\n')).toContain('0x2169');
    expect(result.warnings.join('\n')).toContain('0x2168');
  });
});

describe('RFC 1071 奇数字节校验和', () => {
  it('偶数长度标准向量 00 01 F2 03 F4 F5 F6 F7 → 220D', () => {
    const decoded = parseHex('00 01 F2 03 F4 F5 F6 F7');
    expect(decoded.ok).toBe(true);
    expect(internetChecksum(decoded.bytes)).toBe(0x220d);
  });

  it('奇数长度末字节作为高字节补零：F2 03 F4 → 19FB', () => {
    const decoded = parseHex('F2 03 F4');
    expect(decoded.ok).toBe(true);
    expect(internetChecksum(decoded.bytes)).toBe(0x19fb);
  });
});

describe('buildIcmpEcho', () => {
  it('构造已知 Request 的精确字节和校验和', () => {
    const result = buildIcmpEcho({
      type: 8,
      identifier: 0x1234,
      sequence: 1,
      payloadHex: '61 62 63',
    });
    expect(result.ok).toBe(true);
    expect(result.checksum).toBe(0x2168);
    expect(result.hex).toBe(REQUEST);
    expect(result.compact).toBe('0800216812340001616263');
    expect(result.bytes).toEqual([
      0x08, 0x00, 0x21, 0x68, 0x12, 0x34, 0x00, 0x01, 0x61, 0x62, 0x63,
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('构造已知 Reply 的精确字节和校验和', () => {
    const result = buildIcmpEcho({
      type: 0,
      identifier: 0x1234,
      sequence: 1,
      payloadHex: '616263',
    });
    expect(result.ok).toBe(true);
    expect(result.checksum).toBe(0x2968);
    expect(result.hex).toBe(REPLY);
  });

  it('空 payload 生成 8 字节报文，identifier/sequence 允许为 0', () => {
    const result = buildIcmpEcho({ type: 8, identifier: 0, sequence: 0, payloadHex: '' });
    expect(result.ok).toBe(true);
    expect(result.hex).toBe('08 00 F7 FF 00 00 00 00');
    expect(result.bytes).toHaveLength(8);
  });

  it('identifier/sequence 支持 65535 并按大端写入', () => {
    const result = buildIcmpEcho({
      type: 8,
      identifier: 0xffff,
      sequence: 0xffff,
      payloadHex: '',
    });
    expect(result.ok).toBe(true);
    expect(result.bytes?.slice(4, 8)).toEqual([0xff, 0xff, 0xff, 0xff]);
  });

  it('构造后解析往返，且字段与奇数长度 payload 均可复现', () => {
    const built = buildIcmpEcho({
      type: 0,
      identifier: 0xbeef,
      sequence: 42,
      payloadHex: '0x01 02 03',
    });
    expect(built.ok).toBe(true);

    const parsed = parseIcmpEcho(built.hex!);
    expect(parsed.ok).toBe(true);
    expect(parsed.packet!.type).toBe(0);
    expect(parsed.packet!.identifier).toBe(0xbeef);
    expect(parsed.packet!.sequence).toBe(42);
    expect(parsed.packet!.payload).toEqual([1, 2, 3]);
    expect(parsed.packet!.totalLength).toBe(11);
    expect(parsed.packet!.checksumValid).toBe(true);
  });

  it('相同输入可复现，字段变化会反映到对应字节', () => {
    const input = { type: 8, identifier: 0x1234, sequence: 1, payloadHex: 'AA' };
    const first = buildIcmpEcho(input);
    const second = buildIcmpEcho(input);
    const changed = buildIcmpEcho({ ...input, sequence: 2 });
    expect(first.compact).toBe(second.compact);
    expect(changed.bytes?.[6]).toBe(0);
    expect(changed.bytes?.[7]).toBe(2);
    expect(changed.bytes?.[7]).not.toBe(first.bytes?.[7]);
  });

  it('payload 奇数个十六进制数字时拒绝构造', () => {
    const result = buildIcmpEcho({
      type: 8,
      identifier: 1,
      sequence: 1,
      payloadHex: 'A B C',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Payload 非法');
    expect(result.error).toContain('奇数个');
  });

  it('payload 含非法字符时拒绝构造', () => {
    const result = buildIcmpEcho({
      type: 8,
      identifier: 1,
      sequence: 1,
      payloadHex: 'DE AD BEEF ZZ',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Payload 非法');
  });

  it('拒绝越界 identifier/sequence 与非零 code', () => {
    const invalidIdentifier = buildIcmpEcho({
      type: 8,
      identifier: 65536,
      sequence: 1,
      payloadHex: '',
    });
    expect(invalidIdentifier.ok).toBe(false);
    expect(invalidIdentifier.error).toContain('Identifier');

    const invalidSequence = buildIcmpEcho({
      type: 8,
      identifier: 1,
      sequence: -1,
      payloadHex: '',
    });
    expect(invalidSequence.ok).toBe(false);
    expect(invalidSequence.error).toContain('Sequence');

    const invalidCode = buildIcmpEcho({
      type: 8,
      code: 1,
      identifier: 1,
      sequence: 1,
      payloadHex: '',
    });
    expect(invalidCode.ok).toBe(false);
    expect(invalidCode.error).toContain('Code 固定为 0');
  });

  it('关闭自动校验和时写入 0000 并提示', () => {
    const result = buildIcmpEcho({
      type: 8,
      identifier: 1,
      sequence: 1,
      payloadHex: '',
      autoChecksum: false,
    });
    expect(result.ok).toBe(true);
    expect(result.checksum).toBe(0);
    expect(result.bytes?.slice(2, 4)).toEqual([0, 0]);
    expect(result.warnings.join('')).toContain('关闭自动校验和');
  });
});

describe('字段偏移', () => {
  it('Echo 字段偏移连续，payload 从 8 开始且长度覆盖总报文', () => {
    const packet = parseIcmpEcho(REQUEST).packet!;
    const rows = buildLayout(packet);
    expect(rows.map((row) => row.offset)).toEqual([0, 1, 2, 4, 6, 8]);
    expect(rows.map((row) => row.length)).toEqual([1, 1, 2, 2, 2, 3]);
    expect(rows.reduce((sum, row) => sum + row.length, 0)).toBe(11);
  });
});
