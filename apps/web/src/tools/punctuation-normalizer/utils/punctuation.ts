/**
 * 中英文标点与排版规范化纯函数集合，不依赖 DOM 与 React；
 * 各规则通过 options 独立开关，引号配对使用独立的开合状态机
 */
import { NormalizeRuleEnum, type NormalizeOptions } from '../constants';

/** 各规则命中次数 */
export type NormalizeStats = Record<NormalizeRuleEnum, number>;

/** 规范化结果 */
export interface NormalizeResult {
  /** 规范化后的文本 */
  output: string;
  /** 各规则命中次数 */
  stats: NormalizeStats;
  /** 总替换次数 */
  totalReplacements: number;
}

function emptyStats(): NormalizeStats {
  return {
    [NormalizeRuleEnum.QUOTES]: 0,
    [NormalizeRuleEnum.DASHES]: 0,
    [NormalizeRuleEnum.ELLIPSIS]: 0,
    [NormalizeRuleEnum.REPEATED]: 0,
    [NormalizeRuleEnum.CJK_SPACING]: 0,
    [NormalizeRuleEnum.CAPITALIZE]: 0,
  };
}

/**
 * 直引号按开合状态机配对为弯引号；先双引号后单引号，换行不重置开合状态
 *
 * @param input - 原始文本
 * @returns 替换后的文本与替换的引号字符数
 */
function pairQuotes(input: string): { output: string; count: number } {
  let transformedCount = 0;

  function transform(straight: string, open: string, close: string, text: string): string {
    let isOpen = true;
    let count = 0;
    let result = '';
    for (const char of text) {
      if (char === straight) {
        result += isOpen ? open : close;
        isOpen = !isOpen;
        count += 1;
      } else {
        result += char;
      }
    }
    transformedCount += count;
    return result;
  }

  // 先处理双引号，再处理单引号，避免互相干扰
  const doubleQuoted = transform('"', '“', '”', input);
  const singleQuoted = transform("'", '‘', '’', doubleQuoted);
  return { output: singleQuoted, count: transformedCount };
}

/** 独立的连字符替换：先 --- 再 --，且要求两侧为空白或字符串边界，避免破坏连写词；边界空白需保留 */
function normalizeDashes(input: string): { output: string; count: number } {
  let count = 0;
  const output = input
    .replace(/(^|\s)---(\s|$)/g, (_match, before: string, after: string) => {
      count += 1;
      return `${before}—${after}`;
    })
    .replace(/(^|\s)--(\s|$)/g, (_match, before: string, after: string) => {
      count += 1;
      return `${before}–${after}`;
    });
  return { output, count };
}

/** 连续 3 个及以上英文点压成一个中文省略号 … */
function normalizeEllipsis(input: string): { output: string; count: number } {
  let count = 0;
  const output = input.replace(/\.{3,}/g, () => {
    count += 1;
    return '…';
  });
  return { output, count };
}

/** 句末标点（中英文的。！？!.?）允许连续保留 2 个，其余标点连续出现时压缩为 1 个 */
function collapseRepeated(input: string): { output: string; count: number } {
  const sentenceEnders = new Set(['。', '！', '？', '.', '!', '?']);
  let count = 0;
  let output = '';
  let runChar = '';
  let runLength = 0;

  function flush(): void {
    if (!runChar) {
      return;
    }
    const limit = sentenceEnders.has(runChar) ? 2 : 1;
    const kept = Math.min(runLength, limit);
    count += runLength - kept;
    output += runChar.repeat(kept);
    runChar = '';
    runLength = 0;
  }

  for (const char of input) {
    if (/[。！？，；,.!?;]/.test(char)) {
      if (char === runChar) {
        runLength += 1;
      } else {
        flush();
        runChar = char;
        runLength = 1;
      }
    } else {
      flush();
      output += char;
    }
  }
  flush();
  return { output, count };
}

/** 中日韩文字（汉字、假名、韩文音节） */
const CJK = '\\u3040-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uac00-\\ud7af\\uf900-\\ufaff';
/** 拉丁字母与数字 */
const LATIN = 'A-Za-z0-9';

/** 在 CJK 与拉丁字母/数字之间补一个半角空格；已有空格不重复添加，拉丁内部不处理 */
function addCjkSpacing(input: string): { output: string; count: number } {
  let count = 0;
  const before = input;
  const output = input
    .replace(new RegExp(`([${CJK}])([${LATIN}])`, 'g'), '$1 $2')
    .replace(new RegExp(`([${LATIN}])([${CJK}])`, 'g'), '$1 $2');
  count = output.length - before.length;
  return { output, count };
}

/** 英文句号/问号/感叹号后的首个英文字母大写 */
function capitalizeSentenceStart(input: string): { output: string; count: number } {
  let count = 0;
  const output = input.replace(/[.!?]\s*([a-z])/g, (match, letter: string) => {
    count += 1;
    return match.replace(letter, letter.toUpperCase());
  });
  return { output, count };
}

/**
 * 按启用的规则依次规范化文本；规则顺序：引号 → 破折号 → 省略号 → 重复标点 → 中英文空格 → 句首大写
 */
export function normalizeText(input: string, options: NormalizeOptions): NormalizeResult {
  const stats = emptyStats();
  let output = input;

  if (options[NormalizeRuleEnum.QUOTES]) {
    const step = pairQuotes(output);
    output = step.output;
    stats[NormalizeRuleEnum.QUOTES] = step.count;
  }
  if (options[NormalizeRuleEnum.DASHES]) {
    const step = normalizeDashes(output);
    output = step.output;
    stats[NormalizeRuleEnum.DASHES] = step.count;
  }
  if (options[NormalizeRuleEnum.ELLIPSIS]) {
    const step = normalizeEllipsis(output);
    output = step.output;
    stats[NormalizeRuleEnum.ELLIPSIS] = step.count;
  }
  if (options[NormalizeRuleEnum.REPEATED]) {
    const step = collapseRepeated(output);
    output = step.output;
    stats[NormalizeRuleEnum.REPEATED] = step.count;
  }
  if (options[NormalizeRuleEnum.CJK_SPACING]) {
    const step = addCjkSpacing(output);
    output = step.output;
    stats[NormalizeRuleEnum.CJK_SPACING] = step.count;
  }
  if (options[NormalizeRuleEnum.CAPITALIZE]) {
    const step = capitalizeSentenceStart(output);
    output = step.output;
    stats[NormalizeRuleEnum.CAPITALIZE] = step.count;
  }

  const totalReplacements = Object.values(stats).reduce((sum, value) => sum + value, 0);
  return { output, stats, totalReplacements };
}
