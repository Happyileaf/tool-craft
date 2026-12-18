import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS } from '../constants';
import { classifyFrame, parsePythonTraceback } from './parser';

describe('parsePythonTraceback', () => {
  it('parses final exception and frames in call order with source lines', () => {
    const input = `Traceback (most recent call last):
  File "/app/main.py", line 18, in <module>
    main()
  File "/app/main.py", line 12, in main
    run()
  File "/app/worker.py", line 9, in run
    raise ValueError("bad input")
ValueError: bad input`;

    const result = parsePythonTraceback(input);

    expect(result.error).toBeNull();
    expect(result.finalException).toMatchObject({
      type: 'ValueError',
      qualifiedType: 'ValueError',
      module: null,
      message: 'bad input',
    });
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]!.relation).toBe('initial');
    expect(result.segments[0]!.isRoot).toBe(true);
    expect(result.segments[0]!.frames.map((frame) => [frame.file, frame.line, frame.function])).toEqual([
      ['/app/main.py', 18, '<module>'],
      ['/app/main.py', 12, 'main'],
      ['/app/worker.py', 9, 'run'],
    ]);
    expect(result.segments[0]!.frames.map((frame) => frame.source)).toEqual(['main()', 'run()', 'raise ValueError("bad input")']);
    expect(result.segments.at(-1)?.frames.at(-1)?.inputLine).toBe(6);
    expect(result.stats).toMatchObject({ segments: 1, frames: 3, userFrames: 3 });
  });

  it('parses direct cause and during-handling chains in original order', () => {
    const input = `Traceback (most recent call last):
  File "/app/a.py", line 1, in a
    first()
ValueError: first

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "/app/a.py", line 2, in b
    second()
RuntimeError: second

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "/app/a.py", line 3, in c
    third()
OSError: final`;

    const result = parsePythonTraceback(input);

    expect(result.ok).toBe(true);
    expect(result.segments.map((segment) => segment.exception?.type)).toEqual(['ValueError', 'RuntimeError', 'OSError']);
    expect(result.segments.map((segment) => segment.relation)).toEqual(['initial', 'direct-cause', 'during-handling']);
    expect(result.segments.map((segment) => segment.isRoot)).toEqual([false, false, true]);
    expect(result.segments[1]!.relationInputLine).toBe(6);
    expect(result.segments[2]!.relationInputLine).toBe(13);
    expect(result.finalException).toMatchObject({ type: 'OSError', message: 'final' });
    expect(result.stats.segments).toBe(3);
    expect(result.stats.frames).toBe(3);
  });

  it('parses SyntaxError location and caret without executing Python', () => {
    const input = `Traceback (most recent call last):
  File "/app/main.py", line 4, in <module>
    compile(source)
  File "/app/broken.py", line 7
    if value
           ^
SyntaxError: expected ':'`;

    const result = parsePythonTraceback(input);
    const root = result.segments[0]!;

    expect(root.frames).toHaveLength(2);
    expect(root.frames[1]!).toMatchObject({ file: '/app/broken.py', line: 7, function: null, source: 'if value' });
    expect(root.frames[1]!.caretInputLine).toBe(6);
    expect(root.frames[1]!.column).toBeGreaterThan(0);
    expect(root.frames[0]!.isSyntaxLocation).toBe(false);
    expect(root.frames[1]!.isSyntaxLocation).toBe(true);
    expect(result.syntaxPosition).toMatchObject({ file: '/app/broken.py', line: 7, inputLine: 4 });
  });

  it('accepts a headerless SyntaxError and derives a confirmed message location', () => {
    const input = `  File "/app/only.py", line 27
    if user is None
                   ^
SyntaxError: expected ':'`;

    const result = parsePythonTraceback(input);

    expect(result.ok).toBe(true);
    expect(result.segments[0]!.tracebackInputLine).toBeNull();
    expect(result.segments[0]!.frames).toHaveLength(1);
    expect(result.syntaxPosition?.file).toBe('/app/only.py');
    expect(result.syntaxPosition?.line).toBe(27);
  });

  it('accepts an indented headerless SyntaxError and mixed tilde/caret markers', () => {
    const input = `  File "/app/indented.py", line 8
    if True print('x')
        ~~~~^
  SyntaxError: invalid syntax`;

    const result = parsePythonTraceback(input);
    const frame = result.segments[0]?.frames[0];

    expect(result.ok).toBe(true);
    expect(result.segments[0]?.exception?.type).toBe('SyntaxError');
    expect(frame?.source).toBe("if True print('x')");
    expect(frame?.caretInputLine).toBe(3);
    expect(frame?.column).toBe(9);
  });

  it('does not pretend ordinary text or a lone file location is a parsed traceback', () => {
    const plain = parsePythonTraceback('build failed\nsomething went wrong at line 42');
    const pseudoFile = parsePythonTraceback('File "/app/not-really.py", line 8, in work\nordinary text');

    expect(plain.ok).toBe(false);
    expect(plain.error?.code).toBe('NO_TRACEBACK');
    expect(plain.segments).toEqual([]);
    expect(plain.finalException).toBeNull();
    expect(plain.warnings.length).toBeGreaterThan(0);

    expect(pseudoFile.ok).toBe(false);
    expect(pseudoFile.error?.code).toBe('NO_TRACEBACK');
    expect(pseudoFile.finalException).toBeNull();
  });

  it('keeps multiple unrelated segments and warns instead of merging their frames', () => {
    const input = `Traceback (most recent call last):
  File "/app/first.py", line 1, in first
    one()
ValueError: one
Traceback (most recent call last):
  File "/app/second.py", line 2, in second
    two()
TypeError: two`;

    const result = parsePythonTraceback(input);

    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]!.frames.map((frame) => frame.file)).toEqual(['/app/first.py']);
    expect(result.segments[1]!.frames.map((frame) => frame.file)).toEqual(['/app/second.py']);
    expect(result.segments[1]!.relation).toBe('unrelated');
    expect(result.warnings.some((warning) => warning.code === 'UNLINKED_SEGMENT')).toBe(true);
  });

  it('preserves duplicate frames and nulls missing fields', () => {
    const input = `Traceback (most recent call last):
  File "/app/repeat.py", line 3, in recur
    recur()
  File "/app/repeat.py", line 3, in recur
    recur()
  File "/app/missing.py"
RuntimeError: incomplete`;

    const result = parsePythonTraceback(input);
    const frames = result.segments[0]!.frames;

    expect(frames).toHaveLength(3);
    expect(frames.slice(0, 2).map((frame) => frame.file)).toEqual(['/app/repeat.py', '/app/repeat.py']);
    expect(frames[0]!.index).toBe(0);
    expect(frames[1]!.index).toBe(1);
    expect(frames[0]).not.toBe(frames[1]);
    expect(frames[2]).toMatchObject({ file: '/app/missing.py', line: null, function: null, source: null });
  });

  it('handles CRLF, BOM and basic multiline source continuation', () => {
    const input = `\uFEFFTraceback (most recent call last):\r\n  File "/app/multi.py", line 5, in run\r\n    result = call(\r\n        value,\r\n    )\r\nValueError: nope\r\n`;

    const result = parsePythonTraceback(input);
    const frame = result.segments[0]!.frames[0]!;

    expect(result.ok).toBe(true);
    expect(frame.source).toBe('result = call(');
    expect(frame.sourceLines).toEqual(['result = call(', '    value,', ')']);
    expect(result.finalException?.type).toBe('ValueError');
  });

  it('classifies common virtualenv, system and user paths heuristically', () => {
    expect(classifyFrame('/project/.venv/lib/python3.12/site-packages/pkg/client.py')).toBe('third-party');
    expect(classifyFrame('/usr/local/lib/python3.12/json/__init__.py')).toBe('standard-library');
    expect(classifyFrame('C:\\Python312\\Lib\\site-packages\\pkg\\api.py')).toBe('third-party');
    expect(classifyFrame('C:\\Python312\\Lib\\json\\__init__.py')).toBe('standard-library');
    expect(classifyFrame('/srv/app/main.py')).toBe('user');
    expect(classifyFrame('<frozen importlib._bootstrap>')).toBe('standard-library');
  });

  it('rejects oversized input before constructing segments', () => {
    const limits = { ...DEFAULT_LIMITS, maxCharacters: 40 };
    const result = parsePythonTraceback('Traceback (most recent call last):\nValueError: x', limits);

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('INPUT_TOO_LARGE');
    expect(result.error?.limit).toBe(40);
    expect(result.segments).toEqual([]);
  });

  it('enforces segment and frame limits', () => {
    const segmentInput = Array.from({ length: 3 }, () => `Traceback (most recent call last):\nValueError: x`).join('\n');
    const segments = parsePythonTraceback(segmentInput, { ...DEFAULT_LIMITS, maxSegments: 2 });
    expect(segments.error?.code).toBe('TOO_MANY_SEGMENTS');

    const frameInput = `Traceback (most recent call last):\n${Array.from({ length: 3 }, (_, index) => `  File "/app/f${index}.py", line ${index + 1}, in f\n    f()`).join('\n')}\nValueError: x`;
    const frames = parsePythonTraceback(frameInput, { ...DEFAULT_LIMITS, maxFrames: 2 });
    expect(frames.ok).toBe(false);
    expect(frames.error?.code).toBe('TOO_MANY_FRAMES');
    expect(frames.error?.limit).toBe(2);
  });

  it('caps warning retention while retaining the total count', () => {
    const input = Array.from({ length: 150 }, (_, index) => `ordinary noise ${index}`).join('\n');
    const result = parsePythonTraceback(input, { ...DEFAULT_LIMITS });

    expect(result.ok).toBe(false);
    expect(result.warningCount).toBe(150);
    expect(result.warnings.length).toBeLessThanOrEqual(100);
  });
});
