import type { ParsedCsvRecord } from './types';

export class CsvSyntaxError extends Error {
  readonly physicalLine: number;
  readonly offset: number;

  constructor(message: string, physicalLine: number, offset: number) {
    super(`CSV 解析错误（第 ${physicalLine} 行，字符偏移 ${offset}）：${message}`);
    this.name = 'CsvSyntaxError';
    this.physicalLine = physicalLine;
    this.offset = offset;
  }
}

type RecordVisitor = (record: ParsedCsvRecord) => void;

/**
 * 解析逗号分隔的 RFC 4180 记录。支持引号内逗号、换行及 "" 转义；
 * 允许每条记录的列数不同，但不静默接受闭合引号后的多余字符。
 */
export function iterateCsvRecords(input: string, visit: RecordVisitor): number {
  const length = input.length;
  let position = input.charCodeAt(0) === 0xfeff ? 1 : 0;
  let physicalLine = 1;
  let recordStart = 0;
  let recordLine = 1;
  let recordNumber = 0;
  let values: string[] = [];
  let field = '';
  let touched = false;
  let state: 'unquoted' | 'quoted' | 'afterQuote' = 'unquoted';

  const emitRecord = (rawEnd: number) => {
    values.push(field);
    recordNumber += 1;
    visit({
      recordNumber,
      physicalStartLine: recordLine,
      startOffset: recordStart,
      values,
      raw: input.slice(recordStart, rawEnd),
      // 仅零字符记录算空行；Tab、空格等仍作为真实单元格接受扫描。
      blank: values.length === 1 && values[0]?.length === 0,
    });
  };

  const startNextRecord = (nextPosition: number, nextLine: number) => {
    position = nextPosition;
    physicalLine = nextLine;
    recordStart = nextPosition;
    recordLine = nextLine;
    values = [];
    field = '';
    touched = false;
    state = 'unquoted';
  };

  while (position < length) {
    const char = input[position];

    if (state === 'quoted') {
      if (char === '"') {
        if (input[position + 1] === '"') {
          field += '"';
          position += 2;
          continue;
        }
        state = 'afterQuote';
        position += 1;
        continue;
      }

      if (char === '\r' || char === '\n') {
        if (char === '\r' && input[position + 1] === '\n') {
          field += '\r\n';
          position += 2;
        } else {
          field += char;
          position += 1;
        }
        physicalLine += 1;
        continue;
      }

      field += char;
      position += 1;
      continue;
    }

    if (state === 'afterQuote') {
      if (char === ',') {
        values.push(field);
        field = '';
        touched = true;
        state = 'unquoted';
        position += 1;
        continue;
      }

      if (char === '\r' || char === '\n') {
        emitRecord(position);
        const isCrlf = char === '\r' && input[position + 1] === '\n';
        const nextPosition = position + (isCrlf ? 2 : 1);
        startNextRecord(nextPosition, physicalLine + 1);
        continue;
      }

      throw new CsvSyntaxError('闭合双引号后存在多余字符', physicalLine, position);
    }

    if (char === '"') {
      if (position !== recordStart && input[position - 1] === ',' && field.length === 0) {
        state = 'quoted';
        touched = true;
        position += 1;
        continue;
      }
      if (field.length === 0 && !touched) {
        state = 'quoted';
        touched = true;
        position += 1;
        continue;
      }
      throw new CsvSyntaxError('未加引号的字段中出现双引号', physicalLine, position);
    }

    if (char === ',') {
      values.push(field);
      field = '';
      touched = true;
      position += 1;
      continue;
    }

    if (char === '\r' || char === '\n') {
      emitRecord(position);
      const isCrlf = char === '\r' && input[position + 1] === '\n';
      const nextPosition = position + (isCrlf ? 2 : 1);
      startNextRecord(nextPosition, physicalLine + 1);
      continue;
    }

    field += char;
    touched = true;
    position += 1;
  }

  if (state === 'quoted') {
    throw new CsvSyntaxError(
      `从第 ${recordLine} 行开始的引号字段未闭合`,
      physicalLine,
      position,
    );
  }

  if (position > recordStart || touched || values.length > 0) {
    emitRecord(length);
  }

  return recordNumber;
}

export function parseCsv(input: string): ParsedCsvRecord[] {
  const records: ParsedCsvRecord[] = [];
  iterateCsvRecords(input, (record) => records.push(record));
  return records;
}
