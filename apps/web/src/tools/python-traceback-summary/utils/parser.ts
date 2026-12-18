import { TRACEBACK_LIMITS } from '../constants';
import type {
  ChainRelation,
  ParsePythonTracebackResult,
  ParseResult,
  ParseWarning,
  SourceFrame,
  TracebackException,
  UnrecognizedLine,
  WarningCode,
} from './types';

const TRACEBACK_HEADER = /^\s*(?:\+\s*)?(Exception Group\s+)?Traceback \(most recent call last\):\s*$/;
const CHAIN_CONTEXT = /^\s*During handling of the above exception, another exception occurred:\s*$/;
const CHAIN_CAUSE = /^\s*The above exception was the direct cause of the following exception:\s*$/;
const FRAME_LOCATION =
  /^(\s*)File\s+(['"])(.+?)\2,\s*line\s+(\d+)(?:,\s*column\s+(\d+))?(?:,\s*in\s+(.+?))?\s*$/;
const EXCEPTION_HEADER = /^([\p{L}_][\p{L}\p{N}_.]*(?:\[[^\]]+\])?)(?::([\s\S]*))?$/u;
const FRAME_SKIP = /^\s*(?:\.\.\.\s*\d+\s+(?:more|frames? skipped)\s*\.\.\.|\[Previous line repeated(?:\s+\d+\s+times)?\])\s*$/;
const GROUP_DIVIDER = /^\s*\+[-+].*(?:\d+|-{3,})\s*$/;
const LOG_PREFIX =
  /^\s*(?:\d{4}-\d{2}-\d{2}[T ]\S*\s+)?(?:\[[^\]]*\]\s*)*(?:DEBUG|INFO|WARNING|WARN|ERROR|CRITICAL|FATAL)\b(?:\s|[:\-[\]])/i;
const STORED_UNRECOGNIZED = 20;
const UNRECOGNIZED_EXAMPLE_CHARS = 500;

interface PendingSegment {
  startLine: number;
  relation: ChainRelation;
  groupLabel: string | null;
  groupDepth: number;
  frames: SourceFrame[];
}

function leadingWhitespace(value: string): number {
  return value.match(/^\s*/)?.[0].length ?? 0;
}

function isCaretLine(value: string): boolean {
  return /^\s*(?=[\s~^]*\^)[\s~^]+$/.test(value);
}

function isLikelyLogLine(value: string): boolean {
  return LOG_PREFIX.test(value);
}

function appendBounded(current: string, addition: string, limit: number) {
  if (current.length >= limit) {
    return { value: current, truncated: true };
  }
  const next = current + addition;
  if (next.length <= limit) return { value: next, truncated: false };
  return { value: next.slice(0, Math.max(current.length, limit)), truncated: true };
}

function countTotalLines(input: string): number {
  if (input === '') return 0;
  let count = 1;
  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === '\n') count += 1;
    if (input[index] === '\r') {
      if (input[index + 1] === '\n') index += 1;
      count += 1;
    }
  }
  if (input.endsWith('\n') || input.endsWith('\r')) count -= 1;
  return count;
}

export function parsePythonTraceback(input: string): ParsePythonTracebackResult {
  if (input.trim() === '') {
    return { ok: false, code: 'empty-input', error: 'Input is empty.' };
  }

  const inputTruncated = input.length > TRACEBACK_LIMITS.inputChars;
  const boundedInput = inputTruncated ? input.slice(0, TRACEBACK_LIMITS.inputChars) : input;
  const lines = boundedInput.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

  const totalLines = inputTruncated ? lines.length : countTotalLines(input);
  const warnings: ParseWarning[] = [];
  const warningCodes = new Set<WarningCode>();
  const unrecognized: UnrecognizedLine[] = [];
  const exceptions: TracebackException[] = [];
  let unrecognizedCount = 0;
  let processedLines = 0;
  let stoppedEarly = false;
  let seenTraceback = false;
  let groupDetected = false;
  let groupDepth = 0;
  let groupLabel: string | null = null;
  let pendingRelation: ChainRelation | null = null;
  let segment: PendingSegment | null = null;
  let currentException: TracebackException | null = null;
  let currentFrame: SourceFrame | null = null;
  let messageOpen = false;
  let blankMessageLines = 0;
  let frameLimitHit = false;

  const addWarning = (code: WarningCode, limit?: number, count?: number) => {
    if (warningCodes.has(code)) return;
    warningCodes.add(code);
    warnings.push({ code, limit, count });
  };

  if (inputTruncated) addWarning('input-limit', TRACEBACK_LIMITS.inputChars);

  const addUnrecognized = (line: number, raw: string) => {
    unrecognizedCount += 1;
    if (unrecognized.length < STORED_UNRECOGNIZED && raw.trim() !== '') {
      unrecognized.push({
        line,
        text: raw.trim().slice(0, UNRECOGNIZED_EXAMPLE_CHARS),
      });
    }
  };

  const makeException = (
    type: string,
    message: string,
    startLine: number,
    endLine: number,
    frames: SourceFrame[],
    relation: ChainRelation,
    label: string | null,
    depth: number,
  ) => {
    const exception: TracebackException = {
      id: `exception-${exceptions.length + 1}`,
      index: exceptions.length,
      type,
      message,
      relation,
      groupLabel: label,
      groupDepth: depth,
      frames,
      startLine,
      endLine,
      truncated: frames.some((frame) => frame.truncated),
    };
    exceptions.push(exception);
    messageOpen = type !== '';
    blankMessageLines = 0;
    return exception;
  };

  const flushSegment = (endLine: number) => {
    if (!segment || segment.frames.length === 0) return;
    currentException = makeException(
      '',
      '',
      segment.startLine,
      endLine,
      segment.frames,
      segment.relation,
      segment.groupLabel,
      segment.groupDepth,
    );
    segment = null;
    currentFrame = null;
    messageOpen = false;
  };

  lineLoop: for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const lineNumber = lineIndex + 1;
    if (lineIndex >= TRACEBACK_LIMITS.inputLines) {
      addWarning('line-limit', TRACEBACK_LIMITS.inputLines);
      stoppedEarly = true;
      processedLines = lineIndex;
      break;
    }
    processedLines = lineNumber;

    const raw = lines[lineIndex] ?? '';
    let line = raw;
    if (groupDepth > 0 && /^\s*\|/.test(raw)) {
      line = raw.replace(/^(\s*)\|/, '$1 ');
    }

    const tracebackMatch = line.match(TRACEBACK_HEADER);
    if (tracebackMatch) {
      flushSegment(lineNumber - 1);
      if (exceptions.length >= TRACEBACK_LIMITS.exceptions) {
        addWarning('exception-limit', TRACEBACK_LIMITS.exceptions);
        stoppedEarly = true;
        break;
      }
      seenTraceback = true;
      if (tracebackMatch[1]) {
        groupDetected = true;
        groupDepth = Math.max(1, groupDepth);
      } else if (!/^\s*\|/.test(raw) && !/^\s+\+/.test(raw)) {
        groupDepth = 0;
        groupLabel = null;
      }
      const relation = pendingRelation ?? (groupDepth > 0 ? 'group' : 'root');
      pendingRelation = null;
      segment = {
        startLine: lineNumber,
        relation,
        groupLabel,
        groupDepth,
        frames: [],
      };
      currentException = null;
      currentFrame = null;
      messageOpen = false;
      blankMessageLines = 0;
      continue;
    }

    const contextMatch = line.match(CHAIN_CONTEXT);
    const causeMatch = line.match(CHAIN_CAUSE);
    if (contextMatch || causeMatch) {
      pendingRelation = causeMatch ? 'cause' : 'context';
      messageOpen = false;
      currentFrame = null;
      blankMessageLines = 0;
      if (!/^\s*\|/.test(raw)) {
        groupDepth = 0;
        groupLabel = null;
      }
      if (currentException) currentException.endLine = lineNumber;
      continue;
    }

    if (GROUP_DIVIDER.test(line)) {
      groupDetected = true;
      groupDepth += 1;
      const labelMatch = line.match(/(\d+)\s*-+\s*$/);
      if (labelMatch) groupLabel = `subgroup-${labelMatch[1]}`;
      messageOpen = false;
      currentFrame = null;
      blankMessageLines = 0;
      continue;
    }

    const frameMatch = line.match(FRAME_LOCATION);
    if (frameMatch && segment) {
      if (segment.frames.length >= TRACEBACK_LIMITS.framesPerException) {
        frameLimitHit = true;
        addWarning('frame-limit', TRACEBACK_LIMITS.framesPerException);
        currentFrame = null;
        messageOpen = false;
        continue;
      }
      const explicitColumn = frameMatch[5] ? Number(frameMatch[5]) : null;
      currentFrame = {
        id: `exception-${exceptions.length + 1}-frame-${segment.frames.length + 1}`,
        filePath: frameMatch[3] ?? '',
        lineNumber: frameMatch[4] ? Number(frameMatch[4]) : null,
        functionName: frameMatch[6] ?? null,
        columnNumber: explicitColumn,
        sourceLine: '',
        caret: '',
        startLine: lineNumber,
        endLine: lineNumber,
        truncated: false,
      };
      segment.frames.push(currentFrame);
      if (currentException && !messageOpen) currentException.endLine = lineNumber;
      messageOpen = false;
      blankMessageLines = 0;
      continue;
    }

    if (!seenTraceback) {
      if (raw.trim() !== '') addUnrecognized(lineNumber, raw);
      continue;
    }

    if (currentFrame && isCaretLine(line)) {
      const caret = line.trimEnd();
      const caretIndex = caret.indexOf('^');
      if (currentFrame.caret.length >= TRACEBACK_LIMITS.sourceChars) {
        currentFrame.truncated = true;
        addWarning('text-truncated', TRACEBACK_LIMITS.sourceChars);
      } else {
        const bounded = appendBounded(
          currentFrame.caret,
          currentFrame.caret ? `\n${caret}` : caret,
          TRACEBACK_LIMITS.sourceChars,
        );
        currentFrame.caret = bounded.value;
        if (bounded.truncated) {
          currentFrame.truncated = true;
          addWarning('text-truncated', TRACEBACK_LIMITS.sourceChars);
        }
      }
      if (currentFrame.columnNumber === null && caretIndex >= 0) {
        const frameIndent = leadingWhitespace(lines[currentFrame.startLine - 1] ?? '');
        const sourceDisplayIndent = frameIndent + 2;
        currentFrame.columnNumber = Math.max(1, caretIndex - sourceDisplayIndent + 1);
      }
      currentFrame.endLine = lineNumber;
      if (currentException) currentException.endLine = lineNumber;
      continue;
    }

    const exceptionMatch = line.trimStart().match(EXCEPTION_HEADER);
    const frameIndent = currentFrame ? leadingWhitespace(line) : 0;
    const frameBaseIndent = currentFrame
      ? leadingWhitespace(lines[currentFrame.startLine - 1] ?? '')
      : 0;
    const sourceLooksIndented =
      currentFrame !== null &&
      currentFrame.sourceLine === '' &&
      line.trim() !== '' &&
      frameIndent >= frameBaseIndent + 2;

    if (
      exceptionMatch &&
      (!currentFrame || !sourceLooksIndented || messageOpen) &&
      !(messageOpen && /^\s/.test(raw) && !/^\s*\|/.test(raw))
    ) {
      if (exceptions.length >= TRACEBACK_LIMITS.exceptions) {
        addWarning('exception-limit', TRACEBACK_LIMITS.exceptions);
        stoppedEarly = true;
        break;
      }
      if (currentException) currentException.endLine = lineNumber - 1;
      const relation =
        pendingRelation ?? segment?.relation ?? (groupDepth > 0 ? 'group' : 'root');
      pendingRelation = null;
      const frames = segment?.frames ?? [];
      const startLine = segment?.startLine ?? lineNumber;
      const depth = segment?.groupDepth ?? groupDepth;
      const label = segment?.groupLabel ?? groupLabel;
      currentException = makeException(
        exceptionMatch[1] ?? '',
        (exceptionMatch[2] ?? '').replace(/^ /, ''),
        startLine,
        lineNumber,
        frames,
        relation,
        label,
        depth,
      );
      segment = null;
      currentFrame = null;
      continue;
    }

    if (currentFrame && !messageOpen && line.trim() !== '' && sourceLooksIndented) {
      const bounded = appendBounded(currentFrame.sourceLine, line, TRACEBACK_LIMITS.sourceChars);
      currentFrame.sourceLine = bounded.value;
      currentFrame.truncated = currentFrame.truncated || bounded.truncated;
      if (bounded.truncated) addWarning('text-truncated', TRACEBACK_LIMITS.sourceChars);
      currentFrame.endLine = lineNumber;
      if (currentException) currentException.endLine = lineNumber;
      continue;
    }

    if (FRAME_SKIP.test(line)) {
      if (currentException) currentException.endLine = lineNumber;
      if (currentFrame) currentFrame.endLine = lineNumber;
      continue;
    }

    if (raw.trim() === '') {
      if (messageOpen) blankMessageLines += 1;
      continue;
    }

    if (messageOpen && currentException && !isLikelyLogLine(raw)) {
      const prefix = blankMessageLines > 0 ? `\n`.repeat(blankMessageLines) : '';
      const addition = `${currentException.message ? '\n' : ''}${prefix}${line}`;
      const bounded = appendBounded(currentException.message, addition, TRACEBACK_LIMITS.messageChars);
      currentException.message = bounded.value;
      currentException.endLine = lineNumber;
      currentException.truncated = currentException.truncated || bounded.truncated;
      if (bounded.truncated) addWarning('text-truncated', TRACEBACK_LIMITS.messageChars);
      blankMessageLines = 0;
      continue;
    }

    if (isLikelyLogLine(raw)) {
      messageOpen = false;
      blankMessageLines = 0;
    }
    addUnrecognized(lineNumber, raw);
  }

  if (!stoppedEarly) flushSegment(processedLines);
  if (frameLimitHit) {
    for (const exception of exceptions) {
      if (exception.frames.length >= TRACEBACK_LIMITS.framesPerException) {
        exception.truncated = true;
      }
    }
  }
  if (groupDetected) addWarning('group-best-effort');

  if (exceptions.length === 0 || exceptions.every((exception) => exception.type === '')) {
    return { ok: false, code: 'no-traceback', error: 'No Python traceback exception was recognized.' };
  }

  const processedAllLines = !stoppedEarly && processedLines >= Math.min(totalLines, TRACEBACK_LIMITS.inputLines);
  const truncated = inputTruncated || stoppedEarly || processedLines < totalLines || frameLimitHit;
  if (!processedAllLines && !warningCodes.has('line-limit') && !warningCodes.has('exception-limit')) {
    addWarning('line-limit', TRACEBACK_LIMITS.inputLines);
  }

  return {
    ok: true,
    result: {
      exceptions,
      unrecognized,
      unrecognizedCount,
      warnings,
      totalLines,
      processedLines,
      truncated,
      groupDetected,
    },
  };
}

export function filterExceptions(
  exceptions: TracebackException[],
  query: string,
  onlyWithFrames: boolean,
): TracebackException[] {
  const needle = query.trim().toLocaleLowerCase();
  return exceptions.filter((exception) => {
    if (onlyWithFrames && exception.frames.length === 0) return false;
    if (needle === '') return true;
    const haystack = [
      exception.type,
      exception.message,
      exception.relation,
      exception.groupLabel ?? '',
      ...exception.frames.flatMap((frame) => [
        frame.filePath,
        frame.functionName ?? '',
        frame.sourceLine,
        String(frame.lineNumber ?? ''),
        String(frame.columnNumber ?? ''),
      ]),
    ]
      .join('\n')
      .toLocaleLowerCase();
    return haystack.includes(needle);
  });
}
