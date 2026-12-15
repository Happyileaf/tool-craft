/**
 * 键盘布局误击转换的核心映射与转换逻辑。
 *
 * 设计要点：
 * - 以物理键位（如 KeyQ、Digit1）为中介，每种布局给出该物理键在
 *   未按 Shift / 按住 Shift 时产生的字符；
 * - 转换时先把“实际系统布局”产生的字符反查到物理键，再取“本以为布局”
 *   在同一物理键上的字符，从而还原用户本来想输入的文本；
 * - 映射为固定小型静态表，仅覆盖主键区 47 个字符键（数字行 + 字母三行），
 *   不依赖任何外部数据集或新依赖。
 */

/** 支持的键盘布局标识 */
export type LayoutId = 'qwerty' | 'dvorak' | 'azerty';

/** 支持的布局标识列表，顺序同时用于界面下拉选项 */
export const LAYOUT_IDS: LayoutId[] = ['qwerty', 'dvorak', 'azerty'];

/**
 * 物理键位表项：[物理键 code, 未按 Shift 的字符, 按住 Shift 的字符]。
 * 物理键 code 参照 US QWERTY 物理位置命名（与 KeyboardEvent.code 一致）。
 */
type KeyTuple = [physicalKey: string, unshifted: string, shifted: string];

export interface PhysicalKey {
  /** 物理键标识（KeyboardEvent.code 风格） */
  id: string;
  /** 未按 Shift 时该键产生的字符 */
  unshifted: string;
  /** 按住 Shift 时该键产生的字符 */
  shifted: string;
}

export interface KeyboardLayout {
  /** 布局标识 */
  id: LayoutId;
  /** 主键区物理键到字符的映射表 */
  keys: PhysicalKey[];
}

/**
 * 标准 US QWERTY 布局：数字行 Shift 为上档符号，字母 Shift 为大写。
 */
const QWERTY_KEYS: KeyTuple[] = [
  // 数字行
  ['Digit1', '1', '!'],
  ['Digit2', '2', '@'],
  ['Digit3', '3', '#'],
  ['Digit4', '4', '$'],
  ['Digit5', '5', '%'],
  ['Digit6', '6', '^'],
  ['Digit7', '7', '&'],
  ['Digit8', '8', '*'],
  ['Digit9', '9', '('],
  ['Digit0', '0', ')'],
  ['Minus', '-', '_'],
  ['Equal', '=', '+'],
  // 字母上行
  ['KeyQ', 'q', 'Q'],
  ['KeyW', 'w', 'W'],
  ['KeyE', 'e', 'E'],
  ['KeyR', 'r', 'R'],
  ['KeyT', 't', 'T'],
  ['KeyY', 'y', 'Y'],
  ['KeyU', 'u', 'U'],
  ['KeyI', 'i', 'I'],
  ['KeyO', 'o', 'O'],
  ['KeyP', 'p', 'P'],
  ['BracketLeft', '[', '{'],
  ['BracketRight', ']', '}'],
  ['Backslash', '\\', '|'],
  // 字母中行（主键行）
  ['KeyA', 'a', 'A'],
  ['KeyS', 's', 'S'],
  ['KeyD', 'd', 'D'],
  ['KeyF', 'f', 'F'],
  ['KeyG', 'g', 'G'],
  ['KeyH', 'h', 'H'],
  ['KeyJ', 'j', 'J'],
  ['KeyK', 'k', 'K'],
  ['KeyL', 'l', 'L'],
  ['Semicolon', ';', ':'],
  ['Quote', "'", '"'],
  // 字母下行
  ['KeyZ', 'z', 'Z'],
  ['KeyX', 'x', 'X'],
  ['KeyC', 'c', 'C'],
  ['KeyV', 'v', 'V'],
  ['KeyB', 'b', 'B'],
  ['KeyN', 'n', 'N'],
  ['KeyM', 'm', 'M'],
  ['Comma', ',', '<'],
  ['Period', '.', '>'],
  ['Slash', '/', '?'],
  // 左上角反引号键
  ['Backquote', '`', '~'],
];

/**
 * 标准 US Dvorak 布局（数字行与 QWERTY 保持一致）。
 * 元音在主键行左侧、常用标点在字母上行最左端，连字符位于 Quote 物理键。
 */
const DVORAK_KEYS: KeyTuple[] = [
  // 数字行（与 QWERTY 相同）
  ['Digit1', '1', '!'],
  ['Digit2', '2', '@'],
  ['Digit3', '3', '#'],
  ['Digit4', '4', '$'],
  ['Digit5', '5', '%'],
  ['Digit6', '6', '^'],
  ['Digit7', '7', '&'],
  ['Digit8', '8', '*'],
  ['Digit9', '9', '('],
  ['Digit0', '0', ')'],
  ['Minus', '[', '{'],
  ['Equal', ']', '}'],
  // 字母上行
  ['KeyQ', "'", '"'],
  ['KeyW', ',', '<'],
  ['KeyE', '.', '>'],
  ['KeyR', 'p', 'P'],
  ['KeyT', 'y', 'Y'],
  ['KeyY', 'f', 'F'],
  ['KeyU', 'g', 'G'],
  ['KeyI', 'c', 'C'],
  ['KeyO', 'r', 'R'],
  ['KeyP', 'l', 'L'],
  ['BracketLeft', '/', '?'],
  ['BracketRight', '=', '+'],
  ['Backslash', '\\', '|'],
  // 字母中行（主键行）
  ['KeyA', 'a', 'A'],
  ['KeyS', 'o', 'O'],
  ['KeyD', 'e', 'E'],
  ['KeyF', 'u', 'U'],
  ['KeyG', 'i', 'I'],
  ['KeyH', 'd', 'D'],
  ['KeyJ', 'h', 'H'],
  ['KeyK', 't', 'T'],
  ['KeyL', 'n', 'N'],
  ['Semicolon', 's', 'S'],
  ['Quote', '-', '_'],
  // 字母下行
  ['KeyZ', ';', ':'],
  ['KeyX', 'q', 'Q'],
  ['KeyC', 'j', 'J'],
  ['KeyV', 'k', 'K'],
  ['KeyB', 'x', 'X'],
  ['KeyN', 'b', 'B'],
  ['KeyM', 'm', 'M'],
  ['Comma', 'w', 'W'],
  ['Period', 'v', 'V'],
  ['Slash', 'z', 'Z'],
  // 左上角反引号键（Dvorak 不重映射该键）
  ['Backquote', '`', '~'],
];

/**
 * 法语 AZERTY 布局（Windows/AFNOR 常见键位的固定简化表）。
 * 数字行默认输出法语符号、Shift 才出数字；死键位用其代表性字符固定表示
 * （BracketLeft 为抑扬符 / 分音符，Backquote 为 ² / 波浪号）。
 */
const AZERTY_KEYS: KeyTuple[] = [
  // 数字行
  ['Digit1', '&', '1'],
  ['Digit2', 'é', '2'],
  ['Digit3', '"', '3'],
  ['Digit4', "'", '4'],
  ['Digit5', '(', '5'],
  ['Digit6', '-', '6'],
  ['Digit7', 'è', '7'],
  ['Digit8', '_', '8'],
  ['Digit9', 'ç', '9'],
  ['Digit0', 'à', '0'],
  ['Minus', ')', '°'],
  ['Equal', '=', '+'],
  // 字母上行（AZERTY 的 A 在 QWERTY 的 Q 物理位置，Z 在 W 位置）
  ['KeyQ', 'a', 'A'],
  ['KeyW', 'z', 'Z'],
  ['KeyE', 'e', 'E'],
  ['KeyR', 'r', 'R'],
  ['KeyT', 't', 'T'],
  ['KeyY', 'y', 'Y'],
  ['KeyU', 'u', 'U'],
  ['KeyI', 'i', 'I'],
  ['KeyO', 'o', 'O'],
  ['KeyP', 'p', 'P'],
  ['BracketLeft', '^', '¨'],
  ['BracketRight', '$', '£'],
  ['Backslash', '*', 'μ'],
  // 字母中行（主键行）
  ['KeyA', 'q', 'Q'],
  ['KeyS', 's', 'S'],
  ['KeyD', 'd', 'D'],
  ['KeyF', 'f', 'F'],
  ['KeyG', 'g', 'G'],
  ['KeyH', 'h', 'H'],
  ['KeyJ', 'j', 'J'],
  ['KeyK', 'k', 'K'],
  ['KeyL', 'l', 'L'],
  ['Semicolon', 'm', 'M'],
  ['Quote', 'ù', '%'],
  // 字母下行（AZERTY 的 W 在 QWERTY 的 Z 物理位置）
  ['KeyZ', 'w', 'W'],
  ['KeyX', 'x', 'X'],
  ['KeyC', 'c', 'C'],
  ['KeyV', 'v', 'V'],
  ['KeyB', 'b', 'B'],
  ['KeyN', 'n', 'N'],
  ['KeyM', ',', '?'],
  ['Comma', ';', '.'],
  ['Period', ':', '/'],
  ['Slash', '!', '§'],
  // 左上角键：上标二 / 波浪号
  ['Backquote', '²', '~'],
];

function toLayout(tuples: KeyTuple[], id: LayoutId): KeyboardLayout {
  return {
    id,
    keys: tuples.map(([keyId, unshifted, shifted]) => ({
      id: keyId,
      unshifted,
      shifted,
    })),
  };
}

/** 三种支持的布局静态表 */
export const KEYBOARD_LAYOUTS: Record<LayoutId, KeyboardLayout> = {
  qwerty: toLayout(QWERTY_KEYS, 'qwerty'),
  dvorak: toLayout(DVORAK_KEYS, 'dvorak'),
  azerty: toLayout(AZERTY_KEYS, 'azerty'),
};

/** 字符在某布局内的反查结果 */
interface CharBinding {
  /** 字符对应的物理键 */
  physicalKey: string;
  /** 该字符是否通过 Shift 打出 */
  shifted: boolean;
}

/**
 * 为单个布局构建“字符 -> 物理键”反查表。
 * 构建时校验同一布局内字符唯一（双射），重复即说明静态表写错，直接抛错。
 */
function buildCharMap(layout: KeyboardLayout): Map<string, CharBinding> {
  const map = new Map<string, CharBinding>();
  for (const key of layout.keys) {
    for (const [char, shifted] of [
      [key.unshifted, false],
      [key.shifted, true],
    ] as const) {
      const existing = map.get(char);
      if (existing) {
        throw new Error(
          `布局 ${layout.id} 中字符「${char}」同时映射到物理键 ${existing.physicalKey} 与 ${key.id}，映射必须双向唯一`,
        );
      }
      map.set(char, { physicalKey: key.id, shifted });
    }
  }
  return map;
}

/** 各布局的字符反查表，模块加载时一次性构建 */
const CHAR_MAPS: Record<LayoutId, Map<string, CharBinding>> = {
  qwerty: buildCharMap(KEYBOARD_LAYOUTS.qwerty),
  dvorak: buildCharMap(KEYBOARD_LAYOUTS.dvorak),
  azerty: buildCharMap(KEYBOARD_LAYOUTS.azerty),
};

/** 物理键 -> 字符的正查表（按 Shift 状态取值） */
const KEY_BINDINGS: Record<LayoutId, Map<string, PhysicalKey>> = {
  qwerty: new Map(KEYBOARD_LAYOUTS.qwerty.keys.map((key) => [key.id, key])),
  dvorak: new Map(KEYBOARD_LAYOUTS.dvorak.keys.map((key) => [key.id, key])),
  azerty: new Map(KEYBOARD_LAYOUTS.azerty.keys.map((key) => [key.id, key])),
};

/** 转换过程中保持原样且不产生警告的字符 */
const PRESERVED_CHARS = new Set([' ', '\n']);

/** 单条无法映射字符的警告信息 */
export interface ConversionWarning {
  /** 字符在原文中的位置（按码点计数，从 0 开始） */
  position: number;
  /** 无法映射的原始字符 */
  char: string;
  /** 无法映射的原因说明 */
  reason: string;
}

/** 误击文本转换结果 */
export interface ConversionResult {
  /** 转换后的文本；无法映射的字符保持原样 */
  output: string;
  /** 无法映射字符的警告列表，按出现顺序排列 */
  warnings: ConversionWarning[];
}

/**
 * 按物理键位把“实际系统布局”下打出的误击文本，还原为“本以为布局”下
 * 本来想输入的文本。
 *
 * @param text 误击文本（空字符串安全返回空结果）
 * @param actualLayoutId 实际系统布局标识
 * @param intendedLayoutId 用户本以为自己在用的布局标识
 * @param actualLabel 实际布局的展示名，用于组织警告文案
 * @returns 转换后的文本与警告列表
 */
export function convertMistype(
  text: string,
  actualLayoutId: LayoutId,
  intendedLayoutId: LayoutId,
  actualLabel?: string,
): ConversionResult {
  if (!text) {
    return { output: '', warnings: [] };
  }

  const actualMap = CHAR_MAPS[actualLayoutId];
  const intendedBindings = KEY_BINDINGS[intendedLayoutId];
  const sourceName = actualLabel ?? actualLayoutId;
  const output: string[] = [];
  const warnings: ConversionWarning[] = [];

  Array.from(text).forEach((char, position) => {
    if (PRESERVED_CHARS.has(char)) {
      output.push(char);
      return;
    }

    const binding = actualMap.get(char);
    if (!binding) {
      output.push(char);
      warnings.push({
        position,
        char,
        reason: `字符「${char}」在${sourceName}布局的主键区没有对应物理键，已保持原样`,
      });
      return;
    }

    const targetKey = intendedBindings.get(binding.physicalKey);
    if (!targetKey) {
      output.push(char);
      warnings.push({
        position,
        char,
        reason: `物理键 ${binding.physicalKey} 不在目标布局映射范围内，已保持原样`,
      });
      return;
    }

    output.push(binding.shifted ? targetKey.shifted : targetKey.unshifted);
  });

  return { output: output.join(''), warnings };
}
