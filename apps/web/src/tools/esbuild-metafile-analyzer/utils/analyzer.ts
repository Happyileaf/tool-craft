import type {
  AnalysisTotals,
  AnalysisWarning,
  MetafileAnalysis,
  MetafileInput,
  OutputKind,
  OutputModule,
  OutputReference,
  OutputSummary,
  ParseErrorCode,
  ParseMetafileResult,
} from './types';

export const MAX_WARNING_EXAMPLES = 20;
export const MAX_INPUT_CHARS = 10_000_000;

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function comparePaths(left: string, right: string): number {
  return left.localeCompare(right);
}

function compareNullableBytes(
  left: number | null,
  right: number | null,
): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return right - left;
}

export function outputKind(path: string): OutputKind {
  const cleanPath = path.split(/[?#]/, 1)[0]?.toLowerCase() ?? '';
  if (cleanPath.endsWith('.css')) return 'css';
  if (cleanPath.endsWith('.map')) return 'map';
  if (/\.(?:js|mjs|cjs|jsx|ts|tsx)$/.test(cleanPath)) return 'js';
  if (/\.(?:png|jpe?g|gif|svg|webp|avif|woff2?|ttf|eot|otf|ico)$/.test(cleanPath)) {
    return 'asset';
  }
  return 'other';
}

interface WarningCollector {
  warnings: AnalysisWarning[];
  counts: Partial<Record<AnalysisWarning['code'], number>>;
  total: number;
  add: (code: AnalysisWarning['code'], path?: string, count?: number) => void;
}

function createWarningCollector(): WarningCollector {
  const counts: WarningCollector['counts'] = {};
  const warnings: AnalysisWarning[] = [];
  let total = 0;

  return {
    warnings,
    counts,
    get total() {
      return total;
    },
    add(code, path, count) {
      total += 1;
      counts[code] = (counts[code] ?? 0) + 1;
      if (warnings.length < MAX_WARNING_EXAMPLES) {
        warnings.push({ code, ...(path ? { path } : {}), ...(count ? { count } : {}) });
      }
    },
  };
}

function parseInputs(
  rawInputs: RecordValue,
  warnings: WarningCollector,
): Record<string, MetafileInput> {
  const inputMap: Record<string, MetafileInput> = Object.create(null) as Record<
    string,
    MetafileInput
  >;

  for (const [path, rawInput] of Object.entries(rawInputs)) {
    if (!path) {
      warnings.add('invalid-input', path);
      continue;
    }
    if (!isRecord(rawInput)) {
      warnings.add('invalid-input', path);
      inputMap[path] = { path, bytes: null, imports: [] };
      continue;
    }

    let bytes: number | null = null;
    if (rawInput.bytes !== undefined) {
      bytes = nonNegativeNumber(rawInput.bytes);
      if (bytes === null) warnings.add('invalid-input-bytes', path);
    } else {
      warnings.add('invalid-input-bytes', path);
    }

    const imports = Array.isArray(rawInput.imports)
      ? rawInput.imports.flatMap((item) => {
          if (!isRecord(item)) return [];
          const importPath = stringValue(item.path);
          return importPath ? [importPath] : [];
        })
      : [];

    inputMap[path] = { path, bytes, imports };
  }

  return inputMap;
}

function parseOutputImports(
  rawImports: unknown,
  outputPath: string,
  warnings: WarningCollector,
): OutputReference[] {
  if (rawImports === undefined) return [];
  if (!Array.isArray(rawImports)) {
    warnings.add('invalid-output-imports', outputPath);
    return [];
  }

  const imports: OutputReference[] = [];
  for (const rawImport of rawImports) {
    if (!isRecord(rawImport)) {
      warnings.add('invalid-output-imports', outputPath);
      continue;
    }
    const path = stringValue(rawImport.path);
    if (!path) {
      warnings.add('invalid-output-imports', outputPath);
      continue;
    }
    imports.push({
      path,
      kind: stringValue(rawImport.kind) ?? 'unknown',
      external: rawImport.external === true,
    });
  }
  return imports;
}

function parseOutputs(
  rawOutputs: RecordValue,
  inputMap: Record<string, MetafileInput>,
  warnings: WarningCollector,
): OutputSummary[] {
  const outputs: OutputSummary[] = [];

  for (const [path, rawOutput] of Object.entries(rawOutputs)) {
    if (!path || !isRecord(rawOutput)) {
      warnings.add('invalid-output', path);
      continue;
    }

    let bytes: number | null = null;
    if (rawOutput.bytes !== undefined) {
      bytes = nonNegativeNumber(rawOutput.bytes);
      if (bytes === null) warnings.add('invalid-output-bytes', path);
    } else {
      warnings.add('invalid-output-bytes', path);
    }

    const modules: OutputModule[] = [];
    let mappedBytes = 0;
    let knownBytesInOutput = true;

    if (!isRecord(rawOutput.inputs)) {
      warnings.add('invalid-output-inputs', path);
      knownBytesInOutput = false;
    } else {
      for (const [modulePath, rawModule] of Object.entries(rawOutput.inputs)) {
        if (!modulePath) {
          warnings.add('invalid-output-module', path);
          continue;
        }
        if (!isRecord(rawModule)) {
          warnings.add('invalid-output-module', modulePath);
          continue;
        }

        let bytesInOutput: number | null = null;
        if (rawModule.bytesInOutput !== undefined) {
          bytesInOutput = nonNegativeNumber(rawModule.bytesInOutput);
          if (bytesInOutput === null) {
            warnings.add('invalid-module-bytes', modulePath);
            knownBytesInOutput = false;
          }
        } else {
          warnings.add('invalid-module-bytes', modulePath);
          knownBytesInOutput = false;
        }

        if (bytesInOutput !== null) mappedBytes += bytesInOutput;
        const input = inputMap[modulePath];
        modules.push({
          path: modulePath,
          bytesInOutput,
          inputBytes: input?.bytes ?? null,
          inputImportCount: input?.imports.length ?? 0,
          outputCount: 0,
          percent:
            bytes !== null && bytes > 0 && bytesInOutput !== null
              ? (bytesInOutput / bytes) * 100
              : null,
        });
      }
    }

    modules.sort(
      (left, right) =>
        compareNullableBytes(left.bytesInOutput, right.bytesInOutput) ||
        comparePaths(left.path, right.path),
    );

    const exportsList = Array.isArray(rawOutput.exports)
      ? rawOutput.exports.filter((item): item is string => typeof item === 'string')
      : [];

    outputs.push({
      path,
      kind: outputKind(path),
      bytes,
      entryPoint: stringValue(rawOutput.entryPoint),
      cssBundle: stringValue(rawOutput.cssBundle),
      modules,
      moduleCount: modules.length,
      mappedBytes,
      knownBytesInOutput,
      imports: parseOutputImports(rawOutput.imports, path, warnings),
      exports: exportsList,
    });
  }

  const outputCounts = new Map<string, number>();
  for (const output of outputs) {
    for (const module of output.modules) {
      outputCounts.set(module.path, (outputCounts.get(module.path) ?? 0) + 1);
    }
  }
  for (const output of outputs) {
    for (const module of output.modules) {
      module.outputCount = outputCounts.get(module.path) ?? 1;
    }
  }

  outputs.sort(
    (left, right) =>
      compareNullableBytes(left.bytes, right.bytes) ||
      comparePaths(left.path, right.path),
  );
  return outputs;
}

function buildAnalysis(root: RecordValue): MetafileAnalysis {
  const warnings = createWarningCollector();
  const rawOutputs = root.outputs;
  const rawInputs = root.inputs;

  // parseMetafile has already checked these maps; this guard keeps direct calls safe.
  if (!isRecord(rawOutputs) || !isRecord(rawInputs)) {
    throw new Error('outputs and inputs must be objects');
  }

  const inputMap = parseInputs(rawInputs, warnings);
  const outputs = parseOutputs(rawOutputs, inputMap, warnings);
  const sharedInputs = new Set(
    outputs.flatMap((output) =>
      output.modules
        .filter((module) => module.outputCount > 1)
        .map((module) => module.path),
    ),
  ).size;

  const totals: AnalysisTotals = {
    outputs: outputs.length,
    validOutputs: outputs.length,
    inputs: Object.keys(rawInputs).length,
    validInputs: Object.keys(inputMap).length,
    modules: outputs.reduce((sum, output) => sum + output.moduleCount, 0),
    sharedInputs,
    outputBytes: outputs.reduce((sum, output) => sum + (output.bytes ?? 0), 0),
    knownOutputBytes: outputs.every((output) => output.bytes !== null),
  };

  return {
    outputs,
    inputMap,
    totals,
    warnings: warnings.warnings,
    warningCounts: warnings.counts,
    truncatedWarnings: Math.max(0, warnings.total - warnings.warnings.length),
    isEmpty: Object.keys(rawOutputs).length === 0 && Object.keys(rawInputs).length === 0,
  };
}

function failure(code: ParseErrorCode, detail?: string): ParseMetafileResult {
  return { ok: false, code, ...(detail ? { detail } : {}) };
}

export function parseMetafile(input: unknown): ParseMetafileResult {
  let value = input;
  if (typeof input === 'string') {
    if (input.length > MAX_INPUT_CHARS) {
      return failure('input-too-large', `Input exceeds ${MAX_INPUT_CHARS} characters`);
    }
    if (input.trim() === '') return failure('empty');
    try {
      value = JSON.parse(input) as unknown;
    } catch (error) {
      return failure(
        'invalid-json',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  if (!isRecord(value)) return failure('invalid-root');
  if (value.outputs === undefined) return failure('missing-outputs');
  if (value.inputs === undefined) return failure('missing-inputs');
  if (!isRecord(value.outputs)) return failure('invalid-outputs');
  if (!isRecord(value.inputs)) return failure('invalid-inputs');

  return { ok: true, analysis: buildAnalysis(value) };
}

/** Accept either metafile text or an already parsed JSON value. */
export const analyzeMetafile = parseMetafile;

export function filterOutputs(
  outputs: readonly OutputSummary[],
  query: string,
): OutputSummary[] {
  const keyword = query.trim().toLowerCase();
  if (!keyword) return [...outputs];
  return outputs.filter((output) => output.path.toLowerCase().includes(keyword));
}

export function filterAndSortModules(
  modules: readonly OutputModule[],
  query = '',
): OutputModule[] {
  const keyword = query.trim().toLowerCase();
  return modules
    .filter((module) => !keyword || module.path.toLowerCase().includes(keyword))
    .sort(
      (left, right) =>
        compareNullableBytes(left.bytesInOutput, right.bytesInOutput) ||
        comparePaths(left.path, right.path),
    );
}

export function getOutput(
  analysis: MetafileAnalysis,
  outputPath: string | null | undefined,
): OutputSummary | null {
  if (!outputPath) return analysis.outputs[0] ?? null;
  return analysis.outputs.find((output) => output.path === outputPath) ?? null;
}

export { formatBytes, formatPercent } from './format';
