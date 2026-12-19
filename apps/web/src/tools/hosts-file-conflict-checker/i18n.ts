import type { LanguageEnum } from '@/lib/i18n';
import type { HostIssue, IssueCode, RowSeverity } from './utils/hosts';

const zh = {
  pureLocal: '纯浏览器本地解析 · 不联网 / DNS · 不读写系统 hosts 文件',
  inputTitle: 'hosts 文件内容',
  inputHint:
    '每行格式：IP 地址 + 至少一个主机名。空行、空白行和 # 注释忽略；首个 # 之后视为行内注释。仅解析你粘贴的文本，不会自动读取 /etc/hosts 或其他系统文件。',
  placeholder: '127.0.0.1 localhost\n::1 localhost\n192.168.1.10 example.test',
  loadSample: '载入示例',
  clear: '清空',
  chars: (count: number) => `${count.toLocaleString()} 字符`,
  privacyTitle: '检查边界与主机名规则',
  privacyDescription:
    'IPv4 必须为四段十进制且拒绝前导零；IPv6 支持 :: 与嵌入式 IPv4，不接受方括号、端口或 zone id。主机名仅接受 ASCII 字母、数字和连字符，标签 1–63 字符、总长度不超过 253，首尾必须为字母或数字；允许结尾单个点作为 FQDN，比较时去除该点并忽略大小写，下划线严格报错。同 IP + 同主机名重复、完全重复映射给警告；同主机多个不同 IP 仅作中性多地址提示，不判断其好坏，也不发起 DNS 验证。',
  stats: {
    totalLines: '物理行数',
    activeLines: '非空非注释行',
    validLines: '无错误行',
    validMappings: '合法主机名映射',
    uniqueHosts: '规范主机名',
    errors: '错误',
    warnings: '警告',
    infos: '提示',
  },
  resultsTitle: '诊断与主机来源',
  resultSummary: (filtered: number, total: number, duplicates: number, mappings: number) =>
    `当前 ${filtered} / ${total} 行 · 后续重复映射 ${duplicates} · 重复 IP/主机名 ${mappings}`,
  searchPlaceholder: '搜索主机名、IP、行号或诊断',
  severityAll: '全部级别',
  severity: {
    error: '错误',
    warning: '警告',
    info: '提示',
    ok: '正常',
  } satisfies Record<RowSeverity, string>,
  line: '行号',
  severityColumn: '级别',
  ipAddresses: 'IP / 地址',
  hostname: '主机名',
  issues: '诊断',
  sourceCount: (count: number) => `${count} 个来源位置`,
  noIssues: '未发现语法或重复问题',
  sourcesTitle: '全部来源行（仅诊断字段，不含原始整行或注释）',
  sourceLine: '来源行',
  sourceIp: '原始 IP 字段',
  sourceHostname: '原始主机名字段',
  sourceIssues: '该位置诊断',
  copyJson: '复制筛选结果 JSON',
  copyCsv: '复制筛选结果 CSV',
  copySuccess: (format: string) => `已复制 ${format}`,
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  emptyInput: '粘贴 hosts 内容或载入示例后，这里会显示诊断。',
  emptyBlank: '只有空行或注释，没有需要解析的映射。',
  emptyFiltered: '当前搜索和级别筛选下没有结果。',
  paginationTotal: (start: number, end: number, total: number) => `${start}–${end} / ${total}`,
  issuesText: {
    'invalid-ip': () => '第一个字段不是严格 IPv4 或可解析 IPv6 地址。',
    'missing-hostname': () => '缺少主机名：IP 后至少需要一个主机名。',
    'malformed-line': () => '行内包含不允许的控制字符或畸形内容。',
    'invalid-hostname': () =>
      '非法主机名：仅允许 ASCII 字母、数字、连字符和点分标签；不接受下划线、空标签、非法长度或非字母数字首尾。',
    'duplicate-hostname-ip': (issue: HostIssue) =>
      `重复的 IP + 主机名映射；首次出现在第 ${issue.firstLineNumber ?? '?'} 行。`,
    'duplicate-mapping': (issue: HostIssue) =>
      `整行 IP 与主机名集合与第 ${issue.firstLineNumber ?? '?'} 行完全重复。`,
    'multiple-addresses': (issue: HostIssue) =>
      `同一主机名对应多个不同 IP：${(issue.addresses ?? []).join(', ')}。这是中性分组信息，不表示冲突或优劣。`,
  } satisfies Record<IssueCode, (issue: HostIssue) => string>,
};

const en: typeof zh = {
  pureLocal: 'Local browser parsing only · no network/DNS · no system hosts file access',
  inputTitle: 'Hosts file content',
  inputHint:
    'Format: IP address followed by at least one hostname per line. Blank, whitespace-only and # comment lines are ignored; content after the first # is an inline comment. Only pasted text is parsed; /etc/hosts and other system files are never read automatically.',
  placeholder: '127.0.0.1 localhost\n::1 localhost\n192.168.1.10 example.test',
  loadSample: 'Load example',
  clear: 'Clear',
  chars: (count: number) => `${count.toLocaleString()} characters`,
  privacyTitle: 'Scope and hostname rules',
  privacyDescription:
    'IPv4 must have four decimal octets and no leading zeroes. IPv6 supports :: and embedded IPv4, but brackets, ports and zone IDs are rejected. Hostnames use ASCII letters, digits and hyphens: 1–63 characters per label, at most 253 characters overall, and alphanumeric label boundaries. One trailing dot is accepted as an FQDN, removed for comparison, and case is ignored. Underscores are strict errors. Repeated IP + hostname assignments and exact duplicate mappings are warnings. Multiple addresses for one hostname are neutral informational grouping only—not a verdict about conflicts or suitability—and no DNS validation is performed.',
  stats: {
    totalLines: 'Physical lines',
    activeLines: 'Non-comment lines',
    validLines: 'Lines without errors',
    validMappings: 'Valid hostname tokens',
    uniqueHosts: 'Canonical hostnames',
    errors: 'Errors',
    warnings: 'Warnings',
    infos: 'Info',
  },
  resultsTitle: 'Diagnostics and host sources',
  resultSummary: (filtered: number, total: number, duplicates: number, mappings: number) =>
    `${filtered} / ${total} rows · ${duplicates} duplicate mappings · ${mappings} duplicate IP/hostname assignments`,
  searchPlaceholder: 'Search hostnames, IPs, line numbers or diagnostics',
  severityAll: 'All severities',
  severity: {
    error: 'Error',
    warning: 'Warning',
    info: 'Info',
    ok: 'OK',
  },
  line: 'Line',
  severityColumn: 'Severity',
  ipAddresses: 'IP / addresses',
  hostname: 'Hostname',
  issues: 'Diagnostics',
  sourceCount: (count: number) => `${count} source location${count === 1 ? '' : 's'}`,
  noIssues: 'No syntax or duplicate issues found',
  sourcesTitle: 'All source lines (diagnostic fields only; no raw lines or comments)',
  sourceLine: 'Source line',
  sourceIp: 'Raw IP field',
  sourceHostname: 'Raw hostname field',
  sourceIssues: 'Location diagnostics',
  copyJson: 'Copy filtered JSON',
  copyCsv: 'Copy filtered CSV',
  copySuccess: (format: string) => `Copied ${format}`,
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  emptyInput: 'Paste hosts content or load the example to see diagnostics.',
  emptyBlank: 'Only blank lines or comments; there are no mappings to parse.',
  emptyFiltered: 'No rows match the current search and severity filters.',
  paginationTotal: (start: number, end: number, total: number) => `${start}–${end} / ${total}`,
  issuesText: {
    'invalid-ip': () => 'The first field is neither a strict IPv4 address nor a parseable IPv6 address.',
    'missing-hostname': () => 'Missing hostname: at least one hostname is required after the IP.',
    'malformed-line': () => 'The line contains disallowed control characters or malformed content.',
    'invalid-hostname': () =>
      'Invalid hostname: only ASCII letters, digits, hyphens and dot-separated labels are accepted. Underscores, empty labels, invalid lengths and non-alphanumeric label boundaries are rejected.',
    'duplicate-hostname-ip': (issue: HostIssue) =>
      `Duplicate IP + hostname assignment; first seen on line ${issue.firstLineNumber ?? '?'}.`,
    'duplicate-mapping': (issue: HostIssue) =>
      `Exact IP and hostname-set duplicate of line ${issue.firstLineNumber ?? '?'}.`,
    'multiple-addresses': (issue: HostIssue) =>
      `This hostname maps to multiple different IPs: ${(issue.addresses ?? []).join(', ')}. This is neutral grouping information, not a conflict or suitability verdict.`,
  },
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}

export type ToolMessages = typeof zh;
