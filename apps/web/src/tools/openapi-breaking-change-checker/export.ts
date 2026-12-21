import { CHANGE_TYPE_LABELS, LIMITED_SCOPE_NOTE } from './diff';
import type { BreakingChange, ChangeReport } from './types';

/** 导出完整报告 JSON；不受界面筛选和搜索影响。 */
export function reportToJson(report: ChangeReport): string {
  return JSON.stringify(report, null, 2);
}

function inlineCode(value: string): string {
  const runs = value.match(/`+/g) ?? [];
  const longest = runs.reduce((maximum, run) => Math.max(maximum, run.length), 0);
  const delimiter = '`'.repeat(longest + 1);
  const padding = value.startsWith('`') || value.endsWith('`') ? ' ' : '';
  return `${delimiter}${padding}${value}${padding}${delimiter}`;
}

function jsonBlock(value: unknown): string {
  const json = JSON.stringify(value, null, 2) ?? 'null';
  const runs = json.match(/`+/g) ?? [];
  const longest = runs.reduce((maximum, run) => Math.max(maximum, run.length), 0);
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}json\n${json}\n${fence}`;
}

function parameterIdentity(finding: BreakingChange): string {
  if (!finding.parameterName || !finding.parameterIn) {
    return '—';
  }
  return `${finding.parameterIn} ${inlineCode(finding.parameterName)}`;
}

function requiredLabel(value: boolean | null): string {
  if (value === null) {
    return '不存在/不适用';
  }
  return value ? '必填（required: true）' : '可选（required: false 或省略）';
}

/** 导出便于评审归档的 Markdown，包含每条变更的新旧定义快照。 */
export function reportToMarkdown(report: ChangeReport): string {
  const lines = [
    '# OpenAPI 有限破坏性变更报告',
    '',
    `> ${LIMITED_SCOPE_NOTE}`,
    '',
    '本报告不覆盖请求体、响应、类型、枚举、认证、服务器等其他兼容规则。',
    '',
    `- 旧版 OpenAPI：${report.openapi.oldVersion}`,
    `- 新版 OpenAPI：${report.openapi.newVersion}`,
    '- 局部引用：仅解析同文件 `#/...` 的路径项和参数对象；外部引用或无效引用会中止比较',
    '',
    '## 汇总',
    '',
    '| 指标 | 数量 |',
    '| --- | ---: |',
    `| 旧版操作 | ${report.summary.oldEndpoints} |`,
    `| 新版操作 | ${report.summary.newEndpoints} |`,
    `| 保留操作 | ${report.summary.retainedEndpoints} |`,
    `| 删除端点 | ${report.summary.endpointsRemoved} |`,
    `| 新增必填参数 | ${report.summary.parametersAddedRequired} |`,
    `| 可选变必填 | ${report.summary.parametersBecameRequired} |`,
    `| 变更总数 | ${report.summary.breakingChanges} |`,
    '',
    '## 变更明细',
    '',
  ];

  if (report.findings.length === 0) {
    lines.push(
      '在本次限定的两类规则下未发现变更。此结果不代表完全兼容，也不覆盖请求体、响应、类型、枚举、认证、服务器或其他兼容规则。',
      '',
    );
  }

  report.findings.forEach((finding, index) => {
    lines.push(
      `### ${index + 1}. ${CHANGE_TYPE_LABELS[finding.type]}`,
      '',
      `- 端点：${finding.method} ${inlineCode(finding.path)}`,
      `- 参数身份（in + name）：${parameterIdentity(finding)}`,
      `- 旧版 required：${requiredLabel(finding.oldRequired)}`,
      `- 新版 required：${requiredLabel(finding.newRequired)}`,
      `- 旧版来源：${finding.beforeSource ? inlineCode(finding.beforeSource) : '无'}`,
      `- 新版来源：${finding.afterSource ? inlineCode(finding.afterSource) : '无'}`,
      '',
      '**旧版定义**',
      '',
      jsonBlock(finding.before),
      '',
      '**新版定义**',
      '',
      jsonBlock(finding.after),
      '',
    );
  });

  lines.push('---', '', '边界提醒：未覆盖其他兼容规则，不等于完全兼容。', '');
  return lines.join('\n');
}
