import type {
  CreatedBy,
  CrashError,
  CrashKind,
  Goroutine,
  GoroutineKind,
  ParseResult,
  ParseWarning,
  StackFrame,
  UnrecognizedLine,
} from './types';
import type { ParseGoPanicResult } from './types';

export const GO_PARSE_LIMITS = {
  maxInputChars: 2_000_000,
  maxLines: 20_000,
  maxGoroutines: 2_000,
  maxFramesPerGoroutine: 300,
  maxUnrecognizedLines: 100,
} as const;

const GOROUTINE_HEADER_RE =
  /^goroutine\s+(\d+)\s+\[([^\]]+)\]\s*:?\s*$/;
const ERROR_HEADER_RE = /^(panic|fatal error):\s*(.*)$/;
const LOCATION_RE =
  /^(.+?):(\d+)(?::(\d+))?(?:\s+\+0x([0-9a-fA-F]+))?(?:\s+(?:fp|sp|pc)=0x[0-9a-fA-F]+)*\s*$/;
const CREATED_BY_RE = /^created by\s+(.+)$/;
const CREATOR_GOROUTINE_RE = /\s+(?:in|by) goroutine\s+(\d+)\s*$/i;
const ORIGINATING_RE =
  /^\[?originating from goroutine\s+(\d+)\]?(?:\s*[:,-]\s*(.*?))?\s*$/i;
const ELISION_RE =
  /^\.\.\.(?:\d+\s+)?additional frames? elided\.\.\.$/i;
const ELISION_COUNT_RE = /(\d+)\s+additional frames? elided/i;
const EXIT_RE =
  /^(?:exit status\b.*|exit code\b.*|process finished with exit code\b.*|signal:\s+.*)$/i;
const COMMON_LOG_RE =
  /^(?:\d{4}[-/]\d{2}[-/]\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?)?|\d{2}:\d{2}:\d{2}(?:\.\d+)?\s+|\[(?:trace|debug|info|warn|warning|error|fatal)\]|\{(?:.*)"(?:level|severity|time|msg)"\s*:)/i;

const STANDARD_ROOTS = new Set([
  'archive',
  'bufio',
  'bytes',
  'cmp',
  'compress',
  'container',
  'context',
  'crypto',
  'database',
  'debug',
  'embed',
  'encoding',
  'errors',
  'expvar',
  'flag',
  'fmt',
  'go',
  'hash',
  'html',
  'image',
  'index',
  'internal',
  'io',
  'log',
  'maps',
  'math',
  'mime',
  'net',
  'os',
  'path',
  'plugin',
  'reflect',
  'regexp',
  'runtime',
  'slices',
  'sort',
  'strconv',
  'strings',
  'sync',
  'syscall',
  'testing',
  'text',
  'time',
  'unicode',
  'unique',
  'unsafe',
  'weak',
]);

interface MutableReport {
  index: number;
  startLine: number;
  endLine: number;
  error: CrashError | null;
  goroutines: Goroutine[];
  crashGoroutineId: number | null;
  crashGoroutineKey: string | null;
  exitLine: number | null;
  seenGoroutineIds: Set<number>;
}

interface ParsedFunction {
  functionName: string;
  functionBase: string;
  packagePath: string | null;
  arguments: string | null;
  rawFunction: string;
}

interface PendingLocation {
  kind: 'frame' | 'created';
  target: StackFrame | CreatedBy;
  goroutineKey: string;
}

function emptyResult(totalLines = 0): ParseResult {
  return {
    reports: [],
    goroutines: [],
    stateCounts: {},
    stats: {
      totalReports: 0,
      totalGoroutines: 0,
      totalRuntimeStacks: 0,
      totalFrames: 0,
      totalCreatedBy: 0,
      crashReports: 0,
      truncatedGoroutines: 0,
      elidedGoroutines: 0,
      stateCounts: {},
    },
    warnings: [],
    unrecognized: [],
    unrecognizedCount: 0,
    totalLines,
    processedLines: 0,
    truncated: false,
    inputTruncated: false,
  };
}

function parseStatus(rawStatus: string): {
  status: string;
  statusDetail: string | null;
} {
  const comma = rawStatus.indexOf(',');
  const parenthesis = rawStatus.indexOf('(');
  const cuts = [comma, parenthesis].filter((index) => index >= 0);
  const cut = cuts.length > 0 ? Math.min(...cuts) : -1;
  if (cut < 0) {
    return { status: rawStatus.trim(), statusDetail: null };
  }
  const status = rawStatus.slice(0, cut).trim() || rawStatus.trim();
  const statusDetail = rawStatus.slice(cut).trim() || null;
  return { status, statusDetail };
}

function splitFunctionName(symbol: string): {
  packagePath: string | null;
  functionBase: string;
} {
  const lastSlash = symbol.lastIndexOf('/');
  const separator = symbol.indexOf('.', lastSlash + 1);
  if (separator > 0 && separator < symbol.length - 1) {
    return {
      packagePath: symbol.slice(0, separator),
      functionBase: symbol.slice(separator + 1),
    };
  }
  return { packagePath: null, functionBase: symbol };
}

function classifyPackage(packagePath: string | null): {
  isRuntime: boolean;
  isStandardLibrary: boolean;
} {
  if (!packagePath) {
    return { isRuntime: false, isStandardLibrary: false };
  }
  const isRuntime =
    packagePath === 'runtime' ||
    packagePath.startsWith('runtime/') ||
    packagePath.startsWith('internal/runtime/');
  const root = packagePath.split('/')[0] ?? '';
  const isStandardLibrary =
    !isRuntime && packagePath !== 'main' && STANDARD_ROOTS.has(root);
  return { isRuntime, isStandardLibrary };
}

function parseFunctionExpression(text: string): ParsedFunction | null {
  const value = text.trim();
  if (!value) return null;

  const open = value.lastIndexOf('(');
  let symbol = value;
  let args: string | null = null;
  const rawFunction = value;

  if (open >= 0 && value.endsWith(')')) {
    symbol = value.slice(0, open).trim();
    args = value.slice(open + 1, -1);
  }

  if (!symbol || /[\s:=]/.test(symbol) || !/[./]/.test(symbol)) {
    return null;
  }

  const { packagePath, functionBase } = splitFunctionName(symbol);
  return {
    functionName: symbol,
    functionBase,
    packagePath,
    arguments: args,
    rawFunction,
  };
}

function parseLocation(text: string): {
  filePath: string;
  lineNumber: number;
  columnNumber: number | null;
  byteOffset: number | null;
  offsetHex: string | null;
} | null {
  const match = text.match(LOCATION_RE);
  if (!match) return null;
  const filePath = match[1]?.trim();
  const lineNumber = Number(match[2]);
  if (!filePath || !Number.isSafeInteger(lineNumber) || lineNumber <= 0) {
    return null;
  }
  const column = match[3] ? Number(match[3]) : null;
  const offsetHex = match[4] ?? null;
  return {
    filePath,
    lineNumber,
    columnNumber:
      column !== null && Number.isSafeInteger(column) ? column : null,
    byteOffset: offsetHex ? Number.parseInt(offsetHex, 16) : null,
    offsetHex,
  };
}

function isRuntimePreamble(line: string): boolean {
  return (
    /^\[signal\s+/.test(line) ||
    /^signal\s+[A-Za-z0-9]/.test(line) ||
    /^SIG[A-Z0-9]+(?:\s|:|$)/.test(line) ||
    /^goroutine running on other thread; stack unavailable\b/.test(line) ||
    line === 'runtime stack:'
  );
}

function sortStateCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(counts).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    ),
  );
}

export function parseGoPanic(input: string): ParseGoPanicResult {
  const normalized = input.replace(/\r\n?/g, '\n');
  if (!normalized.trim()) {
    const empty = emptyResult(normalized ? normalized.split('\n').length : 0);
    return {
      ok: false,
      code: 'empty-input',
      error: '请输入 Go panic、fatal error 或 goroutine dump。',
      result: empty,
    };
  }

  const result = emptyResult();
  const warnings: ParseWarning[] = [];
  const unrecognized: UnrecognizedLine[] = [];
  const unrecognizedLines: number[] = [];
  let unrecognizedCount = 0;
  let mixedLogCount = 0;
  let mixedLogFirstLine: number | null = null;
  let otherUnrecognizedCount = 0;
  let otherUnrecognizedFirstLine: number | null = null;

  let text = normalized;
  const totalLines = normalized.split('\n').length;
  result.totalLines = totalLines;
  let charTruncated = false;
  if (text.length > GO_PARSE_LIMITS.maxInputChars) {
    charTruncated = true;
    text = text.slice(0, GO_PARSE_LIMITS.maxInputChars);
    if (!text.endsWith('\n')) {
      const lastNewline = text.lastIndexOf('\n');
      text = lastNewline >= 0 ? text.slice(0, lastNewline + 1) : '';
    }
    warnings.push({
      code: 'input-limit',
      message: `输入超过 ${GO_PARSE_LIMITS.maxInputChars} 字符，仅解析前半部分。`,
      limit: GO_PARSE_LIMITS.maxInputChars,
    });
  }

  const allLines = text ? text.split('\n') : [];
  const lineTruncated = allLines.length > GO_PARSE_LIMITS.maxLines;
  const lines = allLines.slice(0, GO_PARSE_LIMITS.maxLines);
  if (lineTruncated) {
    warnings.push({
      code: 'line-limit',
      message: `输入超过 ${GO_PARSE_LIMITS.maxLines} 行，仅解析前 ${GO_PARSE_LIMITS.maxLines} 行。`,
      limit: GO_PARSE_LIMITS.maxLines,
    });
  }
  result.inputTruncated = charTruncated || lineTruncated;

  const reports: MutableReport[] = [];
  let currentReport: MutableReport | null = null;
  let currentGoroutine: Goroutine | null = null;
  let pending: PendingLocation | null = null;
  let goroutineSequence = 0;

  const warn = (warning: ParseWarning) => {
    warnings.push(warning);
  };

  const markTruncated = (
    goroutine: Goroutine,
    reason: string,
    line: number,
  ) => {
    if (!goroutine.truncationReasons.includes(reason)) {
      goroutine.truncationReasons.push(reason);
    }
    if (!goroutine.truncated) {
      goroutine.truncated = true;
      warn({
        code: 'truncated-stack',
        message: `goroutine ${goroutine.goroutineId ?? 'runtime'} 的栈不完整：${reason}。`,
        line,
        goroutineId: goroutine.goroutineId,
      });
    }
  };

  const recordUnrecognized = (lineNumber: number, textLine: string) => {
    unrecognizedCount += 1;
    if (unrecognized.length < GO_PARSE_LIMITS.maxUnrecognizedLines) {
      unrecognized.push({ line: lineNumber, text: textLine });
    }
    if (COMMON_LOG_RE.test(textLine)) {
      mixedLogCount += 1;
      mixedLogFirstLine ??= lineNumber;
    } else {
      otherUnrecognizedCount += 1;
      otherUnrecognizedFirstLine ??= lineNumber;
    }
  };

  const completePendingLocation = (lineNumber: number, missing: boolean) => {
    if (!pending || !currentGoroutine) return;
    if (missing && pending.target.locationLine === null) {
      if (pending.kind === 'frame') {
        markTruncated(currentGoroutine, '函数帧缺少文件与行号', lineNumber);
      } else {
        markTruncated(currentGoroutine, 'created by 缺少文件与行号', lineNumber);
      }
    }
    pending = null;
  };

  const closeGoroutine = (lineNumber: number) => {
    completePendingLocation(lineNumber, true);
    currentGoroutine = null;
  };

  const closeReport = (lineNumber: number) => {
    closeGoroutine(lineNumber);
    currentReport = null;
  };

  const ensureReport = (lineNumber: number): MutableReport => {
    if (currentReport) return currentReport;
    const report: MutableReport = {
      index: reports.length,
      startLine: lineNumber,
      endLine: lineNumber,
      error: null,
      goroutines: [],
      crashGoroutineId: null,
      crashGoroutineKey: null,
      exitLine: null,
      seenGoroutineIds: new Set(),
    };
    reports.push(report);
    currentReport = report;
    return report;
  };

  const startErrorReport = (
    lineNumber: number,
    kind: CrashKind,
    message: string,
    header: string,
  ): MutableReport => {
    if (
      currentReport?.error &&
      currentReport.exitLine === null &&
      (pending !== null || currentReport.goroutines.length === 0)
    ) {
      warn({
        code: 'ambiguous-boundary',
        message: '连续出现多个错误头，已按独立崩溃段拆分；请确认日志边界。',
        line: lineNumber,
      });
    }
    closeReport(lineNumber);
    const report = ensureReport(lineNumber);
    report.error = {
      kind,
      header,
      message,
      startLine: lineNumber,
      detail: [],
    };
    report.endLine = lineNumber;
    return report;
  };

  const startGoroutine = (
    lineNumber: number,
    kind: GoroutineKind,
    goroutineId: number | null,
    rawHeader: string,
    rawStatus: string,
  ) => {
    if (currentGoroutine) closeGoroutine(lineNumber);
    const report = ensureReport(lineNumber);
    if (
      kind === 'goroutine' &&
      goroutineId !== null &&
      report.seenGoroutineIds.has(goroutineId)
    ) {
      warn({
        code: 'duplicate-goroutine-id',
        message: `崩溃段内重复出现 goroutine ${goroutineId}，仍按独立栈保留。`,
        line: lineNumber,
        goroutineId,
      });
    }
    if (goroutineId !== null) report.seenGoroutineIds.add(goroutineId);

    const { status, statusDetail } = parseStatus(rawStatus);
    goroutineSequence += 1;
    const goroutine: Goroutine = {
      id: `g${goroutineSequence}`,
      index: goroutineSequence - 1,
      reportIndex: report.index,
      kind,
      goroutineId,
      headerLine: lineNumber,
      endLine: lineNumber,
      rawHeader,
      status,
      rawStatus,
      statusDetail,
      frames: [],
      createdBy: null,
      originatingFrom: null,
      additionalFramesElided: null,
      elisionCountExact: true,
      elisionLines: [],
      hasElisionMarker: false,
      truncated: false,
      truncationReasons: [],
      isCrashing: false,
      isCurrent: false,
      errorKind: report.error?.kind ?? null,
      errorMessage: report.error?.message ?? null,
    };
    report.goroutines.push(goroutine);
    report.endLine = lineNumber;
    currentGoroutine = goroutine;

    if (
      kind === 'goroutine' &&
      report.goroutines.filter((item) => item.kind === 'goroutine').length ===
        GO_PARSE_LIMITS.maxGoroutines + 1
    ) {
      markTruncated(goroutine, 'goroutine 数量超过上限', lineNumber);
    }
    return goroutine;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const rawLine = lines[index] ?? '';
    const line = rawLine.trim();
    if (!line) {
      if (pending) completePendingLocation(lineNumber, true);
      continue;
    }

    const errorMatch = line.match(ERROR_HEADER_RE);
    if (errorMatch) {
      const kind = errorMatch[1] as CrashKind;
      const message = (errorMatch[2] ?? '').trim();
      currentReport = startErrorReport(lineNumber, kind, message, line);
      continue;
    }

    if (EXIT_RE.test(line)) {
      if (currentReport) {
        currentReport.exitLine = lineNumber;
        currentReport.endLine = lineNumber;
      }
      closeReport(lineNumber);
      continue;
    }

    if (line === 'runtime stack:') {
      currentGoroutine = startGoroutine(
        lineNumber,
        'runtime-stack',
        null,
        line,
        'runtime stack',
      );
      continue;
    }

    const goroutineMatch = line.match(GOROUTINE_HEADER_RE);
    if (goroutineMatch) {
      const goroutineId = Number(goroutineMatch[1]);
      const rawStatus = goroutineMatch[2]?.trim() ?? '';
      currentGoroutine = startGoroutine(
        lineNumber,
        'goroutine',
        Number.isSafeInteger(goroutineId) ? goroutineId : null,
        line,
        rawStatus,
      );
      continue;
    }

    if (
      /^goroutine(?:\s|$)/.test(line) &&
      !/^goroutine running on other thread; stack unavailable\b/.test(line)
    ) {
      if (currentGoroutine) closeGoroutine(lineNumber);
      ensureReport(lineNumber);
      warn({
        code: 'invalid-goroutine-header',
        message: '无法识别 goroutine 头部，后续函数可能被标记为孤立帧。',
        line: lineNumber,
      });
      continue;
    }

    const location = parseLocation(line);
    if (location && pending && currentGoroutine) {
      const target = pending.target;
      target.filePath = location.filePath;
      target.lineNumber = location.lineNumber;
      target.columnNumber = location.columnNumber;
      target.byteOffset = location.byteOffset;
      target.offsetHex = location.offsetHex;
      target.locationLine = lineNumber;
      target.endLine = lineNumber;
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      pending = null;
      continue;
    }

    if (pending && !location) completePendingLocation(lineNumber, true);

    if (ELISION_RE.test(line) && currentGoroutine) {
      const countMatch = line.match(ELISION_COUNT_RE);
      const count = countMatch?.[1] ? Number(countMatch[1]) : null;
      if (count !== null) {
        currentGoroutine.additionalFramesElided =
          (currentGoroutine.additionalFramesElided ?? 0) + count;
      } else {
        currentGoroutine.elisionCountExact = false;
      }
      currentGoroutine.elisionCountExact =
        currentGoroutine.elisionCountExact && count !== null;
      currentGoroutine.hasElisionMarker = true;
      currentGoroutine.elisionLines.push(lineNumber);
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      continue;
    }

    const originatingMatch = line.match(ORIGINATING_RE);
    if (originatingMatch && currentGoroutine) {
      const rawRest = originatingMatch[2]?.trim() || null;
      currentGoroutine.originatingFrom = {
        raw: line,
        goroutineId: Number(originatingMatch[1]),
        functionName: rawRest,
        line: lineNumber,
      };
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      continue;
    }

    const createdMatch = line.match(CREATED_BY_RE);
    if (createdMatch && currentGoroutine) {
      let creatorText = (createdMatch[1] ?? '').trim();
      let creatorGoroutineId: number | null = null;
      const creatorIdMatch = creatorText.match(CREATOR_GOROUTINE_RE);
      if (creatorIdMatch?.[1]) {
        creatorGoroutineId = Number(creatorIdMatch[1]);
        creatorText = creatorText.slice(0, creatorIdMatch.index).trim();
      }
      const parsed = parseFunctionExpression(creatorText);
      const functionName = parsed?.functionName ?? creatorText;
      const { packagePath, functionBase } = splitFunctionName(functionName);
      const createdBy: CreatedBy = {
        functionName,
        functionBase,
        packagePath,
        rawFunction: parsed?.rawFunction ?? creatorText,
        arguments: parsed?.arguments ?? null,
        goroutineId: creatorGoroutineId,
        filePath: null,
        lineNumber: null,
        columnNumber: null,
        byteOffset: null,
        offsetHex: null,
        functionLine: lineNumber,
        locationLine: null,
        startLine: lineNumber,
        endLine: lineNumber,
      };
      currentGoroutine.createdBy = createdBy;
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      pending = {
        kind: 'created',
        target: createdBy,
        goroutineKey: currentGoroutine.id,
      };
      continue;
    }

    const parsedFunction = parseFunctionExpression(line);
    if (parsedFunction && currentGoroutine) {
      if (
        currentGoroutine.frames.length >=
        GO_PARSE_LIMITS.maxFramesPerGoroutine
      ) {
        markTruncated(currentGoroutine, '帧数超过上限', lineNumber);
        currentGoroutine.endLine = lineNumber;
        if (currentReport) currentReport.endLine = lineNumber;
        continue;
      }

      const classification = classifyPackage(parsedFunction.packagePath);
      const frame: StackFrame = {
        id: `${currentGoroutine.id}-frame-${currentGoroutine.frames.length + 1}`,
        ...parsedFunction,
        ...classification,
        filePath: null,
        lineNumber: null,
        columnNumber: null,
        byteOffset: null,
        offsetHex: null,
        functionLine: lineNumber,
        locationLine: null,
        startLine: lineNumber,
        endLine: lineNumber,
      };
      currentGoroutine.frames.push(frame);
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      pending = {
        kind: 'frame',
        target: frame,
        goroutineKey: currentGoroutine.id,
      };
      continue;
    }

    if (
      location &&
      currentGoroutine &&
      currentGoroutine.truncationReasons.includes('帧数超过上限')
    ) {
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      continue;
    }

    if (
      currentGoroutine &&
      /^goroutine running on other thread; stack unavailable\b/.test(line)
    ) {
      currentGoroutine.statusDetail = line;
      currentGoroutine.endLine = lineNumber;
      if (currentReport) currentReport.endLine = lineNumber;
      continue;
    }

    if (location) {
      warn({
        code: 'orphan-frame',
        message: '找到没有对应函数行的文件位置。',
        line: lineNumber,
      });
      recordUnrecognized(lineNumber, line);
      continue;
    }

    const reportBeforeStack = currentReport;
    const errorBeforeStack = reportBeforeStack?.error;
    if (!currentGoroutine && reportBeforeStack && errorBeforeStack) {
      if (isRuntimePreamble(line)) {
        errorBeforeStack.detail.push(line);
        reportBeforeStack.endLine = lineNumber;
        continue;
      }
      if (/^\s+/.test(rawLine)) {
        errorBeforeStack.detail.push(line);
        reportBeforeStack.endLine = lineNumber;
      }
    }

    if (!currentGoroutine && parsedFunction) {
      warn({
        code: 'orphan-frame',
        message: '函数帧出现在 goroutine 头部之前，未归入任何协程。',
        line: lineNumber,
      });
    }

    recordUnrecognized(lineNumber, line);
  }

  result.processedLines = Math.min(lines.length, result.totalLines);
  const lastGoroutine = currentGoroutine;
  if (currentGoroutine) closeGoroutine(lines.length);
  if (result.inputTruncated && lastGoroutine) {
    markTruncated(lastGoroutine, '输入被截断', Math.max(1, lines.length));
  }

  for (const report of reports) {
    for (const goroutine of report.goroutines) {
      if (
        goroutine.frames.length === 0 &&
        !goroutine.createdBy &&
        !goroutine.hasElisionMarker &&
        goroutine.status !== 'dead' &&
        !goroutine.statusDetail?.includes('stack unavailable')
      ) {
        markTruncated(goroutine, '没有可读取的栈帧', goroutine.headerLine);
      }
      goroutine.errorKind = report.error?.kind ?? null;
      goroutine.errorMessage = report.error?.message ?? null;
    }

    const regular = report.goroutines.filter(
      (goroutine) => goroutine.kind === 'goroutine',
    );
    const running = regular.find((goroutine) => goroutine.status === 'running');
    if (report.error) {
      if (running) {
        running.isCrashing = true;
        running.isCurrent = true;
        report.crashGoroutineId = running.goroutineId;
        report.crashGoroutineKey = running.id;
      } else {
        if (regular.length > 0) {
          warn({
            code: 'crash-uncertain',
            message:
              '没有找到明确的 running 协程，无法唯一确定崩溃协程；未强行指定。',
            line: report.startLine,
          });
        }
      }
    } else if (running) {
      running.isCurrent = true;
    }

    if (report.error && regular.length === 0) {
      warn({
        code: 'missing-goroutine-header',
        message: '错误头之后没有找到可解析的 goroutine 栈。',
        line: report.error.startLine,
      });
    } else if (!report.error && regular.length > 0) {
      warn({
        code: 'missing-error-header',
        message: '识别到 goroutine dump，但没有 panic 或 fatal error 错误头。',
        line: report.startLine,
      });
    }
  }

  if (unrecognizedCount > 0) {
    if (mixedLogCount > 0) {
      warnings.push({
        code: 'mixed-log',
        message: `跳过了 ${mixedLogCount} 行疑似普通业务日志，请确认目标错误段完整。`,
        line: mixedLogFirstLine ?? undefined,
        count: mixedLogCount,
      });
    }
    if (otherUnrecognizedCount > 0) {
      warnings.push({
        code: 'unrecognized-line',
        message: `有 ${otherUnrecognizedCount} 行内容未识别，原始行号和内容保留在解析详情中。`,
        line: otherUnrecognizedFirstLine ?? undefined,
        count: otherUnrecognizedCount,
      });
    }
  }

  const goroutines = reports.flatMap((report) => report.goroutines);
  const regularGoroutines = goroutines.filter(
    (goroutine) => goroutine.kind === 'goroutine',
  );
  const stateCounts: Record<string, number> = {};
  let totalFrames = 0;
  let totalCreatedBy = 0;
  let truncatedGoroutines = 0;
  let elidedGoroutines = 0;

  for (const goroutine of goroutines) {
    totalFrames += goroutine.frames.length;
    totalCreatedBy += goroutine.createdBy ? 1 : 0;
    if (goroutine.truncated) truncatedGoroutines += 1;
    if (goroutine.hasElisionMarker) elidedGoroutines += 1;
  }
  for (const goroutine of regularGoroutines) {
    stateCounts[goroutine.status] = (stateCounts[goroutine.status] ?? 0) + 1;
  }

  const sortedStateCounts = sortStateCounts(stateCounts);
  result.reports = reports.map((report) => ({
    index: report.index,
    startLine: report.startLine,
    endLine: report.endLine,
    error: report.error,
    goroutines: report.goroutines,
    crashGoroutineId: report.crashGoroutineId,
    crashGoroutineKey: report.crashGoroutineKey,
    exitLine: report.exitLine,
  }));
  result.goroutines = goroutines;
  result.stateCounts = sortedStateCounts;
  result.stats = {
    totalReports: reports.length,
    totalGoroutines: regularGoroutines.length,
    totalRuntimeStacks: goroutines.length - regularGoroutines.length,
    totalFrames,
    totalCreatedBy,
    crashReports: reports.filter((report) => report.error !== null).length,
    truncatedGoroutines,
    elidedGoroutines,
    stateCounts: { ...sortedStateCounts },
  };
  result.warnings = warnings;
  result.unrecognized = unrecognized;
  result.unrecognizedCount = unrecognizedCount;
  result.truncated =
    result.inputTruncated || truncatedGoroutines > 0 || lineTruncated;

  const hasParsedStack = goroutines.length > 0;
  if (!hasParsedStack) {
    return {
      ok: false,
      code: 'no-go-crash-stack',
      error:
        reports.some((report) => report.error)
          ? '识别到错误头，但没有找到有效 Go goroutine 堆栈。'
          : '未识别到 Go panic、fatal error 或 goroutine 堆栈。',
      result,
    };
  }

  return { ok: true, result };
}

export function parseGoPanicOrThrow(input: string): ParseResult {
  const parsed = parseGoPanic(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.result;
}
