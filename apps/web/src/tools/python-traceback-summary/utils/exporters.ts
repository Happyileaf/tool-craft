import type {
  ExceptionFilters,
  ParseResult,
  TracebackException,
} from './types';

function codeFence(content: string): string {
  const runs = content.match(/`+/g) ?? [];
  const longest = runs.reduce((maximum, run) => Math.max(maximum, run.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

function codeBlock(content: string, language = 'text'): string {
  const fence = codeFence(content);
  return `${fence}${language}\n${content}\n${fence}`;
}

function frameLocation(frame: TracebackException['frames'][number]): string {
  const line = frame.lineNumber ?? '?';
  const column = frame.columnNumber === null ? '' : `:${frame.columnNumber}`;
  const func = frame.functionName ? ` in ${frame.functionName}` : '';
  return `${frame.filePath}:${line}${column}${func}`;
}

export function exceptionsToJson(
  exceptions: TracebackException[],
  result: ParseResult,
  filters: ExceptionFilters,
): string {
  return JSON.stringify(
    {
      format: 'python-traceback-summary',
      version: 1,
      filters,
      summary: {
        matchedExceptions: exceptions.length,
        retainedExceptions: result.exceptions.length,
        unrecognizedLines: result.unrecognizedCount,
        groupDetected: result.groupDetected,
      },
      warnings: result.warnings,
      exceptions,
    },
    null,
    2,
  );
}

export function exceptionsToMarkdown(
  exceptions: TracebackException[],
  filters: ExceptionFilters,
): string {
  const lines = [
    '# Python Traceback summary',
    '',
    `- Matched exceptions: ${exceptions.length}`,
    `- Search: ${filters.query.trim() || '(none)'}`,
    `- Only exceptions with frames: ${filters.onlyWithFrames ? 'yes' : 'no'}`,
    '',
  ];

  if (exceptions.length === 0) {
    lines.push('No exceptions match the current filters.', '');
    return lines.join('\n');
  }

  for (const exception of exceptions) {
    lines.push(
      `## ${exception.type || '(incomplete traceback)'}`,
      '',
      `- Exception #: ${exception.index + 1}`,
      `- Relation: ${exception.relation}`,
      `- Traceback lines: ${exception.startLine}-${exception.endLine}`,
      `- Frames: ${exception.frames.length}`,
    );
    if (exception.groupLabel) lines.push(`- Group: ${exception.groupLabel} (depth ${exception.groupDepth})`);
    if (exception.message) lines.push('', codeBlock(exception.message));

    if (exception.frames.length === 0) {
      lines.push('', '_No stack frames._', '');
      continue;
    }

    exception.frames.forEach((frame, frameIndex) => {
      lines.push('', `### Frame ${frameIndex + 1}: ${frameLocation(frame)}`, '');
      if (frame.sourceLine) lines.push(codeBlock(frame.sourceLine, 'python'), '');
      if (frame.caret) lines.push(codeBlock(frame.caret), '');
    });
    lines.push('');
  }

  return lines.join('\n');
}
