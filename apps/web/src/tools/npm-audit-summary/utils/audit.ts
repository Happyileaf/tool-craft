import { AUDIT_LIMITS, SEVERITY_ORDER } from '../constants';
import type {
  AuditAdvisory,
  AuditFix,
  AuditReport,
  AuditSummary,
  AuditVulnerability,
  KnownSeverity,
  ParseLimits,
} from './types';

const KNOWN_SEVERITIES = new Set<string>(SEVERITY_ORDER);

export class AuditParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditParseError';
  }
}

function fail(path: string, expectation: string): never {
  throw new AuditParseError(`结构校验失败：${path} ${expectation}。`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalString(
  value: unknown,
  path: string,
): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') fail(path, '应为字符串或 null');
  return value;
}

function optionalBoolean(value: unknown, path: string): boolean | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'boolean') fail(path, '应为布尔值或 null');
  return value;
}

function stringArray(value: unknown, path: string): string[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) fail(path, '应为字符串数组');
  return value.map((item, index) => {
    if (typeof item !== 'string') fail(`${path}[${index}]`, '应为字符串');
    return item;
  });
}

function parseAdvisory(
  value: unknown,
  path: string,
): string | AuditAdvisory {
  if (typeof value === 'string') return value;
  if (!isRecord(value)) fail(path, '应为字符串或 advisory 对象');

  const source = value.source;
  if (
    source !== undefined &&
    source !== null &&
    typeof source !== 'string' &&
    typeof source !== 'number'
  ) {
    fail(`${path}.source`, '应为字符串、数字或 null');
  }
  if (typeof source === 'number' && !Number.isFinite(source)) {
    fail(`${path}.source`, '应为有限数字');
  }

  return {
    source:
      typeof source === 'string' || typeof source === 'number'
        ? source
        : null,
    title: optionalString(value.title, `${path}.title`),
    url: optionalString(value.url, `${path}.url`),
    severity: optionalString(value.severity, `${path}.severity`),
    range: optionalString(value.range, `${path}.range`),
  };
}

function parseFix(value: unknown, path: string): AuditFix | boolean | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value;
  if (!isRecord(value)) fail(path, '应为布尔值、修复对象或 null');

  return {
    name: optionalString(value.name, `${path}.name`),
    version: optionalString(value.version, `${path}.version`),
    isSemVerMajor: optionalBoolean(
      value.isSemVerMajor,
      `${path}.isSemVerMajor`,
    ),
  };
}

function emptySeveritySummary(): AuditSummary['severity'] {
  return { critical: 0, high: 0, moderate: 0, low: 0, info: 0 };
}

export function summarizeVulnerabilities(
  vulnerabilities: readonly AuditVulnerability[],
): AuditSummary {
  const severity = emptySeveritySummary();
  let unknownSeverity = 0;
  let direct = 0;
  let transitive = 0;
  let unknownDirect = 0;
  let fixAvailable = 0;
  let fixUnavailable = 0;
  let unknownFix = 0;
  let majorFix = 0;
  let advisories = 0;
  let unknownVia = 0;
  let pathInstances = 0;
  let unknownNodes = 0;

  for (const vulnerability of vulnerabilities) {
    const normalizedSeverity = vulnerability.severity?.toLowerCase();
    if (
      normalizedSeverity &&
      KNOWN_SEVERITIES.has(normalizedSeverity)
    ) {
      severity[normalizedSeverity as KnownSeverity] += 1;
    } else {
      unknownSeverity += 1;
    }

    if (vulnerability.isDirect === true) direct += 1;
    else if (vulnerability.isDirect === false) transitive += 1;
    else unknownDirect += 1;

    if (vulnerability.fixAvailable === null) {
      unknownFix += 1;
    } else if (vulnerability.fixAvailable === false) {
      fixUnavailable += 1;
    } else {
      fixAvailable += 1;
      if (
        typeof vulnerability.fixAvailable === 'object' &&
        vulnerability.fixAvailable.isSemVerMajor === true
      ) {
        majorFix += 1;
      }
    }

    if (vulnerability.via === null) {
      unknownVia += 1;
    } else {
      advisories += vulnerability.via.length;
    }

    if (vulnerability.nodes === null) {
      unknownNodes += 1;
    } else {
      pathInstances += vulnerability.nodes.length;
    }
  }

  return {
    total: vulnerabilities.length,
    severity,
    unknownSeverity,
    direct,
    transitive,
    unknownDirect,
    fixAvailable,
    fixUnavailable,
    unknownFix,
    majorFix,
    advisories,
    unknownVia,
    pathInstances,
    unknownNodes,
  };
}

export function parseAuditReport(
  input: string | unknown,
  limits: ParseLimits = AUDIT_LIMITS,
): AuditReport {
  let value: unknown = input;

  if (typeof input === 'string') {
    if (input.trim().length === 0) {
      throw new AuditParseError('请粘贴或选择 npm audit --json 输出。');
    }
    if (input.length > limits.maxInputChars) {
      throw new AuditParseError(
        `输入超过 ${limits.maxInputChars.toLocaleString()} 字符上限；请缩小 audit 范围后重试。`,
      );
    }
    if (new TextEncoder().encode(input).byteLength > limits.maxInputBytes) {
      throw new AuditParseError(
        `输入超过 ${limits.maxInputBytes.toLocaleString()} 字节上限；请缩小 audit 范围后重试。`,
      );
    }
    try {
      value = JSON.parse(input);
    } catch {
      throw new AuditParseError('JSON 解析失败，请确认粘贴的是完整输出。');
    }
  }

  if (!isRecord(value)) fail('$', '应为 JSON 对象');
  if (value.auditReportVersion !== 2) {
    throw new AuditParseError(
      '仅支持 auditReportVersion: 2（npm 7+ vulnerabilities 模型）；未自动兼容 v1。',
    );
  }
  if (!isRecord(value.vulnerabilities)) {
    fail('vulnerabilities', '应为以包名为键的对象');
  }
  const rawVulnerabilities = value.vulnerabilities;

  const packageNames = Object.keys(rawVulnerabilities);
  if (packageNames.length > limits.maxVulnerabilities) {
    throw new AuditParseError(
      `漏洞包数量 ${packageNames.length} 超过 ${limits.maxVulnerabilities.toLocaleString()} 上限。`,
    );
  }

  let totalListItems = 0;
  const countListItems = (count: number, path: string, perPackage: number) => {
    if (count > perPackage) {
      throw new AuditParseError(
        `${path} 包含 ${count} 项，超过单包 ${perPackage.toLocaleString()} 项上限。`,
      );
    }
    totalListItems += count;
    if (totalListItems > limits.maxTotalListItems) {
      throw new AuditParseError(
        `依赖/咨询条目总量超过 ${limits.maxTotalListItems.toLocaleString()} 项上限。`,
      );
    }
  };

  const vulnerabilities = packageNames.map((packageName) => {
    const raw = rawVulnerabilities[packageName];
    const path = `vulnerabilities.${JSON.stringify(packageName)}`;
    if (!isRecord(raw)) fail(path, '应为对象');

    let via: Array<string | AuditAdvisory> | null = null;
    if (raw.via !== undefined && raw.via !== null) {
      if (!Array.isArray(raw.via)) fail(`${path}.via`, '应为数组');
      countListItems(raw.via.length, `${path}.via`, limits.maxViaPerPackage);
      via = raw.via.map((item, index) =>
        parseAdvisory(item, `${path}.via[${index}]`),
      );
    }

    let effects = stringArray(raw.effects, `${path}.effects`);
    if (effects !== null) {
      countListItems(
        effects.length,
        `${path}.effects`,
        limits.maxListItemsPerPackage,
      );
    }

    let nodes = stringArray(raw.nodes, `${path}.nodes`);
    if (nodes !== null) {
      countListItems(
        nodes.length,
        `${path}.nodes`,
        limits.maxListItemsPerPackage,
      );
    }

    const parsed: AuditVulnerability = {
      name: packageName,
      severity: optionalString(raw.severity, `${path}.severity`),
      isDirect: optionalBoolean(raw.isDirect, `${path}.isDirect`),
      range: optionalString(raw.range, `${path}.range`),
      via,
      effects,
      nodes,
      fixAvailable: parseFix(raw.fixAvailable, `${path}.fixAvailable`),
    };

    if (raw.name !== undefined && raw.name !== packageName) {
      fail(`${path}.name`, '若提供，必须与 vulnerabilities 的包名键一致');
    }

    return parsed;
  });

  return {
    auditReportVersion: 2,
    vulnerabilities,
    summary: summarizeVulnerabilities(vulnerabilities),
  };
}

export function parseAuditText(
  input: string,
  limits?: ParseLimits,
): AuditReport {
  return parseAuditReport(input, limits);
}

export function formatSeverity(severity: string | null): string {
  if (severity === null || severity.trim() === '') return '未知（字段缺失）';
  return severity;
}

export function getFixGuidance(vulnerability: AuditVulnerability): string {
  const fix = vulnerability.fixAvailable;
  if (fix === null) {
    return '报告未提供 fixAvailable，不能据此判断是否可修复；请复核原始 audit 输出。';
  }
  if (fix === false) {
    return '当前报告标记为无可用修复；请关注上游补丁、替代依赖或临时缓解措施。';
  }
  if (fix === true) {
    return '报告称存在修复方案，但未给出目标版本；请核对 npm audit 原始信息、变更说明并运行测试。';
  }

  const target =
    fix.name && fix.version ? `${fix.name}@${fix.version}` : null;
  const targetText = target
    ? `建议评估候选版本 ${target}`
    : fix.version
      ? `建议评估候选版本 ${fix.version}，但修复包名未提供`
      : fix.name
        ? `修复包 ${fix.name} 未提供目标版本，请复核 npm audit 原始信息`
        : '修复对象未提供包名与目标版本，请复核 npm audit 原始信息';
  const majorText =
    fix.isSemVerMajor === true
      ? '该修复涉及 major 版本，可能包含破坏性变更；'
      : '';
  return `${targetText}。${majorText}升级前请检查兼容性并运行测试；本工具不会执行安装或升级。`;
}
