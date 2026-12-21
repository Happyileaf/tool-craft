import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  analyzeWorkflow,
  buildCsvExport,
  buildJsonExport,
  type WorkflowGraph,
} from './checker';

function analyze(yaml: string): WorkflowGraph {
  const result = analyzeWorkflow(yaml);
  if (!result.ok) throw new Error(result.error);
  return result.graph;
}

function expectFailure(yaml: string): string {
  const result = analyzeWorkflow(yaml);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('expected analysis failure');
  return result.error;
}

function edgeKeys(graph: WorkflowGraph): string[] {
  return graph.edges.map((edge) => `${edge.source}->${edge.target}`);
}

describe('workflow needs graph', () => {
  it('同时解析字符串和数组 needs，按最长依赖路径分层并分类入口、汇聚与孤立 Job', () => {
    const graph = analyze(`
jobs:
  checkout:
    runs-on: ubuntu-latest
  lint:
    needs: checkout
  unit:
    needs: [checkout, lint]
  e2e:
    needs: lint
  package:
    needs: [unit, e2e]
  deploy:
    needs: package
  docs:
    runs-on: ubuntu-latest
`);

    expect(edgeKeys(graph)).toEqual([
      'deploy->package',
      'e2e->lint',
      'lint->checkout',
      'package->unit',
      'package->e2e',
      'unit->checkout',
      'unit->lint',
    ]);
    expect(graph.levels).toEqual([
      { level: 0, jobs: ['checkout', 'docs'] },
      { level: 1, jobs: ['lint'] },
      { level: 2, jobs: ['e2e', 'unit'] },
      { level: 3, jobs: ['package'] },
      { level: 4, jobs: ['deploy'] },
    ]);
    expect(graph.order).toEqual(['checkout', 'docs', 'lint', 'e2e', 'unit', 'package', 'deploy']);
    expect(graph.entryJobs).toEqual(['checkout', 'docs']);
    expect(graph.sinkJobs).toEqual(['deploy']);
    expect(graph.isolatedJobs).toEqual(['docs']);
    expect(graph.topologyComplete).toBe(true);
    expect(graph.acyclic).toBe(true);
    expect(graph.blockedJobs).toEqual([]);
    expect(graph.summary).toMatchObject({
      jobCount: 7,
      edgeCount: 7,
      levelCount: 5,
      missingCount: 0,
      cycleCount: 0,
    });
  });

  it('固定示例中的 if、matrix、uses 和 needs.<id>.result 不会增加依赖边', () => {
    const graph = analyze(DEFAULT_SAMPLE_INPUT);

    expect(graph.jobs.map((job) => job.name)).toEqual([
      'build',
      'deploy',
      'docs',
      'lint',
      'notify',
      'prepare',
      'security',
      'test',
    ]);
    expect(edgeKeys(graph).sort()).toEqual([
      'build->lint',
      'deploy->build',
      'deploy->security',
      'deploy->test',
      'lint->prepare',
      'notify->deploy',
      'security->prepare',
      'test->lint',
      'test->prepare',
    ].sort());
    expect(graph.jobs.find((job) => job.name === 'docs')?.level).toBe(0);
    expect(graph.isolatedJobs).toEqual(['docs']);
    expect(graph.topologyComplete).toBe(true);

    const json = buildJsonExport(graph);
    const exported = JSON.parse(json) as WorkflowGraph;
    expect(exported.edges).toEqual(graph.edges);
    expect(exported.levels).toEqual(graph.levels);

    const csv = buildCsvExport(graph);
    expect(csv).toContain('"job","needs_declared"');
    expect(csv).toContain('"deploy","build;test;security"');
    expect(csv).toContain('"docs","","","","0","yes","no","yes",""');
  });

  it('定位缺失 Job 和重复 needs，同时继续分层无关及可确定的无环部分', () => {
    const graph = analyze(`
jobs:
  build:
    needs: [lint, lint, deleted-job, deleted-job]
  lint:
    needs: [setup]
  setup:
  independent:
  release:
    needs: build
`);

    expect(graph.missing).toEqual([
      { source: 'build', name: 'deleted-job', occurrences: 2 },
    ]);
    expect(graph.summary.missingCount).toBe(1);
    expect(graph.summary.missingReferenceCount).toBe(2);
    expect(graph.duplicates).toEqual([
      { job: 'build', name: 'deleted-job', occurrences: 2 },
      { job: 'build', name: 'lint', occurrences: 2 },
    ]);
    expect(graph.edges).toEqual([
      { source: 'build', target: 'lint' },
      { source: 'lint', target: 'setup' },
      { source: 'release', target: 'build' },
    ]);
    expect(graph.levels).toEqual([
      { level: 0, jobs: ['independent', 'setup'] },
      { level: 1, jobs: ['lint'] },
    ]);
    expect(graph.order).toEqual(['independent', 'setup', 'lint']);
    expect(graph.blockedJobs).toEqual(['build', 'release']);
    expect(graph.jobs.find((job) => job.name === 'build')?.level).toBeNull();
    expect(graph.jobs.find((job) => job.name === 'release')?.blockedReason).toContain('build');
    expect(graph.topologyComplete).toBe(false);
    expect(graph.acyclic).toBe(true);
    expect(graph.entryJobs).toEqual(['independent', 'setup']);
    expect(graph.sinkJobs).toEqual(['release']);
  });

  it('定位自依赖及至少两个多节点环，给出闭合路径且只保留可确定的局部层级', () => {
    const valid = analyze(`
jobs:
  self:
    needs: self
  a:
    needs: [c, feeder]
  b:
    needs: a
  c:
    needs: b
  x:
    needs: z
  y:
    needs: x
  z:
    needs: y
  before-cycle:
  feeder:
    needs: before-cycle
  after:
    needs: a
  clean:
    needs: before-cycle
`);

    expect(valid.selfDependencies).toEqual([{ job: 'self', occurrences: 1 }]);
    expect(valid.summary.multiNodeCycleCount).toBe(2);
    expect(valid.cycles).toHaveLength(3);
    expect(valid.cycles.map((cycle) => cycle.path)).toEqual(
      expect.arrayContaining([
        ['a', 'c', 'b', 'a'],
        ['x', 'z', 'y', 'x'],
        ['self', 'self'],
      ]),
    );
    for (const cycle of valid.cycles) {
      expect(cycle.path[0]).toBe(cycle.path[cycle.path.length - 1]);
      expect(new Set(cycle.nodes).size).toBe(cycle.nodes.length);
    }
    expect(valid.levels).toEqual([
      { level: 0, jobs: ['before-cycle'] },
      { level: 1, jobs: ['clean', 'feeder'] },
    ]);
    expect(valid.blockedJobs).toEqual(['a', 'after', 'b', 'c', 'self', 'x', 'y', 'z'].sort());
    expect(valid.topologyComplete).toBe(false);
    expect(valid.acyclic).toBe(false);
    expect(valid.entryJobs).toEqual(['before-cycle']);
  });

  it('枚举重叠环的所有简单闭合路径，不因同一环的不同旋转重复报告', () => {
    const graph = analyze(`
jobs:
  a:
    needs: [b, c]
  b:
    needs: a
  c:
    needs: a
`);

    expect(graph.cycles.map((cycle) => cycle.path)).toEqual([
      ['a', 'b', 'a'],
      ['a', 'c', 'a'],
    ]);
    expect(graph.cycles.every((cycle) => cycle.path[0] === 'a')).toBe(true);
  });
});

describe('workflow input validation', () => {
  it('报告 YAML 语法错误及行列，不输出图或无循环结论', () => {
    const error = expectFailure('jobs: [\n  broken\n');
    expect(error).toContain('YAML 语法错误');
    expect(error).toMatch(/第 \d+ 行、第 \d+ 列/);

    const result = analyzeWorkflow('jobs: [\n');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.position?.line).toBeGreaterThan(0);
  });

  it('使用 parseDocument uniqueKeys 报告重复 job key', () => {
    const error = expectFailure(`
jobs:
  build:
    needs: setup
  build:
    needs: test
`);
    expect(error).toContain('重复键');
    expect(error).toContain('第 5 行');
  });

  it('明确处理缺少 jobs、jobs 类型错误、空 jobs 和空输入', () => {
    expect(expectFailure('name: only-on\non: push\n')).toContain('缺少顶层 jobs');
    expect(expectFailure('jobs: []\n')).toContain('jobs 必须是');
    expect(expectFailure('jobs: {}\n')).toContain('空映射');
    expect(expectFailure('   \n')).toContain('请输入');
    expect(expectFailure('- one\n- two\n')).toContain('顶层必须是 YAML 映射');
  });

  it('needs 为映射、数字、null 或数组含非法项时明确报错，不伪造完整拓扑', () => {
    const nullNeeds = analyze(`
jobs:
  a:
    needs: null
  b:
    needs: a
  ok:
`);
    expect(nullNeeds.invalidNeeds[0]).toMatchObject({ job: 'a', valueType: 'null' });
    expect(nullNeeds.levels).toEqual([{ level: 0, jobs: ['ok'] }]);
    expect(nullNeeds.topologyComplete).toBe(false);
    expect(nullNeeds.acyclic).toBeNull();
    expect(nullNeeds.entryJobs).toEqual(['ok']);
    expect(nullNeeds.sinkJobs).toEqual([]);
    expect(nullNeeds.isolatedJobs).toEqual([]);
    expect(nullNeeds.jobs.find((job) => job.name === 'b')?.entry).toBe(false);
    expect(nullNeeds.jobs.find((job) => job.name === 'ok')?.sink).toBeNull();
    expect(nullNeeds.jobs.find((job) => job.name === 'ok')?.isolated).toBeNull();

    const invalidArray = analyze(`
jobs:
  a:
    needs: [ok, 42, null, ""]
  ok:
  mapping:
    needs: { job: ok }
  numeric:
    needs: 7
`);
    expect(invalidArray.invalidNeeds).toHaveLength(5);
    expect(invalidArray.invalidNeeds.map((issue) => issue.job)).toEqual([
      'a', 'a', 'a', 'mapping', 'numeric',
    ]);
    expect(invalidArray.invalidNeeds[0]?.index).toBe(1);
    expect(invalidArray.summary.invalidNeedsCount).toBe(5);
    expect(invalidArray.jobs.find((job) => job.name === 'a')?.entry).toBe(false);
    expect(invalidArray.jobs.find((job) => job.name === 'mapping')?.entry).toBeNull();
    expect(invalidArray.edges).toEqual([{ source: 'a', target: 'ok' }]);
    expect(invalidArray.levels).toEqual([{ level: 0, jobs: ['ok'] }]);
    expect(invalidArray.classificationComplete).toBe(false);
    expect(invalidArray.jobs.find((job) => job.name === 'ok')?.sink).toBeNull();
    expect(invalidArray.topologyComplete).toBe(false);

    const emptyJob = analyze('jobs:\n  a:\n');
    expect(emptyJob.invalidNeeds).toEqual([]);
    expect(emptyJob.jobs[0]?.entry).toBe(true);
    expect(emptyJob.topologyComplete).toBe(true);

    const scalarJob = analyze('jobs:\n  a: not-a-job-mapping\n');
    expect(scalarJob.invalidNeeds[0]).toMatchObject({ job: 'a', valueType: 'string' });
    expect(scalarJob.topologyComplete).toBe(false);

    const blankString = analyze('jobs:\n  a:\n    needs: "   "\n  b:\n    needs: a\n');
    expect(blankString.invalidNeeds).toHaveLength(1);
    expect(blankString.jobs.find((job) => job.name === 'a')?.entry).toBeNull();
    expect(blankString.jobs.find((job) => job.name === 'b')?.entry).toBe(false);
    expect(blankString.topologyComplete).toBe(false);
  });

  it('空 needs 数组是合法入口；重复依赖只告警一次并保留原始声明', () => {
    const graph = analyze(`
jobs:
  a:
    needs: []
  b:
    needs: a
  c:
    needs: [b, b, a]
`);
    expect(graph.jobs.find((job) => job.name === 'a')?.entry).toBe(true);
    expect(graph.jobs.find((job) => job.name === 'c')?.needs).toEqual(['b', 'b', 'a']);
    expect(graph.jobs.find((job) => job.name === 'c')?.uniqueNeeds).toEqual(['b', 'a']);
    expect(graph.edges).toHaveLength(3);
    expect(graph.duplicates).toEqual([{ job: 'c', name: 'b', occurrences: 2 }]);
    expect(graph.topologyComplete).toBe(true);
    expect(graph.acyclic).toBe(true);
  });

  it('不把 YAML 1.1 的 on 布尔兼容问题误报为 workflow 错误', () => {
    const graph = analyze(`
on: push
jobs:
  build:
    needs: []
`);
    expect(graph.summary.jobCount).toBe(1);
    expect(graph.acyclic).toBe(true);
  });
});
