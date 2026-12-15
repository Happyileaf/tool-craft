import { describe, it, expect } from 'vitest';
import {
  CHECK_SYMBOL_ALPHABET,
  CROCKFORD_ALPHABET,
  decodeCrockford,
  encodeBytes,
  encodeCrockford,
  normalizeCrockford,
  validateCrockford,
} from './crockford';

describe('encodeCrockford（已知字节与文本向量）', () => {
  it('字母表为 Crockford 规则且不含 I/L/O/U', () => {
    expect(CROCKFORD_ALPHABET).toBe('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
    expect(CROCKFORD_ALPHABET).not.toMatch(/[ILOU]/);
    expect(CHECK_SYMBOL_ALPHABET).toBe(`${CROCKFORD_ALPHABET}*~$=U`);
  });

  it('已知字节序列编码为固定 Crockford 输出', () => {
    expect(encodeBytes(new Uint8Array([]))).toBe('');
    expect(encodeBytes(new Uint8Array([0, 0, 0]))).toBe('00000');
    expect(encodeBytes(new Uint8Array([255, 255]))).toBe('ZZZG');
    expect(encodeCrockford('f')).toBe('CR');
    expect(encodeCrockford('fo')).toBe('CSQG');
    expect(encodeCrockford('foo')).toBe('CSQPY');
    expect(encodeCrockford('foob')).toBe('CSQPYRG');
    expect(encodeCrockford('fooba')).toBe('CSQPYRK1');
    expect(encodeCrockford('foobar')).toBe('CSQPYRK1E8');
  });

  it('默认无 padding，且编解码往返一致（含 UTF-8 中文）', () => {
    for (const text of ['', 'f', 'foobar', 'Crockford Base32', '中文测试🎉']) {
      const encoded = encodeCrockford(text);
      expect(encoded).not.toContain('=');
      const decoded = decodeCrockford(encoded);
      expect(decoded.error).toBeNull();
      expect(decoded.text).toBe(text);
    }
  });

  it('字节级往返保持原始字节不变（含非 UTF-8 字节）', () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255, 10, 20, 30]);
    const encoded = encodeBytes(bytes);
    const decoded = decodeCrockford(encoded);
    expect(Array.from(decoded.bytes ?? [])).toEqual(Array.from(bytes));
  });
});

describe('空输入', () => {
  it('编码空文本得到空串', () => {
    expect(encodeCrockford('')).toBe('');
    expect(encodeCrockford('', { checkSymbol: true })).toBe('');
  });

  it('解码空串与纯空白得到空文本且无错误', () => {
    expect(decodeCrockford('')).toMatchObject({ text: '', error: null });
    expect(decodeCrockford('   \t ')).toMatchObject({ text: '', error: null });
    expect(decodeCrockford('-', true)).toMatchObject({ text: '', error: null });
  });
});

describe('解码归一化（小写 / 易混字符 / 连字符）', () => {
  it('小写输入可正常解码', () => {
    const decoded = decodeCrockford('csqpyrk1e8');
    expect(decoded.text).toBe('foobar');
    expect(decoded.error).toBeNull();
    expect(decoded.notes.some((note) => note.type === 'lowercase')).toBe(true);
  });

  it('O→0、I/L→1 易混字符归一化并给出提示', () => {
    // CSQPYRK1E8 第 8 位的 1 可等价替换为 I 或 L
    for (const variant of ['CSQPYRKIE8', 'CSQPYRKLE8']) {
      const decoded = decodeCrockford(variant);
      expect(decoded.error).toBeNull();
      expect(decoded.text).toBe('foobar');
      const confusable = decoded.notes.filter((note) => note.type === 'confusable');
      expect(confusable.map((note) => note.position)).toEqual([8]);
    }
    // O→0：把规范串中的 0 替换为 O 后解码结果不变
    expect(decodeCrockford('OOOOO').bytes).toEqual(new Uint8Array([0, 0, 0]));
    expect(decodeCrockford('OOOOO').notes[0]?.type).toBe('confusable');
  });

  it('连字符与空白被忽略并记录位置', () => {
    const decoded = decodeCrockford('CSQP-YRK1-E8');
    expect(decoded.error).toBeNull();
    expect(decoded.text).toBe('foobar');
    expect(decoded.notes.filter((note) => note.type === 'hyphen').map((note) => note.position)).toEqual([
      5,
      10,
    ]);
  });

  it('normalizeCrockford 输出大写且无连字符的规范串', () => {
    expect(normalizeCrockford('csqp-yrk1e8')).toBe('CSQPYRK1E8');
    expect(normalizeCrockford('isopyrk1e8')).toBe('1S0PYRK1E8');
  });
});

describe('check symbol', () => {
  it('启用后在末位追加 37 符号扩展字符集中的校验符', () => {
    const plain = encodeCrockford('foobar');
    const withCheck = encodeCrockford('foobar', { checkSymbol: true });
    expect(withCheck.startsWith(plain)).toBe(true);
    expect(withCheck.length).toBe(plain.length + 1);
    expect(CHECK_SYMBOL_ALPHABET).toContain(withCheck.at(-1));
  });

  it('带校验符的输入可成功验证并解码', () => {
    const withCheck = encodeCrockford('foobar', { checkSymbol: true });
    expect(withCheck).toBe('CSQPYRK1E8R');
    const decoded = decodeCrockford(withCheck, true);
    expect(decoded.error).toBeNull();
    expect(decoded.text).toBe('foobar');
    expect(validateCrockford(withCheck, true).valid).toBe(true);
  });

  it('篡改数据或校验符均明确报告校验失败', () => {
    const tamperedData = decodeCrockford('CSQPYRK1E9R', true);
    expect(tamperedData.text).toBeNull();
    expect(tamperedData.error).toContain('check symbol 校验失败');
    expect(tamperedData.error).toContain('位置 11');

    const tamperedCheck = decodeCrockford('CSQPYRK1E8X', true);
    expect(tamperedCheck.text).toBeNull();
    expect(tamperedCheck.error).toContain('check symbol 校验失败');
  });

  it('校验符单独出现或含非法字符时报错', () => {
    expect(decodeCrockford('R', true).error).toContain('不能单独出现');
    expect(decodeCrockford('CSQPYRK1E8!', true).error).toContain('非法 check symbol 字符');
  });
});

describe('非法字符与无效尾随位', () => {
  it('非法字符报错并给出原始输入位置', () => {
    const decoded = decodeCrockford('CS!QPYRK');
    expect(decoded.text).toBeNull();
    expect(decoded.error).toContain('非法 Crockford Base32 字符 “!”');
    expect(decoded.error).toContain('位置 3');
    expect(validateCrockford('CS!QPYRK').valid).toBe(false);
  });

  it('主字母表排除的 U 被视为非法字符', () => {
    expect(decodeCrockford('CUQ').error).toContain('非法 Crockford Base32 字符 “U”');
  });

  it('无效尾随位（未用位非 0）报错并定位末位符号', () => {
    // 单符号 Z=31（11111），剩余 3 个未用位非 0
    expect(decodeCrockford('Z').error).toContain('无效的尾随位');
    expect(decodeCrockford('Z').error).toContain('位置 1');
    // 双符号 01：末符号 1 的低 2 位为 01，非 0
    expect(decodeCrockford('01').error).toContain('无效的尾随位');
    // 合法尾随位：末符号 4 的低 2 位为 00
    expect(decodeCrockford('04').error).toBeNull();
  });

  it('非合法 UTF-8 字节序列返回中文错误', () => {
    // 0x7F 后再拼出 0xFF 不是合法 UTF-8 首字节
    const decoded = decodeCrockford(encodeBytes(new Uint8Array([0x7f, 0xff])));
    expect(decoded.text).toBeNull();
    expect(decoded.error).toContain('UTF-8');
  });
});
