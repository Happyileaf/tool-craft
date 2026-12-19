export type AnsiCategory = 'sgr' | 'csi' | 'osc' | 'other';

export type AnsiWarningCode = 'orphan-esc' | 'incomplete-sequence' | 'unsupported-escape';

export interface AnsiSequenceDetail {
  id: number;
  category: AnsiCategory;
  command: string;
  raw: string;
}

export interface AnsiWarning {
  id: number;
  index: number;
  code: AnsiWarningCode;
}

export interface AnsiCleanResult {
  output: string;
  totalRemoved: number;
  counts: Record<AnsiCategory, number>;
  sequences: AnsiSequenceDetail[];
  warnings: AnsiWarning[];
}

export const ANSI_CATEGORY_ORDER: AnsiCategory[] = ['sgr', 'csi', 'osc', 'other'];

const SINGLE_CHAR_ESCAPE_FINALS = new Set([
  '7',
  '8',
  '\\',
  'D',
  'E',
  'H',
  'M',
  'N',
  'O',
  'c',
  '=',
  '>',
]);

const C1_INTRODUCERS: Record<number, { payload: number; category: AnsiCategory }> = {
  0x90: { payload: 1, category: 'other' },
  0x9b: { payload: 1, category: 'csi' },
  0x9d: { payload: 1, category: 'osc' },
  0x9e: { payload: 1, category: 'other' },
  0x9f: { payload: 1, category: 'other' },
};

function isCsiParameter(code: number): boolean {
  return code >= 0x30 && code <= 0x3f;
}

function isCsiIntermediate(code: number): boolean {
  return code >= 0x20 && code <= 0x2f;
}

function isCsiFinal(code: number): boolean {
  return code >= 0x40 && code <= 0x7e;
}

function isOscTerminator(input: string, index: number): number {
  const code = input.charCodeAt(index);
  if (code === 0x07) return 1;
  if (code === 0x9c) return 1;
  if (code === 0x1b && input.charCodeAt(index + 1) === 0x5c) return 2;
  return 0;
}

function commandFromRaw(raw: string, category: AnsiCategory): string {
  if (category === 'sgr') return 'm';
  if (category === 'osc') return 'OSC';
  const finalCode = raw.charCodeAt(raw.length - 1);
  return finalCode >= 0x40 && finalCode <= 0x7e ? raw.charAt(raw.length - 1) : 'ESC';
}

/**
 * Removes complete terminal control sequences without emulating terminal state.
 * Incomplete or malformed sequences retain their leading ESC and produce a warning.
 */
export function cleanAnsiControlSequences(input: string): AnsiCleanResult {
  const outputParts: string[] = [];
  const sequences: AnsiSequenceDetail[] = [];
  const warnings: AnsiWarning[] = [];
  const counts: Record<AnsiCategory, number> = { sgr: 0, csi: 0, osc: 0, other: 0 };
  let output = '';
  let plainStart = 0;
  let i = 0;

  const flushPlain = (end: number) => {
    if (end > plainStart) outputParts.push(input.slice(plainStart, end));
  };

  const removeSequence = (start: number, end: number, category: AnsiCategory) => {
    flushPlain(start);
    const raw = input.slice(start, end);
    counts[category] += 1;
    sequences.push({
      id: sequences.length + 1,
      category,
      command: commandFromRaw(raw, category),
      raw,
    });
    i = end;
    plainStart = end;
  };

  const retainEscWithWarning = (start: number, code: AnsiWarningCode) => {
    warnings.push({ id: warnings.length + 1, index: start, code });
    i = start + 1;
  };

  while (i < input.length) {
    const code = input.charCodeAt(i);
    const c1 = C1_INTRODUCERS[code];

    if (c1) {
      const start = i;
      const contentStart = i + c1.payload;

      if (c1.category === 'csi') {
        let j = contentStart;
        let complete = false;

        while (j < input.length) {
          const current = input.charCodeAt(j);
          if (isCsiFinal(current)) {
            const raw = input.slice(start, j + 1);
            removeSequence(start, j + 1, raw.endsWith('m') ? 'sgr' : 'csi');
            complete = true;
            break;
          }
          if (isCsiParameter(current) || isCsiIntermediate(current)) {
            j += 1;
          } else {
            break;
          }
        }

        if (complete) continue;
        retainEscWithWarning(start, 'incomplete-sequence');
        continue;
      }

      let j = contentStart;
      let terminated = false;
      while (j < input.length) {
        const terminatorLength = isOscTerminator(input, j);
        if (terminatorLength > 0) {
          removeSequence(start, j + terminatorLength, c1.category);
          terminated = true;
          break;
        }
        const current = input.charCodeAt(j);
        if (current === 0x0a || current === 0x0d || current === 0x1b) break;
        j += 1;
      }
      if (terminated) continue;
      warnings.push({ id: warnings.length + 1, index: start, code: 'incomplete-sequence' });
      i = start + 1;
      continue;
    }

    if (code !== 0x1b) {
      i += 1;
      continue;
    }

    const start = i;
    if (i + 1 >= input.length) {
      retainEscWithWarning(start, 'orphan-esc');
      continue;
    }

    const introducer = input.charCodeAt(i + 1);

    if (introducer === 0x5b) {
      let j = i + 2;
      let state: 'parameter' | 'intermediate' = 'parameter';
      let complete = false;

      while (j < input.length) {
        const current = input.charCodeAt(j);
        if (isCsiFinal(current)) {
          const category: AnsiCategory =
            state === 'parameter' && current === 0x6d ? 'sgr' : 'csi';
          removeSequence(start, j + 1, category);
          complete = true;
          break;
        }
        if (state === 'parameter' && isCsiParameter(current)) {
          j += 1;
        } else if (isCsiIntermediate(current)) {
          state = 'intermediate';
          j += 1;
        } else {
          break;
        }
      }

      if (complete) continue;
      retainEscWithWarning(start, 'incomplete-sequence');
      continue;
    }

    if (
      introducer === 0x5d ||
      introducer === 0x50 ||
      introducer === 0x58 ||
      introducer === 0x5e ||
      introducer === 0x5f
    ) {
      const category: AnsiCategory = introducer === 0x5d ? 'osc' : 'other';
      let j = i + 2;
      let terminated = false;

      while (j < input.length) {
        const terminatorLength = isOscTerminator(input, j);
        if (terminatorLength > 0) {
          removeSequence(start, j + terminatorLength, category);
          terminated = true;
          break;
        }
        const current = input.charCodeAt(j);
        if (current === 0x0a || current === 0x0d || current === 0x1b) break;
        j += 1;
      }

      if (terminated) continue;
      retainEscWithWarning(start, 'incomplete-sequence');
      continue;
    }

    if (introducer >= 0x20 && introducer <= 0x2f) {
      let j = i + 1;
      let complete = false;
      while (j < input.length) {
        const current = input.charCodeAt(j);
        if (current >= 0x30 && current <= 0x7e) {
          removeSequence(start, j + 1, 'other');
          complete = true;
          break;
        }
        if (current < 0x20 || current > 0x2f) break;
        j += 1;
      }
      if (complete) continue;
      retainEscWithWarning(start, 'incomplete-sequence');
      continue;
    }

    if (introducer >= 0x30 && introducer <= 0x7e) {
      if (SINGLE_CHAR_ESCAPE_FINALS.has(String.fromCharCode(introducer))) {
        removeSequence(start, i + 2, 'other');
      } else {
        retainEscWithWarning(start, 'unsupported-escape');
      }
      continue;
    }

    retainEscWithWarning(start, 'orphan-esc');
  }

  flushPlain(input.length);
  output = outputParts.join('').replace(/\r\n/g, '\n');

  return {
    output,
    totalRemoved: sequences.length,
    counts,
    sequences,
    warnings,
  };
}

export function previewAnsiRaw(raw: string, maxLength = 96): string {
  let visible = '';
  for (const character of raw) {
    const code = character.charCodeAt(0);
    if (character === '\x1b') visible += '␛';
    else if (character === '\x07') visible += '␇';
    else if (code === 0x9b) visible += '␛[';
    else if (code === 0x9d) visible += '␛]';
    else if (code === 0x9c) visible += '␛\\';
    else if (code === 0x0a) visible += '␊';
    else if (code === 0x0d) visible += '␍';
    else visible += character;
  }
  return visible.length > maxLength ? `${visible.slice(0, maxLength)}…` : visible;
}
