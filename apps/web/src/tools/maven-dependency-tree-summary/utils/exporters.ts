import type { MavenAnalysis, MavenNode } from './types';

/** 完整报告始终来自原始 analysis，不接收当前筛选结果。 */
export function buildJsonExport(analysis: MavenAnalysis): string {
  return `${JSON.stringify(
    {
      format: 'maven-dependency-tree-summary',
      version: 1,
      scope: 'complete-unfiltered-parse-result',
      notes: [
        'effectiveVersions only contains nodes without omitted markers.',
        'managedFrom and omitted displayed versions are not treated as effective versions.',
        'No Maven process was executed and no repository or network request was made.',
      ],
      status: analysis.status,
      message: analysis.message,
      summary: analysis.summary,
      modules: analysis.modules,
      nodes: analysis.nodes,
      groups: analysis.groups,
      conflicts: analysis.conflicts,
      warnings: analysis.warnings,
    },
    null,
    2,
  )}\n`;
}

function escapeCsvCell(value: string | number | boolean | null): string {
  let text = value === null ? '' : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function list(value: Array<string | number>): string {
  return value.join(' | ');
}

const CSV_COLUMNS = [
  'nodeId',
  'moduleIndex',
  'moduleName',
  'rootLine',
  'line',
  'depth',
  'isRoot',
  'parentId',
  'groupId',
  'artifactId',
  'ga',
  'type',
  'classifier',
  'displayedVersion',
  'scope',
  'status',
  'effective',
  'omitted',
  'omissionKind',
  'conflictWith',
  'managedFrom',
  'scopeChangeFrom',
  'scopeChangeTo',
  'optional',
  'reasonCodes',
  'path',
  'pathLineNumbers',
  'annotations',
  'rawLine',
] as const;

function nodeRow(node: MavenNode): Array<string | number | boolean | null> {
  return [
    node.id,
    node.moduleIndex,
    node.moduleName,
    node.rootLine,
    node.line,
    node.depth,
    node.root,
    node.parentId,
    node.coordinate.groupId,
    node.coordinate.artifactId,
    `${node.coordinate.groupId}:${node.coordinate.artifactId}`,
    node.coordinate.type,
    node.coordinate.classifier,
    node.coordinate.version,
    node.coordinate.scope,
    node.status,
    node.effective,
    node.omitted,
    node.omissionKind,
    node.conflictWith,
    node.managedFrom,
    node.scopeChange?.from ?? null,
    node.scopeChange?.to ?? null,
    node.optional,
    list(node.reasonCodes),
    node.path.join(' > '),
    list(node.pathLineNumbers),
    list(node.annotations),
    node.rawLine,
  ];
}

/** 每个已确认节点一行，包含根节点；原始行和完整祖先路径均保留。 */
export function buildCsvExport(analysis: MavenAnalysis): string {
  const rows = [CSV_COLUMNS, ...analysis.nodes.map(nodeRow)];
  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`;
}

export const CSV_HEADER = CSV_COLUMNS.join(',');
