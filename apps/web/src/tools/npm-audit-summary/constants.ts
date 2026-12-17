import type {
  AuditFilters,
  AuditSort,
  KnownSeverity,
  ParseLimits,
} from './utils/types';

export const AUDIT_LIMITS: ParseLimits = {
  maxInputChars: 10_000_000,
  maxInputBytes: 10_000_000,
  maxVulnerabilities: 5_000,
  maxViaPerPackage: 200,
  maxListItemsPerPackage: 1_000,
  maxTotalListItems: 50_000,
};

export const SEVERITY_ORDER: KnownSeverity[] = [
  'critical',
  'high',
  'moderate',
  'low',
  'info',
];

export const SEVERITY_LABELS: Record<string, string> = {
  critical: '严重',
  high: '高危',
  moderate: '中危',
  low: '低危',
  info: '提示',
  unknown: '未知 / 缺失',
};

export const SEVERITY_OPTIONS = [
  { value: 'all', label: '全部严重级别' },
  ...SEVERITY_ORDER.map((value) => ({
    value,
    label: SEVERITY_LABELS[value],
  })),
  { value: 'unknown', label: SEVERITY_LABELS.unknown },
];

export const DIRECT_OPTIONS = [
  { value: 'all', label: '全部依赖层级' },
  { value: 'direct', label: '直接依赖' },
  { value: 'transitive', label: '传递依赖' },
  { value: 'unknown', label: '层级未知' },
];

export const FIX_OPTIONS = [
  { value: 'all', label: '全部修复状态' },
  { value: 'available', label: '有修复方案（含 major）' },
  { value: 'major', label: '仅重大版本修复' },
  { value: 'unavailable', label: '无可用修复' },
  { value: 'unknown', label: '修复状态未知' },
];

export const SORT_OPTIONS = [
  { value: 'severity-desc', label: '严重程度：高到低' },
  { value: 'severity-asc', label: '严重程度：低到高' },
  { value: 'direct-desc', label: '直接依赖优先' },
  { value: 'direct-asc', label: '传递依赖优先' },
  { value: 'fix-desc', label: '修复可用性优先' },
  { value: 'fix-asc', label: '无修复优先' },
  { value: 'paths-desc', label: '依赖路径：多到少' },
  { value: 'paths-asc', label: '依赖路径：少到多' },
  { value: 'name-asc', label: '包名：A 到 Z' },
  { value: 'name-desc', label: '包名：Z 到 A' },
];

export const DEFAULT_FILTERS: AuditFilters = {
  query: '',
  severity: 'all',
  direct: 'all',
  fix: 'all',
};

export const DEFAULT_SORT: AuditSort = {
  field: 'severity',
  direction: 'desc',
};

export const DEFAULT_AUDIT_SAMPLE = JSON.stringify(
  {
    auditReportVersion: 2,
    vulnerabilities: {
      '@scope/http-client': {
        name: '@scope/http-client',
        severity: 'high',
        isDirect: true,
        range: '<2.3.1',
        via: [
          {
            source: 1098765,
            title: '请求头注入',
            url: 'https://example.invalid/advisory/1098765',
            severity: 'high',
            range: '<2.3.1',
          },
        ],
        effects: ['app-shell'],
        nodes: ['node_modules/@scope/http-client'],
        fixAvailable: {
          name: '@scope/http-client',
          version: '2.3.1',
          isSemVerMajor: false,
        },
      },
      'legacy-query': {
        name: 'legacy-query',
        severity: 'critical',
        isDirect: false,
        range: '*',
        via: [
          {
            source: 'GHSA-example-legacy',
            title: '反序列化代码执行',
            url: 'https://example.invalid/advisory/legacy',
            severity: 'critical',
            range: '*',
          },
        ],
        effects: ['@scope/http-client'],
        nodes: [
          'node_modules/@scope/http-client/node_modules/legacy-query',
          'node_modules/legacy-query',
        ],
        fixAvailable: false,
      },
      'xml-parser': {
        name: 'xml-parser',
        severity: 'moderate',
        isDirect: true,
        range: '<4.0.0',
        via: ['xml-parser'],
        effects: [],
        nodes: ['node_modules/xml-parser'],
        fixAvailable: {
          name: 'xml-parser',
          version: '4.0.0',
          isSemVerMajor: true,
        },
      },
      'unresolved-transitive': {
        severity: 'low',
        via: [],
        effects: ['build-tool'],
      },
    },
  },
  null,
  2,
);
