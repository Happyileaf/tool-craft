import type { LanguageEnum } from '@/lib/i18n';
import type { ParseErrorCode, WebUrlReasonCode } from './utils/remote';

const zh = {
  pureLocal: '纯本地解析 · 不执行 git · 不发起网络请求',
  inputTitle: '批量 Git Remote URL',
  inputHint: '每行一个远程地址；空行会保留原始行号但不参与解析。',
  placeholder:
    'https://oauth2:TOKEN@github.com/acme/repo.git\ngit@github.com:acme/repo.git',
  loadSample: '载入示例',
  clear: '清空',
  removeSshLogin: '移除 SSH 登录名',
  removeSshLoginHint:
    '仅影响 ssh://、git+ssh:// 与 SCP-like；后者开启后输出 host:path。HTTP(S) 的整个 userinfo 始终移除。',
  privacy:
    '输入不会写入 localStorage，也不提供原始内容或完整 JSON 导出。错误不回显原始行；所有复制按钮只复制脱敏结果或 Web URL。',
  resultsTitle: '解析与脱敏结果',
  summary: (valid: number, errors: number) => `有效 ${valid} 行 · 错误 ${errors} 行`,
  copySanitized: '复制全部脱敏 Remote',
  copyWebUrls: '复制全部 Web URL',
  copyRemote: '复制脱敏 Remote',
  copyWeb: '复制 Web URL',
  copySuccess: (target: string) => `已复制${target}`,
  copyFailed: '复制失败，请检查浏览器剪贴板权限后重试。',
  noWebUrls: '当前没有可复制的 Web URL',
  emptyInput: '粘贴远程地址后，这里会逐行显示字段、脱敏地址和 Web URL。',
  blankInput: '只有空行，没有可解析的远程地址。',
  line: '行号',
  status: '状态',
  valid: '有效',
  invalid: '错误',
  sanitizedRemote: '脱敏 Remote / Web URL',
  webUnavailable: (reason: string) => `不生成：${reason}`,
  protocol: 'protocol',
  login: 'login（非秘密）',
  host: 'host',
  port: 'port',
  path: 'path',
  owner: 'owner',
  group: 'group / subgroups',
  repo: 'repo（不含 .git）',
  gitSuffix: 'gitSuffix',
  yes: '是',
  no: '否',
  none: '—',
  openWeb: '在新标签页打开 Web URL（由你主动点击）',
  errors: {
    empty: '远程地址为空',
    whitespace: '不能包含空白字符，每行只能填写一个地址',
    'unsupported-protocol':
      '仅支持 HTTP(S)、ssh://、git+ssh://、git:// 与 SCP-like 地址',
    'unsupported-local-path': '不支持本地路径；请填写带主机的 Git 远程地址',
    'invalid-format': '地址格式无效',
    'missing-host': '缺少主机名',
    'invalid-host': '主机名包含非法字符或格式不完整',
    'invalid-ipv6': 'IPv6 地址无效；请使用方括号，例如 [2001:db8::1]',
    'invalid-port': '端口必须是 1–65535 之间的数字',
    'invalid-userinfo': '登录名无效或包含未转义的 @',
    'git-userinfo': 'git:// 不允许 userinfo；为避免泄露凭据，已拒绝解析',
    'missing-path': '缺少仓库路径',
    'invalid-path': '路径为空、包含空段、路径穿越或未转义的特殊字符',
    'query-or-fragment': '不接受查询串或片段，请先移除 ? 或 # 后的内容',
  } satisfies Record<ParseErrorCode, string>,
  webReasons: {
    'unsupported-protocol': 'git:// 不用于 Web 仓库页面',
    'unknown-ssh-host': '未知 SSH 托管主机，无法确认其 Web 路径规则',
    'incomplete-namespace': '路径缺少 owner/group 命名空间',
    'unsupported-path': '以 ~ 开头的路径可能是服务器主目录，不能推断为 Web 命名空间',
  } satisfies Record<WebUrlReasonCode, string>,
};

const en: typeof zh = {
  pureLocal: 'Local parsing only · no git execution · no network requests',
  inputTitle: 'Bulk Git remote URLs',
  inputHint:
    'One remote per line. Blank lines keep original line numbers but are not parsed.',
  placeholder:
    'https://oauth2:TOKEN@github.com/acme/repo.git\ngit@github.com:acme/repo.git',
  loadSample: 'Load example',
  clear: 'Clear',
  removeSshLogin: 'Remove SSH login',
  removeSshLoginHint:
    'Applies to ssh://, git+ssh://, and SCP-like only. SCP-like becomes host:path. HTTP(S) userinfo is always removed entirely.',
  privacy:
    'Input is never persisted to localStorage; there is no raw-source or full JSON export. Errors do not echo the original line. Copy actions use only sanitized remotes or web URLs.',
  resultsTitle: 'Parse and sanitization results',
  summary: (valid: number, errors: number) => `${valid} valid · ${errors} invalid`,
  copySanitized: 'Copy all sanitized remotes',
  copyWebUrls: 'Copy all web URLs',
  copyRemote: 'Copy sanitized remote',
  copyWeb: 'Copy web URL',
  copySuccess: (target: string) => `Copied ${target}`,
  copyFailed: 'Copy failed. Check browser clipboard permission and try again.',
  noWebUrls: 'No web URLs to copy',
  emptyInput:
    'Paste remotes to inspect fields, sanitized URLs, and web URLs line by line.',
  blankInput: 'Only blank lines; there are no remotes to parse.',
  line: 'Line',
  status: 'Status',
  valid: 'Valid',
  invalid: 'Error',
  sanitizedRemote: 'Sanitized remote / web URL',
  webUnavailable: (reason: string) => `Not generated: ${reason}`,
  protocol: 'protocol',
  login: 'login (not a secret)',
  host: 'host',
  port: 'port',
  path: 'path',
  owner: 'owner',
  group: 'group / subgroups',
  repo: 'repo (without .git)',
  gitSuffix: 'gitSuffix',
  yes: 'Yes',
  no: 'No',
  none: '—',
  openWeb: 'Open web URL in a new tab (only when you click)',
  errors: {
    empty: 'Remote URL is empty',
    whitespace: 'Whitespace is not allowed; enter one remote per line',
    'unsupported-protocol':
      'Supported protocols are HTTP(S), ssh://, git+ssh://, git://, and SCP-like',
    'unsupported-local-path': 'Local paths are not supported; use a remote with a host',
    'invalid-format': 'Invalid remote format',
    'missing-host': 'Host is missing',
    'invalid-host': 'Host contains invalid characters or is incomplete',
    'invalid-ipv6': 'Invalid IPv6 address; use brackets such as [2001:db8::1]',
    'invalid-port': 'Port must be a number from 1 to 65535',
    'invalid-userinfo': 'Login is invalid or contains an unescaped @',
    'git-userinfo':
      'git:// URLs must not contain userinfo; rejected to avoid exposing credentials',
    'missing-path': 'Repository path is missing',
    'invalid-path':
      'Path is empty, has empty segments or traversal, or contains unescaped special characters',
    'query-or-fragment':
      'Query strings and fragments are not accepted; remove content after ? or # first',
  } satisfies Record<ParseErrorCode, string>,
  webReasons: {
    'unsupported-protocol': 'git:// is not used for repository web pages',
    'unknown-ssh-host': 'Unknown SSH host; its web path convention cannot be confirmed',
    'incomplete-namespace': 'The path has no owner/group namespace',
    'unsupported-path':
      'A path beginning with ~ may be a home directory, not a web namespace',
  },
};

const messages: Record<LanguageEnum, typeof zh> = { zh, en };

export function getToolMessages(language: LanguageEnum): typeof zh {
  return messages[language] ?? zh;
}
