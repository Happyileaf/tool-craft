import type { Analysis, HistoryRecord, HistoryFilters } from './dockerHistory';
import { formatBytes } from './dockerHistory';

const CSV_HEADERS = [
  'line',
  'arrayIndex',
  'id',
  'createdAt',
  'created',
  'tags',
  'category',
  'sizeRaw',
  'sizeBytes',
  'sizeFormatted',
  'sharePercent',
  'createdBy',
  'comment',
] as const;

type CsvCell = string | number | null;

/** 所有数据单元格均加双引号；同时转义电子表格公式前缀，避免导出后被当作公式执行。 */
export function escapeCsvCell(value: CsvCell): string {
  const text = value === null ? '' : String(value);
  const protectedText = text
    .split(/(\r\n|\n|\r)/)
    .map((segment) => {
      if (/^(?:\r\n|\n|\r)$/.test(segment)) return segment;
      if (
        /^[\s]*[=+@]/.test(segment) ||
        /^[\s]*-(?!\d+(?:\.\d+)?(?:\s|$))/.test(segment)
      ) {
        return `'${segment}`;
      }
      return segment;
    })
    .join('');
  return `"${protectedText.replaceAll('"', '""')}"`;
}

export function recordsToCsv(records: HistoryRecord[], totalBytes: number): string {
  const rows = records.map((record) => {
    const share =
      record.sizeBytes !== null && totalBytes > 0
        ? `${((record.sizeBytes / totalBytes) * 100).toFixed(4)}%`
        : '';
    return [
      record.line,
      record.arrayIndex === null ? null : record.arrayIndex + 1,
      record.id,
      record.createdAt,
      record.created,
      record.tags.join(';'),
      record.category,
      record.sizeRaw,
      record.sizeBytes,
      formatBytes(record.sizeBytes),
      share,
      record.createdBy,
      record.comment,
    ];
  });

  return [CSV_HEADERS, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}

export function analysisToJson(analysis: Analysis, filters?: HistoryFilters): string {
  const { maxRecord, categories, ...summary } = analysis.summary;
  return JSON.stringify(
    {
      format: 'docker-image-history-analyzer',
      version: 1,
      unitPolicy: {
        decimal: 'kB/KB/MB/GB/TB use powers of 1000; B is bytes',
        binary: 'KiB/MiB/GiB/TiB use powers of 1024',
      },
      caveat:
        'history Size may include shared layers and metadata accounting. The sum is neither compressed image size nor reclaimable space; do not delete layers based on this report.',
      filters: filters ?? null,
      parse: {
        inputFormat: analysis.parse.format,
        totalLines: analysis.parse.totalLines,
        blankLines: analysis.parse.blankLines,
        errorCount: analysis.parse.errorCount,
        warningCount: analysis.parse.warningCount,
        issues: analysis.parse.issues,
      },
      summary: {
        ...summary,
        maxRecordKey: maxRecord?.key ?? null,
      },
      categories,
      records: analysis.parse.records,
    },
    null,
    2,
  );
}
