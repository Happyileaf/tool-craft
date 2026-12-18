interface ValueRange {
  start: number;
  end: number;
}

interface MaskedSource {
  text: string;
  ranges: ValueRange[];
}

const DEFINITION_PATTERN = /^([ \t]*@[A-Za-z_$][\w$.-]*[ \t]*=[ \t]*)([^\r\n]*?)([ \t]*)$/;

function collectValueRanges(input: string): ValueRange[] {
  const ranges: ValueRange[] = [];
  const linePattern = /[^\r\n]*(?:\r\n|\n|\r|$)/g;
  let offset = 0;

  for (const match of input.matchAll(linePattern)) {
    const line = match[0];
    if (line === '') break;
    const content = line.replace(/\r\n|\n|\r$/, '');
    const definition = DEFINITION_PATTERN.exec(content);
    if (definition?.[2]) {
      const prefixLength = definition[1]?.length ?? 0;
      const trailingWhitespaceLength = definition[3]?.length ?? 0;
      ranges.push({
        start: offset + prefixLength,
        end: offset + content.length - trailingWhitespaceLength,
      });
    }
    offset += line.length;
  }

  return ranges;
}

export function maskVariableValues(input: string): string {
  const ranges = collectValueRanges(input);
  if (ranges.length === 0) return input;
  let masked = '';
  let cursor = 0;
  for (const range of ranges) {
    masked += input.slice(cursor, range.start);
    masked += '•'.repeat(range.end - range.start);
    cursor = range.end;
  }
  return masked + input.slice(cursor);
}

/** 将遮蔽视图中的普通文本编辑合并回原文；修改变量值本身时返回 null。 */
export function mergeMaskedEdit(previousRaw: string, nextMasked: string): string | null {
  const previousMasked = maskVariableValues(previousRaw);
  if (nextMasked === previousMasked) return previousRaw;

  let start = 0;
  while (
    start < previousMasked.length &&
    start < nextMasked.length &&
    previousMasked[start] === nextMasked[start]
  ) {
    start += 1;
  }

  let suffix = 0;
  while (
    suffix < previousMasked.length - start &&
    suffix < nextMasked.length - start &&
    previousMasked[previousMasked.length - 1 - suffix] === nextMasked[nextMasked.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const previousEnd = previousMasked.length - suffix;
  const nextEnd = nextMasked.length - suffix;
  if (start === 0 && previousEnd === previousMasked.length) {
    return nextMasked;
  }

  const touchesValue = collectValueRanges(previousRaw).some((range) => {
    const insertion = start === previousEnd;
    return insertion
      ? start > range.start && start <= range.end
      : start < range.end && previousEnd > range.start;
  });
  if (touchesValue) return null;

  return previousRaw.slice(0, start) + nextMasked.slice(start, nextEnd) + previousRaw.slice(previousEnd);
}
