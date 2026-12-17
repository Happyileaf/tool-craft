import { describe, expect, it } from 'vitest';
import { AUDIT_LIMITS, DEFAULT_FILTERS, DEFAULT_SORT } from '../constants';
import {
  AuditParseError,
  getFixGuidance,
  parseAuditReport,
  parseAuditText,
  summarizeVulnerabilities,
} from './audit';
import {
  filterAudit,
  parseDependencyPath,
  sortVulnerabilities,
} from './filters';
import { toCsv, toFilteredJson, toMarkdown } from './exporters';
import type {
  AuditFilters,
  AuditSort,
  AuditVulnerability,
} from './types';

function vuln(
  name: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name,
    severity: 'high',
    isDirect: false,
    range: '<1.0.0',
    via: [`${name}-advisory`],
    effects: ['parent'],
    nodes: [`node_modules/${name}`],
    fixAvailable: false,
    ...overrides,
  };
}

function parsePackages(...packages: Array<Record<string, unknown>>) {
  const vulnerabilities = Object.fromEntries(
    packages.map((item) => [String(item.name), item]),
  );
  return parseAuditReport({ auditReportVersion: 2, vulnerabilities });
}

function packageMap(...packages: Array<Record<string, unknown>>) {
  return Object.fromEntries(
    packages.map((item) => [String(item.name), item]),
  );
}

function exportPayload(
  vulnerabilities: AuditVulnerability[],
  filters: AuditFilters = DEFAULT_FILTERS,
  sort: AuditSort = DEFAULT_SORT,
  originalTotal = vulnerabilities.length,
) {
  const filtered = filterAudit(vulnerabilities, filters, sort);
  return {
    report: {
      auditReportVersion: 2 as const,
      vulnerabilities,
      summary: { ...filtered.summary, total: originalTotal },
    },
    filters,
    sort,
    filtered,
  };
}

describe('parseAuditReport v2', () => {
  it('解析正常的 v2 报告并按漏洞包汇总', () => {
    const report = parsePackages(
      vuln('direct-app', {
        severity: 'critical',
        isDirect: true,
        via: [
          {
            source: 1234,
            title: 'RCE',
            url: 'https://example.invalid/1234',
            severity: 'critical',
            range: '<2.0.0',
          },
        ],
        nodes: ['node_modules/direct-app'],
        fixAvailable: {
          name: 'direct-app',
          version: '2.0.0',
          isSemVerMajor: true,
        },
      }),
      vuln('transitive-a', {
        severity: 'high',
        nodes: [
          'node_modules/direct-app/node_modules/transitive-a',
          'node_modules/transitive-a',
        ],
      }),
      vuln('transitive-b', {
        severity: 'moderate',
        fixAvailable: true,
      }),
    );

    expect(report.auditReportVersion).toBe(2);
    expect(report.vulnerabilities).toHaveLength(3);
    expect(report.summary).toMatchObject({
      total: 3,
      severity: { critical: 1, high: 1, moderate: 1, low: 0, info: 0 },
      unknownSeverity: 0,
      direct: 1,
      transitive: 2,
      unknownDirect: 0,
      fixAvailable: 2,
      fixUnavailable: 1,
      unknownFix: 0,
      majorFix: 1,
      advisories: 3,
      pathInstances: 4,
      unknownNodes: 0,
    });
    expect(report.vulnerabilities[0]?.via?.[0]).toMatchObject({
      source: 1234,
      title: 'RCE',
    });
  });

  it('接受字符串输入与 parseAuditText', () => {
    const text = JSON.stringify({
      auditReportVersion: 2,
      vulnerabilities: packageMap(vuln('pkg')),
    });
    expect(parseAuditText(text).summary.total).toBe(1);
    expect(parseAuditReport(text).vulnerabilities[0]?.name).toBe('pkg');
  });

  it('正确处理没有漏洞的 v2 报告，不读取 metadata 伪造计数', () => {
    const report = parseAuditReport({
      auditReportVersion: 2,
      vulnerabilities: {},
      metadata: {
        vulnerabilities: { critical: 99, total: 99 },
      },
    });

    expect(report.vulnerabilities).toEqual([]);
    expect(report.summary.total).toBe(0);
    expect(report.summary.severity).toEqual({
      critical: 0,
      high: 0,
      moderate: 0,
      low: 0,
      info: 0,
    });
    expect(report.summary.direct).toBe(0);
    expect(report.summary.fixAvailable).toBe(0);
  });

  it('保留缺失字段为 null，并与显式空数组区分', () => {
    const report = parseAuditReport({
      auditReportVersion: 2,
      vulnerabilities: {
        incomplete: {},
        empty: {
          severity: null,
          isDirect: null,
          via: [],
          effects: [],
          nodes: [],
          fixAvailable: null,
        },
      },
    });

    const incomplete = report.vulnerabilities.find(
      (item) => item.name === 'incomplete',
    );
    expect(incomplete).toMatchObject({
      severity: null,
      isDirect: null,
      range: null,
      via: null,
      effects: null,
      nodes: null,
      fixAvailable: null,
    });
    expect(report.summary).toMatchObject({
      unknownSeverity: 2,
      unknownDirect: 2,
      unknownFix: 2,
      unknownVia: 1,
      unknownNodes: 1,
      pathInstances: 0,
      advisories: 0,
    });
    expect(
      report.vulnerabilities.find((item) => item.name === 'empty')?.nodes,
    ).toEqual([]);
  });

  it('未知 severity 单独计数，大小写不影响已知级别归一化', () => {
    const report = parsePackages(
      vuln('upper', { severity: 'HIGH' }),
      vuln('custom', { severity: 'not-a-level' }),
      vuln('blank', { severity: '' }),
    );

    expect(report.summary.severity.high).toBe(1);
    expect(report.summary.unknownSeverity).toBe(2);
    expect(summarizeVulnerabilities(report.vulnerabilities).total).toBe(3);
  });

  it('拒绝 v1、无效 JSON 和错误结构', () => {
    expect(() => parseAuditText('{')).toThrow('JSON 解析失败');
    expect(() => parseAuditText('   ')).toThrow('请粘贴');
    expect(() =>
      parseAuditReport({ auditReportVersion: 1, vulnerabilities: {} }),
    ).toThrow('仅支持 auditReportVersion: 2');
    expect(() =>
      parseAuditReport({ auditReportVersion: 2, vulnerabilities: [] }),
    ).toThrow(AuditParseError);
    expect(() =>
      parseAuditReport({
        auditReportVersion: 2,
        vulnerabilities: { pkg: { isDirect: 'yes' } },
      }),
    ).toThrow('isDirect');
    expect(() =>
      parseAuditReport({
        auditReportVersion: 2,
        vulnerabilities: { pkg: { via: 'advisory' } },
      }),
    ).toThrow('via');
    expect(() =>
      parseAuditReport({
        auditReportVersion: 2,
        vulnerabilities: { pkg: { nodes: [1] } },
      }),
    ).toThrow('nodes[0]');
    expect(() =>
      parseAuditReport({
        auditReportVersion: 2,
        vulnerabilities: { key: { name: 'other' } },
      }),
    ).toThrow('包名键');
  });

  it('限制输入长度、漏洞包数量和列表规模', () => {
    expect(() =>
      parseAuditText('{"auditReportVersion":2,"vulnerabilities":{}}', {
        ...AUDIT_LIMITS,
        maxInputChars: 10,
      }),
    ).toThrow('字符上限');

    expect(() =>
      parsePackages(vuln('a'), vuln('b')),
    ).not.toThrow();

    expect(() =>
      parseAuditReport(
        {
          auditReportVersion: 2,
          vulnerabilities: packageMap(vuln('a'), vuln('b')),
        },
        { ...AUDIT_LIMITS, maxVulnerabilities: 1 },
      ),
    ).toThrow('漏洞包数量');

    expect(() =>
      parseAuditReport(
        {
          auditReportVersion: 2,
          vulnerabilities: packageMap(vuln('a', { via: ['x', 'y'] })),
        },
        { ...AUDIT_LIMITS, maxViaPerPackage: 1 },
      ),
    ).toThrow('单包');
  });
});

describe('修复状态、筛选与排序', () => {
  function fixture() {
    return parsePackages(
      vuln('critical-direct', {
        severity: 'critical',
        isDirect: true,
        fixAvailable: {
          name: 'critical-direct',
          version: '2.0.0',
          isSemVerMajor: true,
        },
        nodes: ['node_modules/critical-direct'],
      }),
      vuln('high-transitive', {
        severity: 'high',
        isDirect: false,
        fixAvailable: false,
        nodes: [
          'node_modules/a/node_modules/high-transitive',
          'node_modules/high-transitive',
        ],
      }),
      vuln('unknown-fix', {
        severity: 'low',
        isDirect: null,
        fixAvailable: null,
        nodes: null,
      }),
      vuln('mystery', {
        severity: 'unknown-level',
        isDirect: true,
        fixAvailable: true,
        via: [{ title: 'Special RCE', url: 'https://example.invalid/x' }],
        nodes: [],
      }),
    );
  }

  it('区分 fixAvailable 布尔值、对象、null 和 major', () => {
    const report = fixture();
    expect(report.summary).toMatchObject({
      fixAvailable: 2,
      fixUnavailable: 1,
      unknownFix: 1,
      majorFix: 1,
    });

    const target = report.vulnerabilities.find(
      (item) => item.name === 'critical-direct',
    );
    expect(target).not.toBeUndefined();
    expect(getFixGuidance(target!)).toContain('critical-direct@2.0.0');
    expect(getFixGuidance(target!)).toContain('major');
    expect(getFixGuidance(report.vulnerabilities[2]!)).toContain('未提供');
    expect(getFixGuidance(report.vulnerabilities[1]!)).toContain('无可用修复');
  });

  it('按严重级别排序时未知级别始终置后', () => {
    const items = fixture().vulnerabilities;
    const desc = sortVulnerabilities(items, {
      field: 'severity',
      direction: 'desc',
    });
    expect(desc.map((item) => item.name)).toEqual([
      'critical-direct',
      'high-transitive',
      'unknown-fix',
      'mystery',
    ]);

    const asc = sortVulnerabilities(items, {
      field: 'severity',
      direction: 'asc',
    });
    expect(asc.slice(0, 3).map((item) => item.name)).toEqual([
      'unknown-fix',
      'high-transitive',
      'critical-direct',
    ]);
    expect(asc[3]?.name).toBe('mystery');
  });

  it('支持依赖层级、修复、路径数和包名排序', () => {
    const items = fixture().vulnerabilities;
    expect(
      sortVulnerabilities(items, { field: 'direct', direction: 'desc' }).map(
        (item) => item.name,
      ),
    ).toEqual([
      'critical-direct',
      'mystery',
      'high-transitive',
      'unknown-fix',
    ]);

    expect(
      sortVulnerabilities(items, { field: 'fix', direction: 'asc' }).map(
        (item) => item.fixAvailable,
      )[0],
    ).toBe(false);

    const paths = sortVulnerabilities(items, {
      field: 'paths',
      direction: 'desc',
    });
    expect(paths[0]?.name).toBe('high-transitive');
    expect(paths.at(-1)?.name).toBe('unknown-fix');
    expect(
      sortVulnerabilities(items, { field: 'name', direction: 'asc' })[0]?.name,
    ).toBe('critical-direct');
  });

  it('组合筛选 severity、direct、fix、关键词并重新汇总', () => {
    const items = fixture().vulnerabilities;
    const filters: AuditFilters = {
      query: '',
      severity: 'all',
      direct: 'all',
      fix: 'major',
    };
    expect(filterAudit(items, filters).vulnerabilities.map((v) => v.name)).toEqual([
      'critical-direct',
    ]);

    expect(
      filterAudit(items, {
        ...DEFAULT_FILTERS,
        fix: 'available',
      }).vulnerabilities.map((v) => v.name),
    ).toEqual(['critical-direct', 'mystery']);

    expect(
      filterAudit(items, { ...DEFAULT_FILTERS, direct: 'unknown' })
        .summary.unknownDirect,
    ).toBe(1);

    expect(
      filterAudit(items, { ...DEFAULT_FILTERS, severity: 'unknown' })
        .vulnerabilities.map((v) => v.name),
    ).toEqual(['mystery']);

    const byAdvisory = filterAudit(items, {
      ...DEFAULT_FILTERS,
      query: 'special rce',
    });
    expect(byAdvisory.vulnerabilities.map((v) => v.name)).toEqual(['mystery']);

    const byPath = filterAudit(items, {
      ...DEFAULT_FILTERS,
      query: 'node_modules/high-transitive',
    });
    expect(byPath.vulnerabilities.map((v) => v.name)).toEqual([
      'high-transitive',
    ]);

    expect(
      filterAudit(items, { ...DEFAULT_FILTERS, query: 'no-match' }).summary.total,
    ).toBe(0);
  });
});

describe('依赖链解析', () => {
  it('解析普通、scoped、嵌套和 Windows npm 路径', () => {
    expect(parseDependencyPath('node_modules/foo')).toEqual(['foo']);
    expect(
      parseDependencyPath(
        'node_modules/@scope/app/node_modules/legacy-query',
      ),
    ).toEqual(['@scope/app', 'legacy-query']);
    expect(parseDependencyPath('C:\\project\\node_modules\\@scope\\app')).toEqual([
      '@scope/app',
    ]);
  });

  it('支持显式依赖链，无法识别时返回 null 而不猜测', () => {
    expect(parseDependencyPath('app > parent > child')).toEqual([
      'app',
      'parent',
      'child',
    ]);
    expect(parseDependencyPath('some-unstructured-location')).toBeNull();
  });
});

describe('筛选结果导出', () => {
  it('JSON 只导出筛选排序后的漏洞并保留缺失字段', () => {
    const report = parsePackages(
      vuln('keep', { isDirect: true, severity: 'critical' }),
      vuln('drop', { isDirect: false, severity: 'low' }),
      { name: 'missing' },
    );
    const filters: AuditFilters = {
      ...DEFAULT_FILTERS,
      direct: 'direct',
    };
    const payload = exportPayload(report.vulnerabilities, filters, DEFAULT_SORT, 3);
    const json = JSON.parse(toFilteredJson(payload));

    expect(json.auditReportVersion).toBe(2);
    expect(json.filters.direct).toBe('direct');
    expect(json.summary.total).toBe(1);
    expect(json.vulnerabilities).toHaveLength(1);
    expect(json.vulnerabilities[0].name).toBe('keep');
    expect(json.vulnerabilities[0]).not.toHaveProperty('metadata');
  });

  it('CSV 包含修复、advisory、路径与建议，并转义引号', () => {
    const report = parsePackages(
      vuln('csv-pkg', {
        via: [
          {
            source: 'GHSA-csv',
            title: 'title, with "quotes"',
            url: 'https://example.invalid/csv',
          },
        ],
        nodes: ['node_modules/csv-pkg'],
        fixAvailable: {
          name: 'csv-pkg',
          version: '2.0.0',
          isSemVerMajor: false,
        },
      }),
    );
    const csv = toCsv(report.vulnerabilities);
    const lines = csv.split('\r\n');

    expect(lines[0]).toContain('package,severity,isDirect');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('csv-pkg');
    expect(lines[1]).toContain('""quotes""');
    expect(lines[1]).toContain('csv-pkg@2.0.0');
    expect(lines[1]).toContain('node_modules/csv-pkg');
  });

  it('Markdown 输出筛选范围、详情、依赖链和未知状态', () => {
    const report = parsePackages(
      vuln('md-visible', {
        severity: 'high',
        via: [
          {
            source: 42,
            title: 'Markdown advisory',
            url: 'https://example.invalid/md',
          },
        ],
        nodes: ['node_modules/parent/node_modules/md-visible'],
        fixAvailable: { version: '3.0.0', isSemVerMajor: true },
      }),
      vuln('md-hidden', { severity: 'low' }),
      { name: 'md-unknown' },
    );
    const filters: AuditFilters = {
      ...DEFAULT_FILTERS,
      query: 'md-visible',
    };
    const payload = exportPayload(
      report.vulnerabilities,
      filters,
      DEFAULT_SORT,
      3,
    );
    const markdown = toMarkdown(payload);

    expect(markdown).toContain('当前筛选后的 1 个漏洞包');
    expect(markdown).toContain('原始报告共 3 个');
    expect(markdown).toContain('md-visible');
    expect(markdown).toContain('Markdown advisory');
    expect(markdown).toContain('parent > md-visible');
    expect(markdown).toContain('major');
    expect(markdown).not.toContain('md-hidden');
    expect(
      toMarkdown(
        exportPayload(report.vulnerabilities, {
          ...DEFAULT_FILTERS,
          query: 'md-unknown',
        }),
      ),
    ).toContain('未知（字段缺失）');
  });

  it('空筛选结果仍可导出带零值汇总的合法结构', () => {
    const report = parsePackages(vuln('pkg'));
    const filters: AuditFilters = { ...DEFAULT_FILTERS, query: 'none' };
    const payload = exportPayload(report.vulnerabilities, filters);
    expect(JSON.parse(toFilteredJson(payload)).vulnerabilities).toEqual([]);
    expect(toCsv([]).split('\r\n')).toHaveLength(1);
    expect(toMarkdown(payload)).toContain('没有匹配的漏洞包');
  });
});
