import { parseSource, type IssueDraft } from './parser';
import type {
  AuditFilters,
  AuditIssue,
  AuditReport,
  AuditSummary,
  FileSide,
  FilteredAudit,
  IssueCategory,
  PackageGroup,
  RequirementEntry,
  SourceLocation,
  VersionCore,
  VersionSpecifier,
} from './types';
import {
  compareVersions,
  coreFromRelease,
  parsePep440,
  upperReleaseBoundary,
} from './versions';

type ParsedVersion = VersionCore;

const SIDE_ORDER: Record<FileSide | 'global', number> = {
  requirements: 0,
  constraints: 1,
  global: 2,
};

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

const LIMITATIONS = [
  '仅覆盖常见 PEP 440 版本与操作符，不是完整 PEP 440 / PEP 508 实现。',
  '不判断环境标记真假，不解析依赖树，也不检查包是否存在或版本是否已发布。',
  '不获取 URL / VCS，不校验 hash、漏洞、签名或传递依赖。',
  'include / -r / -c 不会递归读取；跨文件关系只审计直接粘贴的 requirements 与 constraints。',
  '区间矛盾只对可可靠比较的稳定版本求解；无法确定时给出警告，不报告冲突。',
];

function entryLocation(entry: RequirementEntry): SourceLocation {
  return { side: entry.side, startLine: entry.startLine, endLine: entry.endLine };
}

function compareLocations(left: SourceLocation, right: SourceLocation): number {
  return (
    SIDE_ORDER[left.side] - SIDE_ORDER[right.side] ||
    left.startLine - right.startLine ||
    left.endLine - right.endLine
  );
}

function uniqueLocations(entries: RequirementEntry[]): SourceLocation[] {
  const seen = new Set<string>();
  return entries
    .map(entryLocation)
    .filter((location) => {
      const key = `${location.side}:${location.startLine}:${location.endLine}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(compareLocations);
}

function atomText(specifier: VersionSpecifier): string {
  return `${specifier.operator}${specifier.version}`;
}

function entryAtoms(entry: RequirementEntry): string[] {
  return entry.specifiers.map(atomText);
}

function isEligible(entry: RequirementEntry): boolean {
  return (
    entry.status !== 'invalid' &&
    entry.name !== null &&
    entry.marker === null
  );
}

function pinsDefinitelyDiffer(left: VersionSpecifier, right: VersionSpecifier): boolean {
  if (!left.core || !right.core) return false;
  const leftPublic = { ...left.core, local: null };
  const rightPublic = { ...right.core, local: null };
  const publicDifference = compareVersions(leftPublic, rightPublic);
  if (publicDifference !== 0) return true;
  if (left.core.local === null || right.core.local === null) return false;
  return compareVersions(left.core, right.core) !== 0;
}

interface Bound {
  core: ParsedVersion;
  strict: boolean;
}

interface SolveResult {
  unsat: boolean;
  uncertain: boolean;
  entries: RequirementEntry[];
  constraints: string[];
  reason: string;
}

function wildcardBounds(specifier: VersionSpecifier): { lower: Bound; upper: Bound } | null {
  if (!specifier.core) return null;
  const release = specifier.core.release;
  if (specifier.operator === '~=') {
    const keep = release.length - 1;
    if (keep < 1) return null;
    const prefix = release.slice(0, keep);
    return {
      lower: { core: specifier.core, strict: false },
      upper: {
        core: upperReleaseBoundary(specifier.core.epoch, prefix),
        strict: true,
      },
    };
  }
  if (!specifier.wildcard) return null;
  return {
    lower: {
      core: coreFromRelease(specifier.core.epoch, release),
      strict: false,
    },
    upper: {
      core: upperReleaseBoundary(specifier.core.epoch, release),
      strict: true,
    },
  };
}

function wildcardMatches(specifier: VersionSpecifier, version: ParsedVersion): boolean {
  if (!specifier.core || specifier.core.epoch !== version.epoch) return false;
  const prefix = specifier.core.release;
  return prefix.every((part, index) => part === version.release[index]);
}

function emptySolve(entries: RequirementEntry[], reason: string): SolveResult {
  return { unsat: false, uncertain: false, entries, constraints: [], reason };
}

/**
 * 对一组已确认可比较的约束做保守判定。存在精确公开版本时逐一验证；
 * 没有精确版本时只比较上下界和可完整包含正区间的 != 通配排除。
 */
function solveEntries(entries: RequirementEntry[]): SolveResult {
  const considered = entries.filter((entry) =>
    entry.specifiers.some((specifier) => !specifier.arbitrary),
  );
  const constraints = considered.flatMap(entryAtoms);
  if (considered.length === 0) return emptySolve(considered, '没有可求解的版本约束。');

  const exactSpecifiers = considered.flatMap((entry) =>
    entry.specifiers.filter(
      (specifier) =>
        specifier.operator === '==' &&
        !specifier.wildcard &&
        specifier.core !== null &&
        specifier.stableForRange,
    ),
  );
  const exact = exactSpecifiers[0];

  if (exact?.core) {
    const candidate = exact.core;
    let uncertain = false;
    for (const entry of considered) {
      for (const specifier of entry.specifiers) {
        const core = specifier.core;
        if (!core || specifier.arbitrary) continue;
        const comparison = compareVersions(candidate, core);
        let definiteFailure = false;

        if (specifier.operator === '==' && !specifier.wildcard) {
          continue;
        } else if (specifier.operator === '>=') {
          definiteFailure = comparison < 0;
        } else if (specifier.operator === '>') {
          definiteFailure = comparison < 0;
          if (comparison === 0) uncertain = true;
        } else if (specifier.operator === '<=') {
          definiteFailure = comparison > 0;
        } else if (specifier.operator === '<') {
          definiteFailure = comparison >= 0;
        } else if (specifier.operator === '!=') {
          if (specifier.wildcard) {
            definiteFailure = wildcardMatches(specifier, candidate);
          } else if (comparison === 0) {
            if (candidate.local === null && core.local === null) {
              definiteFailure = true;
            } else {
              // local 版本与公开版本的 != 边界不在此作确定结论。
              uncertain = true;
            }
          }
        } else if (specifier.operator === '===' || !specifier.stableForRange) {
          uncertain = true;
        }

        if (specifier.operator === '~=' || (specifier.operator === '==' && specifier.wildcard)) {
          const bounds = wildcardBounds(specifier);
          if (bounds) {
            const lowerComparison = compareVersions(candidate, bounds.lower.core);
            const upperComparison = compareVersions(candidate, bounds.upper.core);
            definiteFailure =
              lowerComparison < 0 ||
              upperComparison > 0 ||
              (upperComparison === 0 && bounds.upper.strict);
          }
        }

        if (definiteFailure) {
          return {
            unsat: true,
            uncertain: false,
            entries: considered,
            constraints,
            reason: `${atomText(exact)} 与 ${atomText(specifier)} 无法同时满足。`,
          };
        }
      }
    }
    return { unsat: false, uncertain, entries: considered, constraints, reason: '' };
  }

  let lower: Bound | null = null;
  let upper: Bound | null = null;
  const excludedWildcards: VersionSpecifier[] = [];

  for (const entry of considered) {
    for (const specifier of entry.specifiers) {
      if (
        !specifier.core ||
        specifier.arbitrary ||
        (!specifier.stableForRange && !specifier.wildcard)
      ) {
        continue;
      }
      const core = specifier.core;
      if (specifier.operator === '>=' || specifier.operator === '>') {
        const candidate = { core, strict: specifier.operator === '>' };
        if (!lower || compareVersions(core, lower.core) > 0) lower = candidate;
        else if (compareVersions(core, lower.core) === 0 && candidate.strict) lower = candidate;
      } else if (specifier.operator === '<=' || specifier.operator === '<') {
        const candidate = { core, strict: specifier.operator === '<' };
        if (!upper || compareVersions(core, upper.core) < 0) upper = candidate;
        else if (compareVersions(core, upper.core) === 0 && candidate.strict) upper = candidate;
      } else if (specifier.operator === '~=' || (specifier.operator === '==' && specifier.wildcard)) {
        const bounds = wildcardBounds(specifier);
        if (!bounds) continue;
        if (!lower || compareVersions(bounds.lower.core, lower.core) > 0) {
          lower = bounds.lower;
        }
        if (!upper || compareVersions(bounds.upper.core, upper.core) < 0) {
          upper = bounds.upper;
        }
      } else if (specifier.operator === '!=' && specifier.wildcard) {
        excludedWildcards.push(specifier);
      }
    }
  }

  if (lower && upper) {
    const comparison = compareVersions(lower.core, upper.core);
    if (comparison > 0 || (comparison === 0 && (lower.strict || upper.strict))) {
      return {
        unsat: true,
        uncertain: false,
        entries: considered,
        constraints,
        reason: `下界 ${lower.strict ? '>' : '>='}${lower.core.release.join('.')} 与上界 ${upper.strict ? '<' : '<='}${upper.core.release.join('.')} 矛盾。`,
      };
    }
  }

  for (const exclusion of excludedWildcards) {
    const excluded = wildcardBounds(exclusion);
    if (!excluded || !lower || !upper) continue;
    const lowerInside = compareVersions(lower.core, excluded.lower.core) >= 0;
    const upperComparison = compareVersions(upper.core, excluded.upper.core);
    const upperInside =
      upperComparison < 0 || (upperComparison === 0 && upper.strict);
    if (lowerInside && upperInside) {
      return {
        unsat: true,
        uncertain: false,
        entries: considered,
        constraints,
        reason: `正版本区间完全落在 ${atomText(exclusion)} 排除的通配范围内。`,
      };
    }
  }

  return { unsat: false, uncertain: false, entries: considered, constraints, reason: '' };
}

function makeDraft(
  code: AuditIssue['code'],
  packageName: string | null,
  message: string,
  entries: RequirementEntry[],
  constraints: string[] = [],
): IssueDraft {
  const category =
    code === 'duplicate-package'
      ? 'duplicate'
      : code.includes('conflict') ||
          code === 'conflicting-pins' ||
          code === 'requirements-constraints-pin-mismatch' ||
          code === 'unsatisfiable-constraints'
        ? 'conflict'
        : code.includes('uncertain')
          ? 'unsupported'
          : 'unsupported';
  const severity =
    category === 'conflict' ? 'error' : code === 'option-registered' ? 'info' : 'warning';
  return {
    code,
    category,
    severity,
    packageName,
    message,
    locations: uniqueLocations(entries),
    constraints: [...new Set(constraints)],
  };
}

function addGroupConflicts(
  name: string,
  entries: RequirementEntry[],
  drafts: IssueDraft[],
): void {
  const bySide = {
    requirements: entries.filter((entry) => entry.side === 'requirements'),
    constraints: entries.filter((entry) => entry.side === 'constraints'),
  };

  for (const side of ['requirements', 'constraints'] as const) {
    const sideEntries = bySide[side];
    if (sideEntries.length > 1) {
      drafts.push(
        makeDraft(
          'duplicate-package',
          name,
          `${side} 中同一规范化包名出现 ${sideEntries.length} 次；请核对是否为有意的多条件声明。`,
          sideEntries,
          sideEntries.flatMap(entryAtoms),
        ),
      );
    }
  }

  const pinsBySide = new Map<FileSide, VersionSpecifier[]>();
  for (const side of ['requirements', 'constraints'] as const) {
    const pins = bySide[side].flatMap((entry) =>
      entry.specifiers.filter(
        (specifier) => specifier.operator === '==' && !specifier.wildcard && specifier.core,
      ),
    );
    pinsBySide.set(side, pins);
    const differs = pins.some((left, index) =>
      pins.slice(index + 1).some((right) => pinsDefinitelyDiffer(left, right)),
    );
    if (differs) {
      const pinnedEntries = sideEntriesWithPins(bySide[side]);
      drafts.push(
        makeDraft(
          'conflicting-pins',
          name,
          `${side} 中存在不同的精确 pin；这些版本不能同时满足。`,
          pinnedEntries,
          pins.map(atomText),
        ),
      );
    }
  }

  const requirementPins = pinsBySide.get('requirements') ?? [];
  const constraintPins = pinsBySide.get('constraints') ?? [];
  const crossPinDiffers = requirementPins.some((left) =>
    constraintPins.some((right) => pinsDefinitelyDiffer(left, right)),
  );
  if (crossPinDiffers) {
    drafts.push(
      makeDraft(
        'requirements-constraints-pin-mismatch',
        name,
        'requirements 的精确 pin 与 constraints 的精确 pin 直接冲突。',
        [...bySide.requirements, ...bySide.constraints].filter((entry) =>
          entry.specifiers.some((specifier) => specifier.exact && !specifier.arbitrary),
        ),
        [...requirementPins, ...constraintPins].map(atomText),
      ),
    );
  }

  const sideSolved = {
    requirements: solveEntries(bySide.requirements),
    constraints: solveEntries(bySide.constraints),
  };

  for (const side of ['requirements', 'constraints'] as const) {
    const result = sideSolved[side];
    const hasPinConflict = drafts.some(
      (draft) =>
        draft.code === 'conflicting-pins' &&
        draft.locations.some((location) => location.side === side),
    );
    if (result.unsat && !hasPinConflict) {
      drafts.push(
        makeDraft(
          'unsatisfiable-constraints',
          name,
          `${side} 中可确定的版本区间矛盾：${result.reason}`,
          result.entries,
          result.constraints,
        ),
      );
    }
  }

  if (
    bySide.requirements.length > 0 &&
    bySide.constraints.length > 0 &&
    !crossPinDiffers &&
    !sideSolved.requirements.unsat &&
    !sideSolved.constraints.unsat
  ) {
    const combined = solveEntries(entries);
    if (combined.unsat) {
      drafts.push(
        makeDraft(
          'requirements-constraints-conflict',
          name,
          `requirements 与 constraints 合并后无解：${combined.reason}`,
          combined.entries,
          combined.constraints,
        ),
      );
    }
  }
}

function sideEntriesWithPins(entries: RequirementEntry[]): RequirementEntry[] {
  return entries.filter((entry) =>
    entry.specifiers.some(
      (specifier) => specifier.operator === '==' && !specifier.wildcard && specifier.core,
    ),
  );
}

function buildPackages(entries: RequirementEntry[], drafts: IssueDraft[]): PackageGroup[] {
  const groups = new Map<string, RequirementEntry[]>();
  for (const entry of entries) {
    if (entry.status === 'invalid' || !entry.name) continue;
    const group = groups.get(entry.name) ?? [];
    group.push(entry);
    groups.set(entry.name, group);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([name, groupEntries]) => {
      const packageDrafts = drafts.filter((draft) => draft.packageName === name);
      const constraints = [
        ...new Set(groupEntries.flatMap((entry) => entry.specifiers.map(atomText))),
      ];
      return {
        name,
        originalNames: [...new Set(groupEntries.map((entry) => entry.originalName).filter((value): value is string => value !== null))],
        extras: [...new Set(groupEntries.flatMap((entry) => entry.extras))],
        entries: [...groupEntries].sort(
          (left, right) =>
            SIDE_ORDER[left.side] - SIDE_ORDER[right.side] ||
            left.startLine - right.startLine ||
            left.endLine - right.endLine,
        ),
        constraints,
        sources: uniqueLocations(groupEntries),
        sides: [...new Set(groupEntries.map((entry) => entry.side))].sort(
          (left, right) => SIDE_ORDER[left] - SIDE_ORDER[right],
        ),
        issueCodes: [...new Set(packageDrafts.flatMap((draft) => [draft.code]))],
        hasError: packageDrafts.some((draft) => draft.severity === 'error'),
        hasWarning: packageDrafts.some((draft) => draft.severity === 'warning'),
      };
    });
}

function finalizeIssues(drafts: IssueDraft[]): AuditIssue[] {
  const sorted = drafts.sort((left, right) => {
    const nameComparison = compareText(left.packageName ?? '', right.packageName ?? '');
    if (nameComparison !== 0) return nameComparison;
    const locationComparison = compareLocations(
      left.locations[0] ?? { side: 'global', startLine: 0, endLine: 0 },
      right.locations[0] ?? { side: 'global', startLine: 0, endLine: 0 },
    );
    return (
      locationComparison ||
      left.code.localeCompare(right.code) ||
      left.message.localeCompare(right.message)
    );
  });
  return sorted.map((draft, index) => ({
    ...draft,
    id: `${draft.code}:${draft.packageName ?? '_'}:${index + 1}`,
  }));
}

function summarize(
  fileStats: AuditReport['fileStats'],
  packages: PackageGroup[],
  issues: AuditIssue[],
): AuditSummary {
  const sum = (key: 'physicalLines' | 'logicalLines' | 'validEntries' | 'invalidEntries' | 'skippedDirectives' | 'registeredEntries') =>
    fileStats.requirements[key] + fileStats.constraints[key];
  return {
    physicalLines: sum('physicalLines'),
    logicalLines: sum('logicalLines'),
    validEntries: sum('validEntries'),
    invalidEntries: sum('invalidEntries'),
    skippedDirectives: sum('skippedDirectives'),
    registeredEntries: sum('registeredEntries'),
    uniquePackages: packages.length,
    duplicates: issues.filter((issue) => issue.category === 'duplicate').length,
    conflicts: issues.filter((issue) => issue.category === 'conflict').length,
    errors: issues.filter((issue) => issue.severity === 'error').length,
    warnings: issues.filter((issue) => issue.severity === 'warning').length,
  };
}

/** 审计两份已粘贴文本；constraints 为 undefined 时表示纯单文件模式。 */
export function auditRequirements(
  requirements: string,
  constraints?: string,
  options: { requireConstraints?: boolean } = {},
): AuditReport {
  const hasConstraintsInput = constraints !== undefined;
  const requirementSource = parseSource('requirements', requirements);
  const constraintSource = parseSource('constraints', constraints ?? '');
  const sources = hasConstraintsInput
    ? [requirementSource, constraintSource]
    : [requirementSource];
  const entries = sources.flatMap((source) => source.entries);
  const drafts: IssueDraft[] = sources.flatMap((source) => source.issues);

  if (!requirements.trim() && (!hasConstraintsInput || !(constraints ?? '').trim())) {
    drafts.push({
      code: 'empty-input',
      category: 'invalid',
      severity: 'error',
      packageName: null,
      message: '请输入 requirements 内容，或同时提供 constraints。',
      locations: [{ side: 'global', startLine: 1, endLine: 1 }],
      constraints: [],
    });
  } else if (hasConstraintsInput && !requirements.trim() && (constraints ?? '').trim()) {
    drafts.push({
      code: 'empty-file',
      category: 'invalid',
      severity: 'error',
      packageName: null,
      message: 'requirements 一侧为空；当前仅能审计 constraints 内部条目。',
      locations: [{ side: 'requirements', startLine: 1, endLine: 1 }],
      constraints: [],
    });
  }

  if (hasConstraintsInput && requirements.trim() && !(constraints ?? '').trim()) {
    drafts.push({
      code: 'empty-file',
      category: 'invalid',
      severity: 'error',
      packageName: null,
      message: options.requireConstraints
        ? '已要求双文件审计，但 constraints 一侧为空。'
        : '双文件审计的 constraints 一侧为空；如仅需单文件审计，请省略 constraints 输入。',
      locations: [{ side: 'constraints', startLine: 1, endLine: 1 }],
      constraints: [],
    });
  }

  const eligibleByName = new Map<string, RequirementEntry[]>();
  for (const entry of entries.filter(isEligible)) {
    if (!entry.name) continue;
    const group = eligibleByName.get(entry.name) ?? [];
    group.push(entry);
    eligibleByName.set(entry.name, group);
  }
  for (const [name, groupEntries] of [...eligibleByName.entries()].sort(([left], [right]) =>
    compareText(left, right),
  )) {
    addGroupConflicts(name, groupEntries, drafts);
  }

  const packages = buildPackages(entries, drafts);
  const issues = finalizeIssues(drafts);
  const fileStats = {
    requirements: requirementSource.fileStats,
    constraints: hasConstraintsInput
      ? constraintSource.fileStats
      : {
          physicalLines: 0,
          logicalLines: 0,
          validEntries: 0,
          invalidEntries: 0,
          skippedDirectives: 0,
          registeredEntries: 0,
        },
  };

  return {
    format: 'python-requirements-audit',
    schemaVersion: 1,
    summary: summarize(fileStats, packages, issues),
    fileStats,
    entries,
    issues,
    packages,
    limitations: LIMITATIONS,
  };
}

export const DEFAULT_FILTERS: AuditFilters = {
  query: '',
  category: 'all',
  side: 'all',
  onlyWithIssues: false,
  sortField: 'name',
  sortDirection: 'asc',
};

function issueMatchesSide(issue: AuditIssue, side: FileSide | 'all'): boolean {
  return side === 'all' || issue.locations.some((location) => location.side === side);
}

export function filterAudit(report: AuditReport, filters: AuditFilters): FilteredAudit {
  const query = filters.query.trim().toLowerCase();
  const issues = report.issues.filter((issue) => {
    if (filters.category !== 'all' && issue.category !== filters.category) return false;
    if (!issueMatchesSide(issue, filters.side)) return false;
    if (query) {
      const haystack = [
        issue.packageName ?? '',
        issue.code,
        issue.message,
        issue.constraints.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const matchingIssuePackages = new Set(
    issues.map((issue) => issue.packageName).filter((name): name is string => name !== null),
  );
  const packages = report.packages
    .filter((group) => {
      if (filters.side !== 'all' && !group.sides.includes(filters.side)) return false;
      if (query && !group.name.includes(query) && !group.originalNames.some((name) => name.toLowerCase().includes(query))) {
        return false;
      }
      if (filters.category !== 'all' && !matchingIssuePackages.has(group.name)) return false;
      if (filters.onlyWithIssues && group.issueCodes.length === 0) return false;
      return true;
    })
    .sort((left, right) => {
      let comparison = 0;
      if (filters.sortField === 'name') comparison = compareText(left.name, right.name);
      if (filters.sortField === 'sources') comparison = left.entries.length - right.entries.length;
      if (filters.sortField === 'constraints') {
        comparison = left.constraints.length - right.constraints.length;
      }
      if (comparison === 0) comparison = compareText(left.name, right.name);
      return filters.sortDirection === 'asc' ? comparison : -comparison;
    });

  const issueCounts: Record<IssueCategory, number> = {
    duplicate: 0,
    conflict: 0,
    invalid: 0,
    unsupported: 0,
    information: 0,
  };
  for (const issue of report.issues) issueCounts[issue.category] += 1;

  return { issues, packages, issueCounts, packageCount: packages.length };
}

export function parseVersion(input: string) {
  return parsePep440(input);
}

export { normalizeName } from './parser';
