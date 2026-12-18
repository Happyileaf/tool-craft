import type {
  Diagnostic,
  DiagnosticCode,
  HttpAnalysis,
  ReferenceLocation,
  RequestSummary,
  VariableDefinition,
  VariableReference,
  VariableUsage,
} from './types';

const BUILTIN_VARIABLES = new Set([
  '$guid',
  '$uuid',
  '$timestamp',
  '$randomInt',
  '$randomUUID',
  '$isoTimestamp',
  '$datetime',
  '$date',
  '$time',
  '$randomDate',
  '$randomDatetime',
  '$randomTimestamp',
  '$randomAlphaNumeric',
  '$randomBoolean',
  '$randomColor',
  '$randomEmail',
  '$randomFirstName',
  '$randomLastName',
  '$randomFullName',
  '$randomUserName',
  '$randomPassword',
  '$randomUrl',
  '$randomIP',
  '$randomIPv4',
  '$randomIPv6',
  '$randomPhoneNumber',
  '$randomWord',
  '$randomWords',
  '$loremIpsum',
  '$jobTitle',
  '$city',
  '$country',
  '$language',
  '$userAgent',
  '$fileName',
  '$fileExt',
  '$fileType',
  '$processEnv',
  '$dotenv',
  '$auth',
  '$auth.token',
]);

const STANDARD_METHODS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
  'TRACE',
  'CONNECT',
]);

const DEFINITION_PATTERN = /^\s*@([A-Za-z_$][\w$.-]*)\s*=\s*(.*?)\s*$/;
const SEPARATOR_PATTERN = /^\s*###(?!#)(?:[\t ]*(.*?))?\s*$/;

interface SourceLine {
  number: number;
  text: string;
  trimmed: string;
}

interface RawSection {
  name: string;
  separatorLine: number | null;
  lines: SourceLine[];
  startLine: number;
  endLine: number;
}

interface PendingDiagnostic {
  code: DiagnosticCode;
  severity: 'error' | 'warning';
  line: number;
  column?: number;
  requestId: string | null;
  requestName: string;
  params: Record<string, string | number>;
}

function isBlankOrComment(line: SourceLine): boolean {
  return (
    line.trimmed === '' ||
    line.trimmed.startsWith('#') ||
    line.trimmed.startsWith('//')
  );
}

function isResponseHandler(line: SourceLine): boolean {
  return /^\s*>\s*(?:>\s*)?(?:\{%|script\b|\.?\/|\S+\.js(?:\s|$))/i.test(
    line.text,
  );
}

function scriptLines(lines: SourceLine[]): Set<number> {
  const excluded = new Set<number>();
  let inBlock = false;

  for (const line of lines) {
    if (inBlock) {
      excluded.add(line.number);
      if (line.text.includes('%}')) inBlock = false;
      continue;
    }

    if (/^\s*>?\s*\{%/.test(line.text)) {
      excluded.add(line.number);
      if (!line.text.includes('%}', line.text.indexOf('{%') + 2)) {
        inBlock = true;
      }
    }
  }

  return excluded;
}

function splitSections(input: string): RawSection[] {
  if (input === '') return [];
  const lines = input.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const sections: RawSection[] = [];
  let current: RawSection = {
    name: '',
    separatorLine: null,
    lines: [],
    startLine: 1,
    endLine: 1,
  };

  const append = () => {
    current.endLine = current.lines.at(-1)?.number ?? current.separatorLine ?? current.startLine;
    if (current.separatorLine !== null || current.lines.length > 0) {
      sections.push(current);
    }
  };

  lines.forEach((text, lineIndex) => {
    const number = lineIndex + 1;
    const trimmed = text.trim();
    const separator = SEPARATOR_PATTERN.exec(text);
    if (separator) {
      append();
      current = {
        name: separator[1]?.trim() ?? '',
        separatorLine: number,
        lines: [],
        startLine: number,
        endLine: number,
      };
      return;
    }
    current.lines.push({ number, text, trimmed });
  });

  append();
  return sections;
}

function maskVariables(value: string): string {
  return value.replace(/\{\{\s*[^{}]+\s*\}\}/g, '***');
}

function validateUrl(
  url: string,
  line: number,
  requestId: string,
  requestName: string,
  addDiagnostic: (diagnostic: PendingDiagnostic) => void,
): void {
  if (/\s/.test(url)) {
    addDiagnostic({
      code: 'invalid-url',
      severity: 'error',
      line,
      requestId,
      requestName,
      params: {},
    });
    return;
  }

  if (/^https?:\/(?!\/)/i.test(url)) {
    addDiagnostic({
      code: 'invalid-url',
      severity: 'error',
      line,
      requestId,
      requestName,
      params: {},
    });
    return;
  }

  const masked = maskVariables(url);
  const scheme = /^([a-z][a-z\d+.-]*):\/\//i.exec(masked)?.[1];
  if (scheme && !['http', 'https'].includes(scheme.toLowerCase())) {
    addDiagnostic({
      code: 'unsupported-url-scheme',
      severity: 'warning',
      line,
      requestId,
      requestName,
      params: { scheme },
    });
  }

  if (/^https?:\/\//i.test(masked)) {
    const authority = masked.slice(masked.indexOf('://') + 3).split(/[/?#]/, 1)[0];
    if (!authority) {
      addDiagnostic({
        code: 'invalid-url',
        severity: 'error',
        line,
        requestId,
        requestName,
        params: {},
      });
    }
  }
}

export function isBuiltinVariable(name: string): boolean {
  return BUILTIN_VARIABLES.has(name);
}

export function analyzeHttpFile(input: string): HttpAnalysis {
  const sections = splitSections(input);
  const requests: RequestSummary[] = [];
  const globalDefinitions: VariableDefinition[] = [];
  const requestDefinitions = new Map<string, VariableDefinition[]>();
  const diagnostics: PendingDiagnostic[] = [];
  const globalScope = new Map<string, VariableDefinition>();

  const addDiagnostic = (diagnostic: PendingDiagnostic) => {
    diagnostics.push(diagnostic);
  };

  const addDefinition = (
    line: SourceLine,
    scope: 'global' | 'request',
    requestId: string | null,
    localScope: Map<string, VariableDefinition>,
    requestName: string,
  ) => {
    const match = DEFINITION_PATTERN.exec(line.text);
    if (!match) {
      addDiagnostic({
        code: 'invalid-definition',
        severity: 'warning',
        line: line.number,
        column: line.text.indexOf('@') + 1,
        requestId,
        requestName,
        params: {},
      });
      return;
    }

    const name = match[1] ?? '';
    const value = match[2] ?? '';
    const definition: VariableDefinition = {
      name,
      value,
      line: line.number,
      column: line.text.indexOf('@') + 1,
      scope,
      requestId,
    };
    const previous = localScope.get(name);
    if (previous) {
      addDiagnostic({
        code: 'duplicate-definition',
        severity: 'warning',
        line: line.number,
        column: definition.column,
        requestId,
        requestName,
        params: { name, previousLine: previous.line },
      });
    }
    localScope.set(name, definition);
    if (scope === 'global') globalDefinitions.push(definition);
    else requestDefinitions.get(requestId ?? '')?.push(definition);
  };

  sections.forEach((section, sectionIndex) => {
    const excluded = scriptLines(section.lines);

    const hasCandidate = section.lines.some(
      (line) =>
        !isBlankOrComment(line) &&
        !/^\s*@/.test(line.text) &&
        !excluded.has(line.number),
    );
    const globalPreamble = sectionIndex === 0 && section.separatorLine === null && !hasCandidate;

    if (globalPreamble) {
      for (const line of section.lines) {
        if (/^\s*@/.test(line.text)) {
          addDefinition(line, 'global', null, globalScope, '');
        }
      }
      return;
    }

    const requestNumber = requests.length + 1;
    const requestId = `request-${requestNumber}`;
    const requestName = section.name || `#${requestNumber}`;
    const localScope = new Map<string, VariableDefinition>();
    requestDefinitions.set(requestId, []);

    if (!section.lines.some((line) => !isBlankOrComment(line))) {
      addDiagnostic({
        code: 'empty-section',
        severity: 'warning',
        line: section.separatorLine ?? section.startLine,
        requestId,
        requestName,
        params: {},
      });
    }

    let requestLineIndex = -1;
    for (let i = 0; i < section.lines.length; i += 1) {
      const line = section.lines[i];
      if (!line || isBlankOrComment(line) || excluded.has(line.number)) continue;
      if (/^\s*@/.test(line.text)) continue;
      requestLineIndex = i;
      break;
    }

    let method: string | null = null;
    let urlMasked: string | null = null;
    let requestLineNumber: number | null = null;
    let headerCount = 0;
    let validRequestLine = false;
    const references: RequestSummary['references'] = [];

    const scanReferences = (
      line: SourceLine,
      location: ReferenceLocation,
      onlyUrl = false,
    ) => {
      let scanText = line.text;
      let scanOffset = 0;
      if (onlyUrl) {
        const prefix = /^\s*\S+[\t ]+/.exec(line.text);
        if (!prefix) return;
        scanOffset = prefix[0].length;
        scanText = line.text.slice(scanOffset).split(/[\t ]+/, 1)[0] ?? '';
      }

      const pattern = /\{\{\s*([^{}]+?)\s*\}\}/g;
      for (const match of scanText.matchAll(pattern)) {
        const inner = match[1]?.trim() ?? '';
        const name = /^([A-Za-z_$][\w$.-]*)/.exec(inner)?.[1];
        if (!name || match.index === undefined) continue;
        const builtin = isBuiltinVariable(name);
        const resolved = builtin || localScope.has(name) || globalScope.has(name);
        references.push({
          name,
          line: line.number,
          column: scanOffset + match.index + match[0].indexOf(name) + 1,
          location,
          builtin,
          resolved,
        });
        if (!resolved) {
          addDiagnostic({
            code: 'undefined-variable',
            severity: 'error',
            line: line.number,
            column: scanOffset + match.index + match[0].indexOf(name) + 1,
            requestId,
            requestName,
            params: { name },
          });
        }
      }
    };

    for (let i = 0; i < section.lines.length; i += 1) {
      const line = section.lines[i];
      if (!line || excluded.has(line.number)) continue;
      if (requestLineIndex === -1 || i < requestLineIndex) {
        if (/^\s*@/.test(line.text)) {
          const scope = section.separatorLine === null && sectionIndex === 0 ? 'global' : 'request';
          if (scope === 'global') {
            addDefinition(line, 'global', null, globalScope, requestName);
          } else {
            addDefinition(line, 'request', requestId, localScope, requestName);
          }
        }
        continue;
      }
      if (i !== requestLineIndex) break;

      requestLineNumber = line.number;
      const diagnosticCountBeforeLine = diagnostics.length;
      const requestMatch = /^(\S+)(?:[\t ]+(\S.*?))?[\t ]*$/.exec(line.trimmed);
      const requestMethod = requestMatch?.[1] ?? '';
      const remainder = requestMatch?.[2] ?? '';
      const parts = remainder.split(/[\t ]+/).filter(Boolean);
      method = requestMethod || null;

      if (!requestMethod || parts.length === 0 || parts.length > 2) {
        addDiagnostic({
          code: 'invalid-request-line',
          severity: 'error',
          line: line.number,
          requestId,
          requestName,
          params: {},
        });
        method = requestMethod || null;
        break;
      }

      if (!/^[A-Za-z]+$/.test(requestMethod)) {
        addDiagnostic({
          code: 'invalid-method',
          severity: 'error',
          line: line.number,
          requestId,
          requestName,
          params: { method: requestMethod, reason: 'characters' },
        });
      } else if (!STANDARD_METHODS.has(requestMethod.toUpperCase())) {
        addDiagnostic({
          code: 'invalid-method',
          severity: 'warning',
          line: line.number,
          requestId,
          requestName,
          params: { method: requestMethod, reason: 'unknown' },
        });
      }

      if (parts.length === 2 && !/^HTTP\/\d(?:\.\d)?$/i.test(parts[1] ?? '')) {
        addDiagnostic({
          code: 'invalid-request-line',
          severity: 'error',
          line: line.number,
          requestId,
          requestName,
          params: {},
        });
      }

      const url = parts[0] ?? '';
      urlMasked = maskVariables(url);
      if (!url) {
        addDiagnostic({
          code: 'invalid-url',
          severity: 'error',
          line: line.number,
          requestId,
          requestName,
          params: {},
        });
      } else {
        validateUrl(url, line.number, requestId, requestName, addDiagnostic);
      }
      validRequestLine = !diagnostics
        .slice(diagnosticCountBeforeLine)
        .some((diagnostic) => diagnostic.severity === 'error');
      scanReferences(line, 'url', true);
      break;
    }

    if (requestLineIndex === -1 && section.lines.some((line) => line.trimmed !== '')) {
      const firstContent = section.lines.find((line) => !isBlankOrComment(line));
      const firstNonBlank = section.lines.find((line) => line.trimmed !== '');
      addDiagnostic({
        code: 'missing-request',
        severity: 'error',
        line: firstContent?.number ?? firstNonBlank?.number ?? section.separatorLine ?? section.startLine,
        requestId,
        requestName,
        params: {},
      });
    }

    if (requestLineIndex !== -1 && requestLineNumber !== null) {
      let bodyStarted = false;
      for (let i = requestLineIndex + 1; i < section.lines.length; i += 1) {
        const line = section.lines[i];
        if (!line || excluded.has(line.number)) continue;
        if (isResponseHandler(line)) break;

        if (!bodyStarted) {
          if (line.trimmed === '') {
            bodyStarted = true;
            continue;
          }
          if (isBlankOrComment(line)) continue;
          headerCount += 1;
          scanReferences(line, 'header');
        } else if (!isBlankOrComment(line)) {
          scanReferences(line, 'body');
        }
      }
    }

    requests.push({
      id: requestId,
      index: requestNumber,
      name: section.name,
      separatorLine: section.separatorLine,
      line: requestLineNumber,
      endLine: section.endLine,
      method,
      urlMasked,
      validRequestLine,
      headerCount,
      references,
    });
  });

  const variables = new Map<string, VariableUsage>();
  const ensureVariable = (name: string): VariableUsage => {
    let usage = variables.get(name);
    if (!usage) {
      usage = {
        name,
        builtin: isBuiltinVariable(name),
        definitions: [],
        references: [],
        referenceCount: 0,
        unresolvedCount: 0,
      };
      variables.set(name, usage);
    }
    return usage;
  };

  for (const definition of globalDefinitions) {
    ensureVariable(definition.name).definitions.push(definition);
  }
  for (const definitions of requestDefinitions.values()) {
    for (const definition of definitions) {
      ensureVariable(definition.name).definitions.push(definition);
    }
  }
  for (const request of requests) {
    for (const reference of request.references) {
      const usage = ensureVariable(reference.name);
      usage.references.push({
        ...reference,
        requestId: request.id,
        requestName: request.name || `#${request.index}`,
      });
      usage.referenceCount += 1;
      if (!reference.resolved) usage.unresolvedCount += 1;
    }
  }

  const sortedDiagnostics = diagnostics.sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    const columnDifference = (a.column ?? 0) - (b.column ?? 0);
    if (columnDifference !== 0) return columnDifference;
    return a.code.localeCompare(b.code);
  });
  const finalizedDiagnostics: Diagnostic[] = sortedDiagnostics.map((diagnostic, index) => ({
    ...diagnostic,
    id: `diagnostic-${index + 1}`,
  }));

  const allDefinitions = [
    ...globalDefinitions,
    ...[...requestDefinitions.values()].flat(),
  ];
  const allReferences = requests.flatMap((request) => request.references);
  const errors = finalizedDiagnostics.filter((item) => item.severity === 'error').length;
  const warnings = finalizedDiagnostics.length - errors;
  const emptySections = finalizedDiagnostics.filter((item) => item.code === 'empty-section').length;

  return {
    requests,
    globalDefinitions,
    variables: [...variables.values()].sort((a, b) => a.name.localeCompare(b.name)),
    diagnostics: finalizedDiagnostics,
    stats: {
      requests: requests.length,
      validRequests: requests.filter((request) => request.validRequestLine).length,
      emptySections,
      definitions: allDefinitions.length,
      references: allReferences.length,
      undefinedReferences: allReferences.filter((reference) => !reference.resolved).length,
      diagnostics: finalizedDiagnostics.length,
      errors,
      warnings,
    },
  };
}
