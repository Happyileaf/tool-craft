import type { EnvParseError, ParsedEnvSide } from './types';

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const EXPORT_PREFIX = /^export\s+/;

/**
 * 只判断值是否为空，不返回或保留原值。
 * 不做转义展开或变量插值。
 */
function inspectValue(rawValue: string): { isEmpty: boolean; valid: boolean } {
  const value = rawValue.trim();

  if (value.startsWith("'") || value.startsWith('"')) {
    const quote = value[0];
    let closingIndex = -1;

    for (let index = 1; index < value.length; index += 1) {
      if (value[index] === '\\') {
        index += 1;
        continue;
      }
      if (value[index] === quote) {
        closingIndex = index;
        break;
      }
    }

    if (closingIndex === -1) {
      return { isEmpty: false, valid: false };
    }

    const trailing = value.slice(closingIndex + 1).trim();
    if (trailing !== '' && !trailing.startsWith('#')) {
      return { isEmpty: false, valid: false };
    }

    return { isEmpty: closingIndex === 1, valid: true };
  }

  // 未加引号时，# 及其后内容按行内注释处理。
  const commentIndex = value.indexOf('#');
  const valuePart = commentIndex === -1 ? value : value.slice(0, commentIndex);
  return { isEmpty: valuePart.trim() === '', valid: true };
}

export function parseEnvText(input: string): ParsedEnvSide {
  const definitions: ParsedEnvSide['definitions'] = [];
  const errors: EnvParseError[] = [];
  const lines = input.split(/\r\n|\n|\r/);

  lines.forEach((originalLine, index) => {
    const lineNumber = index + 1;
    const line = index === 0 ? originalLine.replace(/^\uFEFF/, '') : originalLine;
    const trimmed = line.trim();

    if (trimmed === '' || trimmed.startsWith('#')) return;

    const assignment = trimmed.replace(EXPORT_PREFIX, '').trimStart();
    const equalsIndex = assignment.indexOf('=');

    if (equalsIndex === -1) {
      errors.push({ line: lineNumber, code: 'missing-equals' });
      return;
    }

    const key = assignment.slice(0, equalsIndex).trim();
    if (!KEY_PATTERN.test(key)) {
      errors.push({ line: lineNumber, code: 'invalid-key' });
      return;
    }

    const value = inspectValue(assignment.slice(equalsIndex + 1));
    if (!value.valid) {
      errors.push({ line: lineNumber, code: 'invalid-value' });
      return;
    }

    definitions.push({ key, line: lineNumber, isEmpty: value.isEmpty });
  });

  return { definitions, errors };
}
