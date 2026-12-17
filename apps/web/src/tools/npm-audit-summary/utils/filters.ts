import { DEFAULT_FILTERS, DEFAULT_SORT, SEVERITY_ORDER } from '../constants';
import { summarizeVulnerabilities } from './audit';
import type {
  AuditFilters,
  AuditSort,
  AuditVulnerability,
  FilteredAudit,
  KnownSeverity,
} from './types';

const SEVERITY_RANK = new Map(
  SEVERITY_ORDER.map((severity, index) => [severity, index]),
);

export function normalizedSeverity(
  vulnerability: AuditVulnerability,
): KnownSeverity | null {
  const value = vulnerability.severity?.trim().toLowerCase();
  return value && (SEVERITY_ORDER as readonly string[]).includes(value)
    ? (value as KnownSeverity)
    : null;
}

function matchesQuery(
  vulnerability: AuditVulnerability,
  query: string,
): boolean {
  const keyword = query.trim().toLocaleLowerCase();
  if (!keyword) return true;

  const advisoryText = (vulnerability.via ?? []).map((entry) =>
    typeof entry === 'string'
      ? entry
      : [entry.title, entry.url, entry.source, entry.range]
          .filter((value) => value !== null)
          .join(' '),
  );
  const fix = vulnerability.fixAvailable;
  const searchable = [
    vulnerability.name,
    vulnerability.range,
    vulnerability.severity,
    fix !== null && typeof fix === 'object'
      ? [fix.name, fix.version]
          .filter((value) => value !== null)
          .join(' ')
      : null,
    ...(vulnerability.effects ?? []),
    ...(vulnerability.nodes ?? []),
    ...advisoryText,
  ]
    .filter((value): value is string => value !== null)
    .join('\n')
    .toLocaleLowerCase();

  return searchable.includes(keyword);
}

export function matchesFilters(
  vulnerability: AuditVulnerability,
  filters: AuditFilters,
): boolean {
  const severity = normalizedSeverity(vulnerability);
  if (filters.severity === 'unknown' && severity !== null) return false;
  if (
    filters.severity !== 'all' &&
    filters.severity !== 'unknown' &&
    severity !== filters.severity
  ) {
    return false;
  }

  if (filters.direct === 'direct' && vulnerability.isDirect !== true) {
    return false;
  }
  if (filters.direct === 'transitive' && vulnerability.isDirect !== false) {
    return false;
  }
  if (filters.direct === 'unknown' && vulnerability.isDirect !== null) {
    return false;
  }

  const fix = vulnerability.fixAvailable;
  if (
    filters.fix === 'available' &&
    (fix === null || fix === false)
  ) {
    return false;
  }
  if (filters.fix === 'unavailable' && fix !== false) return false;
  if (filters.fix === 'unknown' && fix !== null) return false;
  if (
    filters.fix === 'major' &&
    !(fix !== null && typeof fix === 'object' && fix.isSemVerMajor === true)
  ) {
    return false;
  }

  return matchesQuery(vulnerability, filters.query);
}

function compareNullableNumber(
  left: number | null,
  right: number | null,
): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left - right;
}

function compareSeverity(
  left: AuditVulnerability,
  right: AuditVulnerability,
  direction: AuditSort['direction'] = 'desc',
): number {
  const leftRank = normalizedSeverity(left);
  const rightRank = normalizedSeverity(right);
  if (leftRank === null && rightRank === null) return 0;
  if (leftRank === null) return 1;
  if (rightRank === null) return -1;
  const comparison =
    (SEVERITY_RANK.get(leftRank) ?? SEVERITY_ORDER.length) -
    (SEVERITY_RANK.get(rightRank) ?? SEVERITY_ORDER.length);
  return direction === 'asc' ? -comparison : comparison;
}

function comparePaths(
  left: AuditVulnerability,
  right: AuditVulnerability,
  direction: AuditSort['direction'],
): number {
  const leftCount = left.nodes?.length ?? null;
  const rightCount = right.nodes?.length ?? null;
  const missingComparison = compareNullableNumber(leftCount, rightCount);
  if (leftCount === null || rightCount === null) return missingComparison;
  return (leftCount - rightCount) * (direction === 'asc' ? 1 : -1);
}

function compareDirect(
  left: AuditVulnerability,
  right: AuditVulnerability,
  direction: AuditSort['direction'],
): number {
  const rank = (value: boolean | null) => {
    if (value === null) return 2;
    if (direction === 'desc') return value ? 0 : 1;
    return value ? 1 : 0;
  };
  return rank(left.isDirect) - rank(right.isDirect);
}

function compareFix(
  left: AuditVulnerability,
  right: AuditVulnerability,
  direction: AuditSort['direction'],
): number {
  const rank = (value: AuditVulnerability['fixAvailable']) => {
    if (value === null) return 2;
    if (direction === 'desc') return value === false ? 1 : 0;
    return value === false ? 0 : 1;
  };
  return rank(left.fixAvailable) - rank(right.fixAvailable);
}

export function sortVulnerabilities(
  vulnerabilities: readonly AuditVulnerability[],
  sort: AuditSort = DEFAULT_SORT,
): AuditVulnerability[] {
  const direction = sort.direction === 'asc' ? 1 : -1;

  return [...vulnerabilities].sort((left, right) => {
    let comparison = 0;

    if (sort.field === 'name') {
      comparison = left.name.localeCompare(right.name);
      return comparison * direction;
    }

    if (sort.field === 'severity') {
      comparison = compareSeverity(left, right, sort.direction);
      if (comparison !== 0) return comparison;
    } else if (sort.field === 'direct') {
      comparison = compareDirect(left, right, sort.direction);
      if (comparison !== 0) return comparison;
    } else if (sort.field === 'fix') {
      comparison = compareFix(left, right, sort.direction);
      if (comparison !== 0) return comparison;
    } else if (sort.field === 'paths') {
      comparison = comparePaths(left, right, sort.direction);
      if (comparison !== 0) return comparison;
    }

    comparison = compareSeverity(left, right, 'desc');
    if (comparison !== 0) return comparison;
    comparison = compareDirect(left, right, 'desc');
    if (comparison !== 0) return comparison;
    comparison = left.name.localeCompare(right.name);
    return comparison;
  });
}

export function filterAudit(
  vulnerabilities: readonly AuditVulnerability[],
  filters: AuditFilters = DEFAULT_FILTERS,
  sort: AuditSort = DEFAULT_SORT,
): FilteredAudit {
  const filtered = vulnerabilities.filter((item) =>
    matchesFilters(item, filters),
  );
  const sorted = sortVulnerabilities(filtered, sort);
  return {
    vulnerabilities: sorted,
    summary: summarizeVulnerabilities(sorted),
  };
}

/**
 * 将 npm nodes 中的物理安装路径转换为包序列。
 * 无法识别时返回 null，由界面展示原始路径而不是猜测依赖链。
 */
export function parseDependencyPath(node: string): string[] | null {
  const normalized = node.replaceAll('\\', '/');
  const packageNames: string[] = [];
  const pattern = /(?:^|\/)node_modules\/(@[^/\s]+\/[^/\s]+|[^/\s]+)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(normalized)) !== null) {
    if (match[1]) packageNames.push(match[1]);
  }
  if (packageNames.length > 0) return packageNames;

  if (node.includes('>')) {
    const chain = node
      .split('>')
      .map((part) => part.trim())
      .filter(Boolean);
    return chain.length > 0 ? chain : null;
  }

  return null;
}
