export type SamplingMode = 'random' | 'systematic';
export type OutputFormat = 'raw' | 'numbered';

export interface LogLine {
  lineNumber: number;
  text: string;
}

export interface PreparedLogLines {
  totalLines: number;
  blankLineCount: number;
  candidates: LogLine[];
}

export interface SamplingOptions {
  count: number;
  seed: string | number;
  mode?: SamplingMode;
  includeBlankLines?: boolean;
  outputFormat?: OutputFormat;
}

export interface SamplingResult {
  totalLines: number;
  blankLineCount: number;
  candidateCount: number;
  requestedCount: number;
  sampledCount: number;
  duplicateLineNumbers: number;
  isCapped: boolean;
  lines: LogLine[];
  output: string;
}

/**
 * 按 LF 或 CRLF 拆分日志。末尾换行视为行终止符，不额外制造一个空行。
 */
export function splitLogLines(input: string): string[] {
  if (input === '') {
    return [];
  }

  const lines = input.split(/\r?\n/);
  if (input.endsWith('\n')) {
    lines.pop();
  }
  return lines;
}

/**
 * 扫描全部行并生成候选索引；原始行号始终从 1 开始。
 */
export function prepareLogLines(input: string, includeBlankLines = false): PreparedLogLines {
  const lines = splitLogLines(input);
  const candidates: LogLine[] = [];
  let blankLineCount = 0;

  lines.forEach((text, index) => {
    const isBlank = text.trim() === '';
    if (isBlank) {
      blankLineCount += 1;
    }
    if (includeBlankLines || !isBlank) {
      candidates.push({ lineNumber: index + 1, text });
    }
  });

  return {
    totalLines: lines.length,
    blankLineCount,
    candidates,
  };
}

/** FNV-1a 与种子混合，确保字符串种子在不同运行环境中得到相同状态。 */
function hashSeed(seed: string | number): number {
  const value = String(seed);
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  hash ^= value.length;
  return hash >>> 0;
}

/** mulberry32 确定性伪随机数生成器，不依赖 Math.random。 */
function createSeededRandom(seed: string | number): () => number {
  let state = hashSeed(seed);

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function compareByLineNumber(a: LogLine, b: LogLine): number {
  return a.lineNumber - b.lineNumber;
}

/**
 * 随机无放回抽取：仅洗牌前 count 个位置，避免为小样本打乱整个大数组。
 */
function sampleRandom(candidates: LogLine[], count: number, random: () => number): LogLine[] {
  const working = candidates.slice();
  const selected: LogLine[] = [];

  for (let index = 0; index < count; index += 1) {
    const swapIndex = index + Math.floor(random() * (working.length - index));
    const current = working[index]!;
    const swapped = working[swapIndex]!;
    working[index] = swapped;
    working[swapIndex] = current;
    selected.push(swapped);
  }

  return selected.sort(compareByLineNumber);
}

/**
 * 循环等距抽样：随机起点加上按 n/count 计算的原始偏移，最后按行号排序。
 */
function sampleSystematic(
  candidates: LogLine[],
  count: number,
  random: () => number,
): LogLine[] {
  const total = candidates.length;
  const start = Math.floor(random() * total);
  const selected: LogLine[] = [];

  for (let index = 0; index < count; index += 1) {
    const offset = Math.floor((index * total) / count);
    const candidateIndex = (start + offset) % total;
    selected.push(candidates[candidateIndex]!);
  }

  return selected.sort(compareByLineNumber);
}

export function formatSampledLines(
  lines: LogLine[],
  outputFormat: OutputFormat = 'raw',
): string {
  return lines
    .map((line) => (outputFormat === 'numbered' ? `[${line.lineNumber}] ${line.text}` : line.text))
    .join('\n');
}

/**
 * 从已扫描的候选行中抽样。请求数量大于候选数时抽取全部候选，不重复。
 */
export function samplePreparedLines(
  prepared: PreparedLogLines,
  options: SamplingOptions,
): SamplingResult {
  const { count, seed, mode = 'random', outputFormat = 'raw' } = options;

  if (!Number.isInteger(count) || count <= 0) {
    throw new Error('抽样数量必须是大于 0 的整数');
  }

  const candidates = prepared.candidates;
  const candidateCount = candidates.length;
  const sampledCount = Math.min(count, candidateCount);
  const isCapped = count > candidateCount;

  let lines: LogLine[];
  if (sampledCount === 0) {
    lines = [];
  } else if (sampledCount === candidateCount) {
    lines = candidates.slice().sort(compareByLineNumber);
  } else {
    const random = createSeededRandom(seed);
    lines =
      mode === 'systematic'
        ? sampleSystematic(candidates, sampledCount, random)
        : sampleRandom(candidates, sampledCount, random);
  }

  const uniqueLineNumbers = new Set(lines.map((line) => line.lineNumber)).size;

  return {
    totalLines: prepared.totalLines,
    blankLineCount: prepared.blankLineCount,
    candidateCount,
    requestedCount: count,
    sampledCount: lines.length,
    duplicateLineNumbers: lines.length - uniqueLineNumbers,
    isCapped,
    lines,
    output: formatSampledLines(lines, outputFormat),
  };
}

/**
 * 解析并抽样日志的完整纯函数入口。
 */
export function sampleLogLines(input: string, options: SamplingOptions): SamplingResult {
  const prepared = prepareLogLines(input, options.includeBlankLines ?? false);
  return samplePreparedLines(prepared, options);
}
