export type FileSide = 'requirements' | 'constraints';
export type IssueSeverity = 'error' | 'warning' | 'info';
export type IssueCategory =
  | 'duplicate'
  | 'conflict'
  | 'invalid'
  | 'unsupported'
  | 'information';
export type EntryKind =
  | 'requirement'
  | 'direct-url'
  | 'editable'
  | 'vcs'
  | 'local-path'
  | 'option'
  | 'include'
  | 'invalid';
export type EntryStatus = 'supported' | 'registered' | 'unsupported' | 'invalid';
export type SortField = 'name' | 'sources' | 'constraints';
export type SortDirection = 'asc' | 'desc';

export type IssueCode =
  | 'empty-input'
  | 'empty-file'
  | 'dangling-continuation'
  | 'invalid-line'
  | 'invalid-name'
  | 'invalid-extras'
  | 'invalid-specifier'
  | 'missing-version'
  | 'duplicate-package'
  | 'duplicate-exact-pin'
  | 'conflicting-pins'
  | 'unsatisfiable-constraints'
  | 'requirements-constraints-pin-mismatch'
  | 'requirements-constraints-conflict'
  | 'uncertain-constraints'
  | 'marker-not-evaluated'
  | 'prerelease-range-uncertain'
  | 'local-version-range-uncertain'
  | 'arbitrary-equality-uncertain'
  | 'url-not-fetched'
  | 'editable-not-audited'
  | 'hash-not-verified'
  | 'include-not-resolved'
  | 'option-registered'
  | 'unsupported-option';

export interface SourceLocation {
  side: FileSide | 'global';
  startLine: number;
  endLine: number;
}

export interface VersionCore {
  epoch: string;
  release: string[];
  preKind: 'a' | 'b' | 'rc' | null;
  preNumber: string;
  post: string | null;
  dev: string | null;
  local: string[] | null;
}

export interface VersionSpecifier {
  operator: string;
  version: string;
  normalizedVersion: string;
  core: VersionCore | null;
  wildcard: boolean;
  exact: boolean;
  arbitrary: boolean;
  stableForRange: boolean;
}

export interface RequirementEntry {
  id: string;
  side: FileSide;
  startLine: number;
  endLine: number;
  raw: string;
  kind: EntryKind;
  status: EntryStatus;
  originalName: string | null;
  name: string | null;
  extras: string[];
  specifiers: VersionSpecifier[];
  marker: string | null;
  hashes: string[];
  reference: string | null;
  analyzable: boolean;
  issueCodes: IssueCode[];
}

export interface AuditIssue {
  id: string;
  code: IssueCode;
  category: IssueCategory;
  severity: IssueSeverity;
  packageName: string | null;
  message: string;
  locations: SourceLocation[];
  constraints: string[];
}

export interface FileStats {
  physicalLines: number;
  logicalLines: number;
  validEntries: number;
  invalidEntries: number;
  skippedDirectives: number;
  registeredEntries: number;
}

export interface AuditSummary {
  physicalLines: number;
  logicalLines: number;
  validEntries: number;
  invalidEntries: number;
  skippedDirectives: number;
  registeredEntries: number;
  uniquePackages: number;
  duplicates: number;
  conflicts: number;
  errors: number;
  warnings: number;
}

export interface PackageGroup {
  name: string;
  originalNames: string[];
  extras: string[];
  entries: RequirementEntry[];
  constraints: string[];
  sources: SourceLocation[];
  sides: FileSide[];
  issueCodes: IssueCode[];
  hasError: boolean;
  hasWarning: boolean;
}

export interface AuditReport {
  format: 'python-requirements-audit';
  schemaVersion: 1;
  summary: AuditSummary;
  fileStats: Record<FileSide, FileStats>;
  entries: RequirementEntry[];
  issues: AuditIssue[];
  packages: PackageGroup[];
  limitations: string[];
}

export interface AuditOptions {
  /** 默认 false：constraints 为空时不提示；显式审计 constraints 时传 true。 */
  requireConstraints?: boolean;
}

export interface AuditFilters {
  query: string;
  category: IssueCategory | 'all';
  side: FileSide | 'all';
  onlyWithIssues: boolean;
  sortField: SortField;
  sortDirection: SortDirection;
}

export interface FilteredAudit {
  issues: AuditIssue[];
  packages: PackageGroup[];
  issueCounts: Record<IssueCategory, number>;
  packageCount: number;
}
