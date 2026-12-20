import type { Goroutine, ParseResult } from './types';

export function buildFilteredStateCounts(
  goroutines: readonly Goroutine[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const goroutine of goroutines) {
    if (goroutine.kind !== 'goroutine') continue;
    counts[goroutine.status] = (counts[goroutine.status] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    ),
  );
}

export function buildJsonExport(result: ParseResult): string {
  return JSON.stringify(
    {
      schema: 'go-panic-goroutine-summary/v1',
      summary: {
        ...result.stats,
        stateCounts: result.stateCounts,
      },
      totalLines: result.totalLines,
      processedLines: result.processedLines,
      truncated: result.truncated,
      inputTruncated: result.inputTruncated,
      warnings: result.warnings,
      unrecognized: result.unrecognized,
      unrecognizedCount: result.unrecognizedCount,
      reports: result.reports,
      goroutines: result.goroutines,
      stateCounts: result.stateCounts,
    },
    null,
    2,
  );
}

export const createJsonExport = buildJsonExport;

function neutralizeSpreadsheetFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '""';
  const text = String(value);
  const safe = neutralizeSpreadsheetFormula(text);
  return `"${safe.replace(/"/g, '""')}"`;
}

const CSV_HEADERS = [
  'report_index',
  'goroutine_key',
  'goroutine_id',
  'kind',
  'is_crashing',
  'is_current',
  'status',
  'status_detail',
  'error_kind',
  'error_message',
  'goroutine_header',
  'header_input_line',
  'goroutine_end_line',
  'frame_index',
  'function_name',
  'function_base',
  'package_path',
  'arguments',
  'file_path',
  'source_line',
  'source_column',
  'byte_offset',
  'function_input_line',
  'location_input_line',
  'created_by',
  'created_by_goroutine_id',
  'created_by_file_path',
  'created_by_source_line',
  'originating_from',
  'additional_frames_elided',
  'elision_count_exact',
  'has_elision_marker',
  'truncated',
  'truncation_reasons',
  'global_warnings',
] as const;

export function buildCsvExport(
  goroutines: readonly Goroutine[],
  result?: ParseResult,
): string {
  const warningText = result
    ? result.warnings.map((warning) => warning.message).join('\n')
    : '';
  const rows = goroutines.flatMap((goroutine) => {
    const base = [
      goroutine.reportIndex + 1,
      goroutine.id,
      goroutine.goroutineId,
      goroutine.kind,
      goroutine.isCrashing,
      goroutine.isCurrent,
      goroutine.status,
      goroutine.statusDetail,
      goroutine.errorKind,
      goroutine.errorMessage,
      goroutine.rawHeader,
      goroutine.headerLine,
      goroutine.endLine,
    ];
    const createdBy = goroutine.createdBy;
    const suffix = [
      createdBy ? `created by ${createdBy.functionName}` : '',
      createdBy?.goroutineId ?? null,
      createdBy?.filePath ?? '',
      createdBy?.lineNumber ?? null,
      goroutine.originatingFrom?.raw ?? '',
      goroutine.additionalFramesElided,
      goroutine.elisionCountExact,
      goroutine.hasElisionMarker,
      goroutine.truncated,
      goroutine.truncationReasons.join('\n'),
      warningText,
    ];

    if (goroutine.frames.length === 0) {
      return [
        [
          ...base,
          null,
          '',
          '',
          '',
          '',
          '',
          null,
          null,
          null,
          null,
          null,
          ...suffix,
        ]
          .map(csvCell)
          .join(','),
      ];
    }

    return goroutine.frames.map((frame, index) =>
      [
        ...base,
        index + 1,
        frame.functionName,
        frame.functionBase,
        frame.packagePath,
        frame.arguments,
        frame.filePath,
        frame.lineNumber,
        frame.columnNumber,
        frame.byteOffset,
        frame.functionLine,
        frame.locationLine,
        ...suffix,
      ]
        .map(csvCell)
        .join(','),
    );
  });

  return `\uFEFF${[CSV_HEADERS.join(','), ...rows].join('\r\n')}`;
}

export const createCsvExport = buildCsvExport;
