import type {
  AnalysisSummary,
  ConflictPath,
  FilteredAnalysis,
  GaGroup,
  MavenAnalysis,
  MavenCoordinate,
  MavenFilters,
  MavenModule,
  MavenNode,
  OmissionKind,
  ParseWarning,
  ReasonCode,
  ScopeChange,
  VersionAggregate,
} from './types';

const STANDARD_SCOPES = new Set([
  'compile',
  'provided',
  'runtime',
  'test',
  'system',
  'import',
]);

const COORDINATE_PATTERN = /^[A-Za-z0-9_.-]+(?::[^\s:()]+){3,5}$/;
const MAVEN_EVIDENCE_PATTERN =
  /(?:\[INFO\]|\[WARNING\]|\[ERROR\]|\[DEBUG\]|maven|mvn|reactor summary|build success|build failure)/i;
const BUILD_END_PATTERN =
  /^(?:BUILD SUCCESS|BUILD FAILURE|Reactor Summary(?: for .+)?|Total time:|Finished at:|Final Memory:)$/i;

function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function stripAnsi(text: string): string {
  const ansiPattern = new RegExp(
    `${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`,
    'g',
  );
  return text.replace(ansiPattern, '');
}

function stripLogPrefix(line: string): { text: string; hadPrefix: boolean } {
  const text = stripAnsi(line);
  const match = text.match(/^\s*\[(?:INFO|WARN|WARNING|ERROR|DEBUG|TRACE)\]\s?(.*)$/);
  return match ? { text: match[1] ?? '', hadPrefix: true } : { text, hadPrefix: false };
}

/**
 * 解析 g:a:type:version[:scope]，并兼容带 classifier 的六段或五段形式。
 * 五段且末段是已知 scope 时按 scope 处理，否则按 classifier 处理。
 */
export function parseCoordinate(input: string): MavenCoordinate | null {
  const value = input.trim();
  if (!COORDINATE_PATTERN.test(value)) return null;

  const parts = value.split(':');
  const [groupId, artifactId, type, fourth, fifth, sixth] = parts;
  if (!groupId || !artifactId || !type || !fourth) return null;

  if (parts.length === 4) {
    return {
      groupId,
      artifactId,
      type,
      classifier: null,
      version: fourth,
      scope: null,
    };
  }

  if (parts.length === 5) {
    if (fifth && STANDARD_SCOPES.has(fifth)) {
      return {
        groupId,
        artifactId,
        type,
        classifier: null,
        version: fourth,
        scope: fifth,
      };
    }
    if (!fifth) return null;
    return {
      groupId,
      artifactId,
      type,
      classifier: fourth,
      version: fifth,
      scope: null,
    };
  }

  if (!fifth || !sixth) return null;
  return {
    groupId,
    artifactId,
    type,
    classifier: fourth,
    version: fifth,
    scope: sixth,
  };
}

export function gaOf(coordinate: MavenCoordinate): string {
  return `${coordinate.groupId}:${coordinate.artifactId}`;
}

function pathCoordinate(coordinate: MavenCoordinate): string {
  return `${coordinate.groupId}:${coordinate.artifactId}:${coordinate.version}`;
}

interface AnnotationParse {
  coordinate: MavenCoordinate | null;
  annotations: string[];
  managedFrom: string | null;
  conflictWith: string | null;
  omissionKind: OmissionKind | null;
  scopeChange: ScopeChange | null;
  optional: boolean;
  unclosed: boolean;
}

function parseAnnotations(treeText: string): AnnotationParse {
  const firstParenthesis = treeText.indexOf('(');
  const coordinateText =
    firstParenthesis >= 0 ? treeText.slice(0, firstParenthesis).trim() : treeText.trim();
  const coordinate = parseCoordinate(coordinateText);
  const annotations: string[] = [];
  let managedFrom: string | null = null;
  let conflictWith: string | null = null;
  let omissionKind: OmissionKind | null = null;
  let scopeChange: ScopeChange | null = null;
  let optional = false;

  const suffix = firstParenthesis >= 0 ? treeText.slice(firstParenthesis) : '';
  const annotationPattern = /\(([^()]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = annotationPattern.exec(suffix)) !== null) {
    const annotation = match[1]?.trim();
    if (!annotation) continue;
    annotations.push(annotation);

    const managed = annotation.match(/version\s+managed\s+from\s+([^\s;,)]+)/i);
    if (managed?.[1]) managedFrom = managed[1];

    const conflict = annotation.match(/omitted\s+for\s+conflict\s+with\s+([^\s;,)]+)/i);
    if (conflict) {
      omissionKind = 'conflict';
      conflictWith = conflict[1] ?? null;
    } else if (/omitted\s+for\s+duplicate/i.test(annotation)) {
      if (omissionKind !== 'conflict') omissionKind = 'duplicate';
    } else if (/\bomitted\b/i.test(annotation) && omissionKind === null) {
      omissionKind = 'other';
    }

    const scope = annotation.match(
      /scope\s+(?:changed|updated)\s+from\s+([^\s;,)]+)\s+to\s+([^\s;,)]+)/i,
    );
    if (scope?.[1] && scope[2]) {
      scopeChange = { from: scope[1], to: scope[2], raw: annotation };
    }

    if (/\boptional\b/i.test(annotation)) optional = true;
  }

  const unclosed = /\([^()]*$/.test(suffix);

  return {
    coordinate,
    annotations,
    managedFrom,
    conflictWith,
    omissionKind,
    scopeChange,
    optional: optional || /(?:^|\s)optional(?:\s|$)/i.test(coordinateText),
    unclosed,
  };
}

function emptySummary(): AnalysisSummary {
  return {
    moduleCount: 0,
    dependencyNodeCount: 0,
    directCount: 0,
    transitiveCount: 0,
    effectiveCount: 0,
    omittedCount: 0,
    conflictOmittedCount: 0,
    duplicateOmittedCount: 0,
    otherOmittedCount: 0,
    managedCount: 0,
    scopeChangeCount: 0,
    optionalCount: 0,
    gaCount: 0,
    multiVersionGaCount: 0,
    multipleEffectiveVersionGaCount: 0,
    warningCount: 0,
  };
}

function summarize(
  nodes: MavenNode[],
  groups: GaGroup[],
  moduleCount: number,
  warningCount: number,
): AnalysisSummary {
  const summary = emptySummary();
  summary.moduleCount = moduleCount;
  summary.gaCount = groups.length;
  summary.multiVersionGaCount = groups.filter((group) => group.multiVersion).length;
  summary.multipleEffectiveVersionGaCount = groups.filter(
    (group) => group.hasMultipleEffectiveVersions,
  ).length;
  summary.warningCount = warningCount;

  for (const node of nodes) {
    if (node.root) continue;
    summary.dependencyNodeCount += 1;
    if (node.depth === 1) summary.directCount += 1;
    if (node.depth > 1) summary.transitiveCount += 1;
    if (node.effective) summary.effectiveCount += 1;
    if (node.omitted) summary.omittedCount += 1;
    if (node.status === 'omitted-conflict') summary.conflictOmittedCount += 1;
    if (node.status === 'omitted-duplicate') summary.duplicateOmittedCount += 1;
    if (node.status === 'omitted-other') summary.otherOmittedCount += 1;
    if (node.managedFrom) summary.managedCount += 1;
    if (node.scopeChange) summary.scopeChangeCount += 1;
    if (node.optional) summary.optionalCount += 1;
  }

  return summary;
}

function compareVersions(left: string, right: string): number {
  return compareText(left, right);
}

/** 将节点按 GA 聚合；不会把 managed-from 或 omitted 版本计入生效版本。 */
export function aggregateGroups(nodes: MavenNode[]): GaGroup[] {
  const byGa = new Map<string, MavenNode[]>();
  for (const node of nodes) {
    if (node.root) continue;
    const key = gaOf(node.coordinate);
    const list = byGa.get(key);
    if (list) list.push(node);
    else byGa.set(key, [node]);
  }

  return [...byGa.entries()]
    .map(([key, groupNodes]) => {
      const versionMap = new Map<string, MavenNode[]>();
      for (const node of groupNodes) {
        const version = node.coordinate.version;
        const list = versionMap.get(version);
        if (list) list.push(node);
        else versionMap.set(version, [node]);
      }

      const versions: VersionAggregate[] = [...versionMap.entries()]
        .map(([version, versionNodes]) => ({
          version,
          occurrences: versionNodes.length,
          effectiveOccurrences: versionNodes.filter((node) => node.effective).length,
          omittedOccurrences: versionNodes.filter((node) => node.omitted).length,
          conflictOccurrences: versionNodes.filter(
            (node) => node.status === 'omitted-conflict',
          ).length,
          duplicateOccurrences: versionNodes.filter(
            (node) => node.status === 'omitted-duplicate',
          ).length,
          managedFromVersions: unique(
            versionNodes
              .map((node) => node.managedFrom)
              .filter((value): value is string => value !== null),
          ).sort(compareVersions),
          moduleNames: unique(versionNodes.map((node) => node.moduleName)),
          lines: versionNodes.map((node) => node.line).sort((left, right) => left - right),
        }))
        .sort((left, right) => compareVersions(left.version, right.version));

      const observedVersions = unique([
        ...groupNodes.map((node) => node.coordinate.version),
        ...groupNodes
          .map((node) => node.managedFrom)
          .filter((value): value is string => value !== null),
      ]).sort(compareVersions);
      const effectiveVersions = unique(
        groupNodes.filter((node) => node.effective).map((node) => node.coordinate.version),
      ).sort(compareVersions);
      const omittedVersions = unique(
        groupNodes.filter((node) => node.omitted).map((node) => node.coordinate.version),
      ).sort(compareVersions);
      const managedFromVersions = unique(
        groupNodes
          .map((node) => node.managedFrom)
          .filter((value): value is string => value !== null),
      ).sort(compareVersions);
      const first = groupNodes[0];

      return {
        key,
        groupId: first?.coordinate.groupId ?? key,
        artifactId: first?.coordinate.artifactId ?? key,
        versions,
        observedVersions,
        effectiveVersions,
        omittedVersions,
        managedFromVersions,
        nodeCount: groupNodes.length,
        effectiveCount: groupNodes.filter((node) => node.effective).length,
        omittedCount: groupNodes.filter((node) => node.omitted).length,
        conflictCount: groupNodes.filter((node) => node.status === 'omitted-conflict').length,
        duplicateCount: groupNodes.filter((node) => node.status === 'omitted-duplicate').length,
        managedCount: groupNodes.filter((node) => node.managedFrom !== null).length,
        scopeChangeCount: groupNodes.filter((node) => node.scopeChange !== null).length,
        moduleNames: unique(groupNodes.map((node) => node.moduleName)),
        nodeIds: groupNodes.map((node) => node.id),
        conflictIds: groupNodes.filter((node) => node.omitted).map((node) => node.id),
        multiVersion: observedVersions.length > 1,
        hasMultipleEffectiveVersions: effectiveVersions.length > 1,
      } satisfies GaGroup;
    })
    .sort((left, right) => compareText(left.key, right.key));
}

function toConflictPath(node: MavenNode): ConflictPath {
  return {
    nodeId: node.id,
    line: node.line,
    moduleIndex: node.moduleIndex,
    moduleName: node.moduleName,
    groupId: node.coordinate.groupId,
    artifactId: node.coordinate.artifactId,
    displayedVersion: node.coordinate.version,
    status: node.status,
    omittedFor: node.omissionKind ?? 'other',
    conflictWith: node.conflictWith,
    managedFrom: node.managedFrom,
    path: node.path,
    pathLineNumbers: node.pathLineNumbers,
    rawLine: node.rawLine,
  };
}

function emptyAnalysis(
  status: MavenAnalysis['status'],
  message: string | null,
  warnings: ParseWarning[] = [],
): MavenAnalysis {
  return {
    status,
    message,
    modules: [],
    nodes: [],
    warnings,
    groups: [],
    conflicts: [],
    summary: summarize([], [], 0, warnings.length),
  };
}

interface TreePrefixMatch {
  prefix: string;
  body: string;
}

function matchTreeConnector(text: string): TreePrefixMatch | null {
  const match = text.match(/^([ |]*?)(?:\+-|\\-)\s+(.*)$/);
  if (match?.[2] !== undefined) {
    return { prefix: match[1] ?? '', body: match[2] };
  }
  return null;
}

function looksLikeCoordinateText(text: string): boolean {
  const coordinateText = text.split('(', 1)[0]?.trim() ?? '';
  return coordinateText.includes(':') && !/\s/.test(coordinateText);
}

/**
 * 解析粘贴的 dependency:tree 文本。普通构建日志会忽略；结构或坐标错误只跳过
 * 当前可疑节点并产生带原始行号的 warning，不猜测父节点或补全坐标。
 */
export function parseMavenDependencyTree(input: string): MavenAnalysis {
  if (input.trim().length === 0) {
    return emptyAnalysis('empty', '请粘贴 mvn dependency:tree -Dverbose 的输出。');
  }

  const lines = input.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  let finalContentLine = 0;
  lines.forEach((line, index) => {
    if (line.trim()) finalContentLine = index + 1;
  });
  const modules: MavenModule[] = [];
  const nodes: MavenNode[] = [];
  const warnings: ParseWarning[] = [];
  const hadMavenEvidence = MAVEN_EVIDENCE_PATTERN.test(input);
  let pendingModuleName: string | null = null;
  let currentModule: MavenModule | null = null;
  let currentRoot: MavenNode | null = null;
  let stack: MavenNode[] = [];
  let rootExpected = false;
  let missingRootWarned = false;
  let lastSignificantLine: number | null = null;
  let sawBuildStart = false;
  let sawBuildCompletion = false;

  const warn = (
    line: number | null,
    code: ParseWarning['code'],
    message: string,
    rawLine?: string,
  ): void => {
    warnings.push({ line, code, message, ...(rawLine === undefined ? {} : { rawLine }) });
  };

  const warnMissingRoot = (line: number): void => {
    if (missingRootWarned || currentRoot) return;
    missingRootWarned = true;
    warn(line, 'missing-root', '未找到有效的模块根坐标；没有根的树节点不会被挂载。', lines[line - 1]);
  };

  const closeTree = (): void => {
    currentRoot = null;
    stack = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const rawLine = lines[index] ?? '';
    const { text } = stripLogPrefix(rawLine);
    const clean = text.trim();
    if (!clean) continue;
    lastSignificantLine = lineNumber;

    const building = clean.match(/^Building\s+(\S+)(?:\s+\S+)?$/i);
    if (building?.[1]) {
      closeTree();
      pendingModuleName = building[1];
      rootExpected = false;
      missingRootWarned = false;
      sawBuildStart = true;
      sawBuildCompletion = false;
      continue;
    }

    if (/maven-dependency-plugin:[\w.-]+:tree\b|(?:^|\s)dependency:tree(?:\s|$)/i.test(clean)) {
      closeTree();
      rootExpected = true;
      missingRootWarned = false;
      sawBuildStart = true;
      sawBuildCompletion = false;
      continue;
    }

    if (BUILD_END_PATTERN.test(clean)) {
      if (rootExpected && !currentRoot) warnMissingRoot(lineNumber);
      closeTree();
      rootExpected = false;
      missingRootWarned = false;
      if (/^BUILD (?:SUCCESS|FAILURE)/i.test(clean)) sawBuildCompletion = true;
      continue;
    }

    const tree = matchTreeConnector(text);
    const hasAnyConnector = /(?:\+-|\\-)/.test(text);
    if (!tree && hasAnyConnector) {
      if (rootExpected && !currentRoot) warnMissingRoot(lineNumber);
      warn(
        lineNumber,
        'invalid-indent',
        '无法识别树连接符前的缩进；该行已跳过，请核对 |、空格和层级。',
        rawLine,
      );
      continue;
    }

    if (tree) {
      rootExpected = true;
      if (!currentRoot || !currentModule) {
        warnMissingRoot(lineNumber);
        continue;
      }

      if (tree.prefix.includes('\t') || tree.prefix.length % 3 !== 0) {
        warn(
          lineNumber,
          'invalid-indent',
          `树缩进长度为 ${tree.prefix.length}，不符合常见的三级缩进；未猜测父节点。`,
          rawLine,
        );
        continue;
      }

      const depth = tree.prefix.length / 3 + 1;
      while (stack.length > 0 && (stack[stack.length - 1]?.depth ?? 0) >= depth) {
        stack.pop();
      }
      const parent = stack[stack.length - 1] ?? null;
      if (!parent || parent.depth !== depth - 1) {
        warn(
          lineNumber,
          'orphan-node',
          `第 ${depth} 层节点缺少第 ${depth - 1} 层有效父节点；该行已跳过。`,
          rawLine,
        );
        continue;
      }

      const parsed = parseAnnotations(tree.body);
      if (parsed.unclosed) {
        warn(
          lineNumber,
          'unclosed-annotation',
          '括号标注未闭合，可能是截断输出；未把该行生成完整节点。',
          rawLine,
        );
        if (lineNumber === finalContentLine) {
          warn(lineNumber, 'truncated-output', '最后一条有效内容疑似在标注中途截断。', rawLine);
        }
        continue;
      }
      if (!parsed.coordinate) {
        warn(
          lineNumber,
          'invalid-coordinate',
          '无法识别 groupId:artifactId:type:version[:scope/classifier] 坐标；该行已跳过。',
          rawLine,
        );
        if (lineNumber === finalContentLine && looksLikeCoordinateText(tree.body)) {
          warn(lineNumber, 'truncated-output', '末尾坐标不完整，输出可能被截断。', rawLine);
        }
        continue;
      }

      const status = parsed.omissionKind
        ? parsed.omissionKind === 'conflict'
          ? 'omitted-conflict'
          : parsed.omissionKind === 'duplicate'
            ? 'omitted-duplicate'
            : 'omitted-other'
        : 'effective';
      const reasonCodes: ReasonCode[] = [];
      if (status === 'effective') reasonCodes.push('effective');
      if (status === 'omitted-conflict') reasonCodes.push('omitted-for-conflict');
      if (status === 'omitted-duplicate') reasonCodes.push('omitted-for-duplicate');
      if (status === 'omitted-other') reasonCodes.push('omitted-other');
      if (parsed.managedFrom) reasonCodes.push('version-managed-from');
      if (parsed.scopeChange) reasonCodes.push('scope-changed');
      if (parsed.optional) reasonCodes.push('optional');

      const node: MavenNode = {
        id: `line-${lineNumber}`,
        line: lineNumber,
        rawLine,
        treeText: text.trim(),
        moduleIndex: currentModule.index,
        moduleName: currentModule.name,
        rootLine: currentRoot.line,
        parentId: parent.id,
        depth,
        root: false,
        coordinate: parsed.coordinate,
        status,
        effective: status === 'effective',
        omissionKind: parsed.omissionKind,
        omitted: status !== 'effective',
        conflictWith: parsed.conflictWith,
        managedFrom: parsed.managedFrom,
        scopeChange: parsed.scopeChange,
        optional: parsed.optional,
        annotations: parsed.annotations,
        reasonCodes,
        path: [...parent.path, pathCoordinate(parsed.coordinate)],
        pathLineNumbers: [...parent.pathLineNumbers, lineNumber],
      };
      nodes.push(node);
      currentModule.nodeIds.push(node.id);
      stack.push(node);
      continue;
    }

    if (!currentRoot) {
      const parsed = parseAnnotations(clean);
      const looksCoordinate = looksLikeCoordinateText(clean);
      const rootIndentation = rawLine.replace(
        /^\s*\[(?:INFO|WARN|WARNING|ERROR|DEBUG|TRACE)\]\s?/,
        '',
      );
      const nonInfoLog = /^\s*\[(?:WARN|WARNING|ERROR|DEBUG|TRACE)\]/i.test(rawLine);
      if (
        parsed.coordinate &&
        !parsed.unclosed &&
        !nonInfoLog &&
        !/^\s/.test(rootIndentation)
      ) {
        const moduleIndex = modules.length;
        const moduleName = pendingModuleName ?? parsed.coordinate.artifactId;
        const root: MavenNode = {
          id: `line-${lineNumber}`,
          line: lineNumber,
          rawLine,
          treeText: text.trim(),
          moduleIndex,
          moduleName,
          rootLine: lineNumber,
          parentId: null,
          depth: 0,
          root: true,
          coordinate: parsed.coordinate,
          status: 'effective',
          effective: true,
          omissionKind: null,
          omitted: false,
          conflictWith: null,
          managedFrom: parsed.managedFrom,
          scopeChange: parsed.scopeChange,
          optional: parsed.optional,
          annotations: parsed.annotations,
          reasonCodes: ['effective', ...(parsed.managedFrom ? ['version-managed-from' as const] : [])],
          path: [pathCoordinate(parsed.coordinate)],
          pathLineNumbers: [lineNumber],
        };
        const module: MavenModule = {
          index: moduleIndex,
          name: moduleName,
          rootLine: lineNumber,
          rootCoordinate: parsed.coordinate,
          nodeIds: [root.id],
        };
        modules.push(module);
        currentModule = module;
        currentRoot = root;
        nodes.push(root);
        stack = [root];
        rootExpected = true;
        missingRootWarned = false;
        pendingModuleName = null;
        continue;
      }

      if (looksCoordinate && (rootExpected || hadMavenEvidence)) {
        warn(
          lineNumber,
          parsed.unclosed ? 'unclosed-annotation' : 'invalid-coordinate',
          parsed.unclosed
            ? '疑似根坐标的括号标注未闭合，可能是截断输出；未生成模块根。'
            : '疑似根或依赖坐标无法识别；需要完整的 groupId:artifactId:type:version。',
          rawLine,
        );
        continue;
      }
    } else if (looksLikeCoordinateText(clean) && !/^\s*(?:INFO|WARN|ERROR)/.test(clean)) {
      warn(
        lineNumber,
        'invalid-indent',
        '当前模块已有根节点，但该坐标行缺少 +- 或 \\- 连接符；未将其当作新根或猜测层级。',
        rawLine,
      );
    }
  }

  if (rootExpected && !currentRoot) {
    warnMissingRoot(lastSignificantLine ?? lines.length);
  }

  if (sawBuildStart && !sawBuildCompletion && lastSignificantLine !== null) {
    const alreadyReported = warnings.some(
      (warning) => warning.code === 'truncated-output' && warning.line === lastSignificantLine,
    );
    if (!alreadyReported) {
      warn(
        lastSignificantLine,
        'truncated-output',
        '构建输出未出现 BUILD SUCCESS / BUILD FAILURE；末尾可能被截断，已恢复节点仍需结合原始日志复核。',
        lines[lastSignificantLine - 1],
      );
    }
  }

  if (nodes.length === 0) {
    const hasStructuralProblem = warnings.some((warning) =>
      ['missing-root', 'invalid-indent', 'orphan-node', 'invalid-coordinate', 'unclosed-annotation'].includes(
        warning.code,
      ),
    );
    if (hasStructuralProblem) {
      return emptyAnalysis(
        'unavailable',
        '未能恢复出有效依赖树；请根据行号修复缺失根、缩进或坐标后重试。',
        warnings,
      );
    }
    return emptyAnalysis(
      'no-tree',
      hadMavenEvidence
        ? '未识别到 dependency:tree 坐标。请确认输出包含模块根和 +- / \\- 依赖行；dependency:list 与普通构建日志不受支持。'
        : '未识别到 Maven dependency:tree 文本。请粘贴包含模块根和树连接符的完整输出。',
      warnings,
    );
  }

  const groups = aggregateGroups(nodes);
  const conflicts = nodes.filter((node) => node.omitted).map(toConflictPath);
  const summary = summarize(nodes, groups, modules.length, warnings.length);
  const status = warnings.length > 0 ? 'partial' : 'success';

  return {
    status,
    message:
      status === 'partial'
        ? '已恢复可确认的节点；可疑行未被猜测补全，请结合警告和原始行号复核。'
        : null,
    modules,
    nodes,
    warnings,
    groups,
    conflicts,
    summary,
  };
}

export const DEFAULT_MAVEN_FILTERS: MavenFilters = {
  query: '',
  module: 'all',
  depth: 'all',
  scope: 'all',
  status: 'all',
  onlyMultiVersion: false,
};

function matchesStatus(node: MavenNode, status: MavenFilters['status']): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'effective':
      return node.effective;
    case 'omitted':
      return node.omitted;
    case 'conflict':
      return node.status === 'omitted-conflict';
    case 'duplicate':
      return node.status === 'omitted-duplicate';
    case 'managed':
      return node.managedFrom !== null;
    case 'scope-changed':
      return node.scopeChange !== null;
  }
}

function matchesQuery(node: MavenNode, query: string): boolean {
  if (!query) return true;
  const haystack = [
    gaOf(node.coordinate),
    node.coordinate.version,
    node.coordinate.classifier ?? '',
    node.coordinate.scope ?? '',
    node.moduleName,
    node.conflictWith ?? '',
    node.managedFrom ?? '',
    node.rawLine,
    ...node.path,
  ]
    .join('\n')
    .toLocaleLowerCase();
  return haystack.includes(query);
}

/** 只改变当前视图；完整 analysis 不会被修改，完整导出也不调用此结果。 */
export function filterAnalysis(
  analysis: MavenAnalysis,
  options: Partial<MavenFilters> = {},
): FilteredAnalysis {
  const filters: MavenFilters = { ...DEFAULT_MAVEN_FILTERS, ...options };
  const query = filters.query.trim().toLocaleLowerCase();
  const selected = analysis.nodes.filter((node) => {
    if (node.root) return false;
    if (filters.module !== 'all' && node.moduleIndex !== Number(filters.module)) return false;
    if (filters.depth === 'direct' && node.depth !== 1) return false;
    if (filters.depth === 'transitive' && node.depth <= 1) return false;
    if (filters.scope !== 'all') {
      const scope = node.coordinate.scope ?? 'none';
      if (scope !== filters.scope) return false;
    }
    if (!matchesStatus(node, filters.status)) return false;
    return matchesQuery(node, query);
  });

  let groups = aggregateGroups(selected);
  if (filters.onlyMultiVersion) groups = groups.filter((group) => group.multiVersion);
  const includedIds = new Set(groups.flatMap((group) => group.nodeIds));
  const nodes = selected.filter((node) => includedIds.has(node.id));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const conflicts = nodes.filter((node) => node.omitted).map(toConflictPath);

  return {
    filters: { ...filters, query: filters.query.trim() },
    groups,
    nodes,
    conflicts,
    nodeCount: nodes.length,
    gaCount: groups.length,
    conflictCount: conflicts.length,
  };
}

export function getScopeOptions(analysis: MavenAnalysis): string[] {
  return unique(
    analysis.nodes.filter((node) => !node.root).map((node) => node.coordinate.scope ?? 'none'),
  ).sort(compareText);
}

export function findNode(analysis: MavenAnalysis, id: string): MavenNode | undefined {
  return analysis.nodes.find((node) => node.id === id);
}
