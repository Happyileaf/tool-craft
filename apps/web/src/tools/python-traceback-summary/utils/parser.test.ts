import { describe, expect, it } from 'vitest';
import { SAMPLE_TRACEBACK } from '../sample';
import { exceptionsToJson, exceptionsToMarkdown } from './exporters';
import { filterExceptions, parsePythonTraceback } from './parser';

function parseOk(input: string) {
  const parsed = parsePythonTraceback(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.result;
}

describe('parsePythonTraceback', () => {
  it('parses a single frame, source line and final exception', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "/app/main.py", line 12, in main
    value = 1 / 0
ZeroDivisionError: division by zero`);

    expect(result.exceptions).toHaveLength(1);
    const exception = result.exceptions[0]!;
    expect(exception.type).toBe('ZeroDivisionError');
    expect(exception.message).toBe('division by zero');
    expect(exception.relation).toBe('root');
    expect(exception.frames).toHaveLength(1);
    expect(exception.frames[0]).toMatchObject({
      filePath: '/app/main.py',
      lineNumber: 12,
      functionName: 'main',
      sourceLine: '    value = 1 / 0',
    });
  });

  it('keeps multiple frames in call order and supports frames without function names', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "/app/a.py", line 10, in outer
    call_b()
  File "/app/b.py", line 20, in inner
    raise RuntimeError("boom")
  File "/app/c.py", line 30
RuntimeError: boom`);

    const frames = result.exceptions[0]!.frames;
    expect(frames.map((frame) => frame.lineNumber)).toEqual([10, 20, 30]);
    expect(frames.map((frame) => frame.functionName)).toEqual(['outer', 'inner', null]);
    expect(frames[1]?.sourceLine).toBe('    raise RuntimeError("boom")');
  });

  it('links a context exception with During handling of the above exception', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "a.py", line 1, in a
    raise KeyError("missing")
KeyError: 'missing'

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "a.py", line 3, in a
    raise RuntimeError("failed")
RuntimeError: failed`);

    expect(result.exceptions.map((item) => item.relation)).toEqual(['root', 'context']);
    expect(result.exceptions[1]?.frames[0]?.lineNumber).toBe(3);
  });

  it('links a direct cause with The above exception was the direct cause', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "a.py", line 1, in a
    raise ValueError("bad")
ValueError: bad

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "a.py", line 2, in a
    raise WrapperError("wrapped") from exc
WrapperError: wrapped`);

    expect(result.exceptions.map((item) => item.relation)).toEqual(['root', 'cause']);
  });

  it('covers SyntaxError File line, explicit column, source and caret', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "/app/syntax.py", line 3, column 7, in <module>
    if True print("no")
            ^
SyntaxError: invalid syntax`);

    const frame = result.exceptions[0]?.frames[0];
    expect(frame?.lineNumber).toBe(3);
    expect(frame?.columnNumber).toBe(7);
    expect(frame?.functionName).toBe('<module>');
    expect(frame?.sourceLine).toContain('if True print');
    expect(frame?.caret).toContain('^');
  });

  it('derives a SyntaxError column from the caret when column is absent', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "syntax.py", line 1, in <module>
    x = 
        ^
SyntaxError: invalid syntax`);

    expect(result.exceptions[0]?.frames[0]?.columnNumber).not.toBeNull();
    expect(result.exceptions[0]?.frames[0]?.caret).toContain('^');
  });

  it('preserves multiline exception messages and their indentation', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "forms.py", line 8, in validate
    raise ValidationError("invalid")
ValidationError: fields failed
  name: required
  items.0: must be positive`);

    expect(result.exceptions[0]?.message).toBe('fields failed\n  name: required\n  items.0: must be positive');
  });

  it('handles indented traceback text from logs without losing frame indentation', () => {
    const result = parseOk(`    Traceback (most recent call last):
      File "/app/indented.py", line 4, in run
          do_work()
    ValueError: bad`);

    expect(result.exceptions[0]?.type).toBe('ValueError');
    expect(result.exceptions[0]?.frames[0]?.sourceLine).toBe('          do_work()');
  });

  it('warns about unrelated logs but preserves parseable content', () => {
    const result = parseOk(`2026-12-19 10:00:00 INFO starting
not part of Python output
Traceback (most recent call last):
  File "a.py", line 2, in f
    raise TypeError("x")
TypeError: x
2026-12-19 10:00:01 ERROR stopped`);

    expect(result.exceptions).toHaveLength(1);
    expect(result.exceptions[0]?.type).toBe('TypeError');
    expect(result.unrecognizedCount).toBeGreaterThanOrEqual(2);
    expect(result.unrecognized.some((item) => item.text.includes('not part'))).toBe(true);
  });

  it('returns explicit errors for empty input and input without a traceback', () => {
    expect(parsePythonTraceback('  \n\t')).toMatchObject({ ok: false, code: 'empty-input' });
    expect(parsePythonTraceback('INFO everything is fine\nERROR still fine')).toMatchObject({
      ok: false,
      code: 'no-traceback',
    });
  });

  it('shows a no-traceback error for a malformed header without an exception', () => {
    expect(parsePythonTraceback('Traceback (most recent call last):\n  File "a.py", line 1, in f')).toMatchObject({
      ok: false,
      code: 'no-traceback',
    });
  });

  it('treats exception groups as best-effort text groups instead of an AST', () => {
    const result = parseOk(`Traceback (most recent call last):
  File "group.py", line 5, in main
    raise ExceptionGroup("jobs", errors)
ExceptionGroup: jobs (2 sub-exceptions)
+-+---------------- 1 ----------------
  | Traceback (most recent call last):
  |   File "job.py", line 9, in run
  |     raise ValueError("bad")
  | ValueError: bad
  +---------------- 2 ----------------`);

    expect(result.groupDetected).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'group-best-effort')).toBe(true);
    expect(result.exceptions.length).toBeGreaterThanOrEqual(2);
    expect(result.exceptions.at(-1)?.groupDepth).toBeGreaterThanOrEqual(1);
  });

  it('searches exception content and optionally keeps only exceptions with frames', () => {
    const result = parseOk(SAMPLE_TRACEBACK);
    const onlyPayment = filterExceptions(result.exceptions, 'payments.py', false);
    expect(onlyPayment).toHaveLength(1);
    expect(onlyPayment[0]?.type).toBe('ConnectionError');

    const noFrames = { ...result.exceptions[1]!, frames: [] };
    expect(filterExceptions([noFrames], '', true)).toHaveLength(0);
  });

  it('parses the bundled realistic sample with both chain kinds and trailing logs', () => {
    const result = parseOk(SAMPLE_TRACEBACK);
    expect(result.exceptions.map((exception) => exception.type)).toEqual([
      'ConnectionError',
      'PaymentError',
      'OrderSyncError',
    ]);
    expect(result.exceptions.map((exception) => exception.relation)).toEqual([
      'root',
      'context',
      'cause',
    ]);
    expect(result.exceptions.reduce((total, exception) => total + exception.frames.length, 0)).toBe(7);
    expect(result.exceptions.at(-1)?.message).toContain('retryable=true');
    expect(result.exceptions.at(-1)?.message).not.toContain('worker stopped');
    expect(result.unrecognizedCount).toBe(2);
  });

  it('exports filtered JSON and Markdown with chain and frame details', () => {
    const result = parseOk(SAMPLE_TRACEBACK);
    const selected = filterExceptions(result.exceptions, 'OrderSyncError', false);
    const json = exceptionsToJson(selected, result, { query: 'OrderSyncError', onlyWithFrames: false });
    const markdown = exceptionsToMarkdown(selected, { query: 'OrderSyncError', onlyWithFrames: false });
    const parsed = JSON.parse(json) as { exceptions: Array<{ type: string }> };

    expect(parsed.exceptions).toHaveLength(1);
    expect(parsed.exceptions[0]?.type).toBe('OrderSyncError');
    expect(markdown).toContain('OrderSyncError');
    expect(markdown).toContain('sync.py:112');
    expect(markdown).toContain('```python');
  });
});
