import { describe, expect, it } from 'vitest';
import {
  classifyInstruction,
  filterLayers,
  formatBytes,
  getSizeShare,
  layersToCsv,
  parseCreatedAt,
  parseHistoryInput,
  parseSize,
  sortLayers,
  summarizeLayers,
  type HistoryLayer,
} from './dockerHistory';

function jsonLine(value: unknown): string {
  return JSON.stringify(value);
}

function makeLayers(): HistoryLayer[] {
  const input = [
    { ID: 'small', CreatedBy: '/bin/sh -c #(nop) COPY file /app', Size: '1 kB', Created: '2024-01-01T00:00:00Z' },
    { ID: 'zero', CreatedBy: '/bin/sh -c #(nop) WORKDIR /app', Size: '0B', Created: '2024-01-02T00:00:00Z' },
    { ID: 'large', CreatedBy: 'RUN echo large', Size: '2 kB', Created: '2024-01-03T00:00:00Z' },
    { ID: 'bad', CreatedBy: 'ENV A=1', Size: 'not-a-size', Created: 'bad-date' },
  ];
  return parseHistoryInput(input.map(jsonLine).join('\n')).layers;
}

describe('parseSize / formatBytes', () => {
  it('parses 0B, decimal Docker units and binary IEC units', () => {
    expect(parseSize('0B')).toBe(0);
    expect(parseSize('12.3MB')).toBe(12_300_000);
    expect(parseSize('512kB')).toBe(512_000);
    expect(parseSize('2 GB')).toBe(2_000_000_000);
    expect(parseSize('1.5 KiB')).toBe(1536);
    expect(parseSize('1.5MiB')).toBe(1_572_864);
    expect(parseSize('3G')).toBe(3_000_000_000);
  });

  it('accepts numeric bytes, numeric input and thousands separators', () => {
    expect(parseSize('1024')).toBe(1024);
    expect(parseSize('1,024 KB')).toBe(1_024_000);
    expect(parseSize(4096)).toBe(4096);
  });

  it('rejects missing, negative, unknown and non-finite sizes', () => {
    expect(() => parseSize('')).toThrow();
    expect(() => parseSize('-1MB')).toThrow();
    expect(() => parseSize('12XB')).toThrow();
    expect(() => parseSize('abc')).toThrow();
    expect(() => parseSize(Number.POSITIVE_INFINITY)).toThrow();
    expect(formatBytes(12_300_000)).toBe('12.3 MB');
    expect(formatBytes(0)).toBe('0 B');
  });
});

describe('parseHistoryInput', () => {
  it('parses JSON Lines and records physical line numbers while skipping bad lines', () => {
    const text = [
      jsonLine({ ID: 'a', CreatedBy: 'RUN a', Size: '1MB' }),
      '{broken json',
      '',
      jsonLine({ ID: 'b', CreatedBy: 'COPY b /b', Size: '0B' }),
    ].join('\n');
    const result = parseHistoryInput(text);
    expect(result.format).toBe('jsonl');
    expect(result.layers).toHaveLength(2);
    expect(result.layers[0]).toMatchObject({ id: 'a', instruction: 'RUN', bytes: 1_000_000 });
    expect(result.layers[1]).toMatchObject({ id: 'b', instruction: 'COPY', bytes: 0, sizeStatus: 'zero' });
    expect(result.layers[1]?.lineNumber).toBe(4);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({ code: 'invalid-json', lineNumber: 2 });
  });

  it('parses a JSON array and does not depend on line-by-line commas', () => {
    const result = parseHistoryInput(
      JSON.stringify([
        { id: 'a', createdby: 'ADD . /app', size: '2MB' },
        { Id: 'b', CreatedBy: 'CMD ["sh"]', Size: '0B' },
      ]),
    );
    expect(result.format).toBe('array');
    expect(result.layers).toHaveLength(2);
    expect(result.layers.map((layer) => layer.instruction)).toEqual(['ADD', 'CMD']);
    expect(result.layers[0]?.lineNumber).toBeNull();
    expect(result.layers[1]?.position).toBe(2);
  });

  it('tolerates missing fields and invalid Size without dropping the record', () => {
    const result = parseHistoryInput(JSON.stringify([{ ID: 'missing' }, { CreatedBy: 'ENV X=1', Size: 'oops' }]));
    expect(result.layers).toHaveLength(2);
    expect(result.layers[0]).toMatchObject({ id: 'missing', createdBy: '', sizeStatus: 'missing', bytes: null });
    expect(result.layers[1]).toMatchObject({ id: '', sizeStatus: 'invalid', bytes: null });
    expect(result.diagnostics.map((item) => item.code)).toEqual(['missing-size', 'invalid-size']);
  });

  it('parses Created, Comment and Tags aliases', () => {
    const result = parseHistoryInput(
      jsonLine({
        ID: 'abc',
        CreatedBy: 'WORKDIR /srv',
        Size: '4B',
        Created: '2024-01-02 03:04:05 +0000 UTC',
        Comment: 'base',
        Tags: ['repo:latest'],
      }),
    );
    expect(result.layers[0]?.createdAtIso).toBe('2024-01-02T03:04:05.000Z');
    expect(result.layers[0]?.comment).toBe('base');
    expect(result.layers[0]?.tags).toEqual(['repo:latest']);
  });

  it('returns no records for empty input', () => {
    expect(parseHistoryInput(' \n\t')).toEqual({ layers: [], diagnostics: [], format: 'empty' });
  });
});

describe('instruction classification', () => {
  it.each([
    ['/bin/sh -c #(nop) RUN apt-get update', 'RUN'],
    ['/bin/sh -c apt-get update', 'RUN'],
    ['#(nop) COPY file /app', 'COPY'],
    ['#(nop) ADD https://x /app', 'ADD'],
    ['#(nop) WORKDIR /app', 'WORKDIR'],
    ['#(nop) ENV A=1', 'ENV'],
    ['#(nop) CMD ["sh"]', 'CMD'],
    ['#(nop) ENTRYPOINT ["/init"]', 'ENTRYPOINT'],
    ['#(nop) EXPOSE 80', '其他'],
    ['', '其他'],
  ])('classifies %s as %s', (command, expected) => {
    expect(classifyInstruction(command)).toBe(expected);
  });
});

describe('summary, sorting and shares', () => {
  it('aggregates nonzero, zero, unknown and maximum layers', () => {
    const summary = summarizeLayers(makeLayers());
    expect(summary.totalLayers).toBe(4);
    expect(summary.nonzeroLayers).toBe(2);
    expect(summary.zeroLayers).toBe(1);
    expect(summary.unknownSizeLayers).toBe(1);
    expect(summary.invalidSizeLayers).toBe(1);
    expect(summary.validSizeLayers).toBe(3);
    expect(summary.totalBytes).toBe(3000);
    expect(summary.maxBytes).toBe(2000);
    expect(summary.largestLayer?.id).toBe('large');
    expect(summary.byType.RUN.bytes).toBe(2000);
    expect(summary.byType.COPY.count).toBe(1);
    expect(summary.typeDistribution.find((item) => item.type === 'WORKDIR')?.count).toBe(1);
  });

  it('sorts by size with unknown last and stable ties in both directions', () => {
    const layers = makeLayers();
    expect(sortLayers(layers, 'size', 'desc').map((layer) => layer.id)).toEqual(['large', 'small', 'zero', 'bad']);
    expect(sortLayers(layers, 'size', 'asc').map((layer) => layer.id)).toEqual(['zero', 'small', 'large', 'bad']);
    expect(sortLayers(layers, 'time', 'desc')[0]?.id).toBe('large');
    expect(sortLayers(layers, 'time', 'desc').at(-1)?.id).toBe('bad');
    // 排序不修改原数组
    expect(layers.map((layer) => layer.id)).toEqual(['small', 'zero', 'large', 'bad']);
  });

  it('calculates shares from the known total and handles zero total', () => {
    expect(getSizeShare(1000, 3000)).toBeCloseTo(1 / 3);
    expect(getSizeShare(2000, 3000)).toBeCloseTo(2 / 3);
    expect(getSizeShare(null, 3000)).toBe(0);
    expect(getSizeShare(0, 0)).toBe(0);
  });

  it('does not deduplicate repeated IDs: same layer rows are parsed and summed independently', () => {
    const result = parseHistoryInput(
      [
        { ID: 'sha256:same', CreatedBy: 'RUN one', Size: '1MB' },
        { ID: 'sha256:same', CreatedBy: 'RUN two', Size: '2MB' },
      ]
        .map(jsonLine)
        .join('\n'),
    );
    expect(result.layers).toHaveLength(2);
    expect(summarizeLayers(result.layers).totalBytes).toBe(3_000_000);
  });
});

describe('filter and CSV export', () => {
  it('filters by keyword, instruction and nonzero size', () => {
    const layers = makeLayers();
    expect(filterLayers(layers, { query: 'APT-GET' })).toHaveLength(0);
    expect(filterLayers(layers, { query: 'large' })[0]?.id).toBe('large');
    expect(filterLayers(layers, { instruction: 'ENV' }).map((layer) => layer.id)).toEqual(['bad']);
    expect(filterLayers(layers, { nonzeroOnly: true }).map((layer) => layer.id)).toEqual(['small', 'large']);
    expect(filterLayers(layers, { sizeFilter: 'zero' }).map((layer) => layer.id)).toEqual(['zero']);
    expect(filterLayers(layers, { sizeFilter: 'unknown' }).map((layer) => layer.id)).toEqual(['bad']);
  });

  it('escapes CSV cells and exports share percent', () => {
    const layers = parseHistoryInput(
      jsonLine({ ID: 'a,b', CreatedBy: 'RUN echo "hi", ok', Size: '1kB' }),
    ).layers;
    const csv = layersToCsv(layers, 2000);
    expect(csv.split('\r\n')[0]).toContain('bytesApprox,sharePercent');
    expect(csv).toContain('"a,b"');
    expect(csv).toContain('"RUN echo ""hi"", ok"');
    expect(csv).toContain('50.0000');
  });
});

describe('parseCreatedAt', () => {
  it('supports ISO nanoseconds, numeric seconds and milliseconds', () => {
    expect(parseCreatedAt('2024-01-01T00:00:00.123456789Z').iso).toBe('2024-01-01T00:00:00.123Z');
    expect(parseCreatedAt(1_704_067_200).iso).toBe('2024-01-01T00:00:00.000Z');
    expect(parseCreatedAt(1_704_067_200_000).iso).toBe('2024-01-01T00:00:00.000Z');
    expect(parseCreatedAt('not a date').ms).toBeNull();
  });
});
