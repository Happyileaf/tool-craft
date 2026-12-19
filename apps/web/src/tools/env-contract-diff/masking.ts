interface MaskRange {
  start: number;
  end: number;
}

const VALID_ASSIGNMENT_PREFIX =
  /^[ \t]*(?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*=/;

/** 只保留可确认安全的赋值前缀；其他非空行整体遮蔽。 */
export function getMaskRanges(input: string): MaskRange[] {
  const ranges: MaskRange[] = [];
  const linePattern = /[^\r\n]*(?:\r\n|\n|\r|$)/g;
  let offset = 0;

  for (const match of input.matchAll(linePattern)) {
    const lineWithEnding = match[0];
    if (lineWithEnding === '') break;
    const content = lineWithEnding.replace(/\r\n|\n|\r$/, '');
    const prefix = VALID_ASSIGNMENT_PREFIX.exec(content);

    if (prefix) {
      const start = offset + prefix[0].length;
      if (start < offset + content.length) {
        ranges.push({ start, end: offset + content.length });
      }
    } else if (content.trim() !== '') {
      const firstNonWhitespace = content.search(/\S/);
      ranges.push({
        start: offset + Math.max(0, firstNonWhitespace),
        end: offset + content.length,
      });
    }

    offset += lineWithEnding.length;
  }

  return ranges;
}

export function maskEnvValues(input: string): string {
  const ranges = getMaskRanges(input);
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

/** 将遮蔽视图中的键名编辑合并回原文；触及敏感区域时返回 null。 */
export function mergeMaskedEdit(previousRaw: string, nextMasked: string): string | null {
  const previousMasked = maskEnvValues(previousRaw);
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
    previousMasked[previousMasked.length - 1 - suffix] ===
      nextMasked[nextMasked.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const previousEnd = previousMasked.length - suffix;
  const nextEnd = nextMasked.length - suffix;

  // 全选后输入、粘贴或删除时，整个新文本作为原始输入重新解析并遮蔽。
  if (start === 0 && previousEnd === previousMasked.length) {
    return nextMasked;
  }

  const touchesMaskedContent = getMaskRanges(previousRaw).some((range) => {
    const insertion = start === previousEnd;
    return insertion
      ? start > range.start && start < range.end
      : start < range.end && previousEnd > range.start;
  });
  if (touchesMaskedContent) return null;

  return (
    previousRaw.slice(0, start) +
    nextMasked.slice(start, nextEnd) +
    previousRaw.slice(previousEnd)
  );
}
