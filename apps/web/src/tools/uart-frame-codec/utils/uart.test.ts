import { describe, expect, it } from 'vitest';
import {
  computeParityBit,
  encodeByte,
  encodeByteLevels,
  frameBitLength,
  frameTiming,
  parseBitStream,
  parseFrame,
  parseFrames,
  parseHexBytes,
  toHex,
  validateConfig,
  type LogicBit,
  type UartConfig,
} from './uart';

/** 构造配置的便捷函数 */
function cfg(partial: Partial<UartConfig>): UartConfig {
  return {
    dataBits: 8,
    parity: 'none',
    stopBits: 1,
    baudRate: 9600,
    ...partial,
  };
}

describe('8N1 固定向量', () => {
  const config = cfg({});

  it('0x55 位流为 start 0 + LSB-first 01010101 + stop 1', () => {
    // 0x55 = 01010101，LSB-first 数据位仍是 1,0,1,0,1,0,1,0
    expect(encodeByteLevels(0x55, config)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  });

  it('0xA5 = 10100101，LSB-first 数据位 1,0,1,0,0,1,0,1', () => {
    expect(encodeByteLevels(0xa5, config)).toEqual([0, 1, 0, 1, 0, 0, 1, 0, 1, 1]);
  });

  it('标注位角色顺序正确（start/data×8/stop）', () => {
    const roles = encodeByte(0x55, config).map((b) => b.role);
    expect(roles).toEqual([
      'start',
      ...Array.from({ length: 8 }, () => 'data'),
      'stop',
    ]);
  });

  it('帧位数 = 1 + 8 + 0 + 1 = 10', () => {
    expect(frameBitLength(config)).toBe(10);
  });
});

describe('校验位计算', () => {
  it('even：0x55（4 个 1）偶校验位为 0', () => {
    expect(computeParityBit(0x55, cfg({ parity: 'even' }))).toBe(0);
  });

  it('odd：0x55 奇校验位为 1', () => {
    expect(computeParityBit(0x55, cfg({ parity: 'odd' }))).toBe(1);
  });

  it('even：0xA5（4 个 1）偶校验位为 0；奇校验位为 1', () => {
    expect(computeParityBit(0xa5, cfg({ parity: 'even' }))).toBe(0);
    expect(computeParityBit(0xa5, cfg({ parity: 'odd' }))).toBe(1);
  });

  it('mark 恒为 1、space 恒为 0、none 为 null', () => {
    expect(computeParityBit(0x00, cfg({ parity: 'mark' }))).toBe(1);
    expect(computeParityBit(0xff, cfg({ parity: 'space' }))).toBe(0);
    expect(computeParityBit(0x55, cfg({ parity: 'none' }))).toBeNull();
  });

  it('8E1 下 0x55 完整位流含偶校验位 0，共 11 位', () => {
    const bits = encodeByteLevels(0x55, cfg({ parity: 'even' }));
    expect(bits).toHaveLength(11);
    // 起始(1) + 数据(8) + 校验位 index 9
    expect(bits[9]).toBe(0);
    expect(bits[10]).toBe(1);
  });

  it('8O1 下 0x55 奇校验位为 1', () => {
    const bits = encodeByteLevels(0x55, cfg({ parity: 'odd' }));
    expect(bits[9]).toBe(1);
  });

  it('7E1：0x55 仅低 7 位参与，帧位数 1+7+1+1=10', () => {
    const config = cfg({ dataBits: 7, parity: 'even' });
    expect(frameBitLength(config)).toBe(10);
    // 0x55 低 7 位 = 1010101，含 4 个 1 → 偶校验 0
    expect(computeParityBit(0x55, config)).toBe(0);
  });

  it('9 数据位支持 0–511，mark 校验固定 1', () => {
    const config = cfg({ dataBits: 9, parity: 'mark' });
    const bits = encodeByte(511, config);
    expect(bits.filter((b) => b.role === 'data')).toHaveLength(9);
    expect(bits.find((b) => b.role === 'parity')?.level).toBe(1);
  });
});

describe('停止位', () => {
  it('2 停止位：帧位数 1+8+0+2=11，末尾两个 stop', () => {
    const config = cfg({ stopBits: 2 });
    expect(frameBitLength(config)).toBe(11);
    const annotated = encodeByte(0x55, config);
    expect(annotated.slice(-2).every((b) => b.role === 'stop' && b.level === 1)).toBe(true);
  });

  it('1.5 停止位：逻辑帧位数 10.5，但采样位按 2 个 stop', () => {
    const config = cfg({ dataBits: 5, stopBits: 1.5 });
    expect(frameBitLength(config)).toBe(1 + 5 + 0 + 1.5);
    expect(encodeByte(0x1f, config).filter((b) => b.role === 'stop')).toHaveLength(2);
  });
});

describe('时序与吞吐量', () => {
  it('9600 8N1：bitTime≈104.167µs，帧时长 1041.67µs，吞吐≈960 B/s', () => {
    const timing = frameTiming(cfg({ baudRate: 9600 }));
    expect(timing.bitTimeUs).toBeCloseTo(104.1667, 3);
    expect(timing.frameTimeUs).toBeCloseTo(1041.6667, 3);
    expect(timing.frameTimeMs).toBeCloseTo(1.0416667, 5);
    expect(timing.throughputBytesPerSec).toBeCloseTo(960, 6);
  });

  it('115200 8N1：bitTime≈8.6806µs', () => {
    const timing = frameTiming(cfg({ baudRate: 115200 }));
    expect(timing.bitTimeUs).toBeCloseTo(8.680556, 4);
  });
});

describe('解析与往返', () => {
  it('8N1 构造→解析还原 0x55，parity/framing 均通过', () => {
    const config = cfg({});
    const bits = encodeByteLevels(0x55, config);
    const parsed = parseFrame(bits, config);
    expect(parsed.value).toBe(0x55);
    expect(parsed.parityOk).toBe(true);
    expect(parsed.framingOk).toBe(true);
  });

  it('8E1 往返还原并校验 parityBit/expectedParity', () => {
    const config = cfg({ parity: 'even' });
    const bits = encodeByteLevels(0x33, config);
    const parsed = parseFrame(bits, config);
    expect(parsed.value).toBe(0x33);
    expect(parsed.parityBit).toBe(parsed.expectedParity);
    expect(parsed.parityOk).toBe(true);
  });

  it('注入错误校验位可被检出', () => {
    const config = cfg({ parity: 'even' });
    const bits = encodeByteLevels(0x55, config);
    bits[9] = bits[9] === 1 ? 0 : 1;
    const parsed = parseFrame(bits, config);
    expect(parsed.parityOk).toBe(false);
  });

  it('停止位被拉低触发 framing 错误', () => {
    const config = cfg({});
    const bits = encodeByteLevels(0x55, config);
    bits[bits.length - 1] = 0;
    const parsed = parseFrame(bits, config);
    expect(parsed.framingOk).toBe(false);
  });

  it('多帧解析与截断尾部位数', () => {
    const config = cfg({});
    const frameA = encodeByteLevels(0x55, config);
    const frameB = encodeByteLevels(0xa5, config);
    const stream: LogicBit[] = [...frameA, ...frameB, 0, 1];
    const { frames, trailingBits } = parseFrames(stream, config);
    expect(frames).toHaveLength(2);
    expect(frames[0]?.value).toBe(0x55);
    expect(frames[1]?.value).toBe(0xa5);
    expect(trailingBits).toBe(2);
  });

  it('位数不足一帧抛错', () => {
    expect(() => parseFrame([0, 1, 0, 1], cfg({}))).toThrow(/不足一帧/);
  });

  it('首位非起始位 0 抛错', () => {
    const config = cfg({});
    const bits = encodeByteLevels(0x55, config);
    bits[0] = 1;
    expect(() => parseFrame(bits, config)).toThrow(/起始位/);
  });
});

describe('输入解析与参数校验', () => {
  it('parseHexBytes 兼容 0x、冒号、空格', () => {
    expect(parseHexBytes('0x55 A5')).toEqual([0x55, 0xa5]);
    expect(parseHexBytes('55:AA')).toEqual([0x55, 0xaa]);
  });

  it('parseHexBytes 奇数位与非法字符抛错', () => {
    expect(() => parseHexBytes('5')).toThrow(/奇数/);
    expect(() => parseHexBytes('5G')).toThrow(/非十六进制/);
    expect(() => parseHexBytes('')).toThrow(/为空/);
  });

  it('toHex 大写补零', () => {
    expect(toHex([0x5, 0xff, 0xa])).toBe('05 FF 0A');
  });

  it('parseBitStream 去除空白并拒绝非法字符', () => {
    expect(parseBitStream('01 01\n1')).toEqual([0, 1, 0, 1, 1]);
    expect(() => parseBitStream('012')).toThrow(/0、1/);
    expect(() => parseBitStream('  ')).toThrow(/为空/);
  });

  it('非法数据位、波特率、校验、停止位抛错', () => {
    expect(() => validateConfig(cfg({ dataBits: 4 }))).toThrow(/数据位/);
    expect(() => validateConfig(cfg({ dataBits: 10 }))).toThrow(/数据位/);
    expect(() => validateConfig(cfg({ baudRate: 0 }))).toThrow(/波特率/);
    expect(() => validateConfig(cfg({ baudRate: -9600 }))).toThrow(/波特率/);
    expect(() => validateConfig(cfg({ parity: 'bad' as never }))).toThrow(/校验位/);
    expect(() => validateConfig(cfg({ stopBits: 3 as never }))).toThrow(/停止位/);
  });

  it('数据值超数据位范围抛错', () => {
    expect(() => encodeByte(256, cfg({ dataBits: 8 }))).toThrow(/0–255/);
    expect(() => encodeByte(512, cfg({ dataBits: 9 }))).toThrow(/0–511/);
  });
});
