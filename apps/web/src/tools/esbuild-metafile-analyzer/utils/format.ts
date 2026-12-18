export type ByteValue = number | null | undefined;

/** Format a byte count using binary units while keeping the raw value available separately. */
export function formatBytes(value: ByteValue): string {
  if (
    value === null ||
    value === undefined ||
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return '—';
  }

  if (value < 1024) return `${trimNumber(value, 0)} B`;

  const units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB'] as const;
  let scaled = value;
  let unitIndex = -1;
  do {
    scaled /= 1024;
    unitIndex += 1;
  } while (scaled >= 1024 && unitIndex < units.length - 1);

  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${trimNumber(scaled, digits)} ${units[unitIndex]}`;
}

function trimNumber(value: number, maximumFractionDigits: number): string {
  return value
    .toFixed(maximumFractionDigits)
    .replace(/\.0+$|(\.\d*?)0+$/, '$1');
}

/** Format the share of output bytes. The denominator is output.bytes, not mappedBytes. */
export function formatPercent(value: number | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return '—';
  }
  if (value > 0 && value < 0.1) return '<0.1%';
  return `${value.toFixed(1)}%`;
}
