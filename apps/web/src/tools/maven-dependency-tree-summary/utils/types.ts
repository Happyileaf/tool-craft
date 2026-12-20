export type NodeStatus =
  | 'effective'
  | 'omitted-conflict'
  | 'omitted-duplicate'
  | 'omitted-other';

export type OmissionKind = 'conflict' | 'duplicate' | 'other';

export type ReasonCode =
  | 'effective'
  | 'omitted-for-conflict'
  | 'omitted-for-duplicate'
  | 'omitted-other'
  | 'version-managed-from'
  | 'scope-changed'
  | 'optional';

export type WarningCode =
  | 'missing-root'
  | 'invalid-indent'
  | 'orphan-node'
  | 'invalid-coordinate'
  | 'unclosed-annotation'
  | 'truncated-output';

export interface MavenCoordinate {
  groupId: string;
  artifactId: string;
  type: string;
  /** 五段式坐标中的 classifier；普通四段式为 null。 */
  classifier: string | null;
  version: string;
  scope: string | null;
}

export interface ScopeChange {
  from: string;
  to: string;
  raw: string;
}

export interface MavenNode {
  /** 使用全局原始行号生成，重复解析保持稳定。 */
  id: string;
  line: number;
  rawLine: string;
  treeText: string;
  moduleIndex: number;
  moduleName: string;
  rootLine: number;
  parentId: string | null;
  /** 根为 0，直接依赖为 1。 */
  depth: number;
  root: boolean;
  coordinate: MavenCoordinate;
  status: NodeStatus;
  effective: boolean;
  omissionKind: OmissionKind | null;
  omitted: boolean;
  conflictWith: string | null;
  managedFrom: string | null;
  scopeChange: ScopeChange | null;
  optional: boolean;
  annotations: string[];
  reasonCodes: ReasonCode[];
  /** 从模块根到当前节点的 GA:version 路径。 */
  path: string[];
  pathLineNumbers: number[];
}

export interface MavenModule {
  index: number;
  name: string;
  rootLine: number;
  rootCoordinate: MavenCoordinate;
  nodeIds: string[];
}

export interface ParseWarning {
  line: number | null;
  code: WarningCode;
  message: string;
  rawLine?: string;
}

export interface VersionAggregate {
  version: string;
  occurrences: number;
  effectiveOccurrences: number;
  omittedOccurrences: number;
  conflictOccurrences: number;
  duplicateOccurrences: number;
  managedFromVersions: string[];
  moduleNames: string[];
  lines: number[];
}

export interface GaGroup {
  key: string;
  groupId: string;
  artifactId: string;
  versions: VersionAggregate[];
  /** 包含 omitted 节点上显示的版本和 managed-from 的原版本。 */
  observedVersions: string[];
  /** 只包含未标记 omitted 的节点版本。 */
  effectiveVersions: string[];
  omittedVersions: string[];
  managedFromVersions: string[];
  nodeCount: number;
  effectiveCount: number;
  omittedCount: number;
  conflictCount: number;
  duplicateCount: number;
  managedCount: number;
  scopeChangeCount: number;
  moduleNames: string[];
  nodeIds: string[];
  conflictIds: string[];
  /** observedVersions 中不同版本多于一个；不等于存在多个生效版本。 */
  multiVersion: boolean;
  hasMultipleEffectiveVersions: boolean;
}

export interface ConflictPath {
  nodeId: string;
  line: number;
  moduleIndex: number;
  moduleName: string;
  groupId: string;
  artifactId: string;
  displayedVersion: string;
  status: NodeStatus;
  omittedFor: OmissionKind;
  conflictWith: string | null;
  managedFrom: string | null;
  path: string[];
  pathLineNumbers: number[];
  rawLine: string;
}

export interface AnalysisSummary {
  moduleCount: number;
  dependencyNodeCount: number;
  directCount: number;
  transitiveCount: number;
  effectiveCount: number;
  omittedCount: number;
  conflictOmittedCount: number;
  duplicateOmittedCount: number;
  otherOmittedCount: number;
  managedCount: number;
  scopeChangeCount: number;
  optionalCount: number;
  gaCount: number;
  multiVersionGaCount: number;
  multipleEffectiveVersionGaCount: number;
  warningCount: number;
}

export interface MavenAnalysis {
  status: 'empty' | 'no-tree' | 'unavailable' | 'partial' | 'success';
  message: string | null;
  modules: MavenModule[];
  nodes: MavenNode[];
  warnings: ParseWarning[];
  groups: GaGroup[];
  conflicts: ConflictPath[];
  summary: AnalysisSummary;
}

export type DepthFilter = 'all' | 'direct' | 'transitive';
export type StatusFilter =
  | 'all'
  | 'effective'
  | 'omitted'
  | 'conflict'
  | 'duplicate'
  | 'managed'
  | 'scope-changed';

export interface MavenFilters {
  query: string;
  /** all 或模块序号字符串。 */
  module: string;
  depth: DepthFilter;
  scope: string;
  status: StatusFilter;
  onlyMultiVersion: boolean;
}

export interface FilteredAnalysis {
  filters: MavenFilters;
  groups: GaGroup[];
  nodes: MavenNode[];
  conflicts: ConflictPath[];
  nodeCount: number;
  gaCount: number;
  conflictCount: number;
}
