import type {
  NetrcAnalysis,
  NetrcExportField,
  NetrcExportMacro,
  NetrcExportRecord,
  NetrcField,
  NetrcFieldName,
  NetrcIssue,
  NetrcIssueCode,
  NetrcIssueSeverity,
  NetrcMacro,
  NetrcRecord,
  NetrcRecordKind,
} from '../types';

const FIELD_NAMES = new Set<string>(['login', 'password', 'account']);
const ENTRY_DIRECTIVES = new Set<string>(['machine', 'default', 'macdef']);
const RESERVED_DIRECTIVES = new Set<string>([
  ...FIELD_NAMES,
  ...ENTRY_DIRECTIVES,
]);

export const NETRC_PASSWORD_MASK = '********';

interface Token {
  value: string;
  column: number;
  endColumn: number;
  quoted: boolean;
}

interface LexicalIssue {
  code: Extract<NetrcIssueCode, 'unclosed-quote' | 'invalid-escape'>;
  severity: 'error';
  message: string;
  line: number;
  column: number;
  endColumn: number;
}

interface TokenizedLine {
  tokens: Token[];
  issues: LexicalIssue[];
}

function tokenizeLine(line: string, lineNumber: number): TokenizedLine {
  const tokens: Token[] = [];
  const issues: LexicalIssue[] = [];
  let index = 0;

  while (index < line.length) {
    const whitespaceMatch = /^\s/u.exec(line.slice(index));
    if (whitespaceMatch) {
      index += whitespaceMatch[0].length;
      continue;
    }

    // A hash starts a comment only when it is the first character of a token.
    // Thus pa#ss and "pa#ss" retain the hash as part of the value.
    if (line[index] === '#') {
      break;
    }

    const start = index;
    let value = '';
    let quoted = false;
    let closed = true;
    let lexicalError: LexicalIssue | null = null;

    if (line[index] === '"') {
      quoted = true;
      index += 1;

      while (index < line.length && line[index] !== '"') {
        if (line[index] === '\\') {
          const escapeColumn = index + 1;
          if (index + 1 >= line.length) {
            index += 1;
            lexicalError = {
              code: 'invalid-escape',
              severity: 'error',
              message: '反斜杠后缺少可转义字符；请补全转义序列，或使用双引号包裹值。',
              line: lineNumber,
              column: escapeColumn,
              endColumn: index + 1,
            };
            break;
          }

          // Inside double quotes, a backslash makes the next character literal.
          value += line[index + 1];
          index += 2;
          continue;
        }

        value += line[index];
        index += 1;
      }

      if (!lexicalError && index >= line.length) {
        closed = false;
        lexicalError = {
          code: 'unclosed-quote',
          severity: 'error',
          message: '双引号未在当前物理行内闭合；引号值不能跨行，请在本行补全结束引号。',
          line: lineNumber,
          column: start + 1,
          endColumn: line.length + 1,
        };
      } else if (!lexicalError && line[index] === '"') {
        index += 1;
      }
    } else {
      while (index < line.length && !/\s/u.test(line[index] ?? '')) {
        if (line[index] === '\\') {
          if (index + 1 >= line.length) {
            lexicalError = {
              code: 'invalid-escape',
              severity: 'error',
              message: '末尾反斜杠后缺少可转义字符；请删除反斜杠或补全转义字符。',
              line: lineNumber,
              column: index + 1,
              endColumn: index + 2,
            };
            index += 1;
            break;
          }

          // Unquoted escapes also remove the special meaning of the next byte.
          value += line[index + 1];
          index += 2;
          continue;
        }

        if (line[index] === '"') {
          // A quote in the middle of an unquoted token is accepted literally;
          // only a quote at token start enters quoted-token mode.
          value += line[index];
          index += 1;
          continue;
        }

        value += line[index];
        index += 1;
      }
    }

    if (value.length > 0 || quoted || closed) {
      tokens.push({
        value,
        column: start + 1,
        endColumn: index + 1,
        quoted,
      });
    }

    if (lexicalError) {
      issues.push(lexicalError);
      // Do not loop forever after a lexical failure at end of line.
      if (index >= line.length) {
        break;
      }
    }

    // A quoted token may be immediately followed by another non-whitespace
    // character. Keep that character in the same token only for the simple
    // common case; otherwise the following loop will report it separately.
    if (quoted && index === start + 1) {
      break;
    }

    // Avoid an infinite loop for an unexpected zero-width situation.
    if (index === start) {
      index += 1;
    }

  }

  return { tokens, issues };
}

export function analyzeNetrc(input: string): NetrcAnalysis {
  const normalizedInput = input.replace(/\r\n?/gu, '\n');
  const lines = normalizedInput.split('\n');
  const records: NetrcRecord[] = [];
  let activeRecord: NetrcRecord | null = null;
  let recordSequence = 0;

  let macroState: {
    record: NetrcRecord;
    macro: NetrcMacro;
  } | null = null;

  function createRecord(
    kind: NetrcRecordKind,
    line: number,
    token: Token,
  ): NetrcRecord {
    recordSequence += 1;
    const record: NetrcRecord = {
      id: `netrc-record-${recordSequence}`,
      kind,
      name: null,
      line,
      column: token.column,
      nameLine: null,
      nameColumn: null,
      fields: [],
      macros: [],
      issues: [],
    };
    records.push(record);
    return record;
  }

  function addIssue(
    record: NetrcRecord,
    severity: NetrcIssueSeverity,
    code: NetrcIssueCode,
    message: string,
    line: number,
    column: number,
    endColumn?: number,
  ): NetrcIssue {
    const issue: NetrcIssue = {
      id: `${record.id}-issue-${record.issues.length + 1}`,
      recordId: record.id,
      severity,
      code,
      message,
      line,
      column,
      ...(endColumn === undefined ? {} : { endColumn }),
    };
    record.issues.push(issue);
    return issue;
  }

  function ensureLineOwner(
    current: NetrcRecord | null,
    line: number,
    token: Token,
    lineRecords: NetrcRecord[],
  ): NetrcRecord {
    if (current) {
      return current;
    }
    const orphan = createRecord('unassigned', line, token);
    lineRecords.push(orphan);
    return orphan;
  }

  function hasUsableValue(next: Token | undefined): next is Token {
    if (!next || next.value.length === 0) {
      return false;
    }
    if (!next.quoted && RESERVED_DIRECTIVES.has(next.value)) {
      return false;
    }
    return true;
  }

  function processField(
    record: NetrcRecord,
    fieldName: NetrcFieldName,
    tokens: Token[],
    index: number,
    lineNumber: number,
  ): number {
    const directive = tokens[index]!;
    const valueToken = tokens[index + 1];

    if (record.kind === 'unassigned') {
      addIssue(
        record,
        'error',
        'missing-machine-context',
        `${fieldName} 字段之前缺少 machine 或 default 记录；该字段未关联到任何主机。`,
        lineNumber,
        directive.column,
        directive.endColumn,
      );
    }

    if (!hasUsableValue(valueToken)) {
      addIssue(
        record,
        'error',
        'missing-value',
        `${fieldName} 缺少值；请在同一行提供参数，空字符串也不能作为有效值。`,
        lineNumber,
        directive.column,
        directive.endColumn,
      );
      return index + 1;
    }

    const duplicate = record.fields.find((field) => field.name === fieldName);
    if (duplicate) {
      addIssue(
        record,
        'warning',
        'duplicate-field',
        `${fieldName} 在同一记录中重复出现；本次诊断保留全部值，首个值位于第 ${duplicate.line} 行。`,
        lineNumber,
        valueToken.column,
        valueToken.endColumn,
      );
    }

    const field: NetrcField = {
      name: fieldName,
      value: valueToken.value,
      line: lineNumber,
      column: directive.column,
      valueColumn: valueToken.column,
      endColumn: valueToken.endColumn,
    };
    record.fields.push(field);

    if (fieldName === 'password') {
      addIssue(
        record,
        'warning',
        'plaintext-password',
        '密码以明文存在于 netrc 输入中；诊断不会验证凭据，导出与复制也始终遮蔽密码。',
        lineNumber,
        valueToken.column,
        valueToken.endColumn,
      );
    }

    return index + 2;
  }

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineNumber = lineIndex + 1;
    const line = lines[lineIndex] ?? '';

    if (macroState) {
      // split('\n') appends one synthetic empty item for a trailing newline.
      // That terminates the last body line but is not itself a blank separator.
      if (
        lineIndex === lines.length - 1 &&
        line.length === 0 &&
        normalizedInput.endsWith('\n')
      ) {
        continue;
      }

      if (line.trim().length === 0) {
        macroState.macro.terminatorLine = lineNumber;
        macroState.macro.bodyEndLine = lineNumber - 1;
        macroState = null;
      } else {
        macroState.macro.body.push(line);
        if (macroState.macro.bodyStartLine === null) {
          macroState.macro.bodyStartLine = lineNumber;
        }
        macroState.macro.bodyEndLine = lineNumber;
      }
      continue;
    }

    const tokenized = tokenizeLine(line, lineNumber);
    const tokens = tokenized.tokens;
    const lineRecords: NetrcRecord[] = [];
    let current = activeRecord;
    let index = 0;

    while (index < tokens.length) {
      const token = tokens[index]!;

      if (token.value === 'machine' || token.value === 'default') {
        const kind = token.value;
        const record = createRecord(kind, lineNumber, token);
        activeRecord = record;
        current = record;
        lineRecords.push(record);
        index += 1;

        if (kind === 'machine') {
          const nameToken = tokens[index];
          if (!hasUsableValue(nameToken)) {
            addIssue(
              record,
              'error',
              'machine-missing-name',
              'machine 缺少主机名；请在同一行提供非空名称。',
              lineNumber,
              token.column,
              token.endColumn,
            );
          } else {
            record.name = nameToken.value;
            record.nameLine = lineNumber;
            record.nameColumn = nameToken.column;
            index += 1;
          }
        }
        continue;
      }

      if (token.value === 'macdef') {
        current = ensureLineOwner(current, lineNumber, token, lineRecords);
        if (current.kind === 'unassigned') {
          addIssue(
            current,
            'error',
            'missing-machine-context',
            'macdef 之前缺少 machine 或 default 记录；该宏未关联到任何主机。',
            lineNumber,
            token.column,
            token.endColumn,
          );
        }

        const nameToken = tokens[index + 1];
        if (!hasUsableValue(nameToken)) {
          addIssue(
            current,
            'error',
            'macdef-missing-name',
            'macdef 缺少宏名；请在同一行提供名称。',
            lineNumber,
            token.column,
            token.endColumn,
          );
          index += 1;
          continue;
        }

        const macro: NetrcMacro = {
          name: nameToken.value,
          line: lineNumber,
          column: token.column,
          nameColumn: nameToken.column,
          body: [],
          bodyStartLine: null,
          bodyEndLine: null,
          terminatorLine: null,
        };
        current.macros.push(macro);

        const extraTokens = tokens.slice(index + 2);
        if (extraTokens.length > 0) {
          const extra = extraTokens[0]!;
          addIssue(
            current,
            'error',
            'unexpected-token',
            'macdef 宏名后存在多余 token；该行其余内容不会作为配置解析，后续行按宏体保留直到首个空白行。',
            lineNumber,
            extra.column,
            extra.endColumn,
          );
        }

        macroState = { record: current, macro };
        index = tokens.length;
        break;
      }

      if (FIELD_NAMES.has(token.value)) {
        current = ensureLineOwner(current, lineNumber, token, lineRecords);
        index = processField(
          current,
          token.value as NetrcFieldName,
          tokens,
          index,
          lineNumber,
        );
        continue;
      }

      current = ensureLineOwner(current, lineNumber, token, lineRecords);
      addIssue(
        current,
        'error',
        'unknown-directive',
        '发现无法识别的字段或指令；该行剩余 token 已停止解析，请检查拼写、缺少的引号或字段顺序。',
        lineNumber,
        token.column,
        token.endColumn,
      );
      break;
    }

    if (tokenized.issues.length > 0) {
      const lexicalTarget = lineRecords[0] ?? current ?? activeRecord;
      if (lexicalTarget) {
        for (const lexicalIssue of tokenized.issues) {
          addIssue(
            lexicalTarget,
            lexicalIssue.severity,
            lexicalIssue.code,
            lexicalIssue.message,
            lexicalIssue.line,
            lexicalIssue.column,
            lexicalIssue.endColumn,
          );
        }
      }
    }
  }

  // Duplicate machine records are deliberately retained separately. Every
  // member of a repeated group receives a warning with the other line numbers.
  const machineGroups = new Map<string, NetrcRecord[]>();
  for (const record of records) {
    if (record.kind !== 'machine' || record.name === null) {
      continue;
    }
    const group = machineGroups.get(record.name) ?? [];
    group.push(record);
    machineGroups.set(record.name, group);
  }

  for (const [name, group] of machineGroups) {
    if (group.length < 2) {
      continue;
    }
    const locations = group.map((record) => record.nameLine ?? record.line);
    for (const record of group) {
      addIssue(
        record,
        'warning',
        'duplicate-machine',
        `机器“${name}”存在 ${group.length} 条重复记录（名称行：${locations.join('、')}）；已逐条保留，不做合并或覆盖。`,
        record.nameLine ?? record.line,
        record.nameColumn ?? record.column,
      );
    }
  }

  const defaultRecords = records.filter((record) => record.kind === 'default');
  if (defaultRecords.length > 1) {
    const defaultLines = defaultRecords.map((record) => record.line);
    for (const record of defaultRecords) {
      addIssue(
        record,
        'warning',
        'duplicate-default',
        `存在 ${defaultRecords.length} 条 default 记录（行：${defaultLines.join('、')}）；不同客户端的选择顺序可能不同，建议仅保留一条。`,
        record.line,
        record.column,
      );
    }
  }

  for (const record of defaultRecords) {
    addIssue(
      record,
      'warning',
      'default-automatic-match',
      'default 会匹配未显式列出的主机；请确认其中的账号或密码不会被客户端自动用于非预期主机。',
      record.line,
      record.column,
    );

    const laterMachine = records.find(
      (candidate) =>
        candidate.kind === 'machine' && candidate.line > record.line,
    );
    if (laterMachine) {
      addIssue(
        record,
        'warning',
        'default-position',
        `default 之后仍有 machine 记录（首个位于第 ${laterMachine.line} 行）；不同实现的查找顺序可能不同，建议将 default 放在所有 machine 之后。`,
        record.line,
        record.column,
      );
    }
  }

  for (const record of records) {
    record.issues.sort((left, right) => {
      if (left.line !== right.line) {
        return left.line - right.line;
      }
      if (left.column !== right.column) {
        return left.column - right.column;
      }
      if (left.severity !== right.severity) {
        return left.severity === 'error' ? -1 : 1;
      }
      return left.code.localeCompare(right.code);
    });
  }

  const issues = records
    .flatMap((record) => record.issues)
    .sort((left, right) => {
      if (left.line !== right.line) {
        return left.line - right.line;
      }
      if (left.column !== right.column) {
        return left.column - right.column;
      }
      return left.id.localeCompare(right.id);
    });

  const nonBlankLines = normalizedInput.split('\n').filter((line) => line.trim().length > 0);
  const onlyComments =
    nonBlankLines.length > 0 &&
    nonBlankLines.every((line) => line.trimStart().startsWith('#'));
  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.filter((issue) => issue.severity === 'warning').length;
  const macroCount = records.reduce((sum, record) => sum + record.macros.length, 0);

  return {
    records,
    issues,
    stats: {
      lineCount: input.length === 0 ? 0 : lines.length,
      recordCount: records.length,
      machineCount: records.filter((record) => record.kind === 'machine').length,
      defaultCount: defaultRecords.length,
      unassignedCount: records.filter((record) => record.kind === 'unassigned').length,
      macroCount,
      errorCount,
      warningCount,
      recordsWithIssues: records.filter((record) => record.issues.length > 0).length,
    },
    isEmpty: input.length === 0,
    onlyComments,
  };
}

function safeField(field: NetrcField): NetrcExportField {
  return {
    name: field.name,
    value: field.name === 'password' ? NETRC_PASSWORD_MASK : field.value,
    line: field.line,
    column: field.column,
    valueColumn: field.valueColumn,
    endColumn: field.endColumn,
  };
}

function safeMacro(macro: NetrcMacro): NetrcExportMacro {
  return {
    name: macro.name,
    line: macro.line,
    nameColumn: macro.nameColumn,
    bodyLineCount: macro.body.length,
    bodyStartLine: macro.bodyStartLine,
    bodyEndLine: macro.bodyEndLine,
    terminatorLine: macro.terminatorLine,
  };
}

export function toSafeNetrcRecord(record: NetrcRecord): NetrcExportRecord {
  return {
    id: record.id,
    kind: record.kind,
    name: record.name,
    line: record.line,
    column: record.column,
    nameLine: record.nameLine,
    nameColumn: record.nameColumn,
    fields: record.fields.map(safeField),
    macros: record.macros.map(safeMacro),
    issues: record.issues.map((issue) => ({
      severity: issue.severity,
      code: issue.code,
      message: issue.message,
      line: issue.line,
      column: issue.column,
      ...(issue.endColumn === undefined ? {} : { endColumn: issue.endColumn }),
    })),
  };
}

export function buildNetrcJsonExport(records: readonly NetrcRecord[]): string {
  return JSON.stringify(records.map(toSafeNetrcRecord), null, 2);
}

function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/u.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/gu, '""')}"`;
}

function fieldLocations(fields: readonly NetrcField[], name: NetrcFieldName): string {
  return fields
    .filter((field) => field.name === name)
    .map((field) => `${field.line}:${field.valueColumn}`)
    .join(' | ');
}

export function buildNetrcCsvExport(records: readonly NetrcRecord[]): string {
  const headers = [
    'kind',
    'name',
    'record_line',
    'login',
    'login_locations',
    'account',
    'account_locations',
    'password',
    'password_locations',
    'macros',
    'issues',
  ];

  const rows = records.map((record) => {
    const logins = record.fields
      .filter((field) => field.name === 'login')
      .map((field) => field.value)
      .join(' | ');
    const accounts = record.fields
      .filter((field) => field.name === 'account')
      .map((field) => field.value)
      .join(' | ');
    const passwords = record.fields
      .filter((field) => field.name === 'password')
      .map(() => NETRC_PASSWORD_MASK)
      .join(' | ');
    const macros = record.macros
      .map(
        (macro) =>
          `${macro.name}@${macro.line}:${macro.nameColumn} (body ${macro.body.length} lines)`,
      )
      .join(' | ');
    const issues = record.issues
      .map(
        (issue) =>
          `${issue.line}:${issue.column} [${issue.severity}/${issue.code}] ${issue.message}`,
      )
      .join(' | ');

    return [
      record.kind,
      record.name ?? '',
      record.line,
      logins,
      fieldLocations(record.fields, 'login'),
      accounts,
      fieldLocations(record.fields, 'account'),
      passwords,
      fieldLocations(record.fields, 'password'),
      macros,
      issues,
    ];
  });

  return [headers, ...rows]
    .map((row) => row.map((cell) => csvCell(cell ?? '')).join(','))
    .join('\r\n');
}
