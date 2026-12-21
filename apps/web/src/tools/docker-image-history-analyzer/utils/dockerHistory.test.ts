import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import { analysisToJson, escapeCsvCell, recordsToCsv } from './exporters';
import {
  classifyCreatedBy,
  filterAndSortRecords,
  formatBytes,
  getSizeRankMap,
  parseDockerHistory,
  parseSize,
  summarizeHistory,
  type HistoryRecord,
} from './dockerHistory';

function jsonLine(value: Record<string, unknown>): string {
  return JSON.stringify(value);
}

function parseObjects(values: Array<Record<string, unknown>>) {
  return parseDockerHistory(values.map(jsonLine).join('\n'));
}

function record(overrides: Partial<HistoryRecord> & Pick<HistoryRecord, 'key'>): HistoryRecord {
  return {
    line: 1,
    arrayIndex: null,
    createdBy: 'RUN echo ok',
    id: overrides.key,
    createdAt: '',
    created: '',
    comment: '',
    tags: [],
    sizeRaw: '1MB',
    sizeBytes: 1_000_000,
    sizeError: null,
    category: 'run',
    raw: {},
    ...overrides,
  };
}

describe('parseSize / formatBytes', () => {
  it.each([
    ['0B', 0],
    ['512', 512],
    ['45.6kB', 45_600],
    ['1KB', 1000],
    ['1K', 1000],
    ['1.23MB', 1_230_000],
    ['1GB', 1_000_000_000],
    ['2TB', 2_000_000_000_000],
    ['2KiB', 2048],
    ['3MiB', 3 * 1024 ** 2],
    ['1GiB', 1024 ** 3],
    ['1TiB', 1024 ** 4],
    [' 5 mb ', 5_000_000],
    ['.5kB', 500],
  ])('parses %s with explicit decimal/binary policy', (input, expected) => {
    expect(parseSize(input)).toBe(expected);
  });

  it.each(['-1B', '1XB', 'abc', 'NaN B', 'InfinityMB', '1.2.3MB', '']) (
    'rejects invalid size %j',
    (input) => {
      expect(() => parseSize(input)).toThrow();
    },
  );

  it('formats decimal bytes and unknown values', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(45_600)).toBe('45.6 kB');
    expect(formatBytes(1_230_000)).toBe('1.23 MB');
    expect(formatBytes(null)).toBe('未知');
  });
});

describe('parseDockerHistory', () => {
  it('skips blank lines and reports malformed JSON at its original line number', () => {
    const input = [
      '',
      jsonLine({ CreatedBy: 'RUN ok', Size: '0B' }),
      '{broken json',
      '   ',
      jsonLine({ CreatedBy: '', Size: '1kB', ID: 'empty-command' }),
    ].join('\n') + '\n';
    const result = parseDockerHistory(input);

    expect(result.format).toBe('jsonl');
    expect(result.blankLines).toBe(2);
    expect(result.records).toHaveLength(2);
    expect(result.errorCount).toBe(1);
    expect(result.issues[0]?.line).toBe(3);
    expect(result.issues[0]?.raw).toBe('{broken json');
    expect(result.records[1]?.createdBy).toBe('');
    expect(result.records[1]?.sizeBytes).toBe(1000);
  });

  it('reports non-object JSON Lines without aborting other rows', () => {
    const result = parseObjects([{ CreatedBy: 'RUN ok', Size: '1B' }]);
    const withScalar = parseDockerHistory(`null\n${jsonLine({ Size: '2B' })}`);
    expect(result.records).toHaveLength(1);
    expect(withScalar.records).toHaveLength(1);
    expect(withScalar.errorCount).toBe(1);
    expect(withScalar.issues[0]?.message).toContain('JSON 对象');
  });

  it('accepts a pretty-printed JSON array and preserves array indexes', () => {
    const input = JSON.stringify(
      [
        { CreatedBy: 'RUN one', Size: '1MB', Tags: ['a:1'] },
        { CreatedBy: 'COPY . /app', Size: '2MiB', ID: 'id2' },
      ],
      null,
      2,
    );
    const result = parseDockerHistory(input);

    expect(result.format).toBe('array');
    expect(result.errorCount).toBe(0);
    expect(result.records.map((item) => item.arrayIndex)).toEqual([0, 1]);
    expect(result.records[1]?.sizeBytes).toBe(2 * 1024 ** 2);
    expect(result.records[0]?.tags).toEqual(['a:1']);
  });

  it('locates non-object array items and rejects malformed arrays', () => {
    const nonObject = parseDockerHistory('[1, {"Size":"1B"}]');
    expect(nonObject.records).toHaveLength(1);
    expect(nonObject.issues[0]?.arrayIndex).toBe(0);

    const malformed = parseDockerHistory('[\n {"Size":"1B"},\n]');
    expect(malformed.errorCount).toBeGreaterThan(0);
    expect(malformed.records).toHaveLength(0);
    expect(malformed.issues[0]?.message).toContain('JSON 数组解析失败');
  });

  it('treats empty input and an empty array as distinct valid states', () => {
    expect(parseDockerHistory(' \n ').format).toBe('empty');
    expect(parseDockerHistory('[]').records).toEqual([]);
    expect(parseDockerHistory('[]').errorCount).toBe(0);
  });

  it('warns per record for invalid Size but keeps the history row', () => {
    const result = parseObjects([
      { CreatedBy: 'RUN bad', Size: 'unknown' },
      { CreatedBy: 'RUN missing' },
      { CreatedBy: 'RUN numeric', Size: 123 },
    ]);

    expect(result.records).toHaveLength(3);
    expect(result.warningCount).toBe(2);
    expect(result.records[0]?.sizeBytes).toBeNull();
    expect(result.records[1]?.sizeBytes).toBeNull();
    expect(result.records[2]?.sizeBytes).toBeNull();
    expect(result.issues.map((issue) => issue.line)).toEqual([1, 3]);
  });

  it('parses the directly loadable sample without diagnostics', () => {
    const result = parseDockerHistory(DEFAULT_SAMPLE_INPUT);
    expect(result.records.length).toBeGreaterThanOrEqual(8);
    expect(result.issues).toEqual([]);
    expect(result.records.some((item) => item.createdBy.includes('CMD ["node"'))).toBe(true);
  });
});

describe('classifyCreatedBy', () => {
  it.each([
    ['FROM alpine:3.20', 'base'],
    ['ADD file:7d8f9c in / ', 'base'],
    ['RUN apt-get update', 'run'],
    ['/bin/sh -c npm ci', 'run'],
    ['COPY dist /app', 'copyAdd'],
    ['ADD archive.tar.gz /opt', 'copyAdd'],
    ['WORKDIR /app', 'workdir'],
    ['/bin/sh -c #(nop)  ENV NODE_ENV=production', 'env'],
    ['CMD ["node", "server.js"]', 'cmdEntrypoint'],
    ['#(nop) ENTRYPOINT ["/bin/app"]', 'cmdEntrypoint'],
    ['', 'other'],
    ['#(nop) LABEL version=1', 'other'],
  ] as const)('classifies %s as %s', (createdBy, expected) => {
    expect(classifyCreatedBy(createdBy)).toBe(expected);
  });
});

describe('summary, filtering and ranking', () => {
  const parsed = parseObjects([
    { CreatedBy: 'RUN big', Size: '100MB', ID: 'big' },
    { CreatedBy: 'COPY small /app', Size: '25MB', ID: 'small' },
    { CreatedBy: 'WORKDIR /app', Size: '0B', ID: 'zero' },
    { CreatedBy: 'RUN unknown', Size: 'bad', ID: 'unknown', Tags: ['nginx:1.27'] },
  ]);
  const records = parsed.records;

  it('computes counts, total, maximum and shares without treating unknown as zero', () => {
    const summary = summarizeHistory(records);
    expect(summary.recordCount).toBe(4);
    expect(summary.nonzeroCount).toBe(2);
    expect(summary.zeroCount).toBe(1);
    expect(summary.unknownSizeCount).toBe(1);
    expect(summary.totalBytes).toBe(125_000_000);
    expect(summary.maxRecord?.id).toBe('big');
    expect(summary.maxShare).toBe(0.8);
    expect(summary.categories.find((item) => item.category === 'run')?.sizeBytes).toBe(100_000_000);
    expect(summary.categories.find((item) => item.category === 'copyAdd')?.count).toBe(1);
  });

  it('returns global size ranks and places unknown sizes last', () => {
    const ranks = getSizeRankMap(records);
    expect(ranks.get('line-1')).toBe(1);
    expect(ranks.get('line-2')).toBe(2);
    expect(ranks.has('line-4')).toBe(false);

    const descending = filterAndSortRecords(records, { query: '', nonzeroOnly: false, sort: 'sizeDesc' });
    expect(descending.map((item) => item.id)).toEqual(['big', 'small', 'zero', 'unknown']);
    const ascending = filterAndSortRecords(records, { query: '', nonzeroOnly: false, sort: 'sizeAsc' });
    expect(ascending.map((item) => item.id)).toEqual(['zero', 'small', 'big', 'unknown']);
  });

  it('searches tags and excludes zero and unknown layers in nonzero-only mode', () => {
    expect(
      filterAndSortRecords(records, { query: 'NGINX', nonzeroOnly: false, sort: 'original' }).map(
        (item) => item.id,
      ),
    ).toEqual(['unknown']);
    expect(
      filterAndSortRecords(records, { query: '', nonzeroOnly: true, sort: 'original' }).map(
        (item) => item.id,
      ),
    ).toEqual(['big', 'small']);
  });

  it('sorts Docker CST timestamps chronologically', () => {
    const timeRecords = [
      record({ key: 'new', createdAt: '2026-12-18 10:00:00 +0800 CST' }),
      record({ key: 'old', createdAt: '2026-12-18 09:00:00 +0800 CST' }),
    ];
    expect(
      filterAndSortRecords(timeRecords, { query: '', nonzeroOnly: false, sort: 'createdAtDesc' }).map(
        (item) => item.key,
      ),
    ).toEqual(['new', 'old']);
    expect(
      filterAndSortRecords(timeRecords, { query: '', nonzeroOnly: false, sort: 'createdAtAsc' }).map(
        (item) => item.key,
      ),
    ).toEqual(['old', 'new']);
  });
});

describe('exports', () => {
  it('escapes CSV quotes, commas, newlines and spreadsheet formulas', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('a"b')).toBe('"a""b"');
    expect(escapeCsvCell('=1+1')).toBe('"\'=1+1"');
    expect(escapeCsvCell('+cmd')).toBe('"\'+cmd"');
    expect(escapeCsvCell('@cmd')).toBe('"\'@cmd"');

    const input = jsonLine({
      CreatedBy: 'RUN echo "hello,world"\n=HYPERLINK("bad")',
      Size: '2MB',
      ID: 'csv-1',
    });
    const result = parseDockerHistory(input);
    const csv = recordsToCsv(result.records, 2_000_000);
    expect(csv.startsWith('"line","arrayIndex"')).toBe(true);
    expect(csv).toContain('RUN echo ""hello,world""\n\'=HYPERLINK(""bad"")');
    expect(csv).toContain('"100.0000%"');
  });

  it('exports complete JSON analysis with unit policy and caveat', () => {
    const analysis = {
      parse: parseObjects([{ CreatedBy: 'RUN ok', Size: '1MB' }]),
      summary: summarizeHistory([]),
    };
    const exported = JSON.parse(analysisToJson(analysis, {
      query: 'run',
      nonzeroOnly: true,
      sort: 'sizeDesc',
    })) as {
      unitPolicy: { decimal: string };
      caveat: string;
      filters: { query: string };
      records: unknown[];
    };

    expect(exported.unitPolicy.decimal).toContain('1000');
    expect(exported.caveat).toContain('neither compressed image size nor reclaimable space');
    expect(exported.filters.query).toBe('run');
    expect(exported.records).toHaveLength(1);
  });
});
