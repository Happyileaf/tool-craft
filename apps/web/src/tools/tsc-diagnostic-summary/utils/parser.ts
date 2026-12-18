import { TSC_LIMITS } from "../constants";
import type {
  AggregateRow,
  SeverityCounts,
  TscDiagnostic,
  TscFilters,
  TscLimits,
  ParseResult,
  ParseWarning,
  UnrecognizedLine,
} from "./types";

interface ParsedHeader {
  file: string | null;
  line: number | null;
  column: number | null;
  severity: TscDiagnostic["severity"];
  code: string;
  message: string;
}

const ANSI_PATTERN = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const LOCATED_DIAGNOSTIC =
  /^\s*(.+?)\(\s*(\d+)\s*,\s*(\d+)\s*\):\s*(error|warning)\s+(TS\d+):\s*(.*)$/i;
const GLOBAL_DIAGNOSTIC =
  /^\s*(error|warning)\s+(TS\d+):\s*(.*)$/i;

function normalizeLimits(overrides: Partial<TscLimits>): TscLimits {
  return {
    maxInputChars: Math.max(1, Math.floor(overrides.maxInputChars ?? TSC_LIMITS.maxInputChars)),
    maxLines: Math.max(1, Math.floor(overrides.maxLines ?? TSC_LIMITS.maxLines)),
    maxDiagnostics: Math.max(0, Math.floor(overrides.maxDiagnostics ?? TSC_LIMITS.maxDiagnostics)),
    maxMessageChars: Math.max(1, Math.floor(overrides.maxMessageChars ?? TSC_LIMITS.maxMessageChars)),
    maxUnrecognizedExamples: Math.max(0, Math.floor(overrides.maxUnrecognizedExamples ?? TSC_LIMITS.maxUnrecognizedExamples)),
    maxUnrecognizedRawChars: Math.max(1, Math.floor(overrides.maxUnrecognizedRawChars ?? TSC_LIMITS.maxUnrecognizedRawChars)),
  };
}

function countLines(input: string): number {
  if (input.length === 0) return 0;
  let count = 1;
  let index = 0;
  while (index < input.length) {
    const char = input[index];
    if (char !== "\n" && char !== "\r") {
      index += 1;
      continue;
    }
    const width = char === "\r" && input[index + 1] === "\n" ? 2 : 1;
    if (index + width < input.length) count += 1;
    index += width;
  }
  return count;
}

function parseHeader(line: string): ParsedHeader | null {
  const clean = line.replace(ANSI_PATTERN, "");
  const located = LOCATED_DIAGNOSTIC.exec(clean);
  if (located) {
    const line = Number(located[2]);
    const column = Number(located[3]);
    if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column)) {
      return null;
    }
    return {
      file: located[1]?.trim() || null,
      line,
      column,
      severity: located[4]!.toLowerCase() as TscDiagnostic["severity"],
      code: located[5]!.toUpperCase(),
      message: located[6] ?? "",
    };
  }

  const global = GLOBAL_DIAGNOSTIC.exec(clean);
  if (global) {
    return {
      file: null,
      line: null,
      column: null,
      severity: global[1]!.toLowerCase() as TscDiagnostic["severity"],
      code: global[2]!.toUpperCase(),
      message: global[3] ?? "",
    };
  }
  return null;
}

function appendLimited(
  current: string,
  continuation: string,
  maxChars: number,
): { value: string; truncated: boolean } {
  const fullLength = current.length + 1 + continuation.length;
  if (fullLength <= maxChars) {
    return { value: `${current}\n${continuation}`, truncated: false };
  }
  const remaining = Math.max(0, maxChars - current.length - 1);
  return {
    value: `${current}\n${continuation.slice(0, remaining)}`.slice(0, maxChars),
    truncated: true,
  };
}

function aggregate(
  diagnostics: readonly TscDiagnostic[],
  keyFor: (diagnostic: TscDiagnostic) => string,
): AggregateRow[] {
  const groups = new Map<string, AggregateRow>();
  for (const diagnostic of diagnostics) {
    const key = keyFor(diagnostic);
    let group = groups.get(key);
    if (!group) {
      group = { key, total: 0, error: 0, warning: 0 };
      groups.set(key, group);
    }
    group.total += 1;
    group[diagnostic.severity] += 1;
  }
  return [...groups.values()].sort(
    (a, b) => b.total - a.total || a.key.localeCompare(b.key),
  );
}

export function diagnosticFileKey(diagnostic: TscDiagnostic): string {
  return diagnostic.file ?? "";
}

export function parseTscDiagnostics(
  input: string,
  limitOverrides: Partial<TscLimits> = {},
): ParseResult {
  const limits = normalizeLimits(limitOverrides);
  const inputTruncated = input.length > limits.maxInputChars;
  const source = inputTruncated ? input.slice(0, limits.maxInputChars) : input;
  const totalLines = countLines(source);
  const warnings: ParseWarning[] = [];
  if (inputTruncated) {
    warnings.push({ code: "input-limit", limit: limits.maxInputChars });
  }

  const diagnostics: TscDiagnostic[] = [];
  const unrecognizedExamples: UnrecognizedLine[] = [];
  const counts: SeverityCounts = { error: 0, warning: 0 };
  const files = new Set<string>();
  let processedLines = 0;
  let blankLines = 0;
  let recognizedLines = 0;
  let unrecognizedLines = 0;
  let messageTruncated = false;
  let lineLimitHit = false;
  let diagnosticLimitHit = false;
  let active: TscDiagnostic | null = null;

  let lineStart = 0;
  while (lineStart < source.length) {
    let lineEnd = lineStart;
    while (
      lineEnd < source.length &&
      source[lineEnd] !== "\n" &&
      source[lineEnd] !== "\r"
    ) {
      lineEnd += 1;
    }

    const lineNumber = processedLines + 1;
    if (lineNumber > limits.maxLines) {
      lineLimitHit = true;
      break;
    }
    processedLines += 1;

    const original = source.slice(lineStart, lineEnd);
    if (original.trim() === "") {
      blankLines += 1;
      active = null;
    } else {
      const header = parseHeader(original);
      if (header) {
        if (diagnostics.length >= limits.maxDiagnostics) {
          diagnosticLimitHit = true;
          break;
        }
        const message = header.message.slice(0, limits.maxMessageChars);
        const raw = original.slice(0, limits.maxMessageChars);
        const truncated =
          header.message.length > message.length || raw.length < original.length;
        const diagnostic: TscDiagnostic = {
          id: `tsc-${lineNumber}-${diagnostics.length + 1}`,
          startLine: lineNumber,
          file: header.file,
          line: header.line,
          column: header.column,
          code: header.code,
          severity: header.severity,
          message,
          raw,
          truncated,
        };
        diagnostics.push(diagnostic);
        counts[diagnostic.severity] += 1;
        if (diagnostic.file) files.add(diagnostic.file);
        recognizedLines += 1;
        if (truncated) messageTruncated = true;
        active = diagnostic;
      } else if (active && /^[ \t]/.test(original.replace(ANSI_PATTERN, ""))) {
        const clean = original.replace(ANSI_PATTERN, "");
        const messagePart = appendLimited(
          active.message,
          clean,
          limits.maxMessageChars,
        );
        const rawPart = appendLimited(active.raw, original, limits.maxMessageChars);
        active.message = messagePart.value;
        active.raw = rawPart.value;
        if (messagePart.truncated || rawPart.truncated) {
          active.truncated = true;
          messageTruncated = true;
        }
      } else {
        active = null;
        unrecognizedLines += 1;
        if (unrecognizedExamples.length < limits.maxUnrecognizedExamples) {
          unrecognizedExamples.push({
            line: lineNumber,
            raw: original.slice(0, limits.maxUnrecognizedRawChars),
          });
        }
      }
    }

    if (lineEnd >= source.length) break;
    lineStart =
      source[lineEnd] === "\r" && source[lineEnd + 1] === "\n"
        ? lineEnd + 2
        : lineEnd + 1;
  }

  if (lineLimitHit) {
    warnings.push({ code: "line-limit", limit: limits.maxLines });
  }
  if (diagnosticLimitHit) {
    warnings.push({ code: "diagnostic-limit", limit: limits.maxDiagnostics });
  }
  if (messageTruncated) {
    warnings.push({ code: "message-limit", limit: limits.maxMessageChars });
  }

  return {
    isEmpty: input.trim() === "",
    hasDiagnostics: diagnostics.length > 0,
    summary: {
      totalLines,
      processedLines,
      blankLines,
      recognizedLines,
      unrecognizedLines,
      diagnosticCount: diagnostics.length,
      fileCount: files.size,
      counts: { ...counts },
    },
    diagnostics,
    codeGroups: aggregate(diagnostics, (diagnostic) => diagnostic.code),
    fileGroups: aggregate(diagnostics, diagnosticFileKey),
    unrecognizedExamples,
    warnings,
    limits,
  };
}

export function filterDiagnostics(
  diagnostics: readonly TscDiagnostic[],
  filters: TscFilters,
) {
  const query = filters.query.trim().toLocaleLowerCase();
  const filtered = diagnostics.filter((diagnostic) => {
    const fileKey = diagnosticFileKey(diagnostic);
    if (filters.code !== "all" && diagnostic.code !== filters.code) return false;
    if (filters.file !== "all" && fileKey !== filters.file) return false;
    if (filters.severity !== "all" && diagnostic.severity !== filters.severity) {
      return false;
    }
    if (query) {
      const haystack =
        `${diagnostic.code}\n${diagnostic.file ?? ""}\n${diagnostic.message}\n${diagnostic.raw}`.toLocaleLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return {
    diagnostics: filtered,
    codeGroups: aggregate(filtered, (diagnostic) => diagnostic.code),
    fileGroups: aggregate(filtered, diagnosticFileKey),
    counts: filtered.reduce<SeverityCounts>(
      (result, diagnostic) => {
        result[diagnostic.severity] += 1;
        return result;
      },
      { error: 0, warning: 0 },
    ),
  };
}
