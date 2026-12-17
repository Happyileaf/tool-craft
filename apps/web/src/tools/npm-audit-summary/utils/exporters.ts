import { SEVERITY_LABELS } from '../constants';
import { formatSeverity, getFixGuidance } from './audit';
import { parseDependencyPath } from './filters';
import type {
  AuditAdvisory,
  AuditVulnerability,
  ExportPayload,
} from './types';

function display(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === '') return '未知';
  return String(value);
}

function listDisplay(values: string[] | null): string {
  if (values === null) return '未知（字段缺失）';
  if (values.length === 0) return '未提供条目';
  return values.join(' | ');
}

function fixDisplay(vulnerability: AuditVulnerability): string {
  const fix = vulnerability.fixAvailable;
  if (fix === null) return '未知';
  if (fix === false) return '无可用修复';
  if (fix === true) return '有修复（目标版本未知）';
  return [
    '有修复',
    fix.name ?? '名称未知',
    fix.version ?? '版本未知',
    fix.isSemVerMajor === null
      ? 'major 标记未知'
      : fix.isSemVerMajor
        ? 'major 修复'
        : '非 major 修复',
  ].join(' / ');
}

function advisories(vulnerability: AuditVulnerability): AuditAdvisory[] {
  return (vulnerability.via ?? []).filter(
    (entry): entry is AuditAdvisory => typeof entry !== 'string',
  );
}

function viaDisplay(vulnerability: AuditVulnerability): string {
  if (vulnerability.via === null) return '未知（字段缺失）';
  if (vulnerability.via.length === 0) return '未提供 via 条目';
  return vulnerability.via
    .map((entry) => {
      if (typeof entry === 'string') return entry;
      return [
        entry.title,
        entry.source === null ? null : `source:${entry.source}`,
        entry.severity,
        entry.range,
        entry.url,
      ]
        .filter((value) => value !== null && value !== '')
        .join(' ');
    })
    .join(' | ');
}

function chainDisplay(node: string): string {
  return parseDependencyPath(node)?.join(' > ') ?? `无法解析：${node}`;
}

export function toFilteredJson(payload: ExportPayload): string {
  return JSON.stringify(
    {
      auditReportVersion: 2,
      filters: payload.filters,
      sort: payload.sort,
      summary: payload.filtered.summary,
      vulnerabilities: payload.filtered.vulnerabilities,
    },
    null,
    2,
  );
}

function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(vulnerabilities: readonly AuditVulnerability[]): string {
  const headers = [
    'package',
    'severity',
    'isDirect',
    'range',
    'fixAvailable',
    'fixName',
    'fixVersion',
    'isSemVerMajor',
    'via',
    'advisorySources',
    'advisoryTitles',
    'advisoryUrls',
    'effects',
    'dependencyPaths',
    'parsedChains',
    'recommendation',
  ];

  const rows = vulnerabilities.map((item) => {
    const fix = item.fixAvailable;
    const fixObject = typeof fix === 'object' ? fix : null;
    const advisoryEntries = advisories(item);
    const nodes = item.nodes ?? [];

    return [
      item.name,
      item.severity ?? 'unknown',
      item.isDirect === null ? 'unknown' : String(item.isDirect),
      item.range ?? 'unknown',
      fix === null ? 'unknown' : String(fix && typeof fix === 'object' ? 'object' : fix),
      fixObject?.name ?? 'unknown',
      fixObject?.version ?? 'unknown',
      fixObject?.isSemVerMajor === null || fixObject?.isSemVerMajor === undefined
        ? 'unknown'
        : String(fixObject.isSemVerMajor),
      viaDisplay(item),
      advisoryEntries.map((entry) => display(entry.source)).join(' | '),
      advisoryEntries.map((entry) => display(entry.title)).join(' | '),
      advisoryEntries.map((entry) => display(entry.url)).join(' | '),
      listDisplay(item.effects),
      listDisplay(item.nodes),
      item.nodes === null
        ? '未知（字段缺失）'
        : nodes.map(chainDisplay).join(' | '),
      getFixGuidance(item),
    ].map(escapeCsvCell);
  });

  return [headers, ...rows].map((row) => row.join(',')).join('\r\n');
}

function markdownText(value: string): string {
  return value.replaceAll('\r', ' ').replaceAll('\n', ' ');
}

export function toMarkdown(payload: ExportPayload): string {
  const { summary } = payload.filtered;
  const lines = [
    '# npm audit 修复优先级摘要（筛选结果）',
    '',
    `范围：当前筛选后的 ${summary.total} 个漏洞包；原始报告共 ${payload.report.summary.total} 个漏洞包。`,
    '',
    '## 汇总',
    '',
    `- 严重 / 高危 / 中危 / 低危 / 提示：${summary.severity.critical} / ${summary.severity.high} / ${summary.severity.moderate} / ${summary.severity.low} / ${summary.severity.info}`,
    `- 严重级别未知或缺失：${summary.unknownSeverity}`,
    `- 直接 / 传递 / 层级未知：${summary.direct} / ${summary.transitive} / ${summary.unknownDirect}`,
    `- 有修复 / 无修复 / 修复未知：${summary.fixAvailable} / ${summary.fixUnavailable} / ${summary.unknownFix}`,
    `- major 修复：${summary.majorFix}`,
    `- via 条目：${summary.advisories}；via 字段缺失的包：${summary.unknownVia}`,
    `- 依赖路径实例：${summary.pathInstances}；nodes 字段缺失的包：${summary.unknownNodes}`,
    '',
    '> 计数单位是 vulnerabilities 中的包条目，不是 advisory 数量。未知或缺失不等于 0，也不代表安全。',
    '',
    '## 漏洞详情',
    '',
  ];

  if (payload.filtered.vulnerabilities.length === 0) {
    lines.push('当前筛选条件下没有匹配的漏洞包。', '');
  }

  for (const item of payload.filtered.vulnerabilities) {
    const severity = formatSeverity(item.severity);
    const direct =
      item.isDirect === null
        ? '未知（字段缺失）'
        : item.isDirect
          ? '直接依赖'
          : '传递依赖';
    lines.push(
      `### ${markdownText(item.name)} — ${SEVERITY_LABELS[item.severity?.toLowerCase() ?? ''] ?? severity}`,
      '',
      `- 依赖层级：${direct}`,
      `- 受影响范围：${item.range === null ? '未知（字段缺失）' : markdownText(item.range)}`,
      `- 修复状态：${fixDisplay(item)}`,
      `- 修复建议：${markdownText(getFixGuidance(item))}`,
      `- effects：${markdownText(listDisplay(item.effects))}`,
      `- via：${markdownText(viaDisplay(item))}`,
    );

    const advisoryEntries = advisories(item);
    if (advisoryEntries.length > 0) {
      lines.push('- Advisory：');
      for (const advisory of advisoryEntries) {
        lines.push(
          `  - ${markdownText(display(advisory.title))}；source=${markdownText(display(advisory.source))}；severity=${markdownText(display(advisory.severity))}；range=${markdownText(display(advisory.range))}；url=${markdownText(display(advisory.url))}`,
        );
      }
    }

    lines.push('- 依赖路径：');
    if (item.nodes === null) {
      lines.push('  - 未知（nodes 字段缺失）');
    } else if (item.nodes.length === 0) {
      lines.push('  - 未提供 nodes 路径');
    } else {
      for (const node of item.nodes) {
        lines.push(`  - ${markdownText(chainDisplay(node))}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}
