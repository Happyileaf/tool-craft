import { describe, expect, it } from 'vitest';
import { parseGoPanic } from './parser';
import { buildCsvExport } from './exporters';
import { buildStackSignature } from './signature';

function requireResult(input: string) {
  const parsed = parseGoPanic(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.result;
}

describe('Go parser compatibility and edge cases', () => {
  it('parses CRLF input and keeps physical line numbers stable', () => {
    const result = requireResult(
      'panic: crlf\r\ngoroutine 1 [running]:\r\nmain.work()\r\n\tC:/src/main.go:12 +0x1\r\n',
    );
    expect(result.goroutines[0]?.frames[0]).toMatchObject({
      filePath: 'C:/src/main.go',
      lineNumber: 12,
      functionLine: 3,
      locationLine: 4,
    });
    expect(result.totalLines).toBe(5);
  });

  it('parses [originating from goroutine N] annotations without treating them as frames', () => {
    const result = requireResult(`fatal error: x
goroutine 8 [select]:
main.wait()
 /app/wait.go:4 +0x1
[originating from goroutine 3]:
`);
    const goroutine = result.goroutines[0];
    expect(goroutine?.originatingFrom?.goroutineId).toBe(3);
    expect(goroutine?.originatingFrom?.raw).toContain('originating from');
    expect(goroutine?.frames).toHaveLength(1);
    expect(result.unrecognizedCount).toBe(0);
  });

  it('supports created by entries without argument lists or creator ids', () => {
    const result = requireResult(`panic: x
goroutine 2 [chan receive]:
main.wait()
 /app/wait.go:4 +0x1
created by main.main
 /app/main.go:8 +0x2
`);
    expect(result.goroutines[0]?.createdBy).toMatchObject({
      functionName: 'main.main',
      arguments: null,
      goroutineId: null,
      lineNumber: 8,
    });
  });

  it('splits adjacent reports without exit markers or false ambiguous warnings', () => {
    const result = requireResult(`panic: one
goroutine 1 [running]:
main.one()
 /app/one.go:1 +0x1

fatal error: two
goroutine 2 [running]:
main.two()
 /app/two.go:2 +0x1
`);
    expect(result.reports).toHaveLength(2);
    expect(result.reports[0]?.exitLine).toBeNull();
    expect(result.reports[1]?.error?.message).toBe('two');
    expect(result.warnings.some((warning) => warning.code === 'ambiguous-boundary')).toBe(false);
  });

  it('warns about an interrupted function when another error starts a new segment', () => {
    const result = requireResult(`panic: one
goroutine 1 [running]:
main.one()
panic: nested
goroutine 2 [running]:
main.two()
 /app/two.go:2 +0x1
`);
    expect(result.warnings.some((warning) => warning.code === 'ambiguous-boundary')).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'truncated-stack')).toBe(true);
  });

  it('keeps dead goroutines with no frames out of truncation warnings', () => {
    const result = requireResult(`panic: x
goroutine 1 [running]:
main.run()
 /app/run.go:1 +0x1

goroutine 5 [dead]:
`);
    const dead = result.goroutines[1];
    expect(dead?.truncated).toBe(false);
    expect(dead?.frames).toEqual([]);
  });

  it('handles stack-unavailable annotations without claiming missing source locations', () => {
    const result = requireResult(`fatal error: x
goroutine 1 [running]:
goroutine running on other thread; stack unavailable
`);
    expect(result.goroutines[0]?.truncated).toBe(false);
    expect(result.unrecognizedCount).toBe(0);
  });

  it('recognizes method receivers and generic-like function symbols', () => {
    const result = requireResult(`panic: x
goroutine 1 [running]:
example.com/project/internal/store.(*Repository[go.shape.int]).Get(0xc000, {0x1, 0x2})
 /srv/store.go:44 +0x20
main.main()
 /srv/main.go:8 +0x1
`);
    expect(result.goroutines[0]?.frames[0]).toMatchObject({
      packagePath: 'example.com/project/internal/store',
      functionBase: '(*Repository[go.shape.int]).Get',
      lineNumber: 44,
    });
  });

  it('does not merge stacks whose functions differ only by arguments when normalization is off', () => {
    const first = requireResult(`panic: x
goroutine 1 [running]:
main.work(0x1)
 /app/main.go:10 +0x1
`).goroutines[0]!;
    const second = requireResult(`panic: x
goroutine 2 [running]:
main.work(0x2)
 /app/main.go:10 +0x1
`).goroutines[0]!;
    const options = {
      normalizePaths: true,
      normalizeArguments: false,
      normalizeLineNumbers: true,
    };
    expect(buildStackSignature(first, options)).not.toBe(
      buildStackSignature(second, options),
    );
  });

  it('includes source physical lines and warning diagnostics in CSV cells', () => {
    const result = requireResult(`panic: "quoted", value
goroutine 1 [running]:
main.work()
 /app/main.go:10 +0x1
`);
    const csv = buildCsvExport(result.goroutines, result);
    expect(csv).toContain('""quoted"", value');
    expect(csv).toContain('3');
    expect(csv).toContain('4');
    expect(csv).toContain('header_input_line');
  });

  it('flags oversized input and preserves a stable partial parse', () => {
    const huge = `panic: x\ngoroutine 1 [running]:\nmain.work()\n /app/main.go:1 +0x1\n${'x'.repeat(2_000_100)}`;
    const result = requireResult(huge);
    expect(result.inputTruncated).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'input-limit')).toBe(true);
    expect(result.goroutines[0]?.frames).toHaveLength(1);
  });
});
