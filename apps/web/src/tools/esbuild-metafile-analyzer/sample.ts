export const DEFAULT_SAMPLE_INPUT = JSON.stringify(
  {
    inputs: {
      'src/shared/runtime.ts': {
        bytes: 1840,
        imports: [{ path: 'src/shared/format.ts', kind: 'import-statement' }],
      },
      'src/shared/format.ts': {
        bytes: 920,
        imports: [],
      },
      'src/main.tsx': {
        bytes: 2360,
        imports: [
          { path: 'src/shared/runtime.ts', kind: 'import-statement' },
          { path: 'src/components/button.tsx', kind: 'import-statement' },
          { path: 'src/styles.css', kind: 'import-statement' },
        ],
      },
      'src/components/button.tsx': {
        bytes: 3120,
        imports: [],
      },
      'src/admin.tsx': {
        bytes: 1720,
        imports: [
          { path: 'src/shared/runtime.ts', kind: 'import-statement' },
          { path: 'src/components/button.tsx', kind: 'import-statement' },
        ],
      },
      'src/styles.css': {
        bytes: 1460,
        imports: [],
      },
    },
    outputs: {
      'dist/app.js': {
        bytes: 12840,
        entryPoint: 'src/main.tsx',
        cssBundle: 'dist/app.css',
        inputs: {
          'src/shared/runtime.ts': { bytesInOutput: 2460 },
          'src/shared/format.ts': { bytesInOutput: 1180 },
          'src/main.tsx': { bytesInOutput: 3520 },
          'src/components/button.tsx': { bytesInOutput: 4310 },
        },
        imports: [],
        exports: ['default'],
      },
      'dist/admin.js': {
        bytes: 9460,
        entryPoint: 'src/admin.tsx',
        inputs: {
          'src/shared/runtime.ts': { bytesInOutput: 2390 },
          'src/shared/format.ts': { bytesInOutput: 1120 },
          'src/admin.tsx': { bytesInOutput: 2680 },
          'src/components/button.tsx': { bytesInOutput: 3150 },
        },
        imports: [
          { path: './chunk-runtime.js', kind: 'import-statement', external: false },
        ],
        exports: [],
      },
      'dist/app.css': {
        bytes: 2180,
        entryPoint: 'src/styles.css',
        cssBundle: 'dist/app.css',
        inputs: {
          'src/styles.css': { bytesInOutput: 1960 },
        },
        imports: [],
        exports: [],
      },
    },
  },
  null,
  2,
);
