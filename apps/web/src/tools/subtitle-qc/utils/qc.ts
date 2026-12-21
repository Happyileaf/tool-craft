import { MAX_CUE_COUNT, MAX_INPUT_CHARACTERS } from '../constants';
import {
  parseTimingLine,
  selectVttCueBlocks,
  splitBlocks,
} from '../../srt-vtt-converter/utils/subtitle';

export type SubtitleFormat = 'srt' | 'vtt';
export type SubtitleFormatOption = 'auto' | SubtitleFormat;
export type QcSeverity = 'error' | 'warning' | 'info';
export type QcRule =
  | 'invalid-time'
  | 'invalid-range'
  | 'overlap'
  | 'duration-short'
  | 'duration-long'
  | 'gap-small'
  | 'cps-total'
  | 'cps-line'
  | 'sequence';

export interface QcSettings {
  minDurationMs: number;
  maxDurationMs: number;
  maxCps: number;
  minGapMs: number;
  checkSequence: boolean;
}

export const DEFAULT_QC_SETTINGS: QcSettings = {
  minDurationMs: 800,
  maxDurationMs: 7000,
  maxCps: 20,
  minGapMs: 80,
  checkSequence: true,
};

export interface QcTextLine {
  line: number;
  text: string;
}

export interface QcCue {
  /** 按文件内 cue 顺序生成的稳定序号，从 1 开始 */
  position: number;
  sequence: string | null;
  startMs: number | null;
  endMs: number | null;
  startLine: number;
  timingLine: number | null;
  sequenceLine: number | null;
  textLines: QcTextLine[];
  raw: string;
}

export interface QcIssue {
  id: string;
  rule: QcRule;
  severity: QcSeverity;
  cueIndex: number;
  relatedCueIndexes: number[];
  line: number;
  message: string;
}

export interface QcCounts {
  error: number;
  warning: number;
  info: number;
  total: number;
}

export interface QcReport {
  format: SubtitleFormat;
  cues: QcCue[];
  issues: QcIssue[];
  counts: QcCounts;
  affectedCueCount: number;
  settings: QcSettings;
}

export type AnalyzeSubtitleResult =
  | { ok: true; report: QcReport }
  | { ok: false; error: string };

interface DraftIssue extends Omit<QcIssue, 'id'> {}

const NUMERIC_SEQUENCE = /^\d+$/;

/** 仅移除标记与空白；标点和普通字符均计入 CPS。 */
export function countVisibleCharacters(text: string): number {
  const withoutAssOverrides = text
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/\\[Nn]/g, ' ');
  const withoutHtmlTags = withoutAssOverrides.replace(/<[^>]*>/g, '');
  const decoded = withoutHtmlTags.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi,
    (entity, decimal: string | undefined, hex: string | undefined, named: string | undefined) => {
      const namedEntities: Record<string, string> = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
        nbsp: ' ',
      };
      if (named) return namedEntities[named.toLowerCase()] ?? entity;
      const codePoint = Number.parseInt(decimal ?? hex ?? '', decimal ? 10 : 16);
      if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return entity;
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return entity;
      }
    },
  );
  return Array.from(decoded.replace(/[\s\u200b-\u200d\ufeff]/g, '')).length;
}

export function formatQcTime(totalMs: number | null): string {
  if (totalMs === null || !Number.isFinite(totalMs)) return '--:--:--.---';
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  const pad = (value: number, length = 2) => String(value).padStart(length, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(ms, 3)}`;
}

function normalizeInput(input: string): string[] {
  return input.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
}

function detectFormat(lines: readonly string[]): SubtitleFormat {
  const firstNonEmpty = lines.find((line) => line.trim() !== '')?.trim() ?? '';
  return /^WEBVTT(?:\s|$)/.test(firstNonEmpty) ? 'vtt' : 'srt';
}

/** 解析 cue 及其原始行号；非法时间行保留为 cue，并产生 error 级问题。 */
export function parseSubtitleCues(
  input: string,
  formatOption: SubtitleFormatOption = 'auto',
): { format: SubtitleFormat; cues: QcCue[]; parseIssues: DraftIssue[] } {
  const lines = normalizeInput(input);
  const format = formatOption === 'auto' ? detectFormat(lines) : formatOption;
  const allBlocks = splitBlocks(lines);
  const blocks = format === 'vtt' ? selectVttCueBlocks(allBlocks) : allBlocks;
  const cues: QcCue[] = [];
  const parseIssues: DraftIssue[] = [];

  for (const block of blocks) {
    let timingIndex = -1;
    let timing: { startMs: number; endMs: number; settings: string } | null = null;
    let timingError: string | null = null;

    for (let index = 0; index < block.rows.length; index += 1) {
      const parsed = parseTimingLine(block.rows[index]!);
      if (parsed === null) continue;
      if ('error' in parsed) {
        timingError = parsed.error;
      } else {
        timing = parsed;
      }
      timingIndex = index;
      break;
    }

    const position = cues.length + 1;
    const timingLine = timingIndex >= 0 ? block.startLine + timingIndex : null;
    const firstRow = block.rows[0]?.trim() ?? '';
    let sequence: string | null = null;
    let sequenceLine: number | null = null;

    if (format === 'srt' && NUMERIC_SEQUENCE.test(firstRow)) {
      sequence = firstRow;
      sequenceLine = block.startLine;
    } else if (format === 'vtt' && timingIndex > 0) {
      sequence = block.rows[timingIndex - 1]!.trim();
      sequenceLine = block.startLine + timingIndex - 1;
    }

    const textStartIndex = timingIndex >= 0 ? timingIndex + 1 : sequenceLine === block.startLine ? 1 : 0;
    const textLines: QcTextLine[] = block.rows.slice(textStartIndex).map((text, index) => ({
      line: block.startLine + textStartIndex + index,
      text,
    }));
    const raw = block.rows.join('\n');
    const cue: QcCue = {
      position,
      sequence,
      startMs: timing?.startMs ?? null,
      endMs: timing?.endMs ?? null,
      startLine: block.startLine,
      timingLine,
      sequenceLine,
      textLines,
      raw,
    };
    cues.push(cue);

    if (timingError !== null || timing === null) {
      parseIssues.push({
        rule: 'invalid-time',
        severity: 'error',
        cueIndex: position,
        relatedCueIndexes: [],
        line: timingLine ?? block.startLine,
        message: timingError ?? '未找到包含 --> 的合法时间轴行',
      });
    }
  }

  return { format, cues, parseIssues };
}

function cps(value: number, durationMs: number): number {
  return value / (durationMs / 1000);
}

function addTimingIssues(cues: QcCue[], settings: QcSettings, issues: DraftIssue[]): void {
  for (const cue of cues) {
    if (cue.startMs === null || cue.endMs === null) continue;
    const durationMs = cue.endMs - cue.startMs;
    if (durationMs < 0) {
      issues.push({
        rule: 'invalid-range',
        severity: 'error',
        cueIndex: cue.position,
        relatedCueIndexes: [],
        line: cue.timingLine ?? cue.startLine,
        message: `结束时间 ${formatQcTime(cue.endMs)} 早于开始时间 ${formatQcTime(cue.startMs)}`,
      });
      continue;
    }

    if (durationMs < settings.minDurationMs) {
      issues.push({
        rule: 'duration-short',
        severity: 'warning',
        cueIndex: cue.position,
        relatedCueIndexes: [],
        line: cue.timingLine ?? cue.startLine,
        message: `时长 ${durationMs}ms 小于最短时长 ${settings.minDurationMs}ms`,
      });
    }
    if (durationMs > settings.maxDurationMs) {
      issues.push({
        rule: 'duration-long',
        severity: 'warning',
        cueIndex: cue.position,
        relatedCueIndexes: [],
        line: cue.timingLine ?? cue.startLine,
        message: `时长 ${durationMs}ms 超过最长时长 ${settings.maxDurationMs}ms`,
      });
    }

    if (durationMs <= 0) continue;

    const visibleText = cue.textLines.map((line) => line.text).join('\n');
    const totalCharacters = countVisibleCharacters(visibleText);
    if (totalCharacters > 0) {
      const totalCps = cps(totalCharacters, durationMs);
      if (totalCps > settings.maxCps) {
        issues.push({
          rule: 'cps-total',
          severity: 'warning',
          cueIndex: cue.position,
          relatedCueIndexes: [],
          line: cue.timingLine ?? cue.startLine,
          message: `整体 CPS ${totalCps.toFixed(1)} 超过上限 ${settings.maxCps}（${totalCharacters} 字符 / ${(durationMs / 1000).toFixed(2)} 秒）`,
        });
      }
    }

    for (const textLine of cue.textLines) {
      const lineCharacters = countVisibleCharacters(textLine.text);
      if (lineCharacters === 0) continue;
      const lineCps = cps(lineCharacters, durationMs);
      if (lineCps > settings.maxCps) {
        issues.push({
          rule: 'cps-line',
          severity: 'info',
          cueIndex: cue.position,
          relatedCueIndexes: [],
          line: textLine.line,
          message: `该行 CPS ${lineCps.toFixed(1)} 超过上限 ${settings.maxCps}（${lineCharacters} 字符）`,
        });
      }
    }
  }

  const timelineCues = cues
    .filter(
      (cue): cue is QcCue & { startMs: number; endMs: number } =>
        cue.startMs !== null && cue.endMs !== null && cue.endMs > cue.startMs,
    )
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs || a.position - b.position);

  let latestEndCue = timelineCues[0];
  if (!latestEndCue) return;

  for (let index = 1; index < timelineCues.length; index += 1) {
    const cue = timelineCues[index]!;
    const gapMs = cue.startMs - latestEndCue.endMs;
    const line = cue.timingLine ?? cue.startLine;

    if (gapMs < 0) {
      issues.push({
        rule: 'overlap',
        severity: 'error',
        cueIndex: cue.position,
        relatedCueIndexes: [latestEndCue.position],
        line,
        message: `与第 ${latestEndCue.position} 条重叠 ${Math.abs(gapMs)}ms（${formatQcTime(cue.startMs)} 早于上一结束时间 ${formatQcTime(latestEndCue.endMs)}）`,
      });
    } else if (gapMs < settings.minGapMs) {
      issues.push({
        rule: 'gap-small',
        severity: 'warning',
        cueIndex: cue.position,
        relatedCueIndexes: [latestEndCue.position],
        line,
        message: `与第 ${latestEndCue.position} 条仅间隔 ${gapMs}ms，小于最小间隔 ${settings.minGapMs}ms`,
      });
    }

    if (cue.endMs > latestEndCue.endMs) latestEndCue = cue;
  }
}

function addSequenceIssues(cues: QcCue[], format: SubtitleFormat, issues: DraftIssue[]): void {
  let previous: { value: number; position: number } | null = null;

  for (const cue of cues) {
    if (cue.sequence === null || !NUMERIC_SEQUENCE.test(cue.sequence)) continue;
    const value = Number(cue.sequence);
    if (!Number.isSafeInteger(value)) continue;

    const expected: number = previous ? previous.value + 1 : format === 'srt' ? 1 : value;
    if (value !== expected) {
      issues.push({
        rule: 'sequence',
        severity: 'info',
        cueIndex: cue.position,
        relatedCueIndexes: previous ? [previous.position] : [],
        line: cue.sequenceLine ?? cue.startLine,
        message: previous
          ? `序号 ${value} 不连续：第 ${previous.position} 条为 ${previous.value}，期望 ${expected}`
          : `SRT 首个数字序号为 ${value}，建议从 1 开始`,
      });
    }
    previous = { value, position: cue.position };
  }
}

/** 执行全部已启用规则，并限制输入与字幕块数量以保护主线程。 */
export function analyzeSubtitle(
  input: string,
  options: Partial<QcSettings> = {},
  formatOption: SubtitleFormatOption = 'auto',
): AnalyzeSubtitleResult {
  if (input.replace(/^\ufeff/, '').trim() === '') {
    return { ok: false, error: '请粘贴或上传字幕内容' };
  }
  if (input.length > MAX_INPUT_CHARACTERS) {
    return { ok: false, error: `输入超过 ${MAX_INPUT_CHARACTERS.toLocaleString()} 字符上限，请拆分后检查` };
  }

  const settings: QcSettings = { ...DEFAULT_QC_SETTINGS, ...options };
  const { format, cues, parseIssues } = parseSubtitleCues(input, formatOption);
  if (cues.length > MAX_CUE_COUNT) {
    return { ok: false, error: `识别到 ${cues.length.toLocaleString()} 个字幕块，超过 ${MAX_CUE_COUNT.toLocaleString()} 个上限，请拆分后检查` };
  }
  if (cues.length === 0) {
    return { ok: false, error: '未找到可检查的字幕块，请确认内容为 SRT 或 WebVTT' };
  }

  const draftIssues: DraftIssue[] = [...parseIssues];
  addTimingIssues(cues, settings, draftIssues);
  if (settings.checkSequence) addSequenceIssues(cues, format, draftIssues);

  const ruleOrder: Record<QcRule, number> = {
    'invalid-time': 0,
    'invalid-range': 1,
    overlap: 2,
    'duration-short': 3,
    'duration-long': 4,
    'gap-small': 5,
    'cps-total': 6,
    'cps-line': 7,
    sequence: 8,
  };
  draftIssues.sort(
    (a, b) => a.line - b.line || a.cueIndex - b.cueIndex || ruleOrder[a.rule] - ruleOrder[b.rule],
  );

  const counts: QcCounts = { error: 0, warning: 0, info: 0, total: draftIssues.length };
  const affected = new Set<number>();
  const issues: QcIssue[] = draftIssues.map((issue, index) => {
    counts[issue.severity] += 1;
    affected.add(issue.cueIndex);
    for (const related of issue.relatedCueIndexes) affected.add(related);
    return { ...issue, id: `issue-${index + 1}` };
  });

  return {
    ok: true,
    report: {
      format,
      cues,
      issues,
      counts,
      affectedCueCount: affected.size,
      settings,
    },
  };
}
