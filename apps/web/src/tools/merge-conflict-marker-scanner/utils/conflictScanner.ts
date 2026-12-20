export const DEFAULT_FILE_PATH = '(untitled)';

export type MarkerKind = 'start' | 'separator' | 'end';
export type NewlineKind = 'lf' | 'crlf' | 'cr';
export type IssueSeverity = 'error' | 'warning';
export type FileStatus =
  | 'empty'
  | 'blank'
  | 'binary'
  | 'clean'
  | 'conflict'
  | 'warning'
  | 'error';
export type BlockHealth = 'complete' | 'warning' | 'error';
export type BlockStatusFilter = 'all' | BlockHealth;

export type ConflictIssueCode =
  | 'nested-start'
  | 'missing-separator'
  | 'unclosed-block'
  | 'unexpected-end'
  | 'unexpected-separator'
  | 'duplicate-separator'
  | 'suspect-marker'
  | 'mixed-newlines'
  | 'binary-file';

export interface NewlineCounts {
  lf: number;
  crlf: number;
  cr: number;
}

export interface MarkerCounts {
  start: number;
  separator: number;
  end: number;
}

export interface ConflictSide {
  startLine: number | null;
  endLine: number | null;
  startGlobalLine: number | null;
  endGlobalLine: number | null;
  lineCount: number;
  text: string;
}

export interface ScanIssue {
  id: string;
  fileIndex: number;
  filePath: string;
  blockId?: string;
  code: ConflictIssueCode;
  severity: IssueSeverity;
  line: number;
  globalLine: number;
  relatedLine?: number;
  message: string;
}

export interface ConflictBlock {
  id: string;
  fileIndex: number;
  filePath: string;
  blockIndex: number;
  depth: number;
  nested: boolean;
  startLine: number;
  separatorLine: number | null;
  endLine: number | null;
  rangeEndLine: number;
  startGlobalLine: number;
  separatorGlobalLine: number | null;
  endGlobalLine: number | null;
  rangeEndGlobalLine: number;
  oursLabel: string | null;
  theirsLabel: string | null;
  ours: ConflictSide;
  theirs: ConflictSide;
  spannedLineCount: number;
}

export interface ScannedFile {
  index: number;
  path: string;
  headerGlobalLine: number | null;
  firstGlobalLine: number;
  lastGlobalLine: number;
  lineCount: number;
  blankLineCount: number;
  newlineCounts: NewlineCounts;
  mixedNewlines: boolean;
  binary: boolean;
  status: FileStatus;
  markers: MarkerCounts;
  blockCount: number;
  unclosedBlockCount: number;
  nestedBlockCount: number;
  errorIssueCount: number;
  warningIssueCount: number;
  blocks: ConflictBlock[];
  issues: ScanIssue[];
}

export interface ScanSummary {
  fileCount: number;
  emptyFileCount: number;
  blankFileCount: number;
  binaryFileCount: number;
  cleanFileCount: number;
  filesWithConflicts: number;
  filesWithErrors: number;
  filesWithWarnings: number;
  blockCount: number;
  completeBlockCount: number;
  unclosedBlockCount: number;
  nestedBlockCount: number;
  issueCount: number;
  errorIssueCount: number;
  warningIssueCount: number;
  suspectCount: number;
  mixedNewlineFileCount: number;
  markerCount: number;
}

export interface ScanReport {
  format: 'merge-conflict-marker-scanner';
  version: 1;
  inputEmpty: boolean;
  files: ScannedFile[];
  summary: ScanSummary;
}

export interface ScanFilters {
  fileIndex?: number | 'all';
  query?: string;
  blockStatus?: BlockStatusFilter;
}

interface PhysicalLine {
  text: string;
  globalLine: number;
  ending: NewlineKind | null;
}

interface FileSegment {
  path: string;
  headerGlobalLine: number | null;
  lines: PhysicalLine[];
}

interface ParsedMarker {
  kind: MarkerKind;
  label: string | null;
}

const FILE_HEADER_PATTERN = /^### file:[ \t]*(.*?)[ \t]*$/;
const START_PATTERN = /^<{7}(?!<)(.*)$/;
const END_PATTERN = /^>{7}(?!>)(.*)$/;
const SEPARATOR_PATTERN = /^={7}\s*$/;
const SUSPECT_PATTERN = /^[ \t]*(?:<{6,}|={6,}|>{6,})/;
const INLINE_SUSPECT_PATTERN = /<{7}|={7}|>{7}/;

function parseMarker(line: string): ParsedMarker | null {
  if (SEPARATOR_PATTERN.test(line)) {
    return { kind: 'separator', label: null };
  }

  const start = START_PATTERN.exec(line);
  if (start) {
    const label = start[1]?.trim() ?? '';
    return { kind: 'start', label: label === '' ? null : label };
  }

  const end = END_PATTERN.exec(line);
  if (end) {
    const label = end[1]?.trim() ?? '';
    return { kind: 'end', label: label === '' ? null : label };
  }

  return null;
}

function isSuspectLine(line: string): boolean {
  if (line.length === 0) return false;
  if (SUSPECT_PATTERN.test(line)) {
    // Six or eight+ marker characters are deliberately not accepted as standard markers.
    return !parseMarker(line);
  }
  // A marker embedded in source text or a string is not a line-start conflict marker.
  return INLINE_SUSPECT_PATTERN.test(line) && !/^[<>=]{7}/.test(line);
}

/** Split physical lines without normalizing or discarding their original text. */
export function splitPhysicalLines(text: string): PhysicalLine[] {
  if (text === '') return [];

  const lines: PhysicalLine[] = [];
  let lineStart = 0;
  let globalLine = 1;
  let position = 0;

  const pushLine = (end: number, ending: NewlineKind | null) => {
    lines.push({ text: text.slice(lineStart, end), globalLine, ending });
    globalLine += 1;
  };

  while (position < text.length) {
    const character = text[position];
    if (character !== '\n' && character !== '\r') {
      position += 1;
      continue;
    }

    if (character === '\r' && text[position + 1] === '\n') {
      pushLine(position, 'crlf');
      position += 2;
    } else if (character === '\r') {
      pushLine(position, 'cr');
      position += 1;
    } else {
      pushLine(position, 'lf');
      position += 1;
    }
    lineStart = position;
  }

  // A final line break terminates the preceding physical line; it does not add
  // a fictitious empty line after the file.
  if (lineStart < text.length) {
    pushLine(text.length, null);
  }

  return lines;
}

function splitFileSegments(text: string): FileSegment[] {
  const globalLines = splitPhysicalLines(text);
  if (globalLines.length === 0) return [];

  const segments: FileSegment[] = [];
  let current: FileSegment = {
    path: DEFAULT_FILE_PATH,
    headerGlobalLine: null,
    lines: [],
  };
  let headerCount = 0;

  for (const line of globalLines) {
    const header = FILE_HEADER_PATTERN.exec(line.text);
    if (header && header[1]) {
      if (headerCount === 0) {
        // Ignore only blank preamble before the first named file. Non-blank
        // preamble is retained as an additional unnamed file.
        if (current.lines.some((item) => item.text.trim() !== '')) {
          segments.push(current);
        }
      } else {
        segments.push(current);
      }

      headerCount += 1;
      current = {
        path: header[1],
        headerGlobalLine: line.globalLine,
        lines: [],
      };
      continue;
    }

    current.lines.push(line);
  }

  segments.push(current);
  return segments;
}

function issueMessage(code: ConflictIssueCode, relatedLine?: number): string {
  switch (code) {
    case 'nested-start':
      return `检测到嵌套的开始标记；外层块始于第 ${relatedLine ?? '?'} 行，请逐层核对。`;
    case 'missing-separator':
      return '块内缺少恰好 7 个等号组成的分隔行（=======），或结束标记前未出现该分隔行。';
    case 'unclosed-block':
      return '冲突块缺少 >>>>>>> 结束标记，已扫描到文件末尾。';
    case 'unexpected-end':
      return '发现没有对应 <<<<<<< 开始标记的多余结束标记。';
    case 'unexpected-separator':
      return '当前没有打开的冲突块；======= 可能是普通文本、Markdown 分隔线，或缺失了开始标记。';
    case 'duplicate-separator':
      return '同一块内出现第二个分隔标记；请核对是否存在未标记的嵌套或多余等号行。';
    case 'suspect-marker':
      return '疑似标记未按严格行首格式识别：可能有缩进、行内字符，或标记长度不符；不会据此建立冲突块。';
    case 'mixed-newlines':
      return '同一文件混用了 LF、CRLF 或 CR；物理行号仍可用于定位，原始文本不会被改写。';
    case 'binary-file':
      return '检测到 NUL 字节，疑似二进制内容；已跳过冲突标记状态机。';
  }
}

function emptySide(): ConflictSide {
  return {
    startLine: null,
    endLine: null,
    startGlobalLine: null,
    endGlobalLine: null,
    lineCount: 0,
    text: '',
  };
}

/** `boundaryLine` is exclusive; the side ends immediately before that marker. */
function makeSide(
  lines: readonly PhysicalLine[],
  fromMarkerLine: number,
  boundaryLine: number | null,
  lastLine: number,
): ConflictSide {
  const firstLine = fromMarkerLine + 1;
  const lastContentLine = boundaryLine === null ? lastLine : boundaryLine - 1;

  if (lastContentLine < firstLine) {
    return emptySide();
  }

  const content = lines.slice(firstLine - 1, lastContentLine);
  const first = content[0];
  const last = content[content.length - 1];

  return {
    startLine: firstLine,
    endLine: lastContentLine,
    startGlobalLine: first?.globalLine ?? null,
    endGlobalLine: last?.globalLine ?? null,
    lineCount: content.length,
    text: content.map((line) => line.text).join('\n'),
  };
}

function scanFile(segment: FileSegment, fileIndex: number): ScannedFile {
  const { lines } = segment;
  const issues: ScanIssue[] = [];
  const blocks: ConflictBlock[] = [];
  const stack: ConflictBlock[] = [];
  const newlineCounts: NewlineCounts = { lf: 0, crlf: 0, cr: 0 };
  const markers: MarkerCounts = { start: 0, separator: 0, end: 0 };
  let issueSequence = 0;
  let binaryLine: PhysicalLine | null = null;
  let binaryLocalLine = 0;
  let firstEnding: NewlineKind | null = null;
  let firstDifferentEndingLine: number | null = null;

  lines.forEach((line, index) => {
    if (line.ending) newlineCounts[line.ending] += 1;
    if (line.text.includes('\0') && !binaryLine) {
      binaryLine = line;
      binaryLocalLine = index + 1;
    }
    if (line.ending && !firstEnding) {
      firstEnding = line.ending;
    } else if (line.ending && firstEnding && line.ending !== firstEnding && firstDifferentEndingLine === null) {
      firstDifferentEndingLine = index + 1;
    }
  });

  const addIssue = (
    code: ConflictIssueCode,
    severity: IssueSeverity,
    localLine: number,
    block?: ConflictBlock,
    relatedLine?: number,
  ) => {
    const physical = lines[localLine - 1];
    issues.push({
      id: `${fileIndex}-issue-${issueSequence++}`,
      fileIndex,
      filePath: segment.path,
      blockId: block?.id,
      code,
      severity,
      line: localLine,
      globalLine: physical?.globalLine ?? segment.headerGlobalLine ?? 1,
      relatedLine,
      message: issueMessage(code, relatedLine),
    });
  };

  if (binaryLine) {
    addIssue('binary-file', 'error', binaryLocalLine);
    const first = lines[0];
    const last = lines[lines.length - 1];
    return {
      index: fileIndex,
      path: segment.path,
      headerGlobalLine: segment.headerGlobalLine,
      firstGlobalLine: first?.globalLine ?? (segment.headerGlobalLine ?? 0) + 1,
      lastGlobalLine: last?.globalLine ?? segment.headerGlobalLine ?? 0,
      lineCount: lines.length,
      blankLineCount: lines.filter((line) => line.text.trim() === '').length,
      newlineCounts,
      mixedNewlines: false,
      binary: true,
      status: 'binary',
      markers,
      blockCount: 0,
      unclosedBlockCount: 0,
      nestedBlockCount: 0,
      errorIssueCount: 1,
      warningIssueCount: 0,
      blocks,
      issues,
    };
  }

  const finalizeBlock = (block: ConflictBlock) => {
    block.rangeEndLine = block.endLine ?? lines.length;
    const rangeEndPhysical = lines[block.rangeEndLine - 1];
    block.rangeEndGlobalLine = rangeEndPhysical?.globalLine ?? block.startGlobalLine;
    block.spannedLineCount = Math.max(0, block.rangeEndLine - block.startLine + 1);

    block.ours = makeSide(
      lines,
      block.startLine,
      block.separatorLine ?? block.endLine,
      lines.length,
    );
    block.theirs = block.separatorLine
      ? makeSide(lines, block.separatorLine, block.endLine, lines.length)
      : emptySide();
  };

  lines.forEach((physical, index) => {
    const localLine = index + 1;
    const marker = parseMarker(physical.text);

    if (!marker) {
      if (isSuspectLine(physical.text)) {
        addIssue('suspect-marker', 'warning', localLine);
      }
      return;
    }

    markers[marker.kind] += 1;

    if (marker.kind === 'start') {
      const parent = stack[stack.length - 1];
      const block: ConflictBlock = {
        id: `${fileIndex}-block-${blocks.length + 1}`,
        fileIndex,
        filePath: segment.path,
        blockIndex: blocks.length + 1,
        depth: stack.length + 1,
        nested: stack.length > 0,
        startLine: localLine,
        separatorLine: null,
        endLine: null,
        rangeEndLine: localLine,
        startGlobalLine: physical.globalLine,
        separatorGlobalLine: null,
        endGlobalLine: null,
        rangeEndGlobalLine: physical.globalLine,
        oursLabel: marker.label,
        theirsLabel: null,
        ours: makeSide(lines, localLine, localLine, lines.length),
        theirs: makeSide(lines, localLine, localLine, lines.length),
        spannedLineCount: 0,
      };

      blocks.push(block);
      stack.push(block);
      if (parent) {
        addIssue('nested-start', 'error', localLine, parent, parent.startLine);
      }
      return;
    }

    const block = stack[stack.length - 1];

    if (marker.kind === 'separator') {
      if (!block) {
        addIssue('unexpected-separator', 'warning', localLine);
        return;
      }
      if (block.separatorLine !== null) {
        addIssue('duplicate-separator', 'error', localLine, block);
        return;
      }

      block.separatorLine = localLine;
      block.separatorGlobalLine = physical.globalLine;
      return;
    }

    if (!block) {
      addIssue('unexpected-end', 'error', localLine);
      return;
    }

    if (block.separatorLine === null) {
      addIssue('missing-separator', 'error', localLine, block);
    }

    block.endLine = localLine;
    block.endGlobalLine = physical.globalLine;
    block.theirsLabel = marker.label;
    stack.pop();
    finalizeBlock(block);
  });

  while (stack.length > 0) {
    const block = stack.pop();
    if (!block) continue;
    if (block.separatorLine === null) {
      addIssue('missing-separator', 'error', block.startLine, block);
    }
    addIssue('unclosed-block', 'error', block.startLine, block);
    finalizeBlock(block);
  }

  const mixedNewlines = Object.values(newlineCounts).filter((count) => count > 0).length > 1;
  if (mixedNewlines && firstDifferentEndingLine !== null) {
    addIssue('mixed-newlines', 'warning', firstDifferentEndingLine);
  }

  issues.sort((a, b) => a.line - b.line);

  const errorIssueCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningIssueCount = issues.length - errorIssueCount;
  const blankLineCount = lines.filter((line) => line.text.trim() === '').length;
  const unclosedBlockCount = blocks.filter((block) => block.endLine === null).length;
  const nestedBlockCount = blocks.filter((block) => block.nested).length;

  let status: FileStatus;
  if (errorIssueCount > 0) status = 'error';
  else if (blocks.length > 0) status = 'conflict';
  else if (warningIssueCount > 0) status = 'warning';
  else if (lines.length === 0) status = 'empty';
  else if (blankLineCount === lines.length) status = 'blank';
  else status = 'clean';

  const first = lines[0];
  const last = lines[lines.length - 1];

  return {
    index: fileIndex,
    path: segment.path,
    headerGlobalLine: segment.headerGlobalLine,
    firstGlobalLine: first?.globalLine ?? (segment.headerGlobalLine ?? 0) + 1,
    lastGlobalLine: last?.globalLine ?? segment.headerGlobalLine ?? 0,
    lineCount: lines.length,
    blankLineCount,
    newlineCounts,
    mixedNewlines,
    binary: false,
    status,
    markers,
    blockCount: blocks.length,
    unclosedBlockCount,
    nestedBlockCount,
    errorIssueCount,
    warningIssueCount,
    blocks,
    issues,
  };
}

export function getBlockHealth(block: ConflictBlock, issues: readonly ScanIssue[]): BlockHealth {
  const ownIssues = issues.filter((issue) => issue.blockId === block.id);
  if (ownIssues.some((issue) => issue.severity === 'error')) return 'error';
  if (ownIssues.some((issue) => issue.severity === 'warning')) return 'warning';
  return 'complete';
}

export function scanConflictMarkers(input: string): ScanReport {
  if (input === '') {
    return {
      format: 'merge-conflict-marker-scanner',
      version: 1,
      inputEmpty: true,
      files: [],
      summary: {
        fileCount: 0,
        emptyFileCount: 0,
        blankFileCount: 0,
        binaryFileCount: 0,
        cleanFileCount: 0,
        filesWithConflicts: 0,
        filesWithErrors: 0,
        filesWithWarnings: 0,
        blockCount: 0,
        completeBlockCount: 0,
        unclosedBlockCount: 0,
        nestedBlockCount: 0,
        issueCount: 0,
        errorIssueCount: 0,
        warningIssueCount: 0,
        suspectCount: 0,
        mixedNewlineFileCount: 0,
        markerCount: 0,
      },
    };
  }

  const files = splitFileSegments(input).map(scanFile);
  const allBlocks = files.flatMap((file) => file.blocks);
  const completeBlockCount = allBlocks.filter(
    (block) =>
      block.endLine !== null &&
      block.separatorLine !== null &&
      getBlockHealth(block, files[block.fileIndex]?.issues ?? []) === 'complete',
  ).length;

  const summary: ScanSummary = {
    fileCount: files.length,
    emptyFileCount: files.filter((file) => file.status === 'empty').length,
    blankFileCount: files.filter((file) => file.status === 'blank').length,
    binaryFileCount: files.filter((file) => file.binary).length,
    cleanFileCount: files.filter((file) => file.status === 'clean').length,
    filesWithConflicts: files.filter((file) => file.blockCount > 0).length,
    filesWithErrors: files.filter((file) => file.errorIssueCount > 0).length,
    filesWithWarnings: files.filter((file) => file.warningIssueCount > 0).length,
    blockCount: allBlocks.length,
    completeBlockCount,
    unclosedBlockCount: files.reduce((total, file) => total + file.unclosedBlockCount, 0),
    nestedBlockCount: files.reduce((total, file) => total + file.nestedBlockCount, 0),
    issueCount: files.reduce((total, file) => total + file.issues.length, 0),
    errorIssueCount: files.reduce((total, file) => total + file.errorIssueCount, 0),
    warningIssueCount: files.reduce((total, file) => total + file.warningIssueCount, 0),
    suspectCount: files.reduce(
      (total, file) => total + file.issues.filter((issue) => issue.code === 'suspect-marker').length,
      0,
    ),
    mixedNewlineFileCount: files.filter((file) => file.mixedNewlines).length,
    markerCount: files.reduce(
      (total, file) => total + file.markers.start + file.markers.separator + file.markers.end,
      0,
    ),
  };

  return {
    format: 'merge-conflict-marker-scanner',
    version: 1,
    inputEmpty: false,
    files,
    summary,
  };
}

function blockMatchesQuery(block: ConflictBlock, issues: readonly ScanIssue[], query: string): boolean {
  if (query === '') return true;
  const haystack = [
    block.filePath,
    String(block.startLine),
    String(block.endLine ?? ''),
    String(block.startGlobalLine),
    block.oursLabel ?? '',
    block.theirsLabel ?? '',
    block.ours.text,
    block.theirs.text,
    ...issues.filter((issue) => issue.blockId === block.id).map((issue) => `${issue.code} ${issue.message}`),
  ]
    .join('\n')
    .toLowerCase();
  return haystack.includes(query);
}

export function filterBlocks(report: ScanReport, filters: ScanFilters = {}): ConflictBlock[] {
  const query = (filters.query ?? '').trim().toLowerCase();
  return report.files.flatMap((file) => {
    if (filters.fileIndex !== undefined && filters.fileIndex !== 'all' && file.index !== filters.fileIndex) {
      return [];
    }
    return file.blocks.filter((block) => {
      const health = getBlockHealth(block, file.issues);
      if (filters.blockStatus && filters.blockStatus !== 'all' && health !== filters.blockStatus) {
        return false;
      }
      return blockMatchesQuery(block, file.issues, query);
    });
  });
}

export function filterIssues(report: ScanReport, filters: ScanFilters = {}): ScanIssue[] {
  const query = (filters.query ?? '').trim().toLowerCase();
  return report.files.flatMap((file) => {
    if (filters.fileIndex !== undefined && filters.fileIndex !== 'all' && file.index !== filters.fileIndex) {
      return [];
    }
    return file.issues.filter((issue) => {
      if (query === '') return true;
      return [issue.filePath, issue.code, issue.message, String(issue.line), String(issue.globalLine)]
        .join('\n')
        .toLowerCase()
        .includes(query);
    });
  });
}
