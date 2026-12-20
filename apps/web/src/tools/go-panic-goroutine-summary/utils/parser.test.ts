import { describe, expect, it } from 'vitest';
import { SAMPLE_INPUT } from '../constants';
import {
  buildCsvExport,
  buildJsonExport,
} from './exporters';
import { parseGoPanic } from './parser';
import {
  buildStackSignature,
  filterGoroutines,
  getBusinessTopFunction,
  getTopFunction,
  groupStacks,
} from './signature';
import type { GoroutineFilters, ParseResult, SignatureOptions } from './types';

const ALL_FILTERS: GoroutineFilters = {
  query: '',
  status: 'all',
  crashOnly: false,
};

const NORMALIZED: SignatureOptions = {
  normalizePaths: true,
  normalizeArguments: true,
  normalizeLineNumbers: true,
};

function validResult(input: string): ParseResult {
  const parsed = parseGoPanic(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.result;
}

const PANIC = `panic: boom
goroutine 1 [running]:
main.work({0x1, 0x2})
	/srv/app/main.go:10 +0x20
main.main()
	/srv/app/main.go:20 +0x30

goroutine 2 [chan receive, 5 minutes]:
main.wait()
	/srv/app/wait.go:8 +0x10
created by main.main
	/srv/app/main.go:19 +0x25
`;

describe('parseGoPanic', () => {
  it('parses the shared sample with panic, fatal error and multiple reports', () => {
    const result = validResult(SAMPLE_INPUT);
    expect(result.reports).toHaveLength(2);
    expect(result.reports.map((report) => report.error?.kind)).toEqual([
      'panic',
      'fatal error',
    ]);
    expect(result.reports[0]?.error?.message).toContain('nil pointer');
    expect(result.reports[1]?.error?.message).toBe('concurrent map writes');
    expect(result.stats.totalGoroutines).toBe(5);
    expect(result.reports[0]?.crashGoroutineId).toBe(18);
    expect(result.reports[1]?.crashGoroutineId).toBe(7);
  });

  it('extracts function, package, physical and source locations', () => {
    const result = validResult(PANIC);
    const frame = result.goroutines[0]?.frames[0];
    expect(frame).toMatchObject({
      functionName: 'main.work',
      functionBase: 'work',
      packagePath: 'main',
      arguments: '{0x1, 0x2}',
      filePath: '/srv/app/main.go',
      lineNumber: 10,
      byteOffset: 0x20,
      functionLine: 3,
      locationLine: 4,
      startLine: 3,
      endLine: 4,
    });
    expect(result.goroutines[0]?.frames[1]?.functionBase).toBe('main');
  });

  it('counts goroutine statuses while preserving detail', () => {
    const result = validResult(PANIC);
    expect(result.stateCounts).toEqual({ running: 1, 'chan receive': 1 });
    expect(result.stats.stateCounts).toEqual(result.stateCounts);
    expect(result.goroutines[1]?.statusDetail).toBe(', 5 minutes');
    expect(result.stats.totalFrames).toBe(3);
  });

  it('parses created by metadata and creator source location', () => {
    const result = validResult(SAMPLE_INPUT);
    const created = result.goroutines.find(
      (goroutine) => goroutine.createdBy?.goroutineId === 1,
    )?.createdBy;
    expect(created).toMatchObject({
      functionName: 'main.startWorkers',
      filePath: '/srv/app/internal/worker/pool.go',
      lineNumber: 31,
      goroutineId: 1,
    });
    expect(result.stats.totalCreatedBy).toBe(2);
  });

  it('records additional frames elided and its source line', () => {
    const result = validResult(SAMPLE_INPUT);
    const goroutine = result.goroutines.find((item) => item.hasElisionMarker);
    expect(goroutine?.elisionLines).toHaveLength(1);
    expect(goroutine?.additionalFramesElided).toBeNull();
    expect(goroutine?.frames.at(-1)?.functionName).toBe(
      'net/http.(*conn).serve',
    );
    expect(result.stats.elidedGoroutines).toBe(1);
  });

  it('parses an explicit omitted-frame count and repeated markers', () => {
    const result = validResult(`fatal error: deadlock
goroutine 9 [running]:
main.a()
 /app/a.go:1 +0x1
...5 additional frames elided...
...additional frames elided...
`);
    const goroutine = result.goroutines[0];
    expect(goroutine?.additionalFramesElided).toBe(5);
    expect(goroutine?.elisionLines).toHaveLength(2);
  });

  it('handles runtime stack sections without inventing a goroutine id', () => {
    const result = validResult(`fatal error: unexpected signal
runtime stack:
runtime.throw({0x1, 0x2})
 /usr/local/go/src/runtime/panic.go:100 +0x2
goroutine 4 [running]:
main.work()
 /app/main.go:8 +0x1
`);
    expect(result.stats.totalRuntimeStacks).toBe(1);
    expect(result.goroutines[0]).toMatchObject({
      kind: 'runtime-stack',
      goroutineId: null,
      status: 'runtime stack',
    });
    expect(result.stats.totalGoroutines).toBe(1);
  });

  it('warns instead of guessing when no unique running crash goroutine exists', () => {
    const result = validResult(`fatal error: all goroutines are asleep - deadlock!
goroutine 1 [chan receive]:
main.main()
 /app/main.go:9 +0x1
`);
    expect(result.reports[0]?.crashGoroutineKey).toBeNull();
    expect(result.goroutines[0]?.isCrashing).toBe(false);
    expect(result.warnings.some((warning) => warning.code === 'crash-uncertain')).toBe(true);
  });

  it('marks a missing location as truncated', () => {
    const result = validResult(`panic: cut
goroutine 1 [running]:
main.work()
`);
    expect(result.goroutines[0]?.truncated).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'truncated-stack')).toBe(true);
  });

  it('reports empty and completely unrelated input as failures with details', () => {
    const empty = parseGoPanic('  \n');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe('empty-input');

    const mixed = parseGoPanic('2026-12-20 INFO only business logs\nhello');
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) {
      expect(mixed.code).toBe('no-go-crash-stack');
      expect(mixed.result.unrecognizedCount).toBe(2);
      expect(mixed.result.warnings.some((warning) => warning.code === 'mixed-log')).toBe(true);
      expect(mixed.result.warnings.some((warning) => warning.code === 'unrecognized-line')).toBe(true);
    }
  });

  it('keeps unrecognized physical lines and warns for a mixed log around a valid stack', () => {
    const result = validResult(`2026-12-20T10:00:00 INFO starting
${PANIC}
plain trailing noise
`);
    expect(result.unrecognized.map((item) => item.text)).toContain(
      'plain trailing noise',
    );
    expect(result.unrecognized[0]?.line).toBe(1);
    expect(result.warnings.some((warning) => warning.code === 'mixed-log')).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'unrecognized-line')).toBe(true);
  });

  it('warns for missing error headers and malformed goroutine headers', () => {
    const dump = validResult(`goroutine 3 [IO wait]:
net.(*pollDesc).wait()
 /usr/local/go/src/net/fd_poll_runtime.go:84 +0x1
`);
    expect(dump.warnings.some((warning) => warning.code === 'missing-error-header')).toBe(true);

    const malformed = parseGoPanic(`panic: x
goroutine broken running
main.work()
 /app/main.go:2 +0x1
`);
    expect(malformed.ok).toBe(false);
    expect(malformed.result.warnings.some((warning) => warning.code === 'invalid-goroutine-header')).toBe(true);
  });

  it('is stable for repeated parsing and does not retain report helper sets', () => {
    const first = parseGoPanic(SAMPLE_INPUT);
    const second = parseGoPanic(SAMPLE_INPUT);
    expect(first).toEqual(second);
    expect(buildJsonExport(validResult(PANIC))).toBe(
      buildJsonExport(validResult(PANIC)),
    );
    expect(Object.hasOwn(validResult(PANIC).reports[0] ?? {}, 'seenGoroutineIds')).toBe(false);
  });
});

describe('stack signatures, filtering and grouping', () => {
  it('distinguishes the first runtime frame from the first non-standard frame', () => {
    const result = validResult(PANIC);
    const goroutine = result.goroutines[0];
    expect(goroutine).toBeDefined();
    if (!goroutine) return;
    expect(getTopFunction(goroutine)).toBe('main.work');
    expect(getBusinessTopFunction(goroutine)).toBe('main.work');

    const withRuntime = validResult(`panic: x
goroutine 1 [running]:
runtime.throw({0x1, 0x1})
 /usr/local/go/src/runtime/panic.go:10 +0x1
net/http.(*Server).Serve(0x1)
 /usr/local/go/src/net/http/server.go:20 +0x1
example.com/app/api.Handle(0x1)
 /srv/app/api.go:30 +0x1
`).goroutines[0];
    expect(getTopFunction(withRuntime!)).toBe('runtime.throw');
    expect(getBusinessTopFunction(withRuntime!)).toBe('example.com/app/api.Handle');
  });

  it('normalizes paths, arguments and line numbers independently', () => {
    const first = validResult(PANIC).goroutines[0]!;
    const second = validResult(PANIC.replace('/srv/app/main.go:10', '/other/checkout/main.go:99')).goroutines[0]!;
    expect(buildStackSignature(first, NORMALIZED)).toBe(
      buildStackSignature(second, NORMALIZED),
    );

    const keepLines = { ...NORMALIZED, normalizeLineNumbers: false };
    expect(buildStackSignature(first, keepLines)).not.toBe(
      buildStackSignature(second, keepLines),
    );
    const keepArgs = { ...NORMALIZED, normalizeArguments: false };
    expect(buildStackSignature(first, keepArgs)).toContain('{0x1, 0x2}');
    expect(buildStackSignature(first, NORMALIZED)).toContain('main.work(...)');
    const keepPaths = { ...NORMALIZED, normalizePaths: false };
    expect(buildStackSignature(first, keepPaths)).toContain('/srv/app/main.go');
  });

  it('groups identical stacks by error and status with deterministic ordering', () => {
    const input = `panic: same
goroutine 1 [chan receive]:
main.wait()
 /app/wait.go:1 +0x1

goroutine 2 [chan receive]:
main.wait()
 /different/wait.go:88 +0x9

goroutine 3 [running]:
main.run()
 /app/run.go:2 +0x1
`;
    const result = validResult(input);
    const groups = groupStacks(result.goroutines, NORMALIZED);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.count).toBe(2);
    expect(groups[0]?.goroutineKeys).toHaveLength(2);
    expect(groups[0]?.topFunction).toBe('main.wait');
    expect(groups[1]?.status).toBe('running');
  });

  it('filters by text, exact status and crashing state', () => {
    const result = validResult(SAMPLE_INPUT);
    expect(filterGoroutines(result.goroutines, ALL_FILTERS)).toHaveLength(5);
    expect(
      filterGoroutines(result.goroutines, { ...ALL_FILTERS, query: 'consumer.go' }),
    ).toHaveLength(1);
    expect(
      filterGoroutines(result.goroutines, { ...ALL_FILTERS, status: 'running' }),
    ).toHaveLength(2);
    expect(
      filterGoroutines(result.goroutines, { ...ALL_FILTERS, crashOnly: true }).map(
        (item) => item.goroutineId,
      ),
    ).toEqual([18, 7]);
    expect(
      filterGoroutines(result.goroutines, { ...ALL_FILTERS, query: 'no-match' }),
    ).toEqual([]);
  });
});

describe('exports', () => {
  it('keeps full JSON independent of filtered goroutines and includes warnings', () => {
    const result = validResult(SAMPLE_INPUT);
    const filtered = filterGoroutines(result.goroutines, {
      ...ALL_FILTERS,
      query: 'worker.go',
    });
    const json = buildJsonExport(result);
    const parsed = JSON.parse(json) as {
      goroutines: unknown[];
      reports: unknown[];
      warnings: unknown[];
      stateCounts: Record<string, number>;
    };
    expect(parsed.goroutines).toHaveLength(result.goroutines.length);
    expect(parsed.reports).toHaveLength(2);
    expect(parsed.stateCounts.running).toBe(2);
    expect(json).toBe(buildJsonExport(result));
    expect(filtered.length).toBeGreaterThan(0);
  });

  it('exports exactly filtered goroutine frames to CSV with source lines and escaping', () => {
    const result = validResult(PANIC);
    const filtered = filterGoroutines(result.goroutines, {
      ...ALL_FILTERS,
      query: 'goroutine 2',
    });
    const csv = buildCsvExport(filtered, result);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('function_name');
    expect(lines[1]).toContain('main.wait');
    expect(lines[1]).toContain('/srv/app/wait.go');
    expect(lines[1]).toContain('8');
    expect(lines[1]).toContain('created by main.main');
    expect(buildCsvExport(filtered, result)).toBe(csv);
  });

  it('emits one empty-frame row and neutralizes spreadsheet formulas', () => {
    const result = validResult(`panic: =cmd
goroutine 1 [select]:
`);
    const csv = buildCsvExport(result.goroutines, result);
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).toContain("'=cmd");
    expect(csv).toContain('没有可读取的栈帧');
  });

  it('keeps CSV row count aligned with displayed frames plus empty stacks', () => {
    const result = validResult(SAMPLE_INPUT);
    const filtered = filterGoroutines(result.goroutines, ALL_FILTERS);
    const expectedRows = filtered.reduce(
      (sum, goroutine) => sum + Math.max(1, goroutine.frames.length),
      0,
    );
    const csv = buildCsvExport(filtered, result);
    expect(csv.replace(/^\uFEFF/, '').split('\r\n')).toHaveLength(expectedRows + 1);
  });
});
