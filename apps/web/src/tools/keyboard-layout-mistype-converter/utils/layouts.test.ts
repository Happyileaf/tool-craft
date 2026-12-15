import { describe, expect, it } from 'vitest';
import {
  KEYBOARD_LAYOUTS,
  LAYOUT_IDS,
  convertMistype,
  type LayoutId,
} from './layouts';

/** 拼接某布局主键区全部物理键的“未按 Shift + 按住 Shift”字符 */
function fullCharSet(layoutId: LayoutId): string {
  return KEYBOARD_LAYOUTS[layoutId].keys
    .flatMap((key) => [key.unshifted, key.shifted])
    .join('');
}

describe('静态布局表结构', () => {
  it('三种布局均覆盖 47 个主键区物理键，且物理键集合与顺序完全一致', () => {
    const baseIds = KEYBOARD_LAYOUTS.qwerty.keys.map((key) => key.id);
    expect(baseIds).toHaveLength(47);
    for (const layoutId of LAYOUT_IDS) {
      const ids = KEYBOARD_LAYOUTS[layoutId].keys.map((key) => key.id);
      expect(ids).toEqual(baseIds);
    }
  });

  it('每种布局内 94 个字符（47 键 × 两档）互不重复，保证双向唯一', () => {
    for (const layoutId of LAYOUT_IDS) {
      const chars = KEYBOARD_LAYOUTS[layoutId].keys.flatMap((key) => [
        key.unshifted,
        key.shifted,
      ]);
      expect(chars).toHaveLength(94);
      expect(new Set(chars).size).toBe(94);
    }
  });

  it('QWERTY 表锁定标准 US 键位的代表性字符', () => {
    const qwerty = KEYBOARD_LAYOUTS.qwerty.keys;
    expect(qwerty.find((key) => key.id === 'Digit2')).toMatchObject({
      unshifted: '2',
      shifted: '@',
    });
    expect(qwerty.find((key) => key.id === 'KeyQ')).toMatchObject({
      unshifted: 'q',
      shifted: 'Q',
    });
    expect(qwerty.find((key) => key.id === 'Slash')).toMatchObject({
      unshifted: '/',
      shifted: '?',
    });
  });

  it('Dvorak 表锁定标准 US Dvorak 键位的代表性字符', () => {
    const dvorak = KEYBOARD_LAYOUTS.dvorak.keys;
    expect(dvorak.find((key) => key.id === 'KeyL')).toMatchObject({
      unshifted: 'n',
      shifted: 'N',
    });
    expect(dvorak.find((key) => key.id === 'Quote')).toMatchObject({
      unshifted: '-',
      shifted: '_',
    });
    expect(dvorak.find((key) => key.id === 'KeyE')).toMatchObject({
      unshifted: '.',
      shifted: '>',
    });
  });

  it('AZERTY 表锁定法语键位的代表性字符（数字行默认出符号、Shift 出数字）', () => {
    const azerty = KEYBOARD_LAYOUTS.azerty.keys;
    expect(azerty.find((key) => key.id === 'KeyQ')).toMatchObject({
      unshifted: 'a',
      shifted: 'A',
    });
    expect(azerty.find((key) => key.id === 'KeyA')).toMatchObject({
      unshifted: 'q',
      shifted: 'Q',
    });
    expect(azerty.find((key) => key.id === 'Digit1')).toMatchObject({
      unshifted: '&',
      shifted: '1',
    });
    expect(azerty.find((key) => key.id === 'KeyM')).toMatchObject({
      unshifted: ',',
      shifted: '?',
    });
  });
});

describe('三种布局两两转换', () => {
  const orderedPairs: Array<[LayoutId, LayoutId]> = LAYOUT_IDS.flatMap(
    (actual) =>
      LAYOUT_IDS.filter((intended) => intended !== actual).map(
        (intended) => [actual, intended] as [LayoutId, LayoutId],
      ),
  );

  it('共覆盖 6 个有序方向', () => {
    expect(orderedPairs).toHaveLength(6);
  });

  it.each(orderedPairs)(
    '%s 布局的完整字符集逐物理键映射为 %s 布局字符集，且无警告',
    (actual, intended) => {
      const source = fullCharSet(actual);
      const expected = fullCharSet(intended);
      const result = convertMistype(source, actual, intended);
      expect(result.output).toBe(expected);
      expect(result.warnings).toEqual([]);
    },
  );

  it.each(orderedPairs)(
    '%s -> %s -> %s 双向转换可完整还原原文',
    (actual, intended) => {
      const source = fullCharSet(actual);
      const forward = convertMistype(source, actual, intended);
      const backward = convertMistype(forward.output, intended, actual);
      expect(backward.output).toBe(source);
      expect(backward.warnings).toEqual([]);
    },
  );
});

describe('QWERTY 与 Dvorak 互转', () => {
  it('QWERTY 肌肉记忆打到 Dvorak 系统：屏幕上的 jdpps 还原为本想输入的 hello', () => {
    // 想打 hello 时手指按 QWERTY 物理键 J D P P S，
    // 系统实际处于 Dvorak，屏幕上得到 jdpps；以 Dvorak 为实际布局还原
    const result = convertMistype('jdpps', 'qwerty', 'dvorak');
    expect(result.output).toBe('hello');
    expect(result.warnings).toEqual([]);
  });

  it('反向：Dvorak 肌肉记忆打到 QWERTY 系统，屏幕上的 hello 还原为 jdpps', () => {
    // 用户按 Dvorak 记忆想打 hello（物理键 J D P P S），系统实际处于 QWERTY，
    // 屏幕上得到 QWERTY 同键字符 hello
    const result = convertMistype('hello', 'dvorak', 'qwerty');
    expect(result.output).toBe('jdpps');
    expect(result.warnings).toEqual([]);
  });

  it('大写字母按 Shift 档还原：H/J 在 Dvorak->QWERTY 下变为 D/H', () => {
    const result = convertMistype('DHJ', 'dvorak', 'qwerty');
    // D 是 KeyH 的 Shift 档 -> QWERTY KeyH Shift = H；H 是 KeyJ Shift -> J；J 是 KeyC Shift -> C
    expect(result.output).toBe('HJC');
  });

  it('数字行与符号跟随物理键：QWERTY 的 @ 与 Dvorak 的 @ 同在 Digit2 上档', () => {
    expect(convertMistype('@', 'qwerty', 'dvorak').output).toBe('@');
    // QWERTY 的 -（Minus 下档）在 Dvorak 同键为 [
    expect(convertMistype('-', 'qwerty', 'dvorak').output).toBe('[');
    // Dvorak 的 -（Quote 下档）在 QWERTY 同键为单引号
    expect(convertMistype('-', 'dvorak', 'qwerty').output).toBe("'");
  });
});

describe('QWERTY 与 AZERTY 互转', () => {
  it('AZERTY 系统上按 QWERTY 记忆打出 qzerty, 123 还原为 awertym !@#（空格保留）', () => {
    const result = convertMistype('qzerty, 123', 'azerty', 'qwerty');
    expect(result.output).toBe('awertym !@#');
    expect(result.warnings).toEqual([]);
  });

  it('反向：QWERTY 系统上按 AZERTY 记忆打出的 awerty m !@# 可还原', () => {
    const result = convertMistype('awerty m !@#', 'qwerty', 'azerty');
    expect(result.output).toBe('qzerty , 123');
  });

  it('大写字母：AZERTY 的 A/W 物理位置对应 QWERTY 的 Q/Z', () => {
    expect(convertMistype('AW', 'azerty', 'qwerty').output).toBe('QZ');
    expect(convertMistype('QZ', 'qwerty', 'azerty').output).toBe('AW');
  });

  it('常见符号：AZERTY 的逗号在 KeyM，对应 QWERTY 的 m；上档问号对应 M', () => {
    expect(convertMistype(',?', 'azerty', 'qwerty').output).toBe('mM');
    expect(convertMistype('mM', 'qwerty', 'azerty').output).toBe(',?');
  });
});

describe('Dvorak 与 AZERTY 互转', () => {
  it('同一物理键字符在两布局间互换且可往返', () => {
    const source = fullCharSet('dvorak');
    const forward = convertMistype(source, 'dvorak', 'azerty');
    expect(forward.warnings).toEqual([]);
    const backward = convertMistype(forward.output, 'azerty', 'dvorak');
    expect(backward.output).toBe(source);
  });
});

describe('空白、未知字符与空输入', () => {
  it('空字符串安全返回空输出与空警告', () => {
    const result = convertMistype('', 'qwerty', 'dvorak');
    expect(result.output).toBe('');
    expect(result.warnings).toEqual([]);
  });

  it('空格与换行保持原样且不产生警告', () => {
    const result = convertMistype('a b\nc', 'qwerty', 'dvorak');
    expect(result.output).toBe('a x\nj');
    expect(result.warnings).toEqual([]);
  });

  it('未知字符保持原样，并记录原始字符、位置与原因', () => {
    const result = convertMistype('a中b', 'qwerty', 'dvorak');
    expect(result.output).toBe('a中x');
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      position: 1,
      char: '中',
    });
    expect(result.warnings[0]?.reason).toContain('没有对应物理键');
  });

  it('多个未知字符逐一记录，位置按码点计数（emoji 占一个位置）', () => {
    const result = convertMistype('a😀\tb', 'qwerty', 'azerty');
    // a 在 QWERTY->AZERTY 下经 KeyA 物理键映射为 q；😀 与 \t 无映射保持原样；b 映射为 b
    expect(result.output).toBe('q😀\tb');
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings.map((warning) => warning.position)).toEqual([1, 2]);
    expect(result.warnings.map((warning) => warning.char)).toEqual([
      '😀',
      '\t',
    ]);
  });

  it('警告文案包含实际布局展示名', () => {
    const result = convertMistype('中', 'azerty', 'qwerty', 'AZERTY');
    expect(result.warnings[0]?.reason).toContain('AZERTY');
  });

  it('同一布局互转时文本保持不变', () => {
    const text = 'Hello, World! 123';
    const result = convertMistype(text, 'qwerty', 'qwerty');
    expect(result.output).toBe(text);
    expect(result.warnings).toEqual([]);
  });
});
