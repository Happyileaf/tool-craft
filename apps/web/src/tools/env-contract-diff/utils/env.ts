import { MAX_INPUT_CHARS, MAX_INPUT_LINES } from "../constants";
import { EnvContractInputError } from "../types";
import type {
  ContractEntry,
  ContractReport,
  ContractSummary,
  ContractStatus,
  EnvSide,
  InvalidReason,
  ParseIssue,
  ParseResult,
  ParseSummary,
  ParsedKey,
} from "../types";

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function validateInput(input: string, side: EnvSide): void {
  if (input.length > MAX_INPUT_CHARS) {
    throw new EnvContractInputError("too_many_chars", side, MAX_INPUT_CHARS);
  }
  if (physicalLineCount(input) > MAX_INPUT_LINES) {
    throw new EnvContractInputError("too_many_lines", side, MAX_INPUT_LINES);
  }
}

function physicalLineCount(input: string): number {
  if (input === "") return 0;
  let count = 1;
  for (let index = 0; index < input.length; index += 1) {
    if (input.charCodeAt(index) === 10) count += 1;
  }
  return input.endsWith("\n") ? count - 1 : count;
}

function isInlineCommentStart(line: string, index: number): boolean {
  return (
    line[index] === "#" && (index === 0 || /\s/.test(line.charAt(index - 1)))
  );
}

function inspectValue(rawValue: string): { valid: boolean; empty: boolean } {
  const value = rawValue.trim();
  if (value === "") return { valid: true, empty: true };

  if (value.startsWith('"') || value.startsWith("'")) {
    const quote = value[0];
    let closingIndex = -1;
    for (let index = 1; index < value.length; index += 1) {
      if (value[index] !== quote) continue;
      if (quote === '"') {
        let backslashes = 0;
        let cursor = index - 1;
        while (cursor >= 0 && value[cursor] === "\\") {
          backslashes += 1;
          cursor -= 1;
        }
        if (backslashes % 2 === 1) continue;
      }
      closingIndex = index;
      break;
    }
    if (closingIndex === -1) return { valid: false, empty: false };

    const suffix = value.slice(closingIndex + 1).trim();
    if (suffix !== "" && !suffix.startsWith("#")) {
      return { valid: false, empty: false };
    }
    if (suffix.startsWith("#") && !/^#(?:\s|$)/.test(suffix)) {
      return { valid: false, empty: false };
    }

    const inner = value.slice(1, closingIndex);
    return { valid: true, empty: inner === "" };
  }

  let effectiveEnd = value.length;
  for (let index = 0; index < value.length; index += 1) {
    if (isInlineCommentStart(value, index)) {
      effectiveEnd = index;
      break;
    }
  }
  return {
    valid: true,
    empty: value.slice(0, effectiveEnd).trim() === "",
  };
}

function emptySummary(physicalLines: number): ParseSummary {
  return {
    physicalLines,
    validEntries: 0,
    uniqueKeys: 0,
    duplicateKeys: 0,
    duplicateOccurrences: 0,
    invalidLines: 0,
  };
}

export function parseEnvText(
  input: string,
  side: EnvSide = "template",
): ParseResult {
  validateInput(input, side);
  const keys = new Map<string, ParsedKey>();
  const issues: ParseIssue[] = [];
  const summary = emptySummary(physicalLineCount(input));
  if (input === "") return { keys, issues, summary };

  const lines = input.split("\n");
  if (input.endsWith("\n")) lines.pop();

  lines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) return;

    let candidate = line.trim();
    if (/^export(?:\s+)/.test(candidate)) {
      candidate = candidate.slice(6).trim();
    }

    const equalsIndex = candidate.indexOf("=");
    if (equalsIndex <= 0) {
      issues.push({ side, line: lineNumber, reason: "invalid_syntax" });
      return;
    }

    const key = candidate.slice(0, equalsIndex).trim();
    if (!KEY_PATTERN.test(key)) {
      issues.push({ side, line: lineNumber, reason: "invalid_key" });
      return;
    }

    const inspected = inspectValue(candidate.slice(equalsIndex + 1));
    if (!inspected.valid) {
      issues.push({ side, line: lineNumber, reason: "invalid_syntax" });
      return;
    }

    const previous = keys.get(key);
    const occurrences = previous
      ? [...previous.occurrences, lineNumber]
      : [lineNumber];
    keys.set(key, {
      line: lineNumber,
      empty: inspected.empty,
      occurrences,
    });
    summary.validEntries += 1;
  });

  summary.uniqueKeys = keys.size;
  for (const entry of keys.values()) {
    if (entry.occurrences.length > 1) {
      summary.duplicateKeys += 1;
      summary.duplicateOccurrences += entry.occurrences.length;
    }
  }
  summary.invalidLines = issues.length;

  return { keys, issues, summary };
}

function statusFor(
  template: ParsedKey | undefined,
  current: ParsedKey | undefined,
): ContractStatus {
  if (!current) return "missing";
  if (!template) return "extra";
  if (current.empty) return "empty";
  if (template.empty) return "template-empty";
  return "matched";
}

function compareParsed(
  template: ParseResult,
  current: ParseResult,
): ContractEntry[] {
  const keyNames = new Set([...template.keys.keys(), ...current.keys.keys()]);
  const entries: ContractEntry[] = [];

  for (const key of keyNames) {
    const templateKey = template.keys.get(key);
    const currentKey = current.keys.get(key);
    entries.push({
      key,
      status: statusFor(templateKey, currentKey),
      templateLine: templateKey?.line ?? null,
      currentLine: currentKey?.line ?? null,
      templateEmpty: templateKey?.empty ?? false,
      currentEmpty: currentKey?.empty ?? false,
      templateOccurrences: templateKey?.occurrences ?? [],
      currentOccurrences: currentKey?.occurrences ?? [],
      templateDuplicate: (templateKey?.occurrences.length ?? 0) > 1,
      currentDuplicate: (currentKey?.occurrences.length ?? 0) > 1,
    });
  }

  const priority: Record<ContractStatus, number> = {
    missing: 0,
    extra: 1,
    empty: 2,
    "template-empty": 3,
    matched: 4,
  };
  return entries.sort((a, b) => {
    const byStatus = priority[a.status] - priority[b.status];
    return byStatus || a.key.localeCompare(b.key);
  });
}

export function compareEnvContracts(
  templateText: string,
  currentText: string,
): ContractReport {
  const template = parseEnvText(templateText, "template");
  const current = parseEnvText(currentText, "current");
  const entries = compareParsed(template, current);
  const issues = [...template.issues, ...current.issues].sort((a, b) => {
    if (a.side !== b.side) return a.side === "template" ? -1 : 1;
    return a.line - b.line;
  });

  const summary: ContractSummary = {
    templateKeys: template.summary.uniqueKeys,
    currentKeys: current.summary.uniqueKeys,
    missing: 0,
    extra: 0,
    empty: 0,
    templateEmpty: 0,
    matched: 0,
    bothEmpty: 0,
    duplicateKeys: 0,
    duplicateOccurrences: 0,
    invalidLines: issues.length,
    templateInvalidLines: template.summary.invalidLines,
    currentInvalidLines: current.summary.invalidLines,
  };

  for (const entry of entries) {
    switch (entry.status) {
      case "template-empty":
        summary.templateEmpty += 1;
        break;
      default:
        summary[entry.status] += 1;
    }
    if (entry.status === "empty" && entry.templateEmpty && entry.currentEmpty) {
      summary.bothEmpty += 1;
    }
    if (entry.templateDuplicate || entry.currentDuplicate) {
      summary.duplicateKeys += 1;
    }
    summary.duplicateOccurrences +=
      (entry.templateDuplicate ? entry.templateOccurrences.length : 0) +
      (entry.currentDuplicate ? entry.currentOccurrences.length : 0);
  }

  return {
    format: "env-contract-diff-report",
    scope: "keys-only-no-values",
    limits: {
      maxInputChars: MAX_INPUT_CHARS,
      maxInputLines: MAX_INPUT_LINES,
    },
    summary,
    entries,
    issues,
    parsing: { template: template.summary, current: current.summary },
  };
}

export interface ReportJson {
  format: ContractReport["format"];
  scope: ContractReport["scope"];
  limits: ContractReport["limits"];
  summary: ContractSummary;
  keys: ContractEntry[];
  invalidLines: ParseIssue[];
  parsing: ContractReport["parsing"];
}

export function reportToJson(report: ContractReport): string {
  const payload: ReportJson = {
    format: report.format,
    scope: report.scope,
    limits: report.limits,
    summary: report.summary,
    keys: report.entries,
    invalidLines: report.issues,
    parsing: report.parsing,
  };
  return JSON.stringify(payload, null, 2);
}

function csvCell(value: string | number | boolean | null): string {
  let text = value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function entriesToCsv(
  entries: ContractEntry[],
  options: { includeBom?: boolean } = {},
): string {
  const header = [
    "key",
    "status",
    "template_line",
    "current_line",
    "template_empty",
    "current_empty",
    "template_occurrences",
    "current_occurrences",
  ];
  const rows = entries.map((entry) => [
    entry.key,
    entry.status,
    entry.templateLine,
    entry.currentLine,
    entry.templateEmpty,
    entry.currentEmpty,
    entry.templateOccurrences.join("|"),
    entry.currentOccurrences.join("|"),
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\n");
  return `${options.includeBom === false ? "" : "\uFEFF"}${csv}`;
}
