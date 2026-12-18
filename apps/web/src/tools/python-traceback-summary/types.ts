export type FrameCategory = 'user' | 'standard-library' | 'third-party' | 'unknown';

export type ExceptionRelation = 'initial' | 'direct-cause' | 'during-handling' | 'unrelated';

export interface ParseLimits {
  maxCharacters: number;
  maxLines: number;
  maxSegments: number;
  maxFrames: number;
}

export interface SourcePosition {
  /** 原始输入中的行号，从 1 开始 */
  inputLine: number;
  file: string | null;
  line: number | null;
  /** 相对去除展示缩进后的源码行，1-based；仅在 caret 对齐可靠时填写，不是原始文件绝对列号 */
  column: number | null;
}

export interface TracebackFrame {
  /** 在所属异常段内的顺序，从 0 开始 */
  index: number;
  inputLine: number;
  file: string;
  line: number | null;
  function: string | null;
  /** 主源码行；缺字段或无法识别时为 null */
  source: string | null;
  /** 基本去除 traceback 展示缩进后的源码续行 */
  sourceLines: string[];
  category: FrameCategory;
  categoryHeuristic: true;
  isSyntaxLocation: boolean;
  /** caret 所在输入行；没有 caret 时为 null */
  caretInputLine: number | null;
  /** 相对去除 traceback 展示缩进后的源码行，1-based；不是原始文件绝对列号 */
  column: number | null;
}

export interface PythonException {
  /** 异常短名，例如 ValueError */
  type: string;
  /** 保留模块限定的完整名称，例如 requests.exceptions.ConnectionError */
  qualifiedType: string;
  module: string | null;
  message: string;
  inputLine: number;
}

export interface ExceptionSegment {
  /** 按输入中异常出现顺序编号，从 0 开始 */
  index: number;
  tracebackInputLine: number | null;
  relation: ExceptionRelation;
  relationInputLine: number | null;
  exception: PythonException | null;
  frames: TracebackFrame[];
  isRoot: boolean;
}

export interface ParseWarning {
  code:
    | 'UNRECOGNIZED_LINE'
    | 'MALFORMED_FRAME_HEADER'
    | 'MISSING_EXCEPTION'
    | 'MISSING_TRACEBACK_HEADER'
    | 'UNLINKED_SEGMENT'
    | 'RELATION_WITHOUT_PREVIOUS'
    | 'UNEXPECTED_EXCEPTION_LINE';
  message: string;
  inputLine: number | null;
  raw?: string;
}

export interface ParseStats {
  characters: number;
  lines: number;
  segments: number;
  frames: number;
  standardLibraryFrames: number;
  thirdPartyFrames: number;
  userFrames: number;
  unknownFrames: number;
}

export interface ParseError {
  code: 'EMPTY_INPUT' | 'NO_TRACEBACK' | 'INPUT_TOO_LARGE' | 'TOO_MANY_LINES' | 'TOO_MANY_SEGMENTS' | 'TOO_MANY_FRAMES';
  message: string;
  limit?: number;
  actual?: number;
}

export interface TracebackParseResult {
  schemaVersion: 1;
  ok: boolean;
  error: ParseError | null;
  finalException: PythonException | null;
  /** 最后一个 segment 是最终展示的 root traceback */
  segments: ExceptionSegment[];
  /** 最终 SyntaxError 的可靠位置；非 SyntaxError 或无法定位时为 null */
  syntaxPosition: SourcePosition | null;
  stats: ParseStats;
  warnings: ParseWarning[];
  warningCount: number;
  limits: ParseLimits;
}
