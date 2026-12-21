import type { NetrcFilter } from '../constants';
import type { NetrcRecord } from '../types';

export function filterNetrcRecords(
  records: readonly NetrcRecord[],
  filter: NetrcFilter,
  query: string,
): NetrcRecord[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();

  return records.filter((record) => {
    if (filter === 'issues' && record.issues.length === 0) {
      return false;
    }
    if (filter === 'error' && !record.issues.some((issue) => issue.severity === 'error')) {
      return false;
    }
    if (filter === 'warning' && !record.issues.some((issue) => issue.severity === 'warning')) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    // Never search field values for passwords or macro bodies. Those remain
    // display-only and cannot be recovered through query matching side effects.
    const searchableText = [
      record.kind,
      record.name ?? '',
      String(record.line),
      ...record.fields
        .filter((field) => field.name !== 'password')
        .map((field) => `${field.name} ${field.value}`),
      ...record.macros.map((macro) => macro.name),
      ...record.issues.map((issue) => `${issue.code} ${issue.message}`),
    ]
      .join('\n')
      .toLocaleLowerCase();

    return searchableText.includes(normalizedQuery);
  });
}
