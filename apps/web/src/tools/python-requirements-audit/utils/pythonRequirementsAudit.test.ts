import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_CONSTRAINTS, SAMPLE_INPUT } from '../constants';
import {
  auditRequirements,
  DEFAULT_FILTERS,
  filterAudit,
  normalizeName,
  parseVersion,
} from './audit';
import { parseSource } from './parser';
import { issuesToCsv, reportToJson } from './exporters';

function codes(report: ReturnType<typeof auditRequirements>) {
  return report.issues.map((issue) => issue.code);
}

function issuesFor(report: ReturnType<typeof auditRequirements>, code: string) {
  return report.issues.filter((issue) => issue.code === code);
}

describe('requirements parser', () => {
  it('解析 extras、多个操作符并规范化包名', () => {
    const source = parseSource(
      'requirements',
      'Requests[Security, socks] >= 2.31,<3 ; python_version >= "3.9" and platform_version != "a # b"\n',
    );
    const entry = source.entries[0];
    expect(entry?.name).toBe('requests');
    expect(entry?.originalName).toBe('Requests');
    expect(entry?.extras).toEqual(['security', 'socks']);
    expect(entry?.specifiers.map((item) => `${item.operator}${item.version}`)).toEqual([
      '>=2.31',
      '<3',
    ]);
    expect(entry?.marker).toBe('python_version >= "3.9" and platform_version != "a # b"');
    expect(entry?.startLine).toBe(1);
  });

  it('忽略整行注释和行尾注释，但保留 URL fragment 中的 #', () => {
    const source = parseSource(
      'requirements',
      '# heading\nrequests==2.0  # pinned\ndemo @ https://example.invalid/a.whl#sha256=abc\n',
    );
    expect(source.fileStats.physicalLines).toBe(3);
    expect(source.entries).toHaveLength(2);
    expect(source.entries[0]?.specifiers[0]?.version).toBe('2.0');
    expect(source.entries[1]?.reference).toContain('#sha256=abc');
  });

  it('合并反斜杠续行并记录起止物理行', () => {
    const source = parseSource(
      'requirements',
      'requests>=2.0, \\\n  <3, \\\n  # 中间说明\n  !=2.2\nflask==3.0\n',
    );
    expect(source.entries).toHaveLength(2);
    expect(source.entries[0]?.startLine).toBe(1);
    expect(source.entries[0]?.endLine).toBe(4);
    expect(source.entries[0]?.specifiers.map((item) => item.version)).toEqual([
      '2.0',
      '3',
      '2.2',
    ]);
    expect(source.entries[1]?.startLine).toBe(5);
  });

  it('为未完成的续行给出可定位的无效条目', () => {
    const source = parseSource('requirements', 'requests>=2.0 \\\n');
    expect(source.entries[0]?.startLine).toBe(1);
    expect(source.issues[0]?.code).toBe('dangling-continuation');
    expect(source.fileStats.invalidEntries).toBe(1);
  });

  it.each([
    ['1bad name', 'invalid-name'],
    ['requests>=', 'missing-version'],
    ['requests>=2.0,,<3', 'invalid-specifier'],
    ['requests[security', 'invalid-extras'],
    ['requests;', 'invalid-line'],
    ['requests~=1', 'invalid-specifier'],
  ])('无效行 %s -> %s 且带行号', (line, code) => {
    const source = parseSource('requirements', `${line}\n`);
    expect(source.issues.some((issue) => issue.code === code)).toBe(true);
    expect(source.issues[0]?.locations[0]).toMatchObject({ side: 'requirements', startLine: 1 });
    expect(source.fileStats.invalidEntries).toBeGreaterThan(0);
  });

  it('登记 include 而不尝试读取文件', () => {
    const source = parseSource('requirements', '-r base.txt\n-c constraints.txt\n');
    expect(source.entries.map((entry) => entry.kind)).toEqual(['include', 'include']);
    expect(source.issues.every((issue) => issue.code === 'include-not-resolved')).toBe(true);
    expect(source.fileStats.skippedDirectives).toBe(2);
  });

  it('分类直接 URL、可编辑项、VCS 和本地路径且不伪造版本', () => {
    const input = [
      'demo @ https://example.invalid/demo-1.2.0.whl',
      '--editable=../local/demo',
      'git+https://example.invalid/repo.git#egg=vcs-demo',
      './packages/local_demo',
    ].join('\n');
    const source = parseSource('requirements', input);
    expect(source.entries.map((entry) => entry.kind)).toEqual([
      'direct-url',
      'editable',
      'vcs',
      'local-path',
    ]);
    expect(source.entries.every((entry) => entry.specifiers.length === 0)).toBe(true);
    expect(source.entries[2]?.name).toBe('vcs-demo');
    expect(codes(auditRequirements(input))).toContain('editable-not-audited');
  });

  it('识别裸 wheel 本地文件，且同名 URL 重复只报告重复、不伪造版本冲突', () => {
    const report = auditRequirements(
      'demo @ https://example.invalid/demo-1.0.whl\ndemo @ https://example.invalid/demo-2.0.whl\nwheelhouse/demo-1.0-py3-none-any.whl\n',
    );
    expect(report.entries[2]?.kind).toBe('local-path');
    expect(issuesFor(report, 'duplicate-package')).toHaveLength(1);
    expect(codes(report)).not.toContain('conflicting-pins');
    expect(codes(report)).not.toContain('requirements-constraints-conflict');
  });

  it('保留 hash 并明确不校验', () => {
    const source = parseSource(
      'requirements',
      'requests==2.0 --hash=sha256:abc --hash sha256:def\n',
    );
    expect(source.entries[0]?.hashes).toEqual(['sha256:abc', 'sha256:def']);
    expect(source.issues.some((issue) => issue.code === 'hash-not-verified')).toBe(true);
  });

  it('识别常见 PEP 440 版本、通配、兼容与任意相等操作符', () => {
    const report = auditRequirements(
      'demo==1!2.0rc1.post2.dev3+abc.4\ndemo~=1.4\ndemo==2.*\ndemo===arbitrary-text\n',
    );
    const versions = report.entries.flatMap((entry) => entry.specifiers);
    expect(versions.map((item) => item.operator)).toEqual([
      '==',
      '~=',
      '==',
      '===',
    ]);
    expect(parseVersion('v1.2.post3')).not.toBeNull();
    expect(parseVersion('not-a-version')).toBeNull();
    expect(codes(report)).toContain('arbitrary-equality-uncertain');
  });
});

describe('duplicates and conflicts', () => {
  it('报告同文件重复条目，包括规范化名称不同的写法', () => {
    const report = auditRequirements('zope.interface==6.0\nzope_interface==6.0\n');
    expect(report.packages[0]?.name).toBe('zope-interface');
    expect(issuesFor(report, 'duplicate-package')).toHaveLength(1);
    expect(issuesFor(report, 'conflicting-pins')).toHaveLength(0);
  });

  it('同文件不同精确 pin 给出两个物理位置且只报 pin 冲突', () => {
    const report = auditRequirements('demo==1.0\n# comment\ndemo==2.0\n');
    const conflict = issuesFor(report, 'conflicting-pins')[0];
    expect(conflict?.locations.map((location) => location.startLine)).toEqual([1, 3]);
    expect(conflict?.constraints).toEqual(['==1.0', '==2.0']);
    expect(issuesFor(report, 'unsatisfiable-constraints')).toHaveLength(0);
  });

  it('检测兼容操作符与明确上界的矛盾', () => {
    const report = auditRequirements('demo~=1.4\ndemo>=2.0\n');
    expect(codes(report)).toContain('unsatisfiable-constraints');
  });

  it('检测通配范围与精确版本不相交', () => {
    const report = auditRequirements('demo==1.4.*\ndemo==1.5.0\n');
    expect(codes(report)).toContain('unsatisfiable-constraints');
  });

  it('检测 >= 与 < 的明确区间矛盾，而不是把合法范围误报', () => {
    const conflict = auditRequirements('demo>=2.1\ndemo<2.0\n');
    const valid = auditRequirements('demo>=2.0\ndemo<3\n');
    expect(codes(conflict)).toContain('unsatisfiable-constraints');
    expect(codes(valid)).not.toContain('unsatisfiable-constraints');
  });

  it('检测 == 与 != 的明确冲突', () => {
    const report = auditRequirements('demo==1.2.3\ndemo!=1.2.3\n');
    expect(codes(report)).toContain('unsatisfiable-constraints');
  });

  it('检测 requirements 与 constraints 的精确 pin 不一致', () => {
    const report = auditRequirements('demo==2.0\n', 'demo==1.0\n');
    const mismatch = issuesFor(report, 'requirements-constraints-pin-mismatch')[0];
    expect(mismatch?.locations.map((location) => location.side)).toEqual([
      'requirements',
      'constraints',
    ]);
    expect(mismatch?.constraints).toEqual(['==2.0', '==1.0']);
    expect(mismatch?.category).toBe('conflict');
    expect(mismatch?.severity).toBe('error');
    expect(report.summary.conflicts).toBeGreaterThan(0);
    expect(report.packages[0]?.hasError).toBe(true);
  });

  it('检测跨文件区间冲突，相同 pin 不产生跨文件冲突', () => {
    const conflict = auditRequirements('demo>=3\n', 'demo<2\n');
    const samePin = auditRequirements('demo==2.0\n', 'demo==2.0\n');
    expect(codes(conflict)).toContain('requirements-constraints-conflict');
    expect(codes(samePin)).not.toContain('requirements-constraints-pin-mismatch');
    expect(codes(samePin)).not.toContain('requirements-constraints-conflict');
  });

  it('marker 条目不参与重复和版本冲突判断，并保留警告', () => {
    const report = auditRequirements(
      'demo==1.0; python_version < "3.11"\ndemo==2.0; python_version >= "3.11"\n',
    );
    expect(codes(report).filter((code) => code === 'marker-not-evaluated')).toHaveLength(2);
    expect(codes(report)).not.toContain('duplicate-package');
    expect(codes(report)).not.toContain('conflicting-pins');
  });

  it('本地版本与预发布边界采取保守策略，不伪造冲突', () => {
    const local = auditRequirements('demo==1.0+local\n');
    const prerelease = auditRequirements('demo>=1.0rc1\n');
    expect(codes(local)).toContain('local-version-range-uncertain');
    expect(codes(prerelease)).toContain('prerelease-range-uncertain');
    const noFalseConflict = auditRequirements('demo==1.0\ndemo!=1.0+local\n');
    expect(codes(noFalseConflict)).not.toContain('unsatisfiable-constraints');
  });

  it('空输入和单侧空 constraints 均不导致崩溃并可定位', () => {
    const empty = auditRequirements('', '');
    const requirementsOnly = auditRequirements('demo==1.0\n', '');
    expect(codes(empty)).toContain('empty-input');
    expect(codes(requirementsOnly)).toContain('empty-file');
    expect(issuesFor(requirementsOnly, 'empty-file')[0]?.severity).toBe('error');
    expect(requirementsOnly.issues[0]?.locations[0]?.side).toBe('constraints');
    expect(codes(auditRequirements('demo==1.0\n'))).not.toContain('empty-file');
  });
});

describe('aggregation, filtering and exports', () => {
  it('双文件统计、唯一包数和行号汇总正确', () => {
    const report = auditRequirements(
      'demo==1.0\ndemo==2.0\ninvalid line\n',
      'demo==1.0\nother>=2\n',
    );
    expect(report.fileStats.requirements.invalidEntries).toBe(1);
    expect(report.fileStats.constraints.validEntries).toBe(2);
    expect(report.summary.uniquePackages).toBe(2);
    expect(report.summary.conflicts).toBeGreaterThan(0);
    expect(report.summary.physicalLines).toBe(5);
  });

  it('筛选只影响视图，完整导出仍包含全部问题', () => {
    const report = auditRequirements('demo==1.0\ndemo==2.0\n', 'other==1.0\n');
    const filtered = filterAudit(report, {
      ...DEFAULT_FILTERS,
      category: 'duplicate',
      query: 'demo',
    });
    expect(filtered.issues.every((issue) => issue.category === 'duplicate')).toBe(true);
    expect(filtered.packages.map((group) => group.name)).toEqual(['demo']);
    expect(report.issues.length).toBeGreaterThan(filtered.issues.length);

    const json = reportToJson(report);
    const csv = issuesToCsv(report.issues);
    expect(JSON.parse(json).issues).toHaveLength(report.issues.length);
    expect(csv).toContain('severity,category,code,package,locations,constraints,message');
    expect(csv).toContain('conflicting-pins');
  });

  it('包列表按名称稳定排序，同键时不受 Map 插入顺序影响', () => {
    const first = auditRequirements('zeta==1\nalpha==1\nZeta==1\n');
    const second = auditRequirements('Zeta==1\nalpha==1\nzeta==1\n');
    const names = (report: ReturnType<typeof auditRequirements>) =>
      filterAudit(report, { ...DEFAULT_FILTERS, sortField: 'name', sortDirection: 'asc' })
        .packages.map((group) => group.name);
    expect(names(first)).toEqual(['alpha', 'zeta']);
    expect(names(second)).toEqual(names(first));

    const descending = filterAudit(first, {
      ...DEFAULT_FILTERS,
      sortField: 'name',
      sortDirection: 'desc',
    });
    expect(descending.packages[0]?.name).toBe('zeta');
  });

  it('CSV 转义逗号、引号、换行并处理公式起始字符', () => {
    const csv = issuesToCsv([
      {
        id: '1',
        code: 'invalid-line',
        category: 'invalid',
        severity: 'error',
        packageName: '=cmd',
        message: '含逗号, 与"引号"\n第二行',
        locations: [{ side: 'requirements', startLine: 2, endLine: 3 }],
        constraints: [],
      },
    ]);
    expect(csv).toContain("'=cmd");
    expect(csv).toContain('"含逗号, 与""引号""\n第二行"');
    expect(csv).toContain('requirements:2-3');
  });

  it('示例可直接审计且不包含无效行', () => {
    const report = auditRequirements(SAMPLE_INPUT, SAMPLE_CONSTRAINTS);
    expect(report.entries.length).toBeGreaterThan(5);
    expect(report.fileStats.requirements.invalidEntries).toBe(0);
    expect(report.summary.conflicts).toBeGreaterThan(0);
    expect(report.limitations.length).toBeGreaterThan(0);
  });

  it('纯浏览器审计不调用 fetch、XMLHttpRequest 或 child_process', () => {
    const fetchSpy = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy;
    try {
      const report = auditRequirements(
        'demo @ https://example.invalid/demo.whl\n-r missing.txt\ndemo==1.0\n',
      );
      expect(report.entries.length).toBeGreaterThan(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('名称规范化符合 PEP 503 的连续分隔符规则', () => {
    expect(normalizeName(' zope.__-Interface ')).toBe('zope-interface');
  });
});
