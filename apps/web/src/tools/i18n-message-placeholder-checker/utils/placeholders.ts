import type { PlaceholderInfo } from './types';

const PRINTF_PATTERN =
  /^%(?:(\d+)\$)?[-+0 #']*(?:\d+|\*)?(?:\.(?:\d+|\*))?(?:hh|h|ll|l|L|j|z|t|q)?([diufFeEgGxXoscpaA])/;

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

/**
 * 若当前位置是一个完整、合法的 JSON 对象或数组，则返回其结束位置。
 * 这样消息中的 JSON 示例（如 {"name":"demo"}）不会被当成占位符。
 */
function readEmbeddedJsonEnd(
  text: string,
  start: number,
  budget: { remaining: number },
): number {
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  if (open !== '{' && open !== '[') return 0;

  let next = start + 1;
  while (/\s/.test(text[next] ?? '')) {
    if (budget.remaining <= 0) return 0;
    budget.remaining -= 1;
    next += 1;
  }
  const first = text[next];
  if (open === '{' && first !== '"' && first !== '}') return 0;
  if (
    open === '[' &&
    first !== ']' &&
    first !== '"' &&
    first !== '{' &&
    first !== '[' &&
    first !== '-' &&
    first !== 't' &&
    first !== 'f' &&
    first !== 'n' &&
    (first === undefined || !/[0-9]/.test(first))
  ) {
    return 0;
  }

  const stack: string[] = [close];
  let inString = false;
  let escaped = false;

  for (let index = start + 1; index < text.length; index += 1) {
    if (budget.remaining <= 0) return 0;
    budget.remaining -= 1;
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === '{') {
      stack.push('}');
    } else if (char === '[') {
      stack.push(']');
    } else if (char === '}' || char === ']') {
      if (char !== stack[stack.length - 1]) return 0;
      stack.pop();
      if (stack.length === 0) {
        const candidate = text.slice(start, index + 1);
        // 原生 JSON.parse 也计入预算，避免大量嵌套候选造成二次方解析。
        if (budget.remaining < candidate.length) {
          budget.remaining = 0;
          return 0;
        }
        budget.remaining -= candidate.length;
        try {
          JSON.parse(candidate);
          return index + 1;
        } catch {
          return 0;
        }
      }
    }
  }

  return 0;
}

interface BraceMatch {
  end: number;
  name: string;
  token: string;
}

function readBraceMatch(text: string, start: number, doubleBrace: boolean): BraceMatch | undefined {
  const openerLength = doubleBrace ? 2 : 1;
  const closing = doubleBrace ? '}}' : '}';
  let index = start + openerLength;

  while (index < text.length) {
    if (text.startsWith(closing, index) && !isEscaped(text, index)) {
      const rawName = text.slice(start + openerLength, index);
      const name = rawName.trim();
      if (!/^[A-Za-z0-9_.-]+$/.test(name)) return undefined;
      return {
        end: index + closing.length,
        name,
        token: text.slice(start, index + closing.length),
      };
    }
    const char = text[index];
    if (char === '{' || char === '\n' || char === '\r') return undefined;
    index += 1;
  }
  return undefined;
}

function addPlaceholder(
  found: Map<string, PlaceholderInfo>,
  info: Omit<PlaceholderInfo, 'count'>,
): void {
  const existing = found.get(info.signature);
  if (existing) existing.count += 1;
  else found.set(info.signature, { ...info, count: 1 });
}

/**
 * 提取明确的基础占位符，按首次出现顺序去重并统计重复次数。
 * 不解析 ICU plural/select 分支，也不处理完整复数规则。
 */
export function extractPlaceholders(message: string): PlaceholderInfo[] {
  if (typeof message !== 'string' || message === '') return [];

  const found = new Map<string, PlaceholderInfo>();
  const jsonScanBudget = { remaining: Math.max(4_096, message.length * 2) };
  let icuQuoted = false;
  let index = 0;

  while (index < message.length) {
    const char = message[index];

    if (icuQuoted) {
      if (char === "'") {
        if (message[index + 1] === "'") index += 2;
        else {
          icuQuoted = false;
          index += 1;
        }
      } else {
        index += 1;
      }
      continue;
    }

    // ICU 用单引号引用花括号；普通英文撇号不会开启引用。
    if (char === "'" && message[index + 1] === "'") {
      index += 2;
      continue;
    }
    if (char === "'" && (message[index + 1] === '{' || message[index + 1] === '}')) {
      icuQuoted = true;
      index += 1;
      continue;
    }

    if ((char === '{' || char === '[') && !isEscaped(message, index)) {
      const jsonEnd = readEmbeddedJsonEnd(message, index, jsonScanBudget);
      if (jsonEnd > 0) {
        index = jsonEnd;
        continue;
      }
    }

    if (char === '{' && !isEscaped(message, index) && message[index - 1] !== '{') {
      const doubleBrace = message[index + 1] === '{';
      const match = readBraceMatch(message, index, doubleBrace);
      if (match) {
        addPlaceholder(found, {
          signature: `${doubleBrace ? 'double-brace' : 'brace'}:${match.name}`,
          token: match.token,
          kind: doubleBrace ? 'double-brace' : 'brace',
          name: match.name,
        });
        index = match.end;
        continue;
      }
    }

    if (char === '%' && message[index + 1] === '%') {
      index += 2;
      continue;
    }

    if (char === '%' && !isEscaped(message, index)) {
      const match = PRINTF_PATTERN.exec(message.slice(index));
      if (match) {
        const position = match[1];
        const conversion = match[2];
        if (conversion) {
          const token = match[0];
          const positional = position !== undefined;
          addPlaceholder(found, {
            signature: `printf:${positional ? `position:${position}` : 'sequential'}:${conversion}`,
            token,
            kind: 'printf',
            name: position ?? '',
          });
          index += token.length;
          continue;
        }
      }
    }

    index += 1;
  }

  return [...found.values()];
}
