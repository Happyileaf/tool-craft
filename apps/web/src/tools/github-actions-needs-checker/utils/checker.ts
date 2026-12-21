import { parseDocument } from 'yaml';

export interface WorkflowPosition {
  line: number;
  column: number;
}

export interface WorkflowParseFailure {
  ok: false;
  error: string;
  errors: string[];
  position?: WorkflowPosition;
}

export interface DependencyEdge {
  /** 声明 needs 的 Job */
  source: string;
  /** 被依赖的 Job */
  target: string;
}

export interface MissingDependency {
  source: string;
  name: string;
  occurrences: number;
}

export interface SelfDependency {
  job: string;
  occurrences: number;
}

export interface DuplicateDependency {
  job: string;
  name: string;
  occurrences: number;
}

export interface InvalidNeeds {
  job: string;
  message: string;
  valueType: string;
  /** 数组内非法条目的下标；整个 needs 值类型错误时为空 */
  index?: number;
}

export interface CyclePath {
  /** 闭合路径，首节点与末节点相同；自依赖为 [job, job] */
  path: string[];
  /** 环内节点，不含末尾重复的闭合节点，按遍历顺序排列 */
  nodes: string[];
  length: number;
  self: boolean;
}

export interface JobInfo {
  name: string;
  /** 所有合法字符串声明，保留重复项及声明顺序 */
  needs: string[];
  /** 去重后的 needs，保持首次声明顺序 */
  uniqueNeeds: string[];
  /** 当前 Job 被哪些已定义 Job 直接依赖 */
  dependents: string[];
  /** 最长依赖路径计算出的层级；无法确定时为 null */
  level: number | null;
  /** 自身是否没有声明 needs（省略 needs、空数组为 true）；整个 needs 值或 Job 配置无法解析时为 null */
  entry: boolean | null;
  /** 有 needs 且 dependents 为空（不含孤立 Job，自依赖会使 dependents 非空）；全局存在非法 needs 时为 null */
  sink: boolean | null;
  /** 无 needs 且没有被其他已定义 Job 依赖；信息不完整时为 null */
  isolated: boolean | null;
  blockedReason: string | null;
}

export interface TopologyLevel {
  level: number;
  jobs: string[];
}

export interface WorkflowSummary {
  jobCount: number;
  /** 已定义 Job 之间的去重依赖边数 */
  edgeCount: number;
  levelCount: number;
  missingCount: number;
  missingReferenceCount: number;
  selfCount: number;
  cycleCount: number;
  multiNodeCycleCount: number;
  duplicateCount: number;
  invalidNeedsCount: number;
}

export interface WorkflowGraph {
  jobs: JobInfo[];
  edges: DependencyEdge[];
  missing: MissingDependency[];
  selfDependencies: SelfDependency[];
  duplicates: DuplicateDependency[];
  invalidNeeds: InvalidNeeds[];
  cycles: CyclePath[];
  levels: TopologyLevel[];
  /** 按层展开的可确定执行顺序，不是完整拓扑时仅含无环部分 */
  order: string[];
  blockedJobs: string[];
  entryJobs: string[];
  sinkJobs: string[];
  isolatedJobs: string[];
  /** 所有 Job 都获得层级时为 true；缺失、环、自依赖或非法 needs 会导致 false */
  topologyComplete: boolean;
  /** 没有非法 needs 时，入口/汇聚/孤立分类才完整可信 */
  classificationComplete: boolean;
  /** 已知合法边中是否无环；存在非法 needs、无法完整判断时为 null */
  acyclic: boolean | null;
  summary: WorkflowSummary;
}

export type WorkflowAnalysis =
  | { ok: true; graph: WorkflowGraph }
  | WorkflowParseFailure;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typeName(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, 'en');
}

function formatYamlError(error: unknown): { message: string; position?: WorkflowPosition } {
  const yamlError = error as {
    message?: string;
    linePos?: Array<{ line: number; col: number }>;
  };
  const rawMessage = yamlError.message ?? '未知 YAML 解析错误';
  const firstLine = (rawMessage.split('\n')[0] ?? rawMessage)
    .replace(/\s+at line \d+, column \d+:?$/, '')
    .trim();
  const location = yamlError.linePos?.[0];
  if (!location) return { message: firstLine };
  return {
    message: `第 ${location.line} 行、第 ${location.col} 列：${firstLine}`,
    position: { line: location.line, column: location.col },
  };
}

function failure(errors: string[], position?: WorkflowPosition): WorkflowParseFailure {
  return {
    ok: false,
    error: errors.join('\n'),
    errors,
    ...(position ? { position } : {}),
  };
}

function analyzeJobs(rawJobs: UnknownRecord): WorkflowGraph {
  const names = Object.keys(rawJobs).sort(compareNames);
  const nameSet = new Set(names);
  const declaredNeeds = new Map<string, string[]>();
  const entryStates = new Map<string, boolean | null>();
  const invalidNeeds: InvalidNeeds[] = [];

  for (const name of names) {
    const rawJob = rawJobs[name];
    // `job-id:` 是 GitHub Actions 中常见的空配置写法，YAML 将其解析为 null。
    const jobConfig = rawJob === null ? {} : rawJob;
    if (!isRecord(jobConfig)) {
      invalidNeeds.push({
        job: name,
        message: `Job "${name}" 的配置必须是映射或空值，实际为 ${typeName(rawJob)}；未解析其 needs`,
        valueType: typeName(rawJob),
      });
      declaredNeeds.set(name, []);
      entryStates.set(name, null);
      continue;
    }

    if (!Object.prototype.hasOwnProperty.call(jobConfig, 'needs')) {
      declaredNeeds.set(name, []);
      entryStates.set(name, true);
      continue;
    }

    const rawNeeds = jobConfig.needs;
    const declarations: Array<{ value: unknown; index?: number }> = [];
    if (typeof rawNeeds === 'string') {
      declarations.push({ value: rawNeeds });
    } else if (Array.isArray(rawNeeds)) {
      rawNeeds.forEach((value, index) => declarations.push({ value, index }));
    } else {
      const issue: InvalidNeeds = {
        job: name,
        message: `Job "${name}" 的 needs 必须是字符串或字符串数组，实际为 ${typeName(rawNeeds)}`,
        valueType: typeName(rawNeeds),
      };
      invalidNeeds.push(issue);
      declaredNeeds.set(name, []);
      entryStates.set(name, null);
      continue;
    }

    entryStates.set(name, Array.isArray(rawNeeds) ? rawNeeds.length === 0 : rawNeeds.trim() === '');
    const validValues: string[] = [];
    for (const declaration of declarations) {
      if (typeof declaration.value !== 'string' || declaration.value.trim() === '') {
        const indexText = declaration.index === undefined ? '' : `数组第 ${declaration.index + 1} 项`;
        const valueText = declaration.value === '' || declaration.value?.toString?.() === ''
          ? '空字符串'
          : typeName(declaration.value);
        const issue: InvalidNeeds = {
          job: name,
          message: `Job "${name}" 的 needs ${indexText}必须是非空字符串，实际为 ${valueText}`,
          valueType: typeName(declaration.value),
          ...(declaration.index === undefined ? {} : { index: declaration.index }),
        };
        invalidNeeds.push(issue);
      } else {
        validValues.push(declaration.value);
      }
    }
    if (typeof rawNeeds === 'string' && validValues.length === 0) {
      entryStates.set(name, null);
    }
    declaredNeeds.set(name, validValues);
  }

  const missingMap = new Map<string, MissingDependency>();
  const selfMap = new Map<string, SelfDependency>();
  const duplicateMap = new Map<string, DuplicateDependency>();
  const uniqueNeedsMap = new Map<string, string[]>();
  const edgeSet = new Set<string>();
  const edges: DependencyEdge[] = [];

  for (const name of names) {
    const declarations = declaredNeeds.get(name) ?? [];
    const counts = new Map<string, number>();
    for (const target of declarations) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
      if (!nameSet.has(target)) {
        const key = `${name}\u0000${target}`;
        const previous = missingMap.get(key);
        if (previous) previous.occurrences += 1;
        else missingMap.set(key, { source: name, name: target, occurrences: 1 });
      } else {
        if (target === name) {
          const previous = selfMap.get(name);
          if (previous) previous.occurrences += 1;
          else selfMap.set(name, { job: name, occurrences: 1 });
        }
        const edgeKey = `${name}\u0000${target}`;
        if (!edgeSet.has(edgeKey)) {
          edgeSet.add(edgeKey);
          edges.push({ source: name, target });
        }
      }
    }

    const uniqueNeeds: string[] = [];
    const seen = new Set<string>();
    for (const target of declarations) {
      if (!seen.has(target)) {
        seen.add(target);
        uniqueNeeds.push(target);
      }
    }
    uniqueNeedsMap.set(name, uniqueNeeds);

    for (const [target, occurrences] of counts) {
      if (occurrences > 1) {
        duplicateMap.set(`${name}\u0000${target}`, {
          job: name,
          name: target,
          occurrences,
        });
      }
    }
  }

  const missing = [...missingMap.values()].sort((a, b) =>
    a.source === b.source ? compareNames(a.name, b.name) : compareNames(a.source, b.source),
  );
  const selfDependencies = [...selfMap.values()].sort((a, b) => compareNames(a.job, b.job));
  const duplicates = [...duplicateMap.values()].sort((a, b) =>
    a.job === b.job ? compareNames(a.name, b.name) : compareNames(a.job, b.job),
  );

  const dependentsMap = new Map<string, string[]>(names.map((name) => [name, []]));
  for (const edge of edges) {
    dependentsMap.get(edge.target)?.push(edge.source);
  }
  for (const dependents of dependentsMap.values()) dependents.sort(compareNames);

  // 只枚举以环内最小 Job 为起点的简单环，避免同一环因旋转而重复。
  const cycles: CyclePath[] = [];
  const adjacency = new Map<string, string[]>();
  for (const name of names) {
    adjacency.set(
      name,
      (uniqueNeedsMap.get(name) ?? [])
        .filter((target) => nameSet.has(target) && target !== name)
        .sort(compareNames),
    );
  }

  function visitCycle(start: string, current: string, path: string[], visited: Set<string>): void {
    for (const next of adjacency.get(current) ?? []) {
      if (next === start) {
        cycles.push({
          path: [...path, start],
          nodes: [...path],
          length: path.length,
          self: false,
        });
      } else if (compareNames(next, start) > 0 && !visited.has(next)) {
        visited.add(next);
        path.push(next);
        visitCycle(start, next, path, visited);
        path.pop();
        visited.delete(next);
      }
    }
  }

  for (const start of names) {
    visitCycle(start, start, [start], new Set([start]));
  }
  for (const self of selfDependencies) {
    cycles.push({
      path: [self.job, self.job],
      nodes: [self.job],
      length: 1,
      self: true,
    });
  }
  cycles.sort((a, b) => {
    const aKey = a.path.join('\u0000');
    const bKey = b.path.join('\u0000');
    return compareNames(aKey, bKey);
  });

  const initialBlockedReason = new Map<string, string>();
  for (const issue of invalidNeeds) {
    if (!initialBlockedReason.has(issue.job)) {
      initialBlockedReason.set(issue.job, 'needs 或 Job 配置存在类型错误');
    }
  }
  for (const item of missing) {
    if (!initialBlockedReason.has(item.source)) {
      initialBlockedReason.set(item.source, `依赖了不存在的 Job：${item.name}`);
    }
  }

  const blockedReason = new Map(initialBlockedReason);
  let changed = true;
  while (changed) {
    changed = false;
    for (const name of names) {
      if (blockedReason.has(name)) continue;
      const blockingNeed = (uniqueNeedsMap.get(name) ?? []).find(
        (target) => blockedReason.has(target),
      );
      if (blockingNeed) {
        blockedReason.set(name, `依赖了无法分层的 Job：${blockingNeed}`);
        changed = true;
      }
    }
  }

  const remaining = new Set(names.filter((name) => !blockedReason.has(name)));
  const pendingCounts = new Map<string, number>();
  for (const name of remaining) {
    pendingCounts.set(
      name,
      (uniqueNeedsMap.get(name) ?? []).filter((target) => remaining.has(target)).length,
    );
  }

  const levels: TopologyLevel[] = [];
  const levelByJob = new Map<string, number>();
  let frontier = names.filter((name) => remaining.has(name) && pendingCounts.get(name) === 0);
  let depth = 0;
  while (frontier.length > 0) {
    const jobsAtLevel = [...frontier].sort(compareNames);
    levels.push({ level: depth, jobs: jobsAtLevel });
    for (const name of jobsAtLevel) levelByJob.set(name, depth);

    const nextFrontier = new Set<string>();
    for (const name of jobsAtLevel) {
      for (const dependent of dependentsMap.get(name) ?? []) {
        if (!remaining.has(dependent)) continue;
        const pending = (pendingCounts.get(dependent) ?? 0) - 1;
        pendingCounts.set(dependent, pending);
        if (pending === 0) nextFrontier.add(dependent);
      }
    }
    frontier = [...nextFrontier];
    depth += 1;
  }

  for (const name of remaining) {
    if (!levelByJob.has(name) && !blockedReason.has(name)) {
      blockedReason.set(name, '位于依赖环中，或间接依赖环内 Job');
    }
  }

  const classificationComplete = invalidNeeds.length === 0;
  const jobInfos: JobInfo[] = names.map((name) => {
    const needs = declaredNeeds.get(name) ?? [];
    const uniqueNeeds = uniqueNeedsMap.get(name) ?? [];
    const entry = entryStates.get(name) ?? null;
    const hasDependents = (dependentsMap.get(name)?.length ?? 0) > 0;
    const sink = classificationComplete
      ? entry === null
        ? null
        : !entry && !hasDependents
      : null;
    const level = levelByJob.get(name) ?? null;
    return {
      name,
      needs,
      uniqueNeeds,
      dependents: [...(dependentsMap.get(name) ?? [])],
      level,
      entry,
      sink,
      isolated: classificationComplete && entry !== null ? entry && !hasDependents : null,
      blockedReason: level === null ? (blockedReason.get(name) ?? '无法确定拓扑层级') : null,
    };
  });

  const entryJobs = jobInfos.filter((job) => job.entry === true).map((job) => job.name);
  const sinkJobs = jobInfos.filter((job) => job.sink === true).map((job) => job.name);
  const isolatedJobs = jobInfos.filter((job) => job.isolated === true).map((job) => job.name);
  const order = levels.flatMap((level) => level.jobs);
  const blockedJobs = jobInfos.filter((job) => job.level === null).map((job) => job.name);
  const missingReferenceCount = missing.reduce((sum, item) => sum + item.occurrences, 0);
  const multiNodeCycleCount = cycles.filter((cycle) => !cycle.self).length;
  const topologyComplete = levels.reduce((sum, level) => sum + level.jobs.length, 0) === names.length;

  return {
    jobs: jobInfos,
    edges,
    missing,
    selfDependencies,
    duplicates,
    invalidNeeds,
    cycles,
    levels,
    order,
    blockedJobs,
    entryJobs,
    sinkJobs,
    isolatedJobs,
    topologyComplete,
    classificationComplete,
    acyclic: invalidNeeds.length > 0 ? null : cycles.length === 0,
    summary: {
      jobCount: names.length,
      edgeCount: edges.length,
      levelCount: levels.length,
      missingCount: missing.length,
      missingReferenceCount,
      selfCount: selfDependencies.length,
      cycleCount: cycles.length,
      multiNodeCycleCount,
      duplicateCount: duplicates.length,
      invalidNeedsCount: invalidNeeds.length,
    },
  };
}

/**
 * 在浏览器/测试运行时本地解析单个 workflow，并构建静态 needs 依赖图。
 * 不执行 YAML 中的任何表达式或 Action，也不访问网络。
 */
export function analyzeWorkflow(input: string): WorkflowAnalysis {
  if (input.trim() === '') {
    return failure(['请输入 workflow YAML 后再分析']);
  }

  let document;
  try {
    document = parseDocument(input, {
      uniqueKeys: true,
      prettyErrors: true,
    });
  } catch (error) {
    const formatted = formatYamlError(error);
    return failure([`YAML 解析失败：${formatted.message}`], formatted.position);
  }

  if (document.errors.length > 0) {
    const formattedErrors = document.errors.slice(0, 8).map((error) => {
      const formatted = formatYamlError(error);
      const duplicateKey = /unique|duplicate|keys must be unique/i.test(error.message);
      return {
        message: duplicateKey
          ? `YAML 存在重复键（可能是重复的 Job id 或 needs 数组项之外的映射键）：${formatted.message}`
          : `YAML 语法错误：${formatted.message}`,
        position: formatted.position,
      };
    });
    return failure(
      formattedErrors.map((item) => item.message),
      formattedErrors[0]?.position,
    );
  }

  const root = document.toJS() as unknown;
  if (!isRecord(root)) {
    return failure(['workflow 顶层必须是 YAML 映射，并包含 jobs 映射']);
  }
  if (!Object.prototype.hasOwnProperty.call(root, 'jobs')) {
    return failure(['缺少顶层 jobs 映射；请粘贴包含 jobs.<job_id> 的单个 workflow']);
  }
  if (!isRecord(root.jobs)) {
    return failure([`jobs 必须是 Job 名称到配置的映射，实际为 ${typeName(root.jobs)}`]);
  }

  const jobNames = Object.keys(root.jobs);
  if (jobNames.length === 0) {
    return failure(['jobs 是空映射，至少声明一个 Job 后才能分析依赖']);
  }

  const invalidKeys = jobNames.filter((name) => name.trim() === '');
  if (invalidKeys.length > 0) {
    return failure(['jobs 中存在空或仅含空白的 Job id，无法构建依赖图']);
  }

  return { ok: true, graph: analyzeJobs(root.jobs) };
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  const text = String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function triState(value: boolean | null): string {
  if (value === null) return 'unknown';
  return value ? 'yes' : 'no';
}

/** 导出与页面完全相同的图分析结果，不重新解析或改变依赖方向。 */
export function buildJsonExport(graph: WorkflowGraph): string {
  return JSON.stringify(graph, null, 2);
}

export function buildCsvExport(graph: WorkflowGraph): string {
  const header = [
    'job',
    'needs_declared',
    'needs_unique',
    'dependents',
    'level',
    'entry',
    'sink',
    'isolated',
    'blocked_reason',
  ];
  const rows = graph.jobs.map((job) => [
    job.name,
    job.needs.join(';'),
    job.uniqueNeeds.join(';'),
    job.dependents.join(';'),
    job.level === null ? '' : String(job.level),
    triState(job.entry),
    triState(job.sink),
    triState(job.isolated),
    job.blockedReason ?? '',
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
