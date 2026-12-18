export interface SourcePosition {
  line: number;
  column: number;
}

export interface TextLocator {
  positionAt(offset: number): SourcePosition;
}

/** 预先记录每行起点，避免为每个 key 重复扫描整段文本。 */
export function createTextLocator(text: string): TextLocator {
  const lineStarts = [0];
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) lineStarts.push(index + 1);
  }

  return {
    positionAt(offset: number): SourcePosition {
      const target = Math.max(0, Math.min(offset, text.length));
      let low = 0;
      let high = lineStarts.length - 1;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if ((lineStarts[middle] ?? 0) <= target) low = middle;
        else high = middle - 1;
      }
      return { line: low + 1, column: target - (lineStarts[low] ?? 0) + 1 };
    },
  };
}

/** 按 RFC 6901 转义 Pointer token；先转义 ~，再转义 /。 */
export function escapeJsonPointerToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}

export function messagePointer(key: string): string {
  return `/${escapeJsonPointerToken(key)}`;
}

function readStringEnd(text: string, start: number): number {
  let escaped = false;
  for (let index = start + 1; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (char === '"') {
      return index + 1;
    }
  }
  return -1;
}

/**
 * 在已成功解析的顶层对象中定位每个直接子键。
 * 只扫描语法结构，不递归生成扁平化消息。
 */
export function locateTopLevelKeys(text: string): Map<string, SourcePosition> {
  const locations = new Map<string, SourcePosition>();
  const first = text.search(/\S/);
  if (first < 0 || text[first] !== '{') return locations;

  const locator = createTextLocator(text);
  let depth = 0;
  let expectKey = true;
  let index = first;

  while (index < text.length) {
    const char = text[index];

    if (char === '"') {
      const end = readStringEnd(text, index);
      if (end < 0) break;
      if (depth === 1 && expectKey) {
        try {
          const key = JSON.parse(text.slice(index, end)) as string;
          locations.set(key, locator.positionAt(index));
        } catch {
          // 输入已通过 JSON.parse；定位失败时仅省略行号，不影响结构检查。
        }
        expectKey = false;
      }
      index = end;
      continue;
    }

    if (char === '{' || char === '[') {
      depth += 1;
    } else if (char === '}' || char === ']') {
      depth -= 1;
      if (depth === 0) break;
    } else if (char === ',' && depth === 1) {
      expectKey = true;
    }

    index += 1;
  }

  return locations;
}

/** 从 V8 / SpiderMonkey 风格的原生 JSON 错误信息中提取行列。 */
export function locateJsonParseError(text: string, errorMessage: string): SourcePosition | undefined {
  const positionMatch = /position\s+(\d+)/i.exec(errorMessage);
  if (positionMatch?.[1] !== undefined) {
    return createTextLocator(text).positionAt(Number(positionMatch[1]));
  }

  const lineColumnMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(errorMessage);
  if (lineColumnMatch?.[1] !== undefined && lineColumnMatch[2] !== undefined) {
    return { line: Number(lineColumnMatch[1]), column: Number(lineColumnMatch[2]) };
  }
  return undefined;
}
