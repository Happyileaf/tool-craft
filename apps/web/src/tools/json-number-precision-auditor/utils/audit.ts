export interface NumberPrecisionIssue {
  pointer: string;
  raw: string;
  line: number;
  column: number;
  reason: string;
}

export interface JsonNumberAuditResult {
  valid: boolean;
  empty: boolean;
  totalNumbers: number;
  integerCount: number;
  unsafeCount: number;
  issues: NumberPrecisionIssue[];
  error?: {
    line: number;
    column: number;
    message: string;
  };
}

interface LocatedPosition {
  line: number;
  column: number;
}

class JsonSyntaxError extends Error {
  position: number;

  constructor(position: number, message: string) {
    super(message);
    this.position = position;
  }
}

const MAX_DEPTH = 256;
const MAX_SAFE_MAGNITUDE = '9007199254740991';
const HEX_DIGITS = /^[0-9a-fA-F]{4}$/;

function createLineLocator(input: string) {
  const lineStarts = [0];
  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === '\n') {
      lineStarts.push(index + 1);
    }
  }

  return (position: number): LocatedPosition => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((lineStarts[middle] ?? 0) <= position) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return {
      line: low + 1,
      column: position - (lineStarts[low] ?? 0) + 1,
    };
  };
}

function escapePointerToken(token: string | number): string {
  return String(token).replace(/~/g, '~0').replace(/\//g, '~1');
}

function toPointer(path: Array<string | number>): string {
  return path.length === 0 ? '' : `/${path.map(escapePointerToken).join('/')}`;
}

function analyzeIntegerLiteral(raw: string): { isInteger: boolean; unsafe: boolean } {
  const unsigned = raw.startsWith('-') ? raw.slice(1) : raw;
  const exponentSeparator = unsigned.search(/[eE]/);
  const mantissa = exponentSeparator >= 0 ? unsigned.slice(0, exponentSeparator) : unsigned;
  const exponentText = exponentSeparator >= 0 ? unsigned.slice(exponentSeparator + 1) : '';
  const exponent = exponentText ? Number(exponentText) : 0;
  const dotIndex = mantissa.indexOf('.');
  const integerPart = dotIndex >= 0 ? mantissa.slice(0, dotIndex) : mantissa;
  const fractionPart = dotIndex >= 0 ? mantissa.slice(dotIndex + 1) : '';
  const digits = `${integerPart}${fractionPart}`;

  if (/^0+$/.test(digits)) {
    return { isInteger: true, unsafe: false };
  }

  const decimalPlaces = fractionPart.length - exponent;
  if (decimalPlaces > 0) {
    if (decimalPlaces >= digits.length) {
      return { isInteger: false, unsafe: false };
    }
    if (!/^0+$/.test(digits.slice(digits.length - decimalPlaces))) {
      return { isInteger: false, unsafe: false };
    }
  }

  let integerText: string;
  if (decimalPlaces <= 0) {
    const appendedZeros = -decimalPlaces;
    if (appendedZeros > 16 || !Number.isFinite(appendedZeros)) {
      return { isInteger: true, unsafe: true };
    }
    integerText = `${digits}${'0'.repeat(appendedZeros)}`;
  } else {
    integerText = digits.slice(0, digits.length - decimalPlaces);
  }

  const normalized = integerText.replace(/^0+/, '');
  if (normalized.length > MAX_SAFE_MAGNITUDE.length) {
    return { isInteger: true, unsafe: true };
  }
  if (
    normalized.length === MAX_SAFE_MAGNITUDE.length &&
    normalized > MAX_SAFE_MAGNITUDE
  ) {
    return { isInteger: true, unsafe: true };
  }
  return { isInteger: true, unsafe: false };
}

class NumberAuditParser {
  private readonly input: string;

  private readonly locate: (position: number) => LocatedPosition;

  private position = 0;

  totalNumbers = 0;

  integerCount = 0;

  issues: NumberPrecisionIssue[] = [];

  constructor(input: string, locate: (position: number) => LocatedPosition) {
    this.input = input;
    this.locate = locate;
  }

  parse(): void {
    this.skipWhitespace();
    if (this.position >= this.input.length) {
      throw new JsonSyntaxError(this.position, '请输入 JSON 内容。');
    }
    this.parseValue([], 0);
    this.skipWhitespace();
    if (this.position < this.input.length) {
      throw new JsonSyntaxError(this.position, 'JSON 根值之后存在非空白字符。');
    }
  }

  private skipWhitespace(): void {
    while (this.position < this.input.length) {
      const character = this.input[this.position];
      if (character !== ' ' && character !== '\t' && character !== '\n' && character !== '\r') {
        break;
      }
      this.position += 1;
    }
  }

  private fail(message: string, position = this.position): never {
    throw new JsonSyntaxError(position, message);
  }

  private expect(character: string): void {
    if (this.input[this.position] !== character) {
      this.fail(`应为“${character}”。`);
    }
    this.position += 1;
  }

  private parseValue(path: Array<string | number>, depth: number): void {
    if (depth > MAX_DEPTH) {
      this.fail(`JSON 嵌套超过 ${MAX_DEPTH} 层。`);
    }
    const character = this.input[this.position];
    if (character === '{') {
      this.parseObject(path, depth);
    } else if (character === '[') {
      this.parseArray(path, depth);
    } else if (character === '"') {
      this.parseString();
    } else if (character === '-' || (character !== undefined && character >= '0' && character <= '9')) {
      this.parseNumber(path);
    } else if (this.input.startsWith('true', this.position)) {
      this.position += 4;
    } else if (this.input.startsWith('false', this.position)) {
      this.position += 5;
    } else if (this.input.startsWith('null', this.position)) {
      this.position += 4;
    } else {
      this.fail('应为对象、数组、字符串、数字、true、false 或 null。');
    }
  }

  private parseObject(path: Array<string | number>, depth: number): void {
    this.expect('{');
    this.skipWhitespace();
    if (this.input[this.position] === '}') {
      this.position += 1;
      return;
    }

    while (true) {
      if (this.input[this.position] !== '"') {
        this.fail('对象成员名称必须是双引号字符串。');
      }
      const key = this.parseString();
      this.skipWhitespace();
      this.expect(':');
      this.skipWhitespace();
      this.parseValue([...path, key], depth + 1);
      this.skipWhitespace();
      const delimiter = this.input[this.position];
      this.position += 1;
      if (delimiter === '}') {
        return;
      }
      if (delimiter !== ',') {
        this.fail('对象成员之间应为逗号，或在末尾使用 }。', this.position - 1);
      }
      this.skipWhitespace();
    }
  }

  private parseArray(path: Array<string | number>, depth: number): void {
    this.expect('[');
    this.skipWhitespace();
    if (this.input[this.position] === ']') {
      this.position += 1;
      return;
    }

    let index = 0;
    while (true) {
      this.parseValue([...path, index], depth + 1);
      index += 1;
      this.skipWhitespace();
      const delimiter = this.input[this.position];
      this.position += 1;
      if (delimiter === ']') {
        return;
      }
      if (delimiter !== ',') {
        this.fail('数组元素之间应为逗号，或在末尾使用 ]。', this.position - 1);
      }
      this.skipWhitespace();
    }
  }

  private parseString(): string {
    const start = this.position;
    this.expect('"');
    while (this.position < this.input.length) {
      const character = this.input[this.position]!;
      const code = character.charCodeAt(0);
      if (character === '"') {
        this.position += 1;
        const raw = this.input.slice(start, this.position);
        try {
          return JSON.parse(raw) as string;
        } catch {
          this.fail('字符串包含无效的 Unicode 转义。', start);
        }
      }
      if (code < 0x20) {
        this.fail('字符串中不能出现未转义的控制字符。');
      }
      if (character === '\\') {
        this.position += 1;
        const escape = this.input[this.position];
        if (escape === '"' || escape === '\\' || escape === '/' || escape === 'b' || escape === 'f' || escape === 'n' || escape === 'r' || escape === 't') {
          this.position += 1;
          continue;
        }
        if (escape === 'u') {
          const hex = this.input.slice(this.position + 1, this.position + 5);
          if (!HEX_DIGITS.test(hex)) {
            this.fail('Unicode 转义必须包含 4 个十六进制数字。', this.position);
          }
          this.position += 5;
          continue;
        }
        this.fail('字符串包含无效的转义字符。', this.position);
      }
      this.position += 1;
    }
    this.fail('字符串缺少结束双引号。', start);
  }

  private parseNumber(path: Array<string | number>): void {
    const start = this.position;
    if (this.input[this.position] === '-') {
      this.position += 1;
      if (!this.isDigit(this.input[this.position])) {
        this.fail('负号后必须是数字。');
      }
    }

    if (this.input[this.position] === '0') {
      this.position += 1;
    } else {
      this.consumeDigits();
    }

    if (this.input[this.position] === '.') {
      this.position += 1;
      if (!this.isDigit(this.input[this.position])) {
        this.fail('小数点后必须至少有一位数字。');
      }
      this.consumeDigits();
    }

    const exponentMarker = this.input[this.position];
    if (exponentMarker === 'e' || exponentMarker === 'E') {
      this.position += 1;
      const sign = this.input[this.position];
      if (sign === '+' || sign === '-') {
        this.position += 1;
      }
      if (!this.isDigit(this.input[this.position])) {
        this.fail('指数部分必须至少有一位数字。');
      }
      this.consumeDigits();
    }

    const raw = this.input.slice(start, this.position);
    const analysis = analyzeIntegerLiteral(raw);
    this.totalNumbers += 1;
    if (analysis.isInteger) {
      this.integerCount += 1;
    }
    if (analysis.unsafe) {
      const location = this.locate(start);
      this.issues.push({
        pointer: toPointer(path),
        raw,
        line: location.line,
        column: location.column,
        reason: '整数值超出 JS 安全整数范围，直接 JSON.parse 后可能无法保留原值。',
      });
    }
  }

  private isDigit(character: string | undefined): boolean {
    return character !== undefined && character >= '0' && character <= '9';
  }

  private consumeDigits(): void {
    const start = this.position;
    while (this.isDigit(this.input[this.position])) {
      this.position += 1;
    }
    if (this.position === start) {
      this.fail('此处应为十进制数字。');
    }
  }
}

export function auditJsonNumbers(input: string): JsonNumberAuditResult {
  const locate = createLineLocator(input);
  if (input.trim() === '') {
    return { valid: true, empty: true, totalNumbers: 0, integerCount: 0, unsafeCount: 0, issues: [] };
  }

  const parser = new NumberAuditParser(input, locate);
  try {
    parser.parse();
  } catch (error) {
    if (error instanceof JsonSyntaxError) {
      const location = locate(error.position);
      return {
        valid: false,
        empty: false,
        totalNumbers: 0,
        integerCount: 0,
        unsafeCount: 0,
        issues: [],
        error: { ...location, message: error.message },
      };
    }
    throw error;
  }

  return {
    valid: true,
    empty: false,
    totalNumbers: parser.totalNumbers,
    integerCount: parser.integerCount,
    unsafeCount: parser.issues.length,
    issues: parser.issues,
  };
}
