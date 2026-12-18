import { DEFAULT_LIMITS, MAX_WARNINGS } from '../constants';
import type {
  ExceptionRelation,
  ExceptionSegment,
  FrameCategory,
  ParseError,
  ParseLimits,
  ParseStats,
  ParseWarning,
  PythonException,
  TracebackFrame,
  TracebackParseResult,
} from '../types';

interface MutableSegment extends ExceptionSegment {
  baseIndent: number;
  lastFrame: TracebackFrame | null;
}

const TRACEBACK_HEADER = /^Traceback \(most recent call last\):\s*$/;
const DIRECT_CAUSE = /^The above exception was the direct cause of the following exception:\s*$/;
const DURING_HANDLING = /^During handling of the above exception, another exception occurred:\s*$/;
const EXCEPTION_NAME = /^(?:[A-Za-z_]\w*\.)*[A-Za-z_]\w*(?:\[[^\]]+\])?$/;
const KNOWN_EXCEPTIONS = new Set([
  'ArithmeticError', 'AssertionError', 'AttributeError', 'BaseException', 'BaseExceptionGroup',
  'BlockingIOError', 'BrokenPipeError', 'BufferError', 'BytesWarning', 'ChildProcessError',
  'ConnectionAbortedError', 'ConnectionError', 'ConnectionRefusedError', 'ConnectionResetError',
  'DeprecationWarning', 'EOFError', 'EncodingWarning', 'EnvironmentError', 'Exception',
  'ExceptionGroup', 'FileExistsError', 'FileNotFoundError', 'FloatingPointError', 'FutureWarning',
  'GeneratorExit', 'IOError', 'ImportError', 'ImportWarning', 'IndentationError', 'IndexError',
  'InterruptedError', 'IsADirectoryError', 'KeyError', 'KeyboardInterrupt', 'LookupError',
  'MemoryError', 'ModuleNotFoundError', 'NameError', 'NotADirectoryError', 'NotImplementedError',
  'OSError', 'OverflowError', 'PendingDeprecationWarning', 'PermissionError', 'ProcessLookupError',
  'RecursionError', 'ReferenceError', 'ResourceWarning', 'RuntimeError', 'RuntimeWarning',
  'StopAsyncIteration', 'StopIteration', 'SyntaxError', 'SyntaxWarning', 'SystemError',
  'SystemExit', 'TabError', 'TimeoutError', 'TypeError', 'UnboundLocalError', 'UnicodeDecodeError',
  'UnicodeEncodeError', 'UnicodeError', 'UnicodeTranslateError', 'UnicodeWarning', 'UserWarning',
  'ValueError', 'Warning', 'ZeroDivisionError',
]);

function emptyStats(characters = 0, lines = 0): ParseStats {
  return {
    characters,
    lines,
    segments: 0,
    frames: 0,
    standardLibraryFrames: 0,
    thirdPartyFrames: 0,
    userFrames: 0,
    unknownFrames: 0,
  };
}

function countStats(characters: number, lines: number, segments: ExceptionSegment[]): ParseStats {
  const stats = emptyStats(characters, lines);
  stats.segments = segments.length;
  for (const segment of segments) {
    for (const frame of segment.frames) {
      stats.frames += 1;
      if (frame.category === 'standard-library') stats.standardLibraryFrames += 1;
      else if (frame.category === 'third-party') stats.thirdPartyFrames += 1;
      else if (frame.category === 'user') stats.userFrames += 1;
      else stats.unknownFrames += 1;
    }
  }
  return stats;
}

function failure(
  error: ParseError,
  characters: number,
  lines: number,
  limits: ParseLimits,
  warnings: ParseWarning[] = [],
  warningCount = warnings.length,
): TracebackParseResult {
  return {
    schemaVersion: 1,
    ok: false,
    error,
    finalException: null,
    segments: [],
    syntaxPosition: null,
    stats: emptyStats(characters, lines),
    warnings,
    warningCount,
    limits,
  };
}

function indentation(line: string): number {
  return line.length - line.trimStart().length;
}

function stripAnsi(line: string): string {
  // 仅移除终端颜色/光标控制中最常见的 CSI 序列，不执行其中任何内容。
  return line.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
}

function clipRaw(line: string): string {
  return line.length > 500 ? `${line.slice(0, 500)}…` : line;
}

export function classifyFrame(file: string): FrameCategory {
  const path = file.replaceAll('\\', '/').toLowerCase();
  if (path.startsWith('<frozen ') || path.startsWith('<built-in')) return 'standard-library';
  if (path.includes('/site-packages/') || path.includes('/dist-packages/')) return 'third-party';
  if (/(^|\/)vendor\//.test(path) || /\/third_party\//.test(path)) return 'third-party';
  if (
    /(^|\/)lib(?:64)?\/python(?:\d+(?:\.\d+)?|3)(?:\/|$)/.test(path)
    || /\/python\d+\.\d+\/(?:lib|dlls)\//.test(path)
    || /\/python\d+\/lib\//.test(path)
    || /\/python3\d+\.zip\//.test(path)
  ) {
    return 'standard-library';
  }
  if (path.startsWith('<') && path.endsWith('>')) return 'unknown';
  return 'user';
}

interface ParsedHeader {
  file: string;
  line: number | null;
  function: string | null;
  lineWarning: boolean;
}

function parseFrameHeader(trimmed: string): ParsedHeader | null {
  if (!/^File\s+(?:"[^"]*"|'[^']*'|\S)/.test(trimmed)) return null;
  const quoted = trimmed.match(/^File\s+(?:"([^"]*)"|'([^']*)')(?:\s*,\s*(.*))?\s*$/);
  const unquoted = quoted ? null : trimmed.match(/^File\s+(.+?)(?=\s*,\s*(?:line\b|in\b)|$)(?:\s*,\s*(.*))?\s*$/);
  const file = quoted?.[1] ?? quoted?.[2] ?? unquoted?.[1]?.trim();
  const remainder = quoted?.[3] ?? unquoted?.[2] ?? '';
  if (!file) return null;

  let rawLine: string | undefined;
  let rawFunction: string | undefined;
  if (remainder) {
    const lineMatch = remainder.match(/^line\s+([^,]*?)(?:\s*,\s*in(?:\s+(.*))?)?$/);
    const functionMatch = remainder.match(/^in(?:\s+(.*))?$/);
    if (lineMatch) {
      rawLine = lineMatch[1];
      rawFunction = lineMatch[2];
    } else if (functionMatch) {
      rawFunction = functionMatch[1];
    } else {
      return null;
    }
  }

  let line: number | null = null;
  let lineWarning = false;
  if (rawLine !== undefined) {
    if (/^\d+$/.test(rawLine.trim())) {
      const parsed = Number(rawLine.trim());
      if (Number.isSafeInteger(parsed) && parsed > 0) line = parsed;
      else lineWarning = true;
    } else if (rawLine.trim() !== '') {
      lineWarning = true;
    }
  }

  return {
    file,
    line,
    function: rawFunction?.trim() || null,
    lineWarning,
  };
}

function parseExceptionLine(trimmed: string): { qualifiedType: string; message: string } | null {
  const separator = trimmed.indexOf(':');
  const rawType = (separator === -1 ? trimmed : trimmed.slice(0, separator)).trim();
  if (!EXCEPTION_NAME.test(rawType)) return null;

  const shortType = rawType.split('.').at(-1) ?? rawType;
  const message = separator === -1 ? '' : trimmed.slice(separator + 1).trimStart();
  if (separator === -1 && !KNOWN_EXCEPTIONS.has(shortType)) return null;
  if (separator !== -1 && !KNOWN_EXCEPTIONS.has(shortType) && !/(?:Error|Exception|Warning|Fault|Failure)$/.test(shortType)) {
    return null;
  }

  return { qualifiedType: rawType, message };
}

function isExceptionAtIndent(raw: string, segment: MutableSegment | null): boolean {
  const indent = indentation(raw);
  if (segment?.tracebackInputLine != null) return indent <= segment.baseIndent;
  if (segment && segment.frames.length > 0) return indent <= segment.baseIndent + 2;
  return indent === 0;
}

function normalizeSourceLine(raw: string, sourceIndent: number): string {
  const count = indentation(raw);
  return raw.slice(Math.min(count, sourceIndent));
}

/**
 * 解析单份 Python traceback。纯字符串处理，不执行 Python，也不访问文件系统或网络。
 */
export function parsePythonTraceback(input: string, limits: ParseLimits = DEFAULT_LIMITS): TracebackParseResult {
  const characters = input.length;
  const lines = input.split(/\r\n|\r|\n/);

  if (input.trim() === '') {
    return failure(
      { code: 'EMPTY_INPUT', message: '请粘贴 Python Traceback 后再解析。' },
      characters,
      lines.length,
      limits,
    );
  }
  if (characters > limits.maxCharacters) {
    return failure(
      {
        code: 'INPUT_TOO_LARGE',
        message: `输入共 ${characters.toLocaleString()} 字符，超过 ${limits.maxCharacters.toLocaleString()} 字符上限；未解析，请缩小文本。`,
        limit: limits.maxCharacters,
        actual: characters,
      },
      characters,
      lines.length,
      limits,
    );
  }
  if (lines.length > limits.maxLines) {
    return failure(
      {
        code: 'TOO_MANY_LINES',
        message: `输入共 ${lines.length.toLocaleString()} 行，超过 ${limits.maxLines.toLocaleString()} 行上限；未解析，请缩小文本。`,
        limit: limits.maxLines,
        actual: lines.length,
      },
      characters,
      lines.length,
      limits,
    );
  }

  const explicitHeaders = lines.filter((line) => TRACEBACK_HEADER.test(stripAnsi(line).trim())).length;
  if (explicitHeaders > limits.maxSegments) {
    return failure(
      {
        code: 'TOO_MANY_SEGMENTS',
        message: `检测到 ${explicitHeaders} 个 Traceback 段，超过 ${limits.maxSegments} 段上限；未解析，请只保留一份错误输出。`,
        limit: limits.maxSegments,
        actual: explicitHeaders,
      },
      characters,
      lines.length,
      limits,
    );
  }

  const segments: MutableSegment[] = [];
  const warnings: ParseWarning[] = [];
  let warningCount = 0;
  let current: MutableSegment | null = null;
  let pendingRelation: ExceptionRelation | null = null;
  let pendingRelationLine: number | null = null;
  let totalFrames = 0;

  const warn = (warning: Omit<ParseWarning, 'inputLine'> & { inputLine?: number | null }, inputLine: number | null = null) => {
    warningCount += 1;
    if (warnings.length < MAX_WARNINGS) {
      warnings.push({ ...warning, inputLine: warning.inputLine ?? inputLine });
    }
  };

  const makeSegment = (inputLine: number | null, baseIndent: number): MutableSegment => {
    const relation = pendingRelation ?? (segments.length === 0 ? 'initial' : 'unrelated');
    const relationInputLine = pendingRelationLine;
    if (pendingRelation && segments.length === 0) {
      warn({
        code: 'RELATION_WITHOUT_PREVIOUS',
        message: '找到了异常链关系提示，但它前面没有可关联的异常段。',
        inputLine: pendingRelationLine,
      });
    } else if (!pendingRelation && segments.length > 0) {
      warn({
        code: 'UNLINKED_SEGMENT',
        message: '相邻异常段之间没有 direct cause 或 during handling 关系提示，已标记为 unrelated。',
        inputLine,
      });
    }
    pendingRelation = null;
    pendingRelationLine = null;

    const segment: MutableSegment = {
      index: segments.length,
      tracebackInputLine: null,
      relation,
      relationInputLine,
      exception: null,
      frames: [],
      isRoot: false,
      baseIndent,
      lastFrame: null,
    };
    // 首个有效段始终是 initial，即使前面出现过无法关联的提示。
    if (segments.length === 0) segment.relation = 'initial';
    segments.push(segment);
    return segment;
  };

  const ensureSegment = (inputLine: number, baseIndent: number, forceNew = false): MutableSegment | null => {
    if (!current || forceNew || pendingRelation !== null || current.exception !== null) {
      if (segments.length >= limits.maxSegments) return null;
      current = makeSegment(inputLine, baseIndent);
    } else if (current.baseIndent === 0 && baseIndent > 0) {
      current.baseIndent = baseIndent;
    }
    return current;
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const inputLine = lineIndex + 1;
    const inputRaw = lines[lineIndex] ?? '';
    const raw = stripAnsi(lineIndex === 0 ? inputRaw.replace(/^\uFEFF/, '') : inputRaw);
    if (raw.trim() === '') continue;
    const trimmed = raw.trim();
    const indent = indentation(raw);

    const headerMatch = TRACEBACK_HEADER.test(trimmed);
    if (headerMatch && (!current?.lastFrame || current.exception !== null || indent <= current.baseIndent)) {
      current = ensureSegment(inputLine, indent, current !== null && (current.exception !== null || current.frames.length > 0));
      if (!current) {
        return failure(
          {
            code: 'TOO_MANY_SEGMENTS',
            message: `异常段数量超过 ${limits.maxSegments} 段上限；未解析，请只保留一份错误输出。`,
            limit: limits.maxSegments,
            actual: limits.maxSegments + 1,
          },
          characters,
          lines.length,
          limits,
          warnings,
          warningCount,
        );
      }
      current.tracebackInputLine = inputLine;
      current.baseIndent = indent;
      current.lastFrame = null;
      continue;
    }

    if (DIRECT_CAUSE.test(trimmed) || DURING_HANDLING.test(trimmed)) {
      pendingRelation = DIRECT_CAUSE.test(trimmed) ? 'direct-cause' : 'during-handling';
      pendingRelationLine = inputLine;
      if (!current) {
        warn({
          code: 'RELATION_WITHOUT_PREVIOUS',
          message: '异常链关系提示前没有可关联的异常段。',
          inputLine,
        });
      }
      if (current) current.lastFrame = null;
      continue;
    }

    const exceptionCandidate = parseExceptionLine(trimmed);
    if (exceptionCandidate && isExceptionAtIndent(raw, current)) {
      if (current?.exception) {
        warn({
          code: 'UNEXPECTED_EXCEPTION_LINE',
          message: '当前异常段已经有异常摘要；该行可能属于后续未识别内容，未覆盖原异常。',
          inputLine,
          raw: clipRaw(raw),
        });
        current.lastFrame = null;
        continue;
      }

      const hasTracebackContext = current !== null && (current.frames.length > 0 || current.tracebackInputLine !== null);
      const known = KNOWN_EXCEPTIONS.has(exceptionCandidate.qualifiedType.split('.').at(-1) ?? '');
      if (!hasTracebackContext && !known) {
        warn({
          code: 'UNRECOGNIZED_LINE',
          message: '无法识别该普通文本行。',
          inputLine,
          raw: clipRaw(raw),
        });
        continue;
      }

      current = ensureSegment(inputLine, indent, pendingRelation !== null);
      if (!current) {
        return failure(
          {
            code: 'TOO_MANY_SEGMENTS',
            message: `异常段数量超过 ${limits.maxSegments} 段上限；未解析，请只保留一份错误输出。`,
            limit: limits.maxSegments,
            actual: limits.maxSegments + 1,
          },
          characters,
          lines.length,
          limits,
          warnings,
          warningCount,
        );
      }

      const qualifiedType = exceptionCandidate.qualifiedType;
      const lastDot = qualifiedType.lastIndexOf('.');
      const exception: PythonException = {
        type: qualifiedType.slice(lastDot + 1),
        qualifiedType,
        module: lastDot === -1 ? null : qualifiedType.slice(0, lastDot),
        message: exceptionCandidate.message,
        inputLine,
      };
      current.exception = exception;
      current.lastFrame = null;
      continue;
    }

    const parsedHeader = parseFrameHeader(trimmed);
    const looksLikeFile = /^File\s+(?:"|'|\S)/.test(trimmed);
    const isStructuralFile = !current
      || current.exception !== null
      || !current.lastFrame
      || indent <= current.baseIndent + 2;

    if (looksLikeFile && (!parsedHeader || isStructuralFile)) {
      if (!parsedHeader) {
        if (current) {
          warn({
            code: 'MALFORMED_FRAME_HEADER',
            message: 'File 帧头格式不完整，未猜测缺失的文件或行号。',
            inputLine,
            raw: clipRaw(raw),
          });
          current.lastFrame = null;
          continue;
        }
      } else {
        current = ensureSegment(inputLine, current?.baseIndent ?? Math.max(0, indent - 2));
        if (!current || totalFrames >= limits.maxFrames) {
          return failure(
            {
              code: totalFrames >= limits.maxFrames ? 'TOO_MANY_FRAMES' : 'TOO_MANY_SEGMENTS',
              message: totalFrames >= limits.maxFrames
                ? `调用帧超过 ${limits.maxFrames} 帧上限；未继续解析，请缩小文本。`
                : `异常段数量超过 ${limits.maxSegments} 段上限；未解析，请只保留一份错误输出。`,
              limit: totalFrames >= limits.maxFrames ? limits.maxFrames : limits.maxSegments,
              actual: totalFrames >= limits.maxFrames ? totalFrames + 1 : limits.maxSegments + 1,
            },
            characters,
            lines.length,
            limits,
            warnings,
            warningCount,
          );
        }

        const frame: TracebackFrame = {
          index: current.frames.length,
          inputLine,
          file: parsedHeader.file,
          line: parsedHeader.line,
          function: parsedHeader.function,
          source: null,
          sourceLines: [],
          category: classifyFrame(parsedHeader.file),
          categoryHeuristic: true,
          isSyntaxLocation: false,
          caretInputLine: null,
          column: null,
        };
        current.frames.push(frame);
        current.lastFrame = frame;
        totalFrames += 1;
        if (parsedHeader.lineWarning) {
          warn({
            code: 'MALFORMED_FRAME_HEADER',
            message: `无法将行号解析为安全整数，第 ${current.frames.length} 帧的 line 已设为 null。`,
            inputLine,
            raw: clipRaw(raw),
          });
        }
        continue;
      }
    }

    if (current?.lastFrame && current.exception === null && indent > current.baseIndent + 2) {
      const marker = raw.match(/^( +)(?=[~^ ]*\^)[~^ ]+?\s*$/);
      if (marker && current.lastFrame.source !== null && !trimmed.includes('File "')) {
        const frame = current.lastFrame;
        const caretOffset = raw.indexOf('^', marker[1]?.length ?? 0);
        frame.caretInputLine = inputLine;
        frame.column = Math.max(1, caretOffset - 4 + 1);
      } else if (/^[~^][~^]*$/.test(trimmed) && current.lastFrame.source !== null) {
        // 纯范围标记不含 ^ 的情况很少见；保留输入行号但不猜测列号。
        current.lastFrame.caretInputLine = inputLine;
      } else {
        const frame = current.lastFrame;
        if (frame.source === null) {
          frame.source = normalizeSourceLine(raw, current.baseIndent + 4);
        }
        frame.sourceLines.push(normalizeSourceLine(raw, current.baseIndent + 4));
      }
      continue;
    }

    if (current && current.exception === null && current.frames.length > 0 && looksLikeFile) {
      warn({
        code: 'MALFORMED_FRAME_HEADER',
        message: '无法识别该 File 帧头，未把它伪装成完整调用帧。',
        inputLine,
        raw: clipRaw(raw),
      });
      current.lastFrame = null;
      continue;
    }

    warn({
      code: 'UNRECOGNIZED_LINE',
      message: '该行不是可识别的 Traceback 结构，已跳过。',
      inputLine,
      raw: clipRaw(raw),
    });
    if (current) current.lastFrame = null;
  }

  if (!current || segments.length === 0) {
    return failure(
      {
        code: 'NO_TRACEBACK',
        message: '未找到可识别的 Python Traceback 帧或异常摘要，请粘贴完整错误输出。',
      },
      characters,
      lines.length,
      limits,
      warnings,
      warningCount,
    );
  }

  for (const segment of segments) {
    if (segment.frames.length > 0 && !segment.exception) {
      warn({
        code: 'MISSING_EXCEPTION',
        message: '该异常段有调用帧，但没有找到最后的异常类型/message。',
        inputLine: segment.frames.at(-1)?.inputLine ?? null,
      });
    }
    if (segment.exception && !segment.tracebackInputLine && segment.frames.length === 0) {
      warn({
        code: 'MISSING_TRACEBACK_HEADER',
        message: '识别到独立异常摘要，但没有 Traceback 调用帧。',
        inputLine: segment.exception.inputLine,
      });
    }
  }

  const validSegments = segments.filter((segment) => segment.exception !== null || segment.frames.length > 0);
  if (validSegments.length === 0) {
    return failure(
      {
        code: 'NO_TRACEBACK',
        message: '未找到可识别的 Python Traceback 帧或异常摘要。',
      },
      characters,
      lines.length,
      limits,
      warnings,
      warningCount,
    );
  }

  const hasException = validSegments.some((segment) => segment.exception !== null);
  const hasExplicitTraceback = validSegments.some((segment) => segment.tracebackInputLine !== null);
  if (!hasException && !hasExplicitTraceback) {
    return failure(
      {
        code: 'NO_TRACEBACK',
        message: '仅发现疑似文件位置或普通文本，未找到完整 Python 异常摘要，不能视为成功解析。',
      },
      characters,
      lines.length,
      limits,
      warnings,
      warningCount,
    );
  }

  const publicSegments: ExceptionSegment[] = validSegments.map((segment, index) => ({
    index,
    tracebackInputLine: segment.tracebackInputLine,
    relation: index === 0 ? 'initial' : segment.relation,
    relationInputLine: index === 0 ? null : segment.relationInputLine,
    exception: segment.exception,
    frames: segment.frames,
    isRoot: index === validSegments.length - 1,
  }));

  const finalException = publicSegments.at(-1)?.exception ?? null;
  const root = publicSegments.at(-1) ?? null;
  let syntaxPosition: TracebackParseResult['syntaxPosition'] = null;
  if (
    root?.exception
    && (root.exception.type === 'SyntaxError' || root.exception.type === 'IndentationError' || root.exception.type === 'TabError')
  ) {
    const candidates = root.frames.filter((frame) => frame.function === null && frame.file && frame.line !== null);
    const candidate = candidates.at(-1);
    if (candidate) {
      candidate.isSyntaxLocation = true;
      syntaxPosition = {
        inputLine: candidate.inputLine,
        file: candidate.file,
        line: candidate.line,
        column: candidate.column,
      };
    } else {
      const location = root.exception.message.match(/\((?:"([^"]+)"|'([^']+)'|([^,]+?)),\s*line\s+(\d+)\)\s*$/);
      const line = location ? Number(location[4]) : NaN;
      const file = location?.[1] ?? location?.[2] ?? location?.[3]?.trim() ?? null;
      if (location && file && Number.isSafeInteger(line) && line > 0) {
        syntaxPosition = {
          inputLine: root.exception.inputLine,
          file,
          line,
          column: null,
        };
      }
    }
  }

  return {
    schemaVersion: 1,
    ok: finalException !== null || (hasExplicitTraceback && publicSegments.some((segment) => segment.frames.length > 0)),
    error: null,
    finalException,
    segments: publicSegments,
    syntaxPosition,
    stats: countStats(characters, lines.length, publicSegments),
    warnings,
    warningCount,
    limits,
  };
}
