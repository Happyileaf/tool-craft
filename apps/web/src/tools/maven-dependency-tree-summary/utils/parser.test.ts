import { describe, expect, it } from 'vitest';
import { SAMPLE_INPUT } from '../constants';
import { buildCsvExport, buildJsonExport } from './exporters';
import {
  DEFAULT_MAVEN_FILTERS,
  aggregateGroups,
  filterAnalysis,
  parseCoordinate,
  parseMavenDependencyTree,
} from './parser';

const COMPLEX_TREE = `[INFO] Scanning for projects...
[INFO] Building demo-app 1.0.0
[INFO] --- maven-dependency-plugin:3.8.1:tree (default-cli) @ demo-app ---
[INFO] com.example:demo-app:jar:1.0.0
[INFO] +- org.example:web:jar:2.0.0:compile
[INFO] |  +- org.example:core:jar:1.0.0:compile
[INFO] |  |  \\- org.example:util:jar:1.0.0:compile
[INFO] |  \\- org.example:logging:jar:1.2.0:compile
[INFO] +- org.example:core:jar:1.0.0:compile
[INFO] +- org.example:logging:jar:1.1.0:runtime (omitted for conflict with 1.2.0)
[INFO] +- org.example:json:jar:1.0.0:compile (version managed from 0.9.0)
[INFO] |  \\- org.example:util:jar:0.9.0:compile (omitted for conflict with 1.0.0)
[INFO] +- org.example:legacy:jar:1.0.0:compile
[INFO] |  \\- org.example:logging:jar:1.0.0:compile (omitted for duplicate)
[INFO] +- org.example:optional-lib:jar:1.0.0:compile (optional)
[INFO] \\- org.example:classified:jar:tests:1.0.0:test
[INFO]
[INFO] Building demo-worker 2.0.0
[INFO] --- maven-dependency-plugin:3.8.1:tree (default-cli) @ demo-worker ---
[INFO] com.example:demo-worker:jar:2.0.0
[INFO] +- org.example:core:jar:2.0.0:compile
[INFO] |  \\- org.example:util:jar:2.0.0:compile (version managed from 1.5.0)
[INFO] \\- org.example:logging:jar:1.2.0:compile (scope changed from runtime to compile)
[INFO] BUILD SUCCESS`;

function lineOf(text: string, fragment: string): number {
  const index = text.split(/\r\n|\n/).findIndex((line) => line.includes(fragment));
  if (index < 0) throw new Error(`Missing fixture fragment: ${fragment}`);
  return index + 1;
}

function onlyNodeContaining(input: string, fragment: string) {
  const analysis = parseMavenDependencyTree(input);
  const nodes = analysis.nodes.filter((node) => node.rawLine.includes(fragment));
  expect(nodes).toHaveLength(1);
  return nodes[0]!;
}

describe('Maven coordinate and annotation parsing', () => {
  it('parses the common four-part coordinate without scope', () => {
    expect(parseCoordinate('org.example:core:jar:1.2.3')).toEqual({
      groupId: 'org.example',
      artifactId: 'core',
      type: 'jar',
      classifier: null,
      version: '1.2.3',
      scope: null,
    });
  });

  it('parses group:artifact:type:version:scope', () => {
    expect(parseCoordinate('org.example:core:jar:1.2.3:test')?.scope).toBe('test');
  });

  it('parses a five-part classifier coordinate when the last value is not a scope', () => {
    const coordinate = parseCoordinate('org.example:core:jar:tests:1.2.3');
    expect(coordinate?.classifier).toBe('tests');
    expect(coordinate?.version).toBe('1.2.3');
    expect(coordinate?.scope).toBeNull();
  });

  it('parses six-part classifier and scope coordinates', () => {
    const coordinate = parseCoordinate('org.example:core:jar:tests:1.2.3:test');
    expect(coordinate).toMatchObject({
      classifier: 'tests',
      version: '1.2.3',
      scope: 'test',
    });
  });

  it('rejects incomplete and whitespace-containing coordinates', () => {
    expect(parseCoordinate('org.example:core:jar')).toBeNull();
    expect(parseCoordinate('org.example:core:jar:1.0.0:bad scope')).toBeNull();
    expect(parseCoordinate('not-a-coordinate')).toBeNull();
  });
});

describe('real multi-module dependency tree', () => {
  const analysis = parseMavenDependencyTree(COMPLEX_TREE);

  it('recovers both module roots and module boundaries', () => {
    expect(analysis.status).toBe('success');
    expect(analysis.warnings).toEqual([]);
    expect(analysis.modules).toHaveLength(2);
    expect(analysis.modules.map((module) => module.name)).toEqual(['demo-app', 'demo-worker']);
    expect(analysis.modules[0]?.rootCoordinate.artifactId).toBe('demo-app');
    expect(analysis.modules[1]?.rootLine).toBe(lineOf(COMPLEX_TREE, 'demo-worker:jar'));
    expect(analysis.nodes.filter((node) => node.root)).toHaveLength(2);
  });

  it('recovers parent links, depth and complete root-to-node paths', () => {
    const util = analysis.nodes.find(
      (node) => node.rawLine.includes('util:jar:1.0.0') && node.moduleIndex === 0,
    );
    expect(util).toMatchObject({ depth: 3, parentId: `line-${lineOf(COMPLEX_TREE, '|  +- org.example:core')}` });
    expect(util?.path).toEqual([
      'com.example:demo-app:1.0.0',
      'org.example:web:2.0.0',
      'org.example:core:1.0.0',
      'org.example:util:1.0.0',
    ]);
    expect(util?.pathLineNumbers).toEqual([
      lineOf(COMPLEX_TREE, 'demo-app:jar'),
      lineOf(COMPLEX_TREE, 'web:jar:2.0.0'),
      lineOf(COMPLEX_TREE, '|  +- org.example:core'),
      lineOf(COMPLEX_TREE, 'util:jar:1.0.0'),
    ]);
  });

  it('preserves source line numbers, raw lines and tree text', () => {
    const logging = analysis.nodes.find((node) => node.rawLine.includes('logging:jar:1.1.0'));
    const expectedLine = lineOf(COMPLEX_TREE, 'logging:jar:1.1.0');
    expect(logging?.line).toBe(expectedLine);
    expect(logging?.id).toBe(`line-${expectedLine}`);
    expect(logging?.rawLine).toBe(COMPLEX_TREE.split('\n')[expectedLine - 1]);
    expect(logging?.treeText).toBe(
      '+- org.example:logging:jar:1.1.0:runtime (omitted for conflict with 1.2.0)',
    );
  });

  it('parses scope, optional and classifier fields', () => {
    const conflict = analysis.nodes.find((node) => node.rawLine.includes('logging:jar:1.1.0'));
    expect(conflict?.coordinate.scope).toBe('runtime');
    const optional = analysis.nodes.find((node) => node.coordinate.artifactId === 'optional-lib');
    expect(optional?.optional).toBe(true);
    expect(optional?.reasonCodes).toContain('optional');
    const classified = analysis.nodes.find((node) => node.coordinate.artifactId === 'classified');
    expect(classified?.coordinate).toMatchObject({
      classifier: 'tests',
      version: '1.0.0',
      scope: 'test',
    });
  });

  it('classifies conflict, duplicate and effective nodes without treating omitted versions as effective', () => {
    expect(analysis.summary).toMatchObject({
      dependencyNodeCount: 15,
      directCount: 9,
      transitiveCount: 6,
      effectiveCount: 12,
      omittedCount: 3,
      conflictOmittedCount: 2,
      duplicateOmittedCount: 1,
      otherOmittedCount: 0,
      managedCount: 2,
      scopeChangeCount: 1,
      optionalCount: 1,
      moduleCount: 2,
    });
    const conflict = analysis.nodes.find((node) => node.rawLine.includes('logging:jar:1.1.0'));
    expect(conflict).toMatchObject({
      status: 'omitted-conflict',
      omitted: true,
      effective: false,
      conflictWith: '1.2.0',
    });
    const duplicate = analysis.nodes.find((node) => node.rawLine.includes('logging:jar:1.0.0'));
    expect(duplicate?.status).toBe('omitted-duplicate');
    expect(duplicate?.reasonCodes).toContain('omitted-for-duplicate');
  });

  it('aggregates every GA occurrence, module and line', () => {
    const logging = analysis.groups.find((group) => group.key === 'org.example:logging');
    expect(logging?.nodeCount).toBe(4);
    expect(logging?.effectiveCount).toBe(2);
    expect(logging?.omittedCount).toBe(2);
    expect(logging?.conflictCount).toBe(1);
    expect(logging?.duplicateCount).toBe(1);
    expect(logging?.effectiveVersions).toEqual(['1.2.0']);
    expect(logging?.omittedVersions).toEqual(['1.0.0', '1.1.0']);
    expect(logging?.observedVersions).toEqual(['1.0.0', '1.1.0', '1.2.0']);
    expect(logging?.moduleNames).toEqual(['demo-app', 'demo-worker']);
    expect(logging?.versions.map((version) => version.version)).toEqual(['1.0.0', '1.1.0', '1.2.0']);
    expect(logging?.versions[2]).toMatchObject({
      occurrences: 2,
      effectiveOccurrences: 2,
      omittedOccurrences: 0,
    });
  });

  it('lists all conflict paths with original line references', () => {
    expect(analysis.conflicts).toHaveLength(3);
    const utilConflict = analysis.conflicts.find((conflict) => conflict.displayedVersion === '0.9.0');
    expect(utilConflict?.path).toEqual([
      'com.example:demo-app:1.0.0',
      'org.example:json:1.0.0',
      'org.example:util:0.9.0',
    ]);
    expect(utilConflict?.pathLineNumbers).toHaveLength(3);
    expect(utilConflict?.line).toBe(lineOf(COMPLEX_TREE, 'util:jar:0.9.0'));
    expect(analysis.conflicts.map((conflict) => conflict.line)).toEqual(
      [...analysis.conflicts.map((conflict) => conflict.line)].sort((a, b) => a - b),
    );
  });

  it('keeps managed-from versions separate from displayed and effective versions', () => {
    const util = analysis.groups.find((group) => group.key === 'org.example:util');
    expect(util?.managedFromVersions).toEqual(['1.5.0']);
    expect(util?.observedVersions).toEqual(['0.9.0', '1.0.0', '1.5.0', '2.0.0']);
    expect(util?.effectiveVersions).toEqual(['1.0.0', '2.0.0']);
    expect(util?.hasMultipleEffectiveVersions).toBe(true);
    const json = analysis.groups.find((group) => group.key === 'org.example:json');
    expect(json?.managedFromVersions).toEqual(['0.9.0']);
    expect(json?.effectiveVersions).toEqual(['1.0.0']);
    expect(json?.observedVersions).toEqual(['0.9.0', '1.0.0']);
    expect(json?.multiVersion).toBe(true);
    expect(json?.hasMultipleEffectiveVersions).toBe(false);
  });

  it('extracts scope changes separately', () => {
    const node = onlyNodeContaining(COMPLEX_TREE, 'scope changed from runtime to compile');
    expect(node.scopeChange).toEqual({
      from: 'runtime',
      to: 'compile',
      raw: 'scope changed from runtime to compile',
    });
    expect(node.reasonCodes).toContain('scope-changed');
  });

  it('counts a multi-version GA with only omitted alternatives as multi-version but not multiple effective', () => {
    const json = analysis.groups.find((group) => group.key === 'org.example:json');
    expect(json?.multiVersion).toBe(true);
    expect(json?.hasMultipleEffectiveVersions).toBe(false);
    expect(analysis.summary.multiVersionGaCount).toBeGreaterThanOrEqual(4);
  });

  it('parses the shipped sample without warnings', () => {
    const sample = parseMavenDependencyTree(SAMPLE_INPUT);
    expect(sample.status).toBe('success');
    expect(sample.warnings).toEqual([]);
    expect(sample.modules).toHaveLength(2);
    expect(sample.summary.conflictOmittedCount).toBe(2);
    expect(sample.summary.duplicateOmittedCount).toBe(1);
  });
});

describe('warnings and malformed input', () => {
  const root = '[INFO] com.example:app:jar:1.0.0';
  const success = '[INFO] BUILD SUCCESS';

  it('returns an explicit empty state for whitespace input', () => {
    const result = parseMavenDependencyTree(' \n\t\r\n');
    expect(result.status).toBe('empty');
    expect(result.nodes).toEqual([]);
    expect(result.message).toContain('请粘贴');
  });

  it('does not invent a missing root for build-only output', () => {
    const result = parseMavenDependencyTree('[INFO] Building app 1.0.0\n[INFO] BUILD SUCCESS');
    expect(result.status).toBe('no-tree');
    expect(result.nodes).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('returns no-tree for non-Maven prose', () => {
    const result = parseMavenDependencyTree('hello\nthis is not a dependency tree');
    expect(result.status).toBe('no-tree');
    expect(result.message).toContain('未识别');
  });

  it('warns with line number when a connector has no module root', () => {
    const input = '[INFO] +- org.example:core:jar:1.0.0:compile\n' + success;
    const result = parseMavenDependencyTree(input);
    expect(result.status).toBe('unavailable');
    expect(result.nodes).toEqual([]);
    expect(result.warnings.some((warning) => warning.code === 'missing-root' && warning.line === 1)).toBe(true);
  });

  it('rejects damaged indentation without guessing a parent', () => {
    const input = [
      root,
      '[INFO] +- org.example:web:jar:1.0.0:compile',
      '[INFO] |   +- org.example:bad:jar:1.0.0:compile',
      success,
    ].join('\n');
    const result = parseMavenDependencyTree(input);
    expect(result.status).toBe('partial');
    expect(result.nodes).toHaveLength(2);
    expect(result.warnings.some((warning) => warning.code === 'invalid-indent' && warning.line === 3)).toBe(true);
    expect(result.warnings.find((warning) => warning.line === 3)?.rawLine).toContain('bad:jar');
  });

  it('skips an orphan when its required parent is absent', () => {
    const input = [
      root,
      '[INFO] |  \\- org.example:orphan:jar:1.0.0:compile',
      success,
    ].join('\n');
    const result = parseMavenDependencyTree(input);
    expect(result.nodes.filter((node) => !node.root)).toEqual([]);
    expect(result.warnings.some((warning) => warning.code === 'orphan-node' && warning.line === 2)).toBe(true);
  });

  it('warns and skips an invalid coordinate', () => {
    const input = [root, '[INFO] +- broken-coordinate', success].join('\n');
    const result = parseMavenDependencyTree(input);
    expect(result.summary.dependencyNodeCount).toBe(0);
    expect(result.warnings.some((warning) => warning.code === 'invalid-coordinate' && warning.line === 2)).toBe(true);
  });

  it('reports a truncated coordinate at the final content line', () => {
    const input = [root, '[INFO] +- org.example:broken:jar:1.0'].join('\n');
    const truncated = `${input}\n[INFO] +- org.example:half:jar`;
    const result = parseMavenDependencyTree(truncated);
    expect(result.warnings.some((warning) => warning.code === 'invalid-coordinate')).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'truncated-output' && warning.line === 3)).toBe(true);
    expect(result.nodes).toHaveLength(2);
  });

  it('reports an unclosed annotation as truncation and does not create a complete node', () => {
    const input = `${root}\n[INFO] \\- org.example:core:jar:1.0.0:compile (omitted for conflict`;
    const result = parseMavenDependencyTree(input);
    expect(result.nodes).toHaveLength(1);
    expect(result.warnings.some((warning) => warning.code === 'unclosed-annotation' && warning.line === 2)).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'truncated-output' && warning.line === 2)).toBe(true);
  });

  it('warns when a started build has no final build result', () => {
    const input = `[INFO] Building app 1.0.0\n[INFO] --- maven-dependency-plugin:3.8.1:tree --- \n${root}`;
    const result = parseMavenDependencyTree(input);
    expect(result.status).toBe('partial');
    expect(result.warnings.some((warning) => warning.code === 'truncated-output' && warning.line === 3)).toBe(true);
  });

  it('does not treat ERROR log lines as root coordinates', () => {
    const input = '[ERROR] com.example:app:jar:1.0.0\n[INFO] BUILD FAILURE';
    const result = parseMavenDependencyTree(input);
    expect(result.nodes).toEqual([]);
  });
});

describe('filtering and aggregation', () => {
  const analysis = parseMavenDependencyTree(COMPLEX_TREE);

  it('filters by module, direct/transitive depth and scope together', () => {
    const result = filterAnalysis(analysis, { module: '0', depth: 'direct', scope: 'compile' });
    expect(result.nodes.length).toBeGreaterThan(0);
    expect(result.nodes.every((node) => node.moduleIndex === 0 && node.depth === 1)).toBe(true);
    expect(result.nodes.every((node) => node.coordinate.scope === 'compile')).toBe(true);

    const transitive = filterAnalysis(analysis, { depth: 'transitive' });
    expect(transitive.nodes.every((node) => node.depth > 1)).toBe(true);
  });

  it('filters conflict, duplicate, managed and scope-changed statuses', () => {
    expect(filterAnalysis(analysis, { status: 'conflict' }).nodes).toHaveLength(2);
    expect(filterAnalysis(analysis, { status: 'duplicate' }).nodes).toHaveLength(1);
    expect(filterAnalysis(analysis, { status: 'omitted' }).nodes).toHaveLength(3);
    expect(filterAnalysis(analysis, { status: 'managed' }).nodes).toHaveLength(2);
    expect(filterAnalysis(analysis, { status: 'scope-changed' }).nodes).toHaveLength(1);
    expect(filterAnalysis(analysis, { status: 'effective' }).nodes).toHaveLength(12);
  });

  it('searches GA, path, raw line and module case-insensitively', () => {
    expect(filterAnalysis(analysis, { query: 'ORG.EXAMPLE:LOGGING' }).nodes).toHaveLength(4);
    expect(filterAnalysis(analysis, { query: 'demo-worker' }).nodes.every((node) => node.moduleIndex === 1)).toBe(true);
    expect(filterAnalysis(analysis, { query: 'with 1.2.0' }).nodes).toHaveLength(1);
    expect(filterAnalysis(analysis, { query: 'no-such-dependency' }).nodes).toHaveLength(0);
  });

  it('onlyMultiVersion uses observed versions and does not mutate the source analysis', () => {
    const before = JSON.stringify(analysis);
    const result = filterAnalysis(analysis, { onlyMultiVersion: true });
    expect(result.groups.every((group) => group.multiVersion)).toBe(true);
    expect(result.groups.some((group) => group.key === 'org.example:json')).toBe(true);
    expect(result.groups.some((group) => group.key === 'org.example:optional-lib')).toBe(false);
    expect(JSON.stringify(analysis)).toBe(before);
  });

  it('aggregateGroups can aggregate an independent node subset', () => {
    const logging = analysis.nodes.filter(
      (node) => !node.root && node.coordinate.artifactId === 'logging',
    );
    const groups = aggregateGroups(logging);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.nodeCount).toBe(4);
  });

  it('normalizes the returned filter snapshot without changing defaults', () => {
    const result = filterAnalysis(analysis, { query: '  logging  ' });
    expect(result.filters.query).toBe('logging');
    expect(result.filters.module).toBe(DEFAULT_MAVEN_FILTERS.module);
    expect(DEFAULT_MAVEN_FILTERS.query).toBe('');
  });
});

describe('exports and deterministic output', () => {
  const analysis = parseMavenDependencyTree(COMPLEX_TREE);

  it('builds complete JSON with nodes, groups, conflicts, paths and warnings', () => {
    const exported = JSON.parse(buildJsonExport(analysis)) as {
      format: string;
      summary: { dependencyNodeCount: number };
      nodes: Array<{ line: number; path: string[]; reasonCodes: string[] }>;
      groups: unknown[];
      conflicts: unknown[];
      warnings: unknown[];
    };
    expect(exported.format).toBe('maven-dependency-tree-summary');
    expect(exported.summary.dependencyNodeCount).toBe(15);
    expect(exported.nodes).toHaveLength(17);
    expect(exported.groups.length).toBe(analysis.groups.length);
    expect(exported.conflicts).toHaveLength(3);
    expect(exported.nodes.find((node) => node.line === 12)?.reasonCodes).toContain(
      'omitted-for-conflict',
    );
  });

  it('builds CSV with a BOM, escaped cells and every original node line', () => {
    const csv = buildCsvExport(analysis);
    expect(csv.startsWith('\uFEFF"nodeId","moduleIndex"')).toBe(true);
    expect(csv).toContain('(omitted for conflict with 1.2.0)');
    expect(csv).toContain('com.example:demo-app:1.0.0 > org.example:web:2.0.0');
    const rows = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(rows).toHaveLength(analysis.nodes.length + 1);
    expect(rows[0]).toContain('rawLine');
  });

  it('CSV-quotes formula-like raw content instead of leaving executable cells', () => {
    const result = parseMavenDependencyTree(`${rootForExport()}\n[INFO] BUILD SUCCESS`);
    const firstNode = result.nodes[0];
    if (!firstNode) throw new Error('Expected a root node');
    const csv = buildCsvExport({
      ...result,
      nodes: [{ ...firstNode, rawLine: '=HYPERLINK("https://example.invalid")' }],
    });
    expect(csv).toContain(`"'=HYPERLINK`);
  });

  it('keeps full exports unchanged after filtering', () => {
    const filtered = filterAnalysis(analysis, { query: 'logging', status: 'conflict', module: '0' });
    expect(filtered.nodes).toHaveLength(1);
    expect(JSON.parse(buildJsonExport(analysis)).nodes).toHaveLength(17);
    expect(buildCsvExport(analysis).split('\r\n')).toHaveLength(19);
  });

  it('produces byte-identical JSON across repeated parses and stable group ordering', () => {
    const first = buildJsonExport(parseMavenDependencyTree(COMPLEX_TREE));
    const second = buildJsonExport(parseMavenDependencyTree(COMPLEX_TREE));
    expect(first).toBe(second);
    expect(analysis.groups.map((group) => group.key)).toEqual(
      [...analysis.groups.map((group) => group.key)].sort((left, right) => left.localeCompare(right)),
    );
  });

  it('accepts CRLF, BOM and ANSI color codes while retaining logical line numbers', () => {
    const ansiRoot = `\uFEFF\u001B[32m[INFO] com.example:app:jar:1.0.0\u001B[0m`;
    const input = `${ansiRoot}\r\n[INFO] +- org.example:core:jar:1.0.0:compile\r\n[INFO] BUILD SUCCESS`;
    const result = parseMavenDependencyTree(input);
    expect(result.nodes).toHaveLength(2);
    expect(result.nodes[1]?.line).toBe(2);
    expect(result.nodes[0]?.coordinate.artifactId).toBe('app');
  });
});

function rootForExport(): string {
  return '[INFO] com.example:app:jar:1.0.0';
}
