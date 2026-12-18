import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../sample';
import {
  analyzeMetafile,
  filterAndSortModules,
  filterOutputs,
  formatBytes,
  formatPercent,
  getOutput,
  MAX_INPUT_CHARS,
  parseMetafile,
} from './analyzer';
import { analysisToJson, modulesToCsv } from './exporters';
import type { MetafileAnalysis } from './types';

function report(overrides: {
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
} = {}) {
  return {
    inputs: {
      'src/shared.ts': { bytes: 100, imports: [] },
      'src/main.ts': { bytes: 80, imports: [] },
      'src/admin.ts': { bytes: 70, imports: [] },
      'src/style.css': { bytes: 40, imports: [] },
      ...overrides.inputs,
    },
    outputs: {
      'dist/main.js': {
        bytes: 1000,
        entryPoint: 'src/main.ts',
        inputs: {
          'src/main.ts': { bytesInOutput: 400 },
          'src/shared.ts': { bytesInOutput: 300 },
        },
        imports: [],
      },
      'dist/admin.js': {
        bytes: 800,
        entryPoint: 'src/admin.ts',
        inputs: {
          'src/admin.ts': { bytesInOutput: 350 },
          'src/shared.ts': { bytesInOutput: 250 },
        },
        imports: [],
      },
      'dist/main.css': {
        bytes: 200,
        entryPoint: 'src/style.css',
        inputs: {
          'src/style.css': { bytesInOutput: 160 },
        },
        imports: [],
      },
      ...overrides.outputs,
    },
  };
}

function okAnalysis(value: unknown): MetafileAnalysis {
  const result = parseMetafile(value);
  if (!result.ok) throw new Error(`expected valid metafile: ${result.code}`);
  return result.analysis;
}

describe('parseMetafile output summaries', () => {
  it('analyzes multiple JS/CSS outputs, entries, module counts and raw bytes', () => {
    const analysis = okAnalysis(DEFAULT_SAMPLE_INPUT);

    expect(analysis.outputs.map((output) => output.path)).toEqual([
      'dist/app.js',
      'dist/admin.js',
      'dist/app.css',
    ]);
    expect(analysis.outputs.map((output) => output.kind)).toEqual([
      'js',
      'js',
      'css',
    ]);
    expect(analysis.outputs[0]).toMatchObject({
      bytes: 12840,
      entryPoint: 'src/main.tsx',
      moduleCount: 4,
      mappedBytes: 11470,
    });
    expect(analysis.outputs[0]?.modules[0]?.path).toBe(
      'src/components/button.tsx',
    );
    expect(analysis.outputs[0]?.modules[0]?.percent).toBeCloseTo(
      (4310 / 12840) * 100,
    );
    expect(analysis.outputs[2]).toMatchObject({
      bytes: 2180,
      entryPoint: 'src/styles.css',
      moduleCount: 1,
      mappedBytes: 1960,
    });
    expect(analysis.totals).toMatchObject({
      outputs: 3,
      inputs: 6,
      modules: 9,
      sharedInputs: 3,
    });
  });

  it('keeps shared bytes per output and marks the sum mismatch without attribution', () => {
    const analysis = okAnalysis(report());
    const main = getOutput(analysis, 'dist/main.js');
    const admin = getOutput(analysis, 'dist/admin.js');
    const mainShared = main?.modules.find(
      (module) => module.path === 'src/shared.ts',
    );
    const adminShared = admin?.modules.find(
      (module) => module.path === 'src/shared.ts',
    );

    expect(mainShared).toMatchObject({
      bytesInOutput: 300,
      inputBytes: 100,
      outputCount: 2,
    });
    expect(adminShared).toMatchObject({
      bytesInOutput: 250,
      inputBytes: 100,
      outputCount: 2,
    });
    expect(main?.mappedBytes).toBe(700);
    expect(admin?.mappedBytes).toBe(600);
    expect(main?.mappedBytes).not.toBe(main?.bytes);
    expect(analysis.totals.sharedInputs).toBe(1);
  });

  it('sorts outputs by raw bytes and modules by bytesInOutput, then path', () => {
    const analysis = okAnalysis(
      report({
        outputs: {
          'dist/z.js': {
            bytes: 500,
            inputs: {
              'src/z.ts': { bytesInOutput: 50 },
              'src/a.ts': { bytesInOutput: 50 },
              'src/b.ts': { bytesInOutput: 200 },
            },
          },
          'dist/a.js': { bytes: 500, inputs: {} },
        },
      }),
    );

    expect(analysis.outputs.map((output) => output.path)).toEqual([
      'dist/main.js',
      'dist/admin.js',
      'dist/a.js',
      'dist/z.js',
      'dist/main.css',
    ]);
    expect(
      analysis.outputs.find((output) => output.path === 'dist/z.js')?.modules.map(
        (module) => module.path,
      ),
    ).toEqual(['src/b.ts', 'src/a.ts', 'src/z.ts']);
  });

  it('filters outputs by path and modules case-insensitively', () => {
    const analysis = okAnalysis(report());

    expect(filterOutputs(analysis.outputs, 'ADMIN').map((item) => item.path)).toEqual([
      'dist/admin.js',
    ]);
    const main = getOutput(analysis, 'dist/main.js');
    expect(filterAndSortModules(main?.modules ?? [], 'SHARED').map((item) => item.path)).toEqual([
      'src/shared.ts',
    ]);
    expect(filterAndSortModules(main?.modules ?? [], 'missing')).toEqual([]);
  });

  it('preserves output imports and exports as metafile relationships', () => {
    const analysis = okAnalysis(
      report({
        outputs: {
          'dist/main.js': {
            bytes: 1000,
            entryPoint: 'src/main.ts',
            imports: [
              { path: './chunk.js', kind: 'import-statement', external: false },
              { path: 'https://cdn.example/x.js', kind: 'import-statement', external: true },
            ],
            exports: ['default', 'run'],
            inputs: { 'src/main.ts': { bytesInOutput: 400 } },
          },
        },
      }),
    );

    expect(analysis.outputs[0]?.imports).toHaveLength(2);
    expect(analysis.outputs[0]?.imports[1]).toMatchObject({
      path: 'https://cdn.example/x.js',
      external: true,
    });
    expect(analysis.outputs[0]?.exports).toEqual(['default', 'run']);
  });
});

describe('parseMetafile validation and malformed fields', () => {
  it('reports invalid JSON, root values and missing/invalid maps', () => {
    expect(parseMetafile('')).toMatchObject({ ok: false, code: 'empty' });
    expect(parseMetafile('{')).toMatchObject({ ok: false, code: 'invalid-json' });
    expect(parseMetafile('[]')).toMatchObject({ ok: false, code: 'invalid-root' });
    expect(parseMetafile({ inputs: {} })).toMatchObject({
      ok: false,
      code: 'missing-outputs',
    });
    expect(parseMetafile({ outputs: {} })).toMatchObject({
      ok: false,
      code: 'missing-inputs',
    });
    expect(parseMetafile({ outputs: [], inputs: {} })).toMatchObject({
      ok: false,
      code: 'invalid-outputs',
    });
    expect(parseMetafile({ outputs: {}, inputs: null })).toMatchObject({
      ok: false,
      code: 'invalid-inputs',
    });
  });

  it('rejects string input above the character limit before JSON parsing', () => {
    expect(parseMetafile(' '.repeat(MAX_INPUT_CHARS + 1))).toMatchObject({
      ok: false,
      code: 'input-too-large',
    });
  });

  it('accepts empty maps as an explicitly empty report', () => {
    const analysis = okAnalysis({ outputs: {}, inputs: {} });
    expect(analysis.isEmpty).toBe(true);
    expect(analysis.outputs).toEqual([]);
    expect(analysis.totals.outputs).toBe(0);
  });

  it('keeps valid data and warns about missing, negative and non-numeric bytes', () => {
    const analysis = okAnalysis({
      inputs: {
        'good.ts': { bytes: 10, imports: [] },
        'bad.ts': { bytes: -10, imports: [] },
        'missing.ts': { imports: [] },
        'broken.ts': null,
      },
      outputs: {
        'good.js': {
          bytes: 100,
          inputs: {
            'good.ts': { bytesInOutput: 40 },
            'bad.ts': { bytesInOutput: '30' },
            'missing.ts': {},
            'broken.ts': { bytesInOutput: 20 },
            'invalid-module.ts': 7,
          },
        },
        'bad.js': { bytes: '100', inputs: null },
        'broken.js': 42,
      },
    });

    expect(analysis.outputs).toHaveLength(2);
    expect(analysis.outputs[0]).toMatchObject({
      path: 'good.js',
      bytes: 100,
      moduleCount: 4,
      mappedBytes: 60,
      knownBytesInOutput: false,
    });
    expect(analysis.outputs[0]?.modules.map((module) => module.path)).toEqual([
      'good.ts',
      'broken.ts',
      'bad.ts',
      'missing.ts',
    ]);
    expect(analysis.outputs[0]?.modules[2]).toMatchObject({
      bytesInOutput: null,
      percent: null,
    });
    expect(analysis.outputs[1]).toMatchObject({
      path: 'bad.js',
      bytes: null,
      moduleCount: 0,
      knownBytesInOutput: false,
    });
    expect(analysis.warnings.length).toBeGreaterThan(0);
    expect(analysis.warningCounts['invalid-output']).toBe(1);
    expect(analysis.warningCounts['invalid-output-bytes']).toBe(1);
    expect(analysis.warningCounts['invalid-module-bytes']).toBe(2);
    expect(analysis.warningCounts['invalid-output-module']).toBe(1);
    expect(analysis.warningCounts['invalid-input-bytes']).toBe(2);
    expect(analysis.warningCounts['invalid-input']).toBe(1);
  });

  it('does not crash on invalid imports or exports', () => {
    const analysis = okAnalysis({
      inputs: {},
      outputs: {
        'x.js': {
          bytes: 10,
          inputs: {},
          imports: [null, { path: 3 }, { path: './ok.js' }],
          exports: ['a', 2, null, 'b'],
        },
      },
    });

    expect(analysis.outputs[0]?.imports).toEqual([
      { path: './ok.js', kind: 'unknown', external: false },
    ]);
    expect(analysis.outputs[0]?.exports).toEqual(['a', 'b']);
    expect(analysis.warningCounts['invalid-output-imports']).toBe(2);
  });

  it('limits retained warning examples without hiding the total count', () => {
    const inputs: Record<string, unknown> = {};
    for (let index = 0; index < 30; index += 1) {
      inputs[`missing-${index}.ts`] = { imports: [] };
    }
    const analysis = okAnalysis({ inputs, outputs: {} });
    expect(analysis.warnings).toHaveLength(20);
    expect(analysis.truncatedWarnings).toBe(10);
  });

  it('supports already parsed JSON values through analyzeMetafile', () => {
    const value = report();
    expect(analyzeMetafile(value).ok).toBe(true);
    expect(analyzeMetafile(JSON.stringify(value)).ok).toBe(true);
  });
});

describe('formatBytes and formatPercent', () => {
  it('formats raw byte counts in B/KiB/MiB/GiB without claiming gzip', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KiB');
    expect(formatBytes(1536)).toBe('1.5 KiB');
    expect(formatBytes(1024 * 1024)).toBe('1 MiB');
    expect(formatBytes(12.34 * 1024 * 1024)).toBe('12.3 MiB');
    expect(formatBytes(2.5 * 1024 ** 3)).toBe('2.5 GiB');
  });

  it('renders unavailable bytes and percentages safely', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytes(-1)).toBe('—');
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(33.333)).toBe('33.3%');
    expect(formatPercent(0.01)).toBe('<0.1%');
    expect(formatPercent(null)).toBe('—');
  });
});

describe('exports', () => {
  it('escapes CSV and includes current module search rows', () => {
    const analysis = okAnalysis(report());
    const csv = modulesToCsv(analysis.outputs, 'shared');
    expect(csv).toContain('output,module,bytesInOutput');
    expect(csv.match(/shared\.ts/g)).toHaveLength(2);
    expect(csv).toContain('300,1000,30.0000,100,2');
    expect(csv).toContain('250,800,31.2500,100,2');

    const escaped = modulesToCsv([
      {
        ...getOutput(analysis, 'dist/main.js')!,
        path: 'dist/"main".js',
        modules: [
          {
            path: 'src/a,b.ts',
            bytesInOutput: 1,
            inputBytes: null,
            inputImportCount: 0,
            outputCount: 1,
            percent: 0.1,
          },
        ],
      },
    ]);
    expect(escaped).toContain('"dist/""main"".js","src/a,b.ts"');
  });

  it('serializes complete analysis JSON with the sharing caveat', () => {
    const analysis = okAnalysis(report());
    const exported = JSON.parse(analysisToJson(analysis)) as {
      format: string;
      note: string;
      outputs: unknown[];
    };
    expect(exported.format).toBe('esbuild-metafile-analyzer');
    expect(exported.outputs).toHaveLength(3);
    expect(exported.note).toContain('Shared modules');
  });
});
