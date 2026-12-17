export type KnownSeverity = 'critical' | 'high' | 'moderate' | 'low' | 'info';

export type SeverityFilter = KnownSeverity | 'unknown';
export type DirectFilter = 'all' | 'direct' | 'transitive' | 'unknown';
export type FixFilter = 'all' | 'available' | 'unavailable' | 'unknown' | 'major';

export type SortField = 'severity' | 'name' | 'direct' | 'fix' | 'paths';
export type SortDirection = 'asc' | 'desc';

export interface AuditAdvisory {
  source: string | number | null;
  title: string | null;
  url: string | null;
  severity: string | null;
  range: string | null;
}

export interface AuditFix {
  name: string | null;
  version: string | null;
  isSemVerMajor: boolean | null;
}

export interface AuditVulnerability {
  name: string;
  severity: string | null;
  isDirect: boolean | null;
  range: string | null;
  via: Array<string | AuditAdvisory> | null;
  effects: string[] | null;
  nodes: string[] | null;
  fixAvailable: AuditFix | boolean | null;
}

export interface AuditSeveritySummary {
  critical: number;
  high: number;
  moderate: number;
  low: number;
  info: number;
}

export interface AuditSummary {
  total: number;
  severity: AuditSeveritySummary;
  unknownSeverity: number;
  direct: number;
  transitive: number;
  unknownDirect: number;
  fixAvailable: number;
  fixUnavailable: number;
  unknownFix: number;
  majorFix: number;
  advisories: number;
  unknownVia: number;
  pathInstances: number;
  unknownNodes: number;
}

export interface AuditReport {
  auditReportVersion: 2;
  vulnerabilities: AuditVulnerability[];
  summary: AuditSummary;
}

export interface AuditFilters {
  query: string;
  severity: SeverityFilter | 'all';
  direct: DirectFilter;
  fix: FixFilter;
}

export interface AuditSort {
  field: SortField;
  direction: SortDirection;
}

export interface FilteredAudit {
  vulnerabilities: AuditVulnerability[];
  summary: AuditSummary;
}

export interface ExportPayload {
  report: AuditReport;
  filters: AuditFilters;
  sort: AuditSort;
  filtered: FilteredAudit;
}

export interface ParseLimits {
  maxInputChars: number;
  maxInputBytes: number;
  maxVulnerabilities: number;
  maxViaPerPackage: number;
  maxListItemsPerPackage: number;
  maxTotalListItems: number;
}
