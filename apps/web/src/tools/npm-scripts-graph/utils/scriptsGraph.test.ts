import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  analyzePackageJson,
  getScriptInspection,
  type ScriptGraph,
} from './scriptsGraph';

function analyze(scripts: Record<string, unknown>): ScriptGraph {
  const result = analyzePackageJson(JSON.stringify({ scripts }));
  if (!result.ok) throw new Error(result.error);
  return result.graph;
}

function edgeKeys(graph: ScriptGraph): string[] {
  return graph.edges.map((edge) => `${edge.source}->${edge.target}:${edge.kind}`);
}

describe('analyzePackageJson', () => {
  it('保留全部脚本，并建立存在的 pre/post 生命周期关联', () => {
    const graph = analyze({
      build: 'tsc',
      prebuild: 'clean',
      postbuild: 'node report.js',
      clean: 'rimraf dist',
      test: 'vitest run',
      pretest: 'npm run build',
      orphanpost: 'echo no main script',
    });

    expect(graph.scripts.map((script) => script.name)).toEqual([
      'build',
      'clean',
      'orphanpost',
      'postbuild',
      'prebuild',
      'pretest',
      'test',
    ]);
    expect(edgeKeys(graph)).toEqual(
      expect.arrayContaining([
        'prebuild->build:pre',
        'build->postbuild:post',
        'pretest->test:pre',
        'pretest->build:run',
      ]),
    );
    expect(graph.edges.some((edge) => edge.source === 'orphanpost')).toBe(false);
    expect(graph.missing).toHaveLength(0);
  });

  it('不把 pre 先于关联当成主动调用或循环，但能发现 pretest 内 npm test 的真实递归', () => {
    const falseCycle = analyze({
      prebuild: 'echo clean',
      build: 'npm run prebuild',
    });

    expect(edgeKeys(falseCycle)).toEqual(
      expect.arrayContaining(['prebuild->build:pre', 'build->prebuild:run']),
    );
    expect(falseCycle.cycles).toEqual([]);
    expect(getScriptInspection(falseCycle, 'prebuild')?.direct).toEqual([]);
    expect(getScriptInspection(falseCycle, 'build')?.direct.map((node) => node.name)).toEqual([
      'prebuild',
    ]);

    const recursion = analyze({
      pretest: 'npm test',
      test: 'vitest run',
    });

    expect(recursion.cycles).toEqual([
      { path: ['pretest', 'test', 'pretest'], self: false },
    ]);
    expect(getScriptInspection(recursion, 'test')?.direct).toEqual([]);
    expect(getScriptInspection(recursion, 'test')?.indirect).toEqual([]);
  });

  it('识别 npm run、常见参数和 npm 简写，但不把后续位置参数当成脚本', () => {
    const graph = analyze({
      build: 'npm run clean && npm --silent run build:assets',
      'build:assets': 'npm run --if-present lint -- --fix',
      clean: 'echo clean',
      lint: 'eslint .',
      custom: 'npm run test:unit extra -- --watch',
      'test:unit': 'vitest run',
      shorthand: 'npm test && npm t && npm start && npm run-script lint',
      start: 'node server.js',
      test: 'vitest',
    });

    expect(edgeKeys(graph)).toEqual(
      expect.arrayContaining([
        'build->clean:run',
        'build->build:assets:run',
        'build:assets->lint:run',
        'custom->test:unit:run',
        'shorthand->test:shorthand',
        'shorthand->start:shorthand',
        'shorthand->lint:run',
      ]),
    );
    expect(graph.edges.some((edge) => edge.target === 'extra')).toBe(false);
    expect(graph.edges.some((edge) => edge.target === '--watch')).toBe(false);
    expect(graph.edges.filter((edge) => edge.target === 'test' && edge.kind === 'shorthand')).toHaveLength(1);
    expect(graph.warnings).toHaveLength(0);
  });

  it('仅在自定义简写目标确实存在时建边，不把未知 npm 内置命令当作缺失脚本', () => {
    const graph = analyze({
      deploy: 'npm run build && npm release && npm audit && npm unknown',
      release: 'npm pack',
      build: 'tsc',
    });

    expect(edgeKeys(graph)).toEqual(
      expect.arrayContaining(['deploy->build:run', 'deploy->release:shorthand']),
    );
    expect(graph.missing).toHaveLength(0);
    expect(graph.warnings).toHaveLength(0);
  });

  it('识别显式 npm run 缺失引用，并单独标记 --if-present 的可选缺失', () => {
    const graph = analyze({
      build: 'npm run missing && npm run --if-present optional-missing',
    });

    expect(graph.missing).toEqual([
      expect.objectContaining({ name: 'missing', optional: false, requiredReferences: 1 }),
      expect.objectContaining({ name: 'optional-missing', optional: true, optionalReferences: 1 }),
    ]);
    expect(graph.edges.find((edge) => edge.target === 'missing')?.optional).toBe(false);
    expect(graph.edges.find((edge) => edge.target === 'optional-missing')?.optional).toBe(true);
  });

  it('识别目标后、-- 前的 --if-present，但忽略 -- 后的脚本参数', () => {
    const graph = analyze({
      before: 'npm run --if-present missing-before',
      after: 'npm run missing-after --if-present',
      afterValue: 'npm run missing-value --if-present=true',
      explicitRequired: 'npm run missing-required --if-present=false',
      forwarded: 'npm run missing-forwarded -- --if-present',
    });

    expect(graph.missing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'missing-before', optional: true }),
        expect.objectContaining({ name: 'missing-after', optional: true }),
        expect.objectContaining({ name: 'missing-value', optional: true }),
        expect.objectContaining({ name: 'missing-required', optional: false }),
        expect.objectContaining({ name: 'missing-forwarded', optional: false }),
      ]),
    );
  });

  it('将 --workspaces/-ws 及其 true 值视为外部范围，false 仍分析当前清单', () => {
    const external = analyze({
      all: 'npm run missing-all --workspaces',
      short: 'npm run missing-short -ws',
      explicit: 'npm run missing-explicit --workspaces=true',
      before: 'npm run --workspaces missing-before',
    });

    expect(external.edges).toHaveLength(0);
    expect(external.missing).toHaveLength(0);
    expect(external.warnings).toHaveLength(4);
    expect(external.warnings.every((warning) => warning.code === 'external-scope')).toBe(true);

    const local = analyze({
      local: 'npm run missing-local --workspaces=false',
      short: 'npm run missing-short -ws=false',
    });
    expect(local.missing.map((missing) => missing.name)).toEqual([
      'missing-local',
      'missing-short',
    ]);
    expect(local.warnings).toHaveLength(0);
  });

  it('不误识别 npx、第三方 binary、普通参数、echo 文本和引号中的 npm', () => {
    const graph = analyze({
      build: 'npx eslint . && eslint npm run fake && echo "npm run quoted" && \'npm run single\' && npm exec missing-tool',
      lint: 'eslint .',
    });

    expect(graph.edges).toHaveLength(0);
    expect(graph.missing).toHaveLength(0);
    expect(graph.warnings).toHaveLength(0);
  });

  it('支持环境变量赋值、管道和命令分隔符后的 npm，同时忽略普通重定向文本', () => {
    const graph = analyze({
      ci: 'NODE_ENV=production npm run build; printf "npm run fake" | tee log.txt || npm run lint',
      build: 'tsc',
      lint: 'eslint .',
    });

    expect(edgeKeys(graph)).toEqual(
      expect.arrayContaining(['ci->build:run', 'ci->lint:run']),
    );
    expect(graph.edges.some((edge) => edge.target === 'fake')).toBe(false);
  });

  it('双引号中的撇号不会开启单引号状态或遮蔽后续命令', () => {
    const graph = analyze({
      ci: 'echo "it\'s fine" && npm run lint',
      lint: 'eslint .',
    });

    expect(graph.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual(['ci->lint']);
    expect(graph.warnings).toHaveLength(0);
  });

  it('对动态脚本名和命令替换产生明确警告，同时保留可确定的边', () => {
    const variableGraph = analyze({
      build: 'npm run $TARGET',
      fixed: 'npm run lint',
      lint: 'eslint .',
    });
    expect(variableGraph.edges).toHaveLength(1);
    expect(variableGraph.edges[0]).toMatchObject({ source: 'fixed', target: 'lint' });
    expect(variableGraph.missing).toHaveLength(0);
    expect(variableGraph.warnings).toEqual([
      expect.objectContaining({ script: 'build', code: 'dynamic-command' }),
    ]);

    const substitutionGraph = analyze({
      build: `npm run $(node choose-script) && npm run lint`,
      lint: 'eslint .',
    });
    expect(substitutionGraph.edges.map((edge) => edge.target)).toEqual(['lint']);
    expect(substitutionGraph.warnings).toEqual([
      expect.objectContaining({ script: 'build', code: 'command-substitution' }),
    ]);
  });

  it('对跨 workspace 或 --prefix 调用保持保守，不归入当前清单', () => {
    const graph = analyze({
      build: 'npm run other --workspace @scope/app && npm --prefix ../other run elsewhere',
      lint: 'eslint .',
    });

    expect(graph.edges).toHaveLength(0);
    expect(graph.missing).toHaveLength(0);
    expect(graph.warnings.every((warning) => warning.code === 'external-scope')).toBe(true);
  });

  it('检测自环、直接环和间接环，并给出完整路径', () => {
    const graph = analyze({
      a: 'npm run b',
      b: 'npm run c',
      c: 'npm run a',
      self: 'npm run self',
      lone: 'echo ok',
    });

    expect(graph.cycles).toEqual(
      expect.arrayContaining([
        { path: ['self', 'self'], self: true },
        { path: ['a', 'b', 'c', 'a'], self: false },
      ]),
    );
    expect(graph.summary.cycleCount).toBe(2);
  });

  it('恰好达到 100 个简单环时不标记截断，超过上限才标记', () => {
    const atLimitScripts: Record<string, string> = {};
    for (let index = 0; index < 100; index += 1) {
      const name = `self-${String(index).padStart(3, '0')}`;
      atLimitScripts[name] = `npm run ${name}`;
    }
    const atLimit = analyze(atLimitScripts);
    expect(atLimit.cycles).toHaveLength(100);
    expect(atLimit.cyclesTruncated).toBe(false);

    atLimitScripts['self-100'] = 'npm run self-100';
    const overLimit = analyze(atLimitScripts);
    expect(overLimit.cycles).toHaveLength(100);
    expect(overLimit.cyclesTruncated).toBe(true);
  });

  it('长脚本链使用迭代遍历，不因递归 DFS 栈溢出而失败', () => {
    const scripts: Record<string, string> = {};
    const count = 20_000;
    for (let index = 0; index < count; index += 1) {
      const current = `chain-${String(index).padStart(5, '0')}`;
      const next = `chain-${String(index + 1).padStart(5, '0')}`;
      scripts[current] = index === count - 1 ? 'echo done' : `npm run ${next}`;
    }

    const graph = analyze(scripts);
    expect(graph.scripts).toHaveLength(count);
    expect(graph.cycles).toEqual([]);
    expect(graph.cyclesTruncated).toBe(true);
  });

  it('选中脚本时列出直接、间接可达节点及最短路径，不重复展示直接节点', () => {
    const graph = analyze({
      a: 'npm run b && npm run missing-one',
      b: 'npm run c && npm run missing-deep',
      c: 'npm run d',
      d: 'echo done',
      lonely: 'echo ok',
    });
    const inspection = getScriptInspection(graph, 'a');

    expect(inspection?.direct.map((node) => node.name)).toEqual(['b', 'missing-one']);
    expect(inspection?.indirect).toEqual([
      expect.objectContaining({ name: 'c', depth: 2, path: ['a', 'b', 'c'] }),
      expect.objectContaining({ name: 'missing-deep', depth: 2, missing: true }),
      expect.objectContaining({ name: 'd', depth: 3, path: ['a', 'b', 'c', 'd'] }),
    ]);
    expect(inspection?.outgoing).toHaveLength(2);
    expect(getScriptInspection(graph, 'missing-one')?.exists).toBe(false);
    expect(getScriptInspection(graph, 'unknown')).toBeNull();
  });

  it('同一缺失目标同时存在必需和可选引用时分别计数', () => {
    const graph = analyze({
      build: 'npm run missing && npm run --if-present missing',
    });

    expect(graph.missing).toEqual([
      expect.objectContaining({
        name: 'missing',
        optional: false,
        requiredReferences: 1,
        optionalReferences: 1,
      }),
    ]);
    expect(graph.edges[0]).toMatchObject({
      occurrences: 2,
      optionalOccurrences: 1,
      optional: false,
    });
  });

  it('重复调用同一边时合并节点关系并累计出现次数', () => {
    const graph = analyze({
      a: 'npm run b && npm run b',
      b: 'echo b',
    });

    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]?.occurrences).toBe(2);
    expect(graph.summary.edgeCount).toBe(1);
  });
});

describe('内置示例', () => {
  it('是有效 package.json，并覆盖缺失、环、动态调用和孤立脚本', () => {
    const result = analyzePackageJson(DEFAULT_SAMPLE_INPUT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.graph.missing.map((item) => item.name)).toContain('changeset');
    expect(result.graph.cycles.some((cycle) => cycle.self)).toBe(true);
    expect(result.graph.cycles.length).toBeGreaterThan(1);
    expect(result.graph.warnings.length).toBeGreaterThan(0);
    expect(result.graph.scripts.some((script) => script.name === 'test:unit')).toBe(true);
  });
});

describe('输入校验', () => {
  it.each([
    ['', '请输入 package.json'],
    ['{', 'JSON 解析失败'],
    ['[]', '顶层必须是 JSON 对象'],
    ['null', '顶层必须是 JSON 对象'],
    ['{}', '未找到 scripts'],
    ['{"scripts":null}', 'scripts 必须是'],
    ['{"scripts":[]}', 'scripts 必须是'],
    ['{"scripts":{}}', 'scripts 为空'],
    ['{"scripts":{"build":123}}', '必须是字符串'],
  ])('对无效输入 %s 给出中文错误', (input, message) => {
    const result = analyzePackageJson(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });
});
