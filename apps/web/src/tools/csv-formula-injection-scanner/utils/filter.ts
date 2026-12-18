import type { RiskFinding, ScannedRow } from './types';

export function findingMatchesQuery(finding: RiskFinding, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [
    finding.dataRowNumber,
    finding.physicalStartLine,
    finding.columnIndex,
    finding.columnNumber,
    finding.columnLetter,
    finding.columnName,
    finding.level,
    finding.reasonCode,
    finding.reason,
    finding.triggerLabel,
    finding.valuePreview,
    finding.rawPreview,
  ].some((value) => String(value).toLocaleLowerCase().includes(needle));
}

export function filterRows(
  rows: ScannedRow[],
  findings: RiskFinding[],
  query: string,
  column: string,
  riskOnly: boolean,
): ScannedRow[] {
  const needle = query.trim().toLocaleLowerCase();
  const columnIndex = column === 'all' ? null : Number(column);
  const findingsById = new Map(findings.map((finding) => [finding.id, finding]));

  return rows.filter((row) => {
    if (riskOnly && row.riskCount === 0) return false;
    if (columnIndex !== null && !row.riskColumns.includes(columnIndex)) {
      // 查看全部行时，即使该单元格安全，也可按实际列位置筛选。
      if (riskOnly || row.columnCount <= columnIndex) return false;
    }

    if (!needle) return true;
    if (row.rawPreview.toLocaleLowerCase().includes(needle)) return true;
    return row.findingIds.some((id) => {
      const finding = findingsById.get(id);
      return finding ? findingMatchesQuery(finding, needle) : false;
    });
  });
}
