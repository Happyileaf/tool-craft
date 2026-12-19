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
