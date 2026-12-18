import { filterAndSortModules } from './analyzer';
import type { AnalysisExport, MetafileAnalysis, OutputSummary } from './types';

export const SHARE_NOTE =
  'bytesInOutput is reported per output. Shared modules can be counted in multiple outputs, and the sum of module bytesInOutput need not equal output.bytes. No cross-output attribution or asset inspection is performed.';

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function modulesToCsv(
  outputs: readonly OutputSummary[],
  query = '',
): string {
  const header = [
    'output',
    'module',
    'bytesInOutput',
    'outputBytes',
    'percentOfOutput',
    'inputBytes',
    'outputCount',
  ];
  const lines = [header.join(',')];

  for (const output of outputs) {
    for (const module of filterAndSortModules(output.modules, query)) {
      lines.push(
        [
          output.path,
          module.path,
          module.bytesInOutput,
          output.bytes,
          module.percent === null ? '' : module.percent.toFixed(4),
          module.inputBytes,
          module.outputCount,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }

  return lines.join('\r\n');
}

export function analysisToJson(analysis: MetafileAnalysis): string {
  const exported: AnalysisExport = {
    format: 'esbuild-metafile-analyzer',
    version: 1,
    note: SHARE_NOTE,
    totals: analysis.totals,
    isEmpty: analysis.isEmpty,
    inputMap: analysis.inputMap,
    outputs: analysis.outputs.map((output) => ({
      path: output.path,
      kind: output.kind,
      bytes: output.bytes,
      entryPoint: output.entryPoint,
      cssBundle: output.cssBundle,
      moduleCount: output.moduleCount,
      mappedBytes: output.mappedBytes,
      knownBytesInOutput: output.knownBytesInOutput,
      imports: output.imports,
      exports: output.exports,
      modules: output.modules,
    })),
    warnings: analysis.warnings,
    warningCounts: analysis.warningCounts,
    truncatedWarnings: analysis.truncatedWarnings,
  };
  return JSON.stringify(exported, null, 2);
}
