import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAMPLE_INPUT,
  SAMPLE_JCMD_PRINT,
  SAMPLE_JSTACK_DUMP,
} from '../constants';
import { buildCsvExport, buildJsonExport } from './exporters';
import { filterThreads, parseJstackThreadDump } from './parser';
import type { ThreadFilters, ThreadState } from './types';

function threadHeader(
  name: string,
  options: { daemon?: boolean; nid?: string; tid?: string } = {},
): string {
  const daemon = options.daemon === false ? '' : ' daemon';
  return `"${name}" #1${daemon} prio=5 os_prio=0 cpu=1.00ms elapsed=2.00s tid=${
    options.tid ?? '0x00007f0000000000'
  } nid=${options.nid ?? '0x1a01'} waiting on condition  [0x00007f0000000000]`;
}

function stateThread(
  name: string,
  state: ThreadState,
  detail = '',
): string {
  const stateLine =
    state === 'UNKNOWN'
      ? '   java.lang.Thread.State: MYSTERY_STATE (detail)'
      : `   java.lang.Thread.State: ${state}${detail ? ` (${detail})` : ''}`;
  return [
    threadHeader(name),
    stateLine,
    '        at com.example.Worker.run(Worker.java:10)',
    '',
  ].join('\n');
}

const allFilters: ThreadFilters = {
  query: '',
  state: 'all',
  lock: 'all',
};

describe('parseJstackThreadDump', () => {
  it('returns a stable empty result for empty, whitespace, and BOM-only input', () => {
    for (const input of ['', '   \n\t\r\n', '\uFEFF\n  ']) {
      const result = parseJstackThreadDump(input);
      expect(result.isEmpty).toBe(true);
      expect(result.hasThreads).toBe(false);
      expect(result.threads).toEqual([]);
      expect(result.stats.totalThreads).toBe(0);
      expect(result.warnings).toEqual([]);
    }
  });

  it('ignores non-thread preamble, garbage, and malformed quotes without throwing', () => {
    const input = [
      '2026-12-19 10:00:00',
      'Full thread dump OpenJDK 64-Bit Server VM:',
      'WARNING: something odd',
      '"not a real thread header',
      '        at not.attached.Anything.run(Anything.java:1)',
      'Heap',
      ' garbage { [0x123] }',
    ].join('\n');

    const result = parseJstackThreadDump(input);
    expect(result.isEmpty).toBe(false);
    expect(result.hasThreads).toBe(false);
    expect(result.threads).toHaveLength(0);
    expect(result.preamble).toContain('Full thread dump OpenJDK 64-Bit Server VM:');
    expect(result.format).toBe('jstack');
  });

  it('parses jstack preamble, quoted name, daemon, priorities, ids, state, and frames', () => {
    const input = [
      '2026-12-19 10:15:32',
      'Full thread dump OpenJDK 64-Bit Server VM (21.0.5):',
      '',
      threadHeader('http-nio-8080-exec-12', {
        nid: '0x1a2b',
        tid: '0x00007f8bdc021800',
      }),
      '   java.lang.Thread.State: BLOCKED (on object monitor)',
      '        at com.example.StockService.reserve(StockService.java:87)',
      '        at com.example.OrderController.create(OrderController.java:64)',
      '',
    ].join('\n');

    const result = parseJstackThreadDump(input);
    expect(result.format).toBe('jstack');
    expect(result.hasThreads).toBe(true);
    expect(result.threads).toHaveLength(1);
    const thread = result.threads[0]!;
    expect(thread.name).toBe('http-nio-8080-exec-12');
    expect(thread.daemon).toBe(true);
    expect(thread.priority).toBe(5);
    expect(thread.osPriority).toBe(0);
    expect(thread.tid).toBe('0x00007f8bdc021800');
    expect(thread.nid).toBe('0x1a2b');
    expect(thread.state).toBe('BLOCKED');
    expect(thread.stateDetail).toBe('on object monitor');
    expect(thread.frames.map((frame) => frame.text)).toEqual([
      'at com.example.StockService.reserve(StockService.java:87)',
      'at com.example.OrderController.create(OrderController.java:64)',
    ]);
    expect(thread.startLine).toBe(4);
    expect(result.stats.stateCounts.BLOCKED).toBe(1);
    expect(result.stats.daemonThreads).toBe(1);
    expect(result.stats.totalFrames).toBe(2);
  });

  it('supports spaces and quote characters inside a thread name', () => {
    const header =
      '"worker "east" region" #42 prio=5 os_prio=0 tid=0xabc nid=0xdef runnable';
    const result = parseJstackThreadDump(
      `${header}\n   java.lang.Thread.State: RUNNABLE\n`,
    );

    expect(result.threads[0]?.name).toBe('worker "east" region');
    expect(result.threads[0]?.nid).toBe('0xdef');
    expect(result.threads[0]?.state).toBe('RUNNABLE');
  });

  it('counts all Java states and maps unknown state tokens safely', () => {
    const input = [
      stateThread('new', 'NEW'),
      stateThread('runnable', 'RUNNABLE'),
      stateThread('blocked', 'BLOCKED', 'on object monitor'),
      stateThread('waiting', 'WAITING', 'parking'),
      stateThread('timed', 'TIMED_WAITING', 'sleeping'),
      stateThread('terminated', 'TERMINATED'),
      stateThread('mystery', 'UNKNOWN'),
    ].join('\n');

    const result = parseJstackThreadDump(input);
    expect(result.stats.totalThreads).toBe(7);
    expect(result.stats.stateCounts).toMatchObject({
      NEW: 1,
      RUNNABLE: 1,
      BLOCKED: 1,
      WAITING: 1,
      TIMED_WAITING: 1,
      TERMINATED: 1,
      UNKNOWN: 1,
    });
    expect(result.threads[6]?.stateDetail).toBe('detail');
  });

  it('parses waiting, parking, waiting-on, and locked objects and attaches them to frames', () => {
    const input = [
      threadHeader('lock-worker'),
      '   java.lang.Thread.State: WAITING (parking)',
      '        at com.example.Service.wait(Service.java:20)',
      '        - waiting to lock <0x00000000d6c4a010> (a com.example.StockLock)',
      '        - parking to wait for  <0x00000000d6c4a100> (a java.util.concurrent.locks.AbstractQueuedSynchronizer$ConditionObject)',
      '        - waiting on <0x00000000d6c4a300> (a java.lang.ref.ReferenceQueue$Lock)',
      '        - locked <0x00000000d6c4a028> (a com.example.OrderRequest)',
      '',
    ].join('\n');

    const thread = parseJstackThreadDump(input).threads[0]!;
    expect(thread.locks.map((lock) => lock.action)).toEqual([
      'waiting_to_lock',
      'parking_to_wait_for',
      'waiting_on',
      'locked',
    ]);
    expect(thread.locks[0]).toMatchObject({
      objectId: '0x00000000d6c4a010',
      objectClass: 'com.example.StockLock',
      line: 4,
    });
    expect(thread.locks[1]?.objectClass).toContain('AbstractQueuedSynchronizer');
    expect(thread.locks[3]?.action).toBe('locked');
    expect(thread.frames).toHaveLength(1);
    expect(thread.frames[0]?.locks).toHaveLength(4);
  });

  it('recognizes jcmd Thread.print preamble and native VM thread headers', () => {
    const input = [
      '14321:',
      '2026-12-19T10:16:02.412+0800',
      'Full thread dump OpenJDK 64-Bit Server VM (17.0.13):',
      '',
      SAMPLE_JCMD_PRINT.split('\n').slice(3).join('\n').trim(),
      '',
      '"VM Thread" os_prio=0 cpu=24.88ms elapsed=42.18s tid=0x123 nid=0x1a08 runnable',
      '',
    ].join('\n');

    const result = parseJstackThreadDump(input);
    expect(result.format).toBe('jcmd');
    expect(result.threads.map((thread) => thread.name)).toContain('pool-2-thread-1');
    expect(result.threads.map((thread) => thread.name)).toContain('pool-2-thread-2');
    expect(result.threads.find((thread) => thread.name === 'VM Thread')).toMatchObject({
      state: 'UNKNOWN',
      daemon: false,
      osPriority: 0,
      tid: '0x123',
      nid: '0x1a08',
    });
  });

  it('keeps partial data from a truncated final thread and ignores trailing deadlock repetition', () => {
    const truncated = [
      threadHeader('cut-off'),
      '   java.lang.Thread.State: RUNNABLE',
      '        at com.example.First.run(First.java:1)',
      '        at com.example.Second.run(Second.java:',
    ].join('\n');
    const partial = parseJstackThreadDump(truncated);
    expect(partial.threads[0]?.frames).toHaveLength(2);

    const deadlockDump = [
      stateThread('one', 'BLOCKED'),
      'Found one Java-level deadlock:',
      '=============================',
      '"one":',
      '  waiting to lock monitor 0x00007f0000000000 (object 0x123, a java.lang.Object),',
      '  which is held by "two"',
      '',
      'Found 1 deadlock.',
    ].join('\n');
    const withoutRepetition = parseJstackThreadDump(deadlockDump);
    expect(withoutRepetition.threads).toHaveLength(1);
    expect(withoutRepetition.stats.lockReferences).toBe(0);
  });

  it('enforces input, thread, frame, and preamble limits with warnings', () => {
    const longPreamble = Array.from({ length: 8 }, (_, i) => `preamble-${i}`);
    const manyThreads = Array.from({ length: 3 }, (_, i) =>
      stateThread(`thread-${i}`, 'RUNNABLE'),
    ).join('\n');
    const result = parseJstackThreadDump([...longPreamble, manyThreads].join('\n'), {
      maxPreambleLines: 2,
      maxThreads: 1,
      maxFramesPerThread: 1,
      maxInputChars: 100_000,
    });

    expect(result.threads).toHaveLength(1);
    expect(result.preamble).toHaveLength(2);
    expect(result.warnings.some((warning) => warning.code === 'thread-limit')).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'preamble-limit')).toBe(true);

    const frameInput = [
      threadHeader('frames'),
      '   java.lang.Thread.State: RUNNABLE',
      '        at com.example.One.run(One.java:1)',
      '        at com.example.Two.run(Two.java:2)',
      '        - locked <0x123> (a java.lang.Object)',
    ].join('\n');
    const frameLimited = parseJstackThreadDump(frameInput, {
      maxFramesPerThread: 1,
    });
    expect(frameLimited.threads[0]?.frames).toHaveLength(1);
    expect(frameLimited.threads[0]?.truncated).toBe(true);
    expect(frameLimited.threads[0]?.locks).toHaveLength(1);
    expect(frameLimited.warnings.some((warning) => warning.code === 'frame-limit')).toBe(true);

    const inputLimited = parseJstackThreadDump(DEFAULT_SAMPLE_INPUT, {
      maxInputChars: 220,
    });
    expect(inputLimited.warnings.some((warning) => warning.code === 'input-limit')).toBe(true);
    expect(inputLimited.threads.length).toBeLessThan(8);
  });

  it('filters by state, searchable stack or object text, and lock presence', () => {
    const input = [
      stateThread('running-worker', 'RUNNABLE'),
      [
        threadHeader('blocked-worker'),
        '   java.lang.Thread.State: BLOCKED (on object monitor)',
        '        at com.example.StockService.reserve(StockService.java:87)',
        '        - waiting to lock <0xabc> (a com.example.StockLock)',
      ].join('\n'),
      [
        threadHeader('holder'),
        '   java.lang.Thread.State: RUNNABLE',
        '        at com.example.Holder.run(Holder.java:9)',
        '        - locked <0xdef> (a com.example.OrderRequest)',
      ].join('\n'),
    ].join('\n');
    const result = parseJstackThreadDump(input);

    expect(
      filterThreads(result.threads, { ...allFilters, state: 'BLOCKED' }).map(
        (thread) => thread.name,
      ),
    ).toEqual(['blocked-worker']);
    expect(
      filterThreads(result.threads, { ...allFilters, query: 'stocklock' }).map(
        (thread) => thread.name,
      ),
    ).toEqual(['blocked-worker']);
    expect(
      filterThreads(result.threads, { ...allFilters, query: '0xdef' }).map(
        (thread) => thread.name,
      ),
    ).toEqual(['holder']);
    expect(filterThreads(result.threads, { ...allFilters, lock: 'with-locks' })).toHaveLength(2);
    expect(
      filterThreads(result.threads, { ...allFilters, lock: 'blocked-on-lock' }).map(
        (thread) => thread.name,
      ),
    ).toEqual(['blocked-worker']);
    expect(
      filterThreads(result.threads, { ...allFilters, query: 'not-present' }),
    ).toEqual([]);
  });

  it('exports filtered JSON and formula-safe CSV with BOM', () => {
    const input = stateThread('=HYPERLINK("bad")', 'RUNNABLE');
    const result = parseJstackThreadDump(input);
    const json = buildJsonExport(result, result.threads);
    const parsed = JSON.parse(json) as {
      schema: string;
      summary: { exportedThreads: number };
      threads: Array<{ name: string }>;
    };
    expect(parsed.schema).toBe('jstack-thread-summary/v1');
    expect(parsed.summary.exportedThreads).toBe(1);
    expect(parsed.threads[0]?.name).toBe('=HYPERLINK("bad")');

    const csv = buildCsvExport(result.threads);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("\"'=HYPERLINK(\"\"bad\"\")\"");
    expect(csv.split('\r\n')).toHaveLength(2);
  });

  it('parses the bundled realistic samples', () => {
    const jstack = parseJstackThreadDump(SAMPLE_JSTACK_DUMP);
    expect(jstack.hasThreads).toBe(true);
    expect(jstack.threads.length).toBeGreaterThanOrEqual(8);
    expect(jstack.stats.stateCounts.BLOCKED).toBeGreaterThanOrEqual(1);
    expect(jstack.stats.stateCounts.WAITING).toBeGreaterThanOrEqual(1);
    expect(jstack.stats.lockReferences).toBeGreaterThanOrEqual(5);
    expect(jstack.warnings).toEqual([]);

    const jcmd = parseJstackThreadDump(SAMPLE_JCMD_PRINT);
    expect(jcmd.hasThreads).toBe(true);
    expect(jcmd.stats.totalThreads).toBe(2);
    expect(jcmd.format).toBe('jcmd');
  });
});
